import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import {
  previewOrder,
  placeOrder,
  listOrders,
  getOrderById,
  cancelOrder,
} from "../services/order.service.js";

const router = Router();

const previewSchema = z.object({
  addressId: z.string().trim().min(1).max(80).optional(),
  address_id: z.string().trim().min(1).max(80).optional(),
});

const placeOrderSchema = z
  .object({
    confirmationId: z.string().trim().min(1).max(120).optional(),
    confirmation_id: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(300).optional(),
    idempotencyKey: z.string().trim().min(1).max(120).optional(),
    acknowledgeHighValue: z.boolean().optional(),
  })
  .refine((d) => Boolean(d.confirmationId || d.confirmation_id), {
    message: "confirmationId from POST /api/orders/preview is required.",
  });

const cancelSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

router.use(authenticate);

// POST /api/orders/preview
router.post("/preview", async (req, res) => {
  const input = previewSchema.parse(req.body ?? {});
  const preview = await previewOrder(req.user!.userId, {
    addressId: input.addressId ?? input.address_id,
  });
  res.status(201).json({
    success: true,
    preview,
  });
});

// POST /api/orders
router.post("/", async (req, res) => {
  const input = placeOrderSchema.parse(req.body ?? {});
  const confirmationId = (input.confirmationId ?? input.confirmation_id)!;
  const order = await placeOrder(req.user!.userId, {
    confirmationId,
    notes: input.notes,
    idempotencyKey:
      input.idempotencyKey ??
      (typeof req.headers["x-idempotency-key"] === "string"
        ? req.headers["x-idempotency-key"]
        : undefined),
    acknowledgeHighValue: input.acknowledgeHighValue,
  });
  res.status(201).json({
    success: true,
    message: "Order placed successfully.",
    order,
  });
});

// GET /api/orders
router.get("/", async (req, res) => {
  const page = req.query.page ? Number(req.query.page) : 1;
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const result = await listOrders(req.user!.userId, page, limit);
  res.json({ success: true, ...result });
});

// GET /api/orders/:id
router.get("/:id", async (req, res) => {
  const order = await getOrderById(req.user!.userId, String(req.params.id));
  res.json({ success: true, order });
});

// POST /api/orders/:id/cancel
router.post("/:id/cancel", async (req, res) => {
  const input = cancelSchema.parse(req.body ?? {});
  const order = await cancelOrder(
    req.user!.userId,
    String(req.params.id),
    input.reason
  );
  res.json({
    success: true,
    message: "Order cancelled successfully.",
    order,
  });
});

export default router;
