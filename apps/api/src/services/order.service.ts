import type { OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/error.js";
import { env } from "../config/env.js";
import {
  checkDishSafety,
  requiresHighValueConfirmation,
} from "./guardrails.service.js";
import { viewCart } from "./cart.service.js";
import { getUserDefaultDeliveryAddress } from "./profile.service.js";
import { recordAudit } from "./audit.service.js";

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export type OrderEventEmitter = (userId: string, event: string, payload: unknown) => void;

let orderEmitter: OrderEventEmitter = () => {};

export function registerOrderEventEmitter(emitter: OrderEventEmitter) {
  orderEmitter = emitter;
}

export async function previewOrder(
  userId: string,
  options?: { addressId?: string | null }
) {
  const cart = await viewCart(userId, { addressId: options?.addressId });

  if (!cart.cartId || cart.items.length === 0 || !cart.restaurant) {
    throw new ApiError(400, "Your cart is empty. Add items before previewing an order.");
  }

  if (!cart.restaurant.isOpen) {
    throw new ApiError(
      400,
      `Restaurant "${cart.restaurant.name}" is currently closed and cannot accept orders.`
    );
  }

  const unsafeItem = cart.items.find((i) => !i.safetyAllowed);
  if (unsafeItem) {
    throw new ApiError(400, unsafeItem.safetyReasons.join(" "));
  }

  const address = await getUserDefaultDeliveryAddress(userId, options?.addressId).catch(
    () => null
  );

  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);

  const confirmation = await prisma.$transaction(async (tx) => {
    // Expire previous pending confirmations for this cart so only the latest preview is active.
    await tx.orderConfirmation.updateMany({
      where: { userId, cartId: cart.cartId!, status: "PENDING" },
      data: { status: "EXPIRED" },
    });

    return tx.orderConfirmation.create({
      data: {
        userId,
        cartId: cart.cartId!,
        restaurantId: cart.restaurant!.id,
        addressId: address?.id ?? null,
        snapshotHash: cart.snapshotHash,
        subtotal: cart.pricing.subtotal,
        deliveryFee: cart.pricing.deliveryFee,
        tax: cart.pricing.tax,
        total: cart.pricing.total,
        estimatedMinutes: cart.eta?.etaMinutes ?? cart.eta?.prepMinutes ?? null,
        etaStatus: cart.eta?.status ?? "unavailable",
        status: "PENDING",
        expiresAt,
      },
    });
  });

  await recordAudit({
    userId,
    action: "ORDER_PREVIEW_CREATED",
    entityType: "OrderConfirmation",
    entityId: confirmation.id,
    metadata: {
      restaurantId: cart.restaurant.id,
      total: cart.pricing.total,
      expiresAt: expiresAt.toISOString(),
    },
  });

  return {
    confirmationId: confirmation.id,
    status: confirmation.status,
    expiresAt: confirmation.expiresAt.toISOString(),
    ttlSeconds: env.CONFIRMATION_TTL_SECONDS,
    requiresExplicitConfirmation: true,
    highValueApprovalRequired: requiresHighValueConfirmation(cart.pricing.total),
    restaurant: cart.restaurant,
    deliveryAddress: address
      ? {
          id: address.id,
          label: address.label,
          fullAddress: address.fullAddress,
          city: address.city,
          postalCode: address.postalCode,
        }
      : null,
    items: cart.items.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      vegType: i.vegType,
      jainFriendly: i.jainFriendly,
      allergens: i.allergens,
    })),
    pricing: cart.pricing,
    eta: cart.eta,
    warnings: cart.warnings,
  };
}

