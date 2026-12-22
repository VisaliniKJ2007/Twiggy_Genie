import type { DietType, Prisma, VegType } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/error.js";
import {
  allowedVegTypesForDiet,
  checkDishSafety,
  detectPromptInjection,
  normalizeAllergenList,
  parseDietInput,
  type UserSafetyProfile,
} from "./guardrails.service.js";
import { estimateDeliveryEta } from "./eta.service.js";
import { getUserDefaultDeliveryAddress } from "./profile.service.js";

export interface RestaurantSearchParams {
  query?: string;
  city?: string;
  cuisine?: string;
  minRating?: number;
  maxPriceBand?: number;
  priceBand?: number;
  diet?: string;
  vegOnly?: boolean;
  jainFriendly?: boolean;
  maxBudget?: number;
  maxEta?: number;
  maxSpiceLevel?: number;
  minSpiceLevel?: number;
  isOpen?: boolean;
  excludeAllergens?: string[];
  lat?: number;
  lng?: number;
  addressId?: string;
  userId?: string;
  includeMatchingDishes?: boolean;
  sort?: "rating_desc" | "price_asc" | "eta_asc" | "name_asc";
  page?: number;
  limit?: number;
}

async function resolveUserContext(userId?: string, addressId?: string) {
  if (!userId) return { profile: null as UserSafetyProfile | null, address: null };
  const [user, address] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { diet: true, allergens: true, budget: true },
    }),
    getUserDefaultDeliveryAddress(userId, addressId).catch(() => null),
  ]);
  return {
    profile: user ? { diet: user.diet, allergens: user.allergens } : null,
    address,
  };
}

function buildDishFilterWhere(params: {
  diet?: DietType;
  vegOnly?: boolean;
  jainFriendly?: boolean;
  maxBudget?: number;
  maxSpiceLevel?: number;
  minSpiceLevel?: number;
  excludeAllergens?: string[];
  dishQuery?: string;
}): Prisma.DishWhereInput {
  const where: Prisma.DishWhereInput = {};
  const effectiveVegTypes: VegType[] | undefined = params.vegOnly
    ? ["VEG"]
    : params.diet
      ? allowedVegTypesForDiet(params.diet)
      : undefined;

  if (effectiveVegTypes) {
    where.vegType = { in: effectiveVegTypes };
  }
  if (params.jainFriendly || params.diet === "JAIN") {
    where.jainFriendly = true;
    where.vegType = "VEG";
  }
  if (params.maxBudget !== undefined) {
    where.price = { lte: params.maxBudget };
  }
  if (params.maxSpiceLevel !== undefined || params.minSpiceLevel !== undefined) {
    where.spiceLevel = {
      ...(params.minSpiceLevel !== undefined ? { gte: params.minSpiceLevel } : {}),
      ...(params.maxSpiceLevel !== undefined ? { lte: params.maxSpiceLevel } : {}),
    };
  }
  if (params.excludeAllergens && params.excludeAllergens.length > 0) {
    // Expand aliases for dataset-exact strings too
    const normalized = normalizeAllergenList(params.excludeAllergens);
    where.NOT = {
      allergens: {
        hasSome: normalized,
      },
    };
  }
  if (params.dishQuery) {
    where.name = { contains: params.dishQuery, mode: "insensitive" };
  }
  return where;
}

export async function getRestaurantMeta() {
  const [cities, cuisines, priceStats, totalOpen, totalClosed] = await Promise.all([
    prisma.restaurant.findMany({
      distinct: ["city"],
      select: { city: true },
      orderBy: { city: "asc" },
    }),
    prisma.restaurant.findMany({
      distinct: ["cuisine"],
      select: { cuisine: true },
      orderBy: { cuisine: "asc" },
    }),
    prisma.dish.aggregate({
      _min: { price: true },
      _max: { price: true },
      _avg: { price: true },
    }),
    prisma.restaurant.count({ where: { isOpen: true } }),
    prisma.restaurant.count({ where: { isOpen: false } }),
  ]);

  return {
    cities: cities.map((c) => c.city),
    cuisines: cuisines.map((c) => c.cuisine),
    totalOpen,
    totalClosed,
    priceRange: {
      min: priceStats._min.price ?? 0,
      max: priceStats._max.price ?? 0,
      avg: Math.round(priceStats._avg.price ?? 0),
    },
  };
}

