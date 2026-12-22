import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import {
  viewCart,
  addItemToCart,
  updateCartItemQuantity,
  removeCartItem,
  clearCart,
} from "../services/cart.service.js";

const router = Router();

const addItemSchema = z.object({
  dishId: z.string().trim().min(1).max(40).optional(),
  dish_id: z.string().trim().min(1).max(40).optional(),
  quantity: z.number().int().min(1).max(50).default(1),
}).refine((d) => Boolean(d.dishId || d.dish_id), {
  message: "dishId is required",
});

const updateQuantitySchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

router.use(authenticate);

// GET /api/cart
router.get("/", async (req, res) => {
  const addressId =
    typeof req.query.addressId === "string" ? req.query.addressId : undefined;
  const cart = await viewCart(req.user!.userId, { addressId });
  res.json({ success: true, cart });
});

// POST /api/cart/items
router.post("/items", async (req, res) => {
  const input = addItemSchema.parse(req.body);
  const dishId = (input.dishId ?? input.dish_id)!;
  const cart = await addItemToCart(req.user!.userId, dishId, input.quantity);
  res.status(201).json({
    success: true,
    message: "Item added to cart.",
    cart,
  });
});

// PATCH /api/cart/items/:id
router.patch("/items/:id", async (req, res) => {
  const input = updateQuantitySchema.parse(req.body);
  const cart = await updateCartItemQuantity(
    req.user!.userId,
    String(req.params.id),
    input.quantity
  );
  res.json({
    success: true,
    message: input.quantity === 0 ? "Item removed from cart." : "Cart updated.",
    cart,
  });
});

// DELETE /api/cart/items/:id
router.delete("/items/:id", async (req, res) => {
  const cart = await removeCartItem(req.user!.userId, String(req.params.id));
  res.json({
    success: true,
    message: "Item removed from cart.",
    cart,
  });
});

// DELETE /api/cart
router.delete("/", async (req, res) => {
  const cart = await clearCart(req.user!.userId);
  res.json({
    success: true,
    message: "Cart cleared.",
    cart,
  });
});

export default router;