export async function placeOrder(
  userId: string,
  params: {
    confirmationId: string;
    notes?: string;
    idempotencyKey?: string;
    acknowledgeHighValue?: boolean;
  }
) {
  const confirmationId = params.confirmationId?.trim();
  if (!confirmationId) {
    throw new ApiError(
      400,
      "A valid confirmation_id from preview_order is required before placing an order."
    );
  }

  // Idempotency shortcut if caller retries with the same idempotencyKey.
  if (params.idempotencyKey) {
    const existingByKey = await prisma.order.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: {
        items: true,
        restaurant: true,
        address: true,
        statusEvents: { orderBy: { createdAt: "asc" } },
      },
    });
    if (existingByKey) {
      if (existingByKey.userId !== userId) {
        throw new ApiError(403, "Forbidden idempotency key.");
      }
      return existingByKey;
    }
  }

  const order = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });

    if (!confirmation) {
      throw new ApiError(
        400,
        "Invalid confirmation ID. Please run order preview first."
      );
    }

    if (confirmation.userId !== userId) {
      throw new ApiError(
        403,
        "This confirmation ID does not belong to the authenticated user."
      );
    }

    if (confirmation.status === "CONSUMED") {
      throw new ApiError(
        409,
        "This confirmation ID has already been used. Please generate a new order preview."
      );
    }

    if (confirmation.status === "EXPIRED" || confirmation.expiresAt.getTime() <= Date.now()) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "EXPIRED" },
      });
      throw new ApiError(
        400,
        "This confirmation ID has expired. Please preview your order again."
      );
    }

    // Load fresh cart & user profile inside transaction
    const [user, cart] = await Promise.all([
      tx.user.findUnique({
        where: { id: userId },
        select: { diet: true, allergens: true },
      }),
      tx.cart.findUnique({
        where: { id: confirmation.cartId },
        include: {
          items: {
            include: { dish: { include: { restaurant: true } } },
          },
        },
      }),
    ]);

    if (!user) throw new ApiError(404, "User account not found.");
    if (!cart || !cart.isActive || cart.userId !== userId || cart.items.length === 0) {
      throw new ApiError(400, "Your cart is empty or no longer active.");
    }

    const restaurant = cart.items[0].dish.restaurant;
    if (!restaurant.isOpen) {
      throw new ApiError(
        400,
        `Restaurant "${restaurant.name}" is now closed. Order cannot be placed.`
      );
    }

    const restaurantIds = new Set(cart.items.map((i) => i.dish.restaurantId));
    if (restaurantIds.size > 1) {
      throw new ApiError(400, "Cart contains items from multiple restaurants.");
    }

    // Revalidate dietary & allergen constraints against live user profile & dish data.
    for (const ci of cart.items) {
      const safety = checkDishSafety(ci.dish, {
        diet: user.diet,
        allergens: user.allergens,
      });
      if (!safety.allowed) {
        throw new ApiError(
          400,
          `Order blocked at checkout: ${safety.reasons.join(" ")}`
        );
      }
    }

    // Recompute snapshot hash & confirm cart matches preview exactly.
    const sorted = [...cart.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => `${i.dishId}:${i.quantity}:${i.dish.price}`);

    const { createHash } = await import("node:crypto");
    const liveHash = createHash("sha256")
      .update(
        JSON.stringify({
          restaurantId: restaurant.id,
          addressId: confirmation.addressId ?? null,
          items: sorted,
        })
      )
      .digest("hex");

    if (liveHash !== confirmation.snapshotHash) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "EXPIRED" },
      });
      throw new ApiError(
        409,
        "Your cart or item prices changed after the preview. Please preview your order again."
      );
    }

    // Atomically consume confirmation (prevents race conditions / double placement).
    const consumed = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        userId,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      data: {
        status: "CONSUMED",
        consumedAt: new Date(),
      },
    });

    if (consumed.count !== 1) {
      throw new ApiError(
        409,
        "Confirmation ID could not be consumed (already used or expired)."
      );
    }

    const createdOrder = await tx.order.create({
      data: {
        userId,
        restaurantId: restaurant.id,
        addressId: confirmation.addressId,
        status: "PLACED",
        subtotal: confirmation.subtotal,
        deliveryFee: confirmation.deliveryFee,
        tax: confirmation.tax,
        total: confirmation.total,
        estimatedMinutes: confirmation.estimatedMinutes,
        etaStatus: confirmation.etaStatus,
        notes: params.notes?.trim() || null,
        paymentStatus: "PENDING",
        confirmationId: confirmation.id,
        idempotencyKey: params.idempotencyKey ?? null,
        isSimulated: true,
        items: {
          create: cart.items.map((ci) => ({
            dishId: ci.dishId,
            dishName: ci.dish.name,
            quantity: ci.quantity,
            unitPrice: ci.dish.price,
            lineTotal: ci.dish.price * ci.quantity,
          })),
        },
        statusEvents: {
          create: {
            status: "PLACED",
            message: "Order placed successfully. [Simulated restaurant workflow]",
          },
        },
      },
      include: {
        items: true,
        restaurant: {
          select: { id: true, name: true, city: true, cuisine: true, rating: true },
        },
        address: {
          select: {
            id: true,
            label: true,
            fullAddress: true,
            city: true,
            postalCode: true,
          },
        },
        statusEvents: { orderBy: { createdAt: "asc" } },
      },
    });

    // Clear active cart items
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

    return createdOrder;
  });

  await recordAudit({
    userId,
    action: "ORDER_PLACED",
    entityType: "Order",
    entityId: order.id,
    metadata: {
      restaurantId: order.restaurantId,
      total: order.total,
      confirmationId,
    },
  });

  orderEmitter(userId, "order:created", {
    orderId: order.id,
    status: order.status,
    total: order.total,
    restaurantName: order.restaurant.name,
    isSimulated: true,
    timestamp: new Date().toISOString(),
  });

  return order;
}