export async function searchRestaurants(params: RestaurantSearchParams) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 12));
  const skip = (page - 1) * limit;

  const { profile, address } = await resolveUserContext(params.userId, params.addressId);

  const requestedDiet = parseDietInput(params.diet);
  const effectiveDiet = requestedDiet ?? profile?.diet;
  const effectiveAllergens = normalizeAllergenList([
    ...(params.excludeAllergens ?? []),
    ...(profile?.allergens ?? []),
  ]);

  const deliveryCoords =
    params.lat !== undefined && params.lng !== undefined
      ? { lat: params.lat, lng: params.lng }
      : address && address.latitude !== null && address.longitude !== null
        ? { lat: address.latitude, lng: address.longitude }
        : null;

  const dishWhere = buildDishFilterWhere({
    diet: effectiveDiet,
    vegOnly: params.vegOnly,
    jainFriendly: params.jainFriendly,
    maxBudget: params.maxBudget,
    maxSpiceLevel: params.maxSpiceLevel,
    minSpiceLevel: params.minSpiceLevel,
    excludeAllergens: effectiveAllergens,
  });

  const hasDishFilter = Object.keys(dishWhere).length > 0;
  const trimmedQuery = params.query?.trim();

  const where: Prisma.RestaurantWhereInput = {
    ...(params.city
      ? { city: { equals: params.city.trim(), mode: "insensitive" } }
      : {}),
    ...(params.cuisine
      ? { cuisine: { contains: params.cuisine.trim(), mode: "insensitive" } }
      : {}),
    ...(params.minRating !== undefined ? { rating: { gte: params.minRating } } : {}),
    ...(params.priceBand !== undefined ? { priceBand: params.priceBand } : {}),
    ...(params.maxPriceBand !== undefined
      ? { priceBand: { lte: params.maxPriceBand } }
      : {}),
    ...(params.isOpen !== undefined ? { isOpen: params.isOpen } : {}),
    ...(trimmedQuery
      ? {
          OR: [
            { name: { contains: trimmedQuery, mode: "insensitive" } },
            { cuisine: { contains: trimmedQuery, mode: "insensitive" } },
            { description: { contains: trimmedQuery, mode: "insensitive" } },
            {
              dishes: {
                some: {
                  ...dishWhere,
                  name: { contains: trimmedQuery, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
    ...(hasDishFilter ? { dishes: { some: dishWhere } } : {}),
  };

  const orderBy: Prisma.RestaurantOrderByWithRelationInput[] =
    params.sort === "price_asc"
      ? [{ priceBand: "asc" }, { rating: "desc" }]
      : params.sort === "name_asc"
        ? [{ name: "asc" }]
        : [{ isOpen: "desc" }, { rating: "desc" }, { id: "asc" }];

  // When maxEta or eta_asc is requested with coordinates, fetch matching candidates to apply ETA filter accurately.
  const applyEtaFilter =
    deliveryCoords !== null && (params.maxEta !== undefined || params.sort === "eta_asc");

  const [totalCount, rows] = await Promise.all([
    prisma.restaurant.count({ where }),
    prisma.restaurant.findMany({
      where,
      orderBy,
      skip: applyEtaFilter ? 0 : skip,
      take: applyEtaFilter ? 120 : limit,
      include: {
        dishes: {
          where: trimmedQuery
            ? {
                ...dishWhere,
                OR: undefined,
              }
            : dishWhere,
          orderBy: [{ rating: "desc" }, { price: "asc" }],
          take: params.includeMatchingDishes === false ? 1 : 4,
        },
        _count: {
          select: { dishes: true },
        },
      },
    }),
  ]);

  let formatted = rows.map((r) => {
    const avgPrep =
      r.dishes.length > 0
        ? Math.round(
            r.dishes.reduce((sum, d) => sum + d.prepMinutes, 0) / r.dishes.length
          )
        : 20;

    const eta = estimateDeliveryEta({
      prepMinutes: avgPrep,
      restaurantCoords: { lat: r.lat, lng: r.lng },
      deliveryCoords,
    });

    const minDishPrice =
      r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.price)) : null;

    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      untrustedDataWarning: detectPromptInjection(r.description),
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      dishCount: r._count.dishes,
      estimatedPrepMinutes: avgPrep,
      minMatchingDishPrice: minDishPrice,
      eta,
      matchingDishes:
        params.includeMatchingDishes === false
          ? undefined
          : r.dishes.map((d) => {
              const safety = profile ? checkDishSafety(d, profile) : null;
              return {
                id: d.id,
                name: d.name,
                vegType: d.vegType,
                jainFriendly: d.jainFriendly,
                spiceLevel: d.spiceLevel,
                allergens: d.allergens,
                price: d.price,
                prepMinutes: d.prepMinutes,
                rating: d.rating,
                safety,
              };
            }),
    };
  });

  if (applyEtaFilter) {
    if (params.maxEta !== undefined) {
      formatted = formatted.filter(
        (r) => r.eta.etaMinutes !== null && r.eta.etaMinutes <= params.maxEta!
      );
    }
    if (params.sort === "eta_asc") {
      formatted.sort(
        (a, b) =>
          (a.eta.etaMinutes ?? Number.MAX_SAFE_INTEGER) -
          (b.eta.etaMinutes ?? Number.MAX_SAFE_INTEGER)
      );
    }
    const filteredTotal = formatted.length;
    const paged = formatted.slice(skip, skip + limit);
    return {
      items: paged,
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
      },
      appliedFilters: {
        city: params.city ?? null,
        cuisine: params.cuisine ?? null,
        diet: effectiveDiet ?? null,
        excludedAllergens: effectiveAllergens,
        maxBudget: params.maxBudget ?? null,
        maxEta: params.maxEta ?? null,
        isOpen: params.isOpen ?? null,
      },
    };
  }

  return {
    items: formatted,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    },
    appliedFilters: {
      city: params.city ?? null,
      cuisine: params.cuisine ?? null,
      diet: effectiveDiet ?? null,
      excludedAllergens: effectiveAllergens,
      maxBudget: params.maxBudget ?? null,
      maxEta: params.maxEta ?? null,
      isOpen: params.isOpen ?? null,
    },
  };
}

export async function getRestaurantById(
  restaurantId: string,
  options?: { userId?: string; addressId?: string; lat?: number; lng?: number }
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      _count: { select: { dishes: true } },
    },
  });

  if (!restaurant) {
    throw new ApiError(404, `Restaurant "${restaurantId}" not found`);
  }

  const [{ address }, prepAgg] = await Promise.all([
    resolveUserContext(options?.userId, options?.addressId),
    prisma.dish.aggregate({
      where: { restaurantId },
      _avg: { prepMinutes: true },
      _min: { price: true },
      _max: { price: true },
    }),
  ]);

  const deliveryCoords =
    options?.lat !== undefined && options?.lng !== undefined
      ? { lat: options.lat, lng: options.lng }
      : address && address.latitude !== null && address.longitude !== null
        ? { lat: address.latitude, lng: address.longitude }
        : null;

  const avgPrep = Math.round(prepAgg._avg.prepMinutes ?? 20);
  const eta = estimateDeliveryEta({
    prepMinutes: avgPrep,
    restaurantCoords: { lat: restaurant.lat, lng: restaurant.lng },
    deliveryCoords,
  });

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    untrustedDataWarning: detectPromptInjection(restaurant.description),
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
    dishCount: restaurant._count.dishes,
    priceRange: {
      min: prepAgg._min.price ?? 0,
      max: prepAgg._max.price ?? 0,
    },
    estimatedPrepMinutes: avgPrep,
    eta,
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  params: {
    query?: string;
    diet?: string;
    vegOnly?: boolean;
    jainFriendly?: boolean;
    maxPrice?: number;
    maxSpiceLevel?: number;
    minSpiceLevel?: number;
    excludeAllergens?: string[];
    onlySafeForUser?: boolean;
    userId?: string;
    addressId?: string;
    page?: number;
    limit?: number;
  } = {}
) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const skip = (page - 1) * limit;

  const restaurant = await getRestaurantById(restaurantId, {
    userId: params.userId,
    addressId: params.addressId,
  });

  const { profile } = await resolveUserContext(params.userId, params.addressId);
  const requestedDiet = parseDietInput(params.diet);
  const effectiveDiet = params.onlySafeForUser ? profile?.diet : requestedDiet;
  const effectiveAllergens = normalizeAllergenList([
    ...(params.excludeAllergens ?? []),
    ...(params.onlySafeForUser && profile ? profile.allergens : []),
  ]);

  const dishWhere = buildDishFilterWhere({
    diet: effectiveDiet,
    vegOnly: params.vegOnly,
    jainFriendly: params.jainFriendly,
    maxBudget: params.maxPrice,
    maxSpiceLevel: params.maxSpiceLevel,
    minSpiceLevel: params.minSpiceLevel,
    excludeAllergens: effectiveAllergens,
    dishQuery: params.query?.trim(),
  });
  dishWhere.restaurantId = restaurantId;

  const [total, dishes] = await Promise.all([
    prisma.dish.count({ where: dishWhere }),
    prisma.dish.findMany({
      where: dishWhere,
      orderBy: [{ rating: "desc" }, { price: "asc" }, { id: "asc" }],
      skip,
      take: limit,
    }),
  ]);

  return {
    restaurant,
    dishes: dishes.map((dish) => ({
      id: dish.id,
      restaurantId: dish.restaurantId,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prepMinutes: dish.prepMinutes,
      rating: dish.rating,
      safety: profile ? checkDishSafety(dish, profile) : null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
