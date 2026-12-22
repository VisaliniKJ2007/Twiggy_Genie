import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import {
  getPublicPaymentConfig,
  createPaymentOrder,
  verifyPayment,
  processRazorpayWebhook,
  refundOrderPayment,
} from "../services/payment.service.js";

const router = Router();

const createOrderSchema = z.object({
  orderId: z.string().trim().min(1).max(120),
});

const verifySchema = z.object({
  orderId: z.string().trim().min(1).max(120),
  razorpayOrderId: z.string().trim().min(1).max(120),
  razorpayPaymentId: z.string().trim().min(1).max(120),
  razorpaySignature: z.string().trim().max(256).default(""),
  devTestOutcome: z.enum(["PAID", "FAILED"]).optional(),
});

const refundSchema = z.object({
  orderId: z.string().trim().min(1).max(120),
  reason: z.string().trim().max(300).optional(),
});

// GET /api/payments/config (public metadata — never returns secret keys)
router.get("/config", (_req, res) => {
  res.json({
    success: true,
    payment: getPublicPaymentConfig(),
  });
});

// POST /api/payments/webhook (HMAC-verified, idempotent)
router.post("/webhook", async (req, res) => {
  const rawBody =
    typeof req.body === "string"
      ? req.body
      : (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});

  const signature =
    typeof req.headers["x-razorpay-signature"] === "string"
      ? req.headers["x-razorpay-signature"]
      : undefined;

  const eventId =
    typeof req.headers["x-razorpay-event-id"] === "string"
      ? req.headers["x-razorpay-event-id"]
      : undefined;

  const result = await processRazorpayWebhook({
    rawBody,
    signature,
    eventId,
  });

  res.status(200).json({ success: true, ...result });
});

router.use(authenticate);

// POST /api/payments/create-order
router.post("/create-order", async (req, res) => {
  const input = createOrderSchema.parse(req.body);
  const paymentOrder = await createPaymentOrder(req.user!.userId, input.orderId);
  res.status(201).json({ success: true, paymentOrder });
});

// POST /api/payments/verify
router.post("/verify", async (req, res) => {
  const input = verifySchema.parse(req.body);
  const result = await verifyPayment(req.user!.userId, input);
  res.json({ success: true, ...result });
});

// POST /api/payments/refund
router.post("/refund", async (req, res) => {
  const input = refundSchema.parse(req.body);
  const result = await refundOrderPayment(
    req.user!.userId,
    input.orderId,
    input.reason
  );
  res.json({ success: true, ...result });
});

export default router;
