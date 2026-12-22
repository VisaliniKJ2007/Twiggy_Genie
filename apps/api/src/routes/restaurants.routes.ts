import { Router } from "express";
import { z } from "zod";
import { optionalAuthenticate } from "../middleware/auth.js";
import {
  getRestaurantMeta,
  searchRestaurants,
  getRestaurantById,
  getRestaurantMenu,
} from "../services/restaurant.service.js";

const router = Router();

const booleanQuery = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (typeof v === "boolean") return v;
    const lower = v.toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
    return undefined;
  });

const searchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  cuisine: z.string().trim().max(80).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  priceBand: z.coerce.number().int().min(1).max(4).optional(),
  maxPriceBand: z.coerce.number().int().min(1).max(4).optional(),
  diet: z.string().trim().max(20).optional(),
  vegOnly: booleanQuery,
  jainFriendly: booleanQuery,
  maxBudget: z.coerce.number().int().positive().max(100000).optional(),
  maxEta: z.coerce.number().int().positive().max(240).optional(),
  maxSpiceLevel: z.coerce.number().int().min(1).max(5).optional(),
  minSpiceLevel: z.coerce.number().int().min(1).max(5).optional(),
  isOpen: booleanQuery,
  allergens: z.string().trim().max(300).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  addressId: z.string().trim().max(80).optional(),
  sort: z.enum(["rating_desc", "price_asc", "eta_asc", "name_asc"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const menuQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  query: z.string().trim().max(120).optional(),
  diet: z.string().trim().max(20).optional(),
  vegOnly: booleanQuery,
  jainFriendly: booleanQuery,
  maxPrice: z.coerce.number().int().positive().max(100000).optional(),
  maxSpiceLevel: z.coerce.number().int().min(1).max(5).optional(),
  minSpiceLevel: z.coerce.number().int().min(1).max(5).optional(),
  excludeAllergens: z.string().trim().max(300).optional(),
  onlySafe: booleanQuery,
  addressId: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

// GET /api/restaurants/meta
router.get("/meta", async (_req, res) => {
  const meta = await getRestaurantMeta();
  res.json({ success: true, ...meta });
});

async function handleSearch(req: import("express").Request, res: import("express").Response) {
  const parsed = searchQuerySchema.parse(req.query);
  const excludeAllergens = parsed.allergens
    ? parsed.allergens.split(",").map((a) => a.trim()).filter(Boolean)
    : undefined;

  const result = await searchRestaurants({
    query: parsed.q ?? parsed.query,
    city: parsed.city,
    cuisine: parsed.cuisine,
    minRating: parsed.minRating,
    priceBand: parsed.priceBand,
    maxPriceBand: parsed.maxPriceBand,
    diet: parsed.diet,
    vegOnly: parsed.vegOnly,
    jainFriendly: parsed.jainFriendly,
    maxBudget: parsed.maxBudget,
    maxEta: parsed.maxEta,
    maxSpiceLevel: parsed.maxSpiceLevel,
    minSpiceLevel: parsed.minSpiceLevel,
    isOpen: parsed.isOpen,
    excludeAllergens,
    lat: parsed.lat,
    lng: parsed.lng,
    addressId: parsed.addressId,
    userId: req.user?.userId,
    sort: parsed.sort,
    page: parsed.page,
    limit: parsed.limit,
  });

  res.json({ success: true, ...result });
}

// GET /api/restaurants/search
router.get("/search", optionalAuthenticate, handleSearch);

// GET /api/restaurants
router.get("/", optionalAuthenticate, handleSearch);

// GET /api/restaurants/:id
router.get("/:id", optionalAuthenticate, async (req, res) => {
  const restaurant = await getRestaurantById(String(req.params.id), {
    userId: req.user?.userId,
    addressId: typeof req.query.addressId === "string" ? req.query.addressId : undefined,
    lat: req.query.lat !== undefined ? Number(req.query.lat) : undefined,
    lng: req.query.lng !== undefined ? Number(req.query.lng) : undefined,
  });
  res.json({ success: true, restaurant });
});

// GET /api/restaurants/:id/menu
router.get("/:id/menu", optionalAuthenticate, async (req, res) => {
  const parsed = menuQuerySchema.parse(req.query);
  const excludeAllergens = parsed.excludeAllergens
    ? parsed.excludeAllergens.split(",").map((a) => a.trim()).filter(Boolean)
    : undefined;

  const menu = await getRestaurantMenu(String(req.params.id), {
    query: parsed.q ?? parsed.query,
    diet: parsed.diet,
    vegOnly: parsed.vegOnly,
    jainFriendly: parsed.jainFriendly,
    maxPrice: parsed.maxPrice,
    maxSpiceLevel: parsed.maxSpiceLevel,
    minSpiceLevel: parsed.minSpiceLevel,
    excludeAllergens,
    onlySafeForUser: parsed.onlySafe,
    userId: req.user?.userId,
    addressId: parsed.addressId,
    page: parsed.page,
    limit: parsed.limit,
  });

  res.json({ success: true, ...menu });
});

export default router;
