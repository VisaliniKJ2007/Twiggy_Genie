import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/error.js";
import {
  checkDishSafety,
  requiresHighValueConfirmation,
} from "./guardrails.service.js";
import { calculatePricing, type PricingBreakdown } from "./pricing.service.js";
import { estimateDeliveryEta, type EtaResult } from "./eta.service.js";
import { getUserDefaultDeliveryAddress } from "./profile.service.js";

export interface CartView {
  cartId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
    rating: number;
    lat: number;
    lng: number;
  } | null;
  items: Array<{
    id: string;
    dishId: string;
    name: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    prepMinutes: number;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    safetyAllowed: boolean;
    safetyReasons: string[];
  }>;
  pricing: PricingBreakdown;
  eta: EtaResult | null;
  warnings: string[];
  highValueOrderWarning: boolean;
  snapshotHash: string;
  canCheckout: boolean;
}

export function computeCartSnapshotHash(params: {
  restaurantId: string | null;
  addressId?: string | null;
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>;
}): string {
  const sorted = [...params.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`);

  const payload = JSON.stringify({
    restaurantId: params.restaurantId,
    addressId: params.addressId ?? null,
    items: sorted,
  });

  return createHash("sha256").update(payload).digest("hex");
}

async function getOrCreateActiveCart(userId: string) {
  const existing = await prisma.cart.findFirst({
    where: { userId, isActive: true },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;
  return prisma.cart.create({ data: { userId, isActive: true } });
}

export async function viewCart(
  userId: string,
  options?: { addressId?: string | null }
): Promise<CartView> {
  const [user, cart, address] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { diet: true, allergens: true, budget: true },
    }),
    prisma.cart.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            dish: {
              include: { restaurant: true },
            },
          },
        },
      },
    }),
    getUserDefaultDeliveryAddress(userId, options?.addressId).catch(() => null),
  ]);

  if (!user) throw new ApiError(404, "User account not found");

  if (!cart || cart.items.length === 0) {
    return {
      cartId: cart?.id ?? null,
      restaurant: null,
      items: [],
      pricing: calculatePricing({ items: [] }),
      eta: null,
      warnings: [],
      highValueOrderWarning: false,
      snapshotHash: computeCartSnapshotHash({ restaurantId: null, items: [] }),
      canCheckout: false,
    };
  }

  const restaurant = cart.items[0].dish.restaurant;
  const warnings: string[] = [];
  let hasBlockingViolation = false;

  if (!restaurant.isOpen) {
    warnings.push(`${restaurant.name} is currently closed and cannot accept new orders.`);
    hasBlockingViolation = true;
  }

  const restaurantIds = new Set(cart.items.map((i) => i.dish.restaurantId));
  if (restaurantIds.size > 1) {
    warnings.push("Your cart contains items from multiple restaurants. Clear cart to continue.");
    hasBlockingViolation = true;
  }

  const profile = { diet: user.diet, allergens: user.allergens };

  const items = cart.items.map((ci) => {
    const safety = checkDishSafety(ci.dish, profile);
    if (!safety.allowed) {
      hasBlockingViolation = true;
      warnings.push(...safety.reasons);
    }
    return {
      id: ci.id,
      dishId: ci.dishId,
      name: ci.dish.name,
      vegType: ci.dish.vegType,
      jainFriendly: ci.dish.jainFriendly,
      spiceLevel: ci.dish.spiceLevel,
      allergens: ci.dish.allergens,
      prepMinutes: ci.dish.prepMinutes,
      unitPrice: ci.dish.price,
      quantity: ci.quantity,
      lineTotal: ci.dish.price * ci.quantity,
      safetyAllowed: safety.allowed,
      safetyReasons: safety.reasons,
    };
  });

  const maxPrepMinutes = Math.max(...items.map((i) => i.prepMinutes));
  const deliveryCoords =
    address && address.latitude !== null && address.longitude !== null
      ? { lat: address.latitude, lng: address.longitude }
      : null;

  const eta = estimateDeliveryEta({
    prepMinutes: maxPrepMinutes,
    restaurantCoords: { lat: restaurant.lat, lng: restaurant.lng },
    deliveryCoords,
  });

  const pricing = calculatePricing({
    items: items.map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })),
    distanceKm: eta.distanceKm,
  });

  if (user.budget > 0 && pricing.total > user.budget) {
    warnings.push(
      `Order total ₹${pricing.total} exceeds your default profile budget of ₹${user.budget}.`
    );
  }

  const highValueOrderWarning = requiresHighValueConfirmation(pricing.total);
  if (highValueOrderWarning) {
    warnings.push(
      `High-value order: total ₹${pricing.total} exceeds ₹2,000. Explicit approval is required before placing this order.`
    );
  }

  const snapshotHash = computeCartSnapshotHash({
    restaurantId: restaurant.id,
    addressId: address?.id ?? null,
    items: items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  });

  return {
    cartId: cart.id,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours,
      rating: restaurant.rating,
      lat: restaurant.lat,
      lng: restaurant.lng,
    },
    items,
    pricing,
    eta,
    warnings: [...new Set(warnings)],
    highValueOrderWarning,
    snapshotHash,
    canCheckout: items.length > 0 && !hasBlockingViolation,
  };
}

export async function addItemToCart(
  userId: string,
  dishId: string,
  quantity: number
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new ApiError(400, "Quantity must be an integer between 1 and 50.");
  }

  const [user, dish] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { diet: true, allergens: true },
    }),
    prisma.dish.findUnique({
      where: { id: dishId.trim() },
      include: { restaurant: true },
    }),
  ]);

  if (!user) throw new ApiError(404, "User account not found");
  if (!dish) throw new ApiError(404, `Dish "${dishId}" not found.`);

  if (!dish.restaurant.isOpen) {
    throw new ApiError(
      400,
      `Restaurant "${dish.restaurant.name}" (${dish.restaurant.id}) is currently closed and cannot accept new orders.`
    );
  }

  const safety = checkDishSafety(dish, {
    diet: user.diet,
    allergens: user.allergens,
  });

  if (!safety.allowed) {
    throw new ApiError(400, safety.reasons.join(" "));
  }

  await prisma.$transaction(async (tx) => {
    const cart =
      (await tx.cart.findFirst({
        where: { userId, isActive: true },
        orderBy: { createdAt: "desc" },
        include: { items: { include: { dish: true } } },
      })) ?? (await tx.cart.create({ data: { userId, isActive: true }, include: { items: { include: { dish: true } } } }));

    if (cart.items.length > 0) {
      const existingRestaurantId = cart.items[0].dish.restaurantId;
      if (existingRestaurantId !== dish.restaurantId) {
        throw new ApiError(
          409,
          `Your cart currently contains items from another restaurant (${existingRestaurantId}). Clear your cart before adding dishes from ${dish.restaurant.name} (${dish.restaurantId}).`
        );
      }
    }

    const existingItem = cart.items.find((i) => i.dishId === dish.id);
    if (existingItem) {
      const newQty = existingItem.quantity + quantity;
      if (newQty > 50) {
        throw new ApiError(400, "Maximum quantity per dish in cart is 50.");
      }
      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: newQty },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity,
        },
      });
    }

    // Invalidate any pending confirmations because cart changed.
    await tx.orderConfirmation.updateMany({
      where: { userId, cartId: cart.id, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
  });

  return viewCart(userId);
}

export async function updateCartItemQuantity(
  userId: string,
  cartItemId: string,
  quantity: number
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new ApiError(400, "Quantity must be an integer between 0 and 50.");
  }

  await prisma.$transaction(async (tx) => {
    const item = await tx.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });

    if (!item || item.cart.userId !== userId || !item.cart.isActive) {
      throw new ApiError(404, "Cart item not found.");
    }

    if (quantity === 0) {
      await tx.cartItem.delete({ where: { id: item.id } });
    } else {
      await tx.cartItem.update({
        where: { id: item.id },
        data: { quantity },
      });
    }

    await tx.orderConfirmation.updateMany({
      where: { userId, cartId: item.cartId, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
  });

  return viewCart(userId);
}

export async function removeCartItem(
  userId: string,
  cartItemId: string
): Promise<CartView> {
  return updateCartItemQuantity(userId, cartItemId, 0);
}

export async function clearCart(userId: string): Promise<CartView> {
  const cart = await prisma.cart.findFirst({
    where: { userId, isActive: true },
  });

  if (cart) {
    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.orderConfirmation.updateMany({
        where: { userId, cartId: cart.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
    });
  } else {
    await getOrCreateActiveCart(userId);
  }

  return viewCart(userId);
}