export async function listOrders(userId: string, page = 1, limit = 20) {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip = (safePage - 1) * safeLimit;

  const [total, orders] = await Promise.all([
    prisma.order.count({ where: { userId } }),
    prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      take: safeLimit,
      include: {
        restaurant: {
          select: { id: true, name: true, city: true, cuisine: true, rating: true },
        },
        items: true,
        address: {
          select: { id: true, label: true, fullAddress: true, city: true, postalCode: true },
        },
        statusEvents: { orderBy: { createdAt: "asc" } },
      },
    }),
  ]);

  return {
    items: orders,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function getOrderById(userId: string, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          rating: true,
          openHours: true,
          lat: true,
          lng: true,
        },
      },
      items: true,
      address: {
        select: {
          id: true,
          label: true,
          fullAddress: true,
          city: true,
          postalCode: true,
          latitude: true,
          longitude: true,
        },
      },
      statusEvents: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!order) {
    throw new ApiError(404, `Order "${orderId}" not found.`);
  }

  if (order.userId !== userId) {
    throw new ApiError(403, "You do not have permission to access this order.");
  }

  return order;
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason?: string
) {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new ApiError(404, `Order "${orderId}" not found.`);
    }
    if (order.userId !== userId) {
      throw new ApiError(403, "You do not have permission to cancel this order.");
    }
    if (!VALID_ORDER_TRANSITIONS[order.status].includes("CANCELLED")) {
      throw new ApiError(
        409,
        `Order cannot be cancelled while in status "${order.status}". Only PLACED orders can be cancelled.`
      );
    }

    return tx.order.update({
      where: { id: orderId },
      data: {
        status: "CANCELLED",
        cancelReason: reason?.trim() || "Cancelled by customer",
        statusEvents: {
          create: {
            status: "CANCELLED",
            message: reason?.trim()
              ? `Order cancelled by customer: ${reason.trim()}`
              : "Order cancelled by customer.",
          },
        },
      },
      include: {
        restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
        items: true,
        statusEvents: { orderBy: { createdAt: "asc" } },
      },
    });
  });

  await recordAudit({
    userId,
    action: "ORDER_CANCELLED",
    entityType: "Order",
    entityId: updated.id,
    metadata: { reason: updated.cancelReason },
  });

  orderEmitter(userId, "order:status_updated", {
    orderId: updated.id,
    status: updated.status,
    message: updated.cancelReason,
    isSimulated: true,
    timestamp: new Date().toISOString(),
  });

  return updated;
}

export async function advanceOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  message?: string
) {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return null;

    if (!VALID_ORDER_TRANSITIONS[order.status].includes(nextStatus)) {
      throw new ApiError(
        409,
        `Invalid order transition from ${order.status} to ${nextStatus}.`
      );
    }

    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: nextStatus },
    });
    if (res.count !== 1) return null;

    await tx.orderStatusEvent.create({
      data: {
        orderId,
        status: nextStatus,
        message:
          message ??
          `Order moved to ${nextStatus.replaceAll("_", " ")} [Simulated progress]`,
      },
    });

    return tx.order.findUnique({
      where: { id: orderId },
      include: { statusEvents: { orderBy: { createdAt: "asc" } } },
    });
  });

  if (updated) {
    orderEmitter(updated.userId, "order:status_updated", {
      orderId: updated.id,
      status: updated.status,
      message:
        message ??
        `Order moved to ${updated.status.replaceAll("_", " ")} [Simulated progress]`,
      isSimulated: true,
      timestamp: new Date().toISOString(),
    });
  }

  return updated;
}
