import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import {
  getUserProfile,
  updateUserProfile,
  listAddresses,
  createAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} from "../services/profile.service.js";

const router = Router();

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    diet: z.enum(["VEG", "EGGETARIAN", "NONVEG", "JAIN"]).optional(),
    allergens: z
      .array(z.string().trim().min(1).max(60))
      .max(30)
      .optional(),
    budget: z.number().int().min(1).max(100000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const addressBaseSchema = z.object({
  label: z.string().trim().min(1).max(60).default("Home"),
  fullAddress: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9\s-]{4,12}$/, "Invalid postal code format")
    .nullable()
    .optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const addressUpdateSchema = addressBaseSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one address field to update.",
  });

router.use(authenticate);

// GET /api/profile/me
router.get("/me", async (req, res) => {
  const user = await getUserProfile(req.user!.userId);
  res.json({ success: true, user });
});

// PATCH /api/profile/me
router.patch("/me", async (req, res) => {
  const input = updateProfileSchema.parse(req.body);
  const user = await updateUserProfile(req.user!.userId, input);
  res.json({
    success: true,
    message: "Profile updated successfully.",
    user,
  });
});

// Address management under /api/profile/addresses
router.get("/addresses", async (req, res) => {
  const addresses = await listAddresses(req.user!.userId);
  res.json({ success: true, addresses });
});

router.post("/addresses", async (req, res) => {
  const input = addressBaseSchema.parse(req.body);
  const address = await createAddress(req.user!.userId, input);
  res.status(201).json({
    success: true,
    message: "Address added successfully.",
    address,
  });
});

router.patch("/addresses/:id", async (req, res) => {
  const input = addressUpdateSchema.parse(req.body);
  const address = await updateAddress(req.user!.userId, String(req.params.id), input);
  res.json({
    success: true,
    message: "Address updated successfully.",
    address,
  });
});

router.patch("/addresses/:id/default", async (req, res) => {
  const address = await setDefaultAddress(req.user!.userId, String(req.params.id));
  res.json({
    success: true,
    message: "Default address updated.",
    address,
  });
});

router.delete("/addresses/:id", async (req, res) => {
  await deleteAddress(req.user!.userId, String(req.params.id));
  res.json({
    success: true,
    message: "Address deleted successfully.",
  });
});

export default router;
