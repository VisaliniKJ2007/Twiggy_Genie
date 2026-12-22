import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { env, getPaymentConfigStatus } from "../config/env.js";
import { ApiError } from "../middleware/error.js";
import { recordAudit } from "./audit.service.js";

function verifyHmacSha256Hex(payload: string, secret: string, signatureHex: string): boolean {
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(signatureHex.trim(), "utf8");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return timingSafeEqual(expectedBuf, receivedBuf);
}

function razorpayAuthHeader(): string {
  const keyId = env.RAZORPAY_KEY_ID?.trim() ?? "";
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  return "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
}

export function getPublicPaymentConfig() {
  const status = getPaymentConfigStatus();
  return {
    mode: status.mode,
    razorpayConfigured: status.razorpayConfigured,
    webhookConfigured: status.webhookConfigured,
    keyId: status.keyId,
    currency: "INR",
    disclaimer:
      status.mode === "dev_test"
        ? "Razorpay credentials are not configured. Clearly labeled development test mode is active — no real money is charged."
        : status.mode === "unavailable"
          ? "Payment gateway is currently unavailable (missing Razorpay credentials)."
          : "Razorpay server-side verified payment integration active.",
  };
}

export async function createPaymentOrder(userId: string, orderId: string) {
  const config = getPaymentConfigStatus();
  if (config.mode === "unavailable") {
    throw new ApiError(
      503,
      "Payment gateway is not configured. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
    );
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new ApiError(404, `Order "${orderId}" not found.`);
  if (order.userId !== userId) {
    throw new ApiError(403, "You do not have permission to pay for this order.");
  }
  if (order.status === "CANCELLED") {
    throw new ApiError(400, "Cannot initiate payment for a cancelled order.");
  }
  if (order.paymentStatus === "PAID") {
    return {
      alreadyPaid: true,
      mode: config.mode,
      orderId: order.id,
      paymentOrderId: order.paymentOrderId,
      amountPaise: order.total * 100,
      currency: "INR",
    };
  }

  const amountPaise = order.total * 100;

  if (config.mode === "dev_test") {
    const devOrderId = `dev_order_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
    await prisma.order.update({
      where: { id: order.id },
      data: {
        paymentOrderId: devOrderId,
        paymentProvider: "dev_test",
      },
    });
    await recordAudit({
      userId,
      action: "PAYMENT_ORDER_CREATED_DEV_TEST",
      entityType: "Order",
      entityId: order.id,
      metadata: { paymentOrderId: devOrderId, amountPaise },
    });
    return {
      mode: "dev_test",
      isRealPayment: false,
      keyId: null,
      orderId: order.id,
      paymentOrderId: devOrderId,
      amountPaise,
      amountRupees: order.total,
      currency: "INR",
      message:
        "Development test payment order created (no real payment processor called).",
    };
  }

  // Official Razorpay Orders REST API
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: razorpayAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: order.id.slice(0, 40),
      notes: {
        twiggy_order_id: order.id,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new ApiError(
      502,
      `Failed to create Razorpay payment order (HTTP ${response.status}).`
    );
    void errText;
  }

  const rzOrder = (await response.json()) as {
    id: string;
    amount: number;
    currency: string;
    status: string;
  };

  await prisma.order.update({
    where: { id: order.id },
    data: {
      paymentOrderId: rzOrder.id,
      paymentProvider: "razorpay",
    },
  });

  await recordAudit({
    userId,
    action: "PAYMENT_ORDER_CREATED_RAZORPAY",
    entityType: "Order",
    entityId: order.id,
    metadata: { paymentOrderId: rzOrder.id, amountPaise: rzOrder.amount },
  });

  return {
    mode: "razorpay",
    isRealPayment: true,
    keyId: env.RAZORPAY_KEY_ID,
    orderId: order.id,
    paymentOrderId: rzOrder.id,
    amountPaise: rzOrder.amount,
    amountRupees: order.total,
    currency: rzOrder.currency,
  };
}

export async function verifyPayment(
  userId: string,
  params: {
    orderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    devTestOutcome?: "PAID" | "FAILED";
  }
) {
  const order = await prisma.order.findUnique({ where: { id: params.orderId } });
  if (!order) throw new ApiError(404, `Order "${params.orderId}" not found.`);
  if (order.userId !== userId) {
    throw new ApiError(403, "You do not have permission to verify payment for this order.");
  }
  if (!order.paymentOrderId || order.paymentOrderId !== params.razorpayOrderId) {
    throw new ApiError(400, "Payment order ID mismatch.");
  }

  const config = getPaymentConfigStatus();

  if (order.paymentProvider === "dev_test") {
    if (config.mode !== "dev_test") {
      throw new ApiError(403, "Development test payment mode is not enabled.");
    }
    const status = params.devTestOutcome === "FAILED" ? "FAILED" : "PAID";
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: status,
        paymentId: params.razorpayPaymentId || `dev_pay_${randomUUID().slice(0, 12)}`,
      },
    });
    await recordAudit({
      userId,
      action: status === "PAID" ? "PAYMENT_DEV_TEST_COMPLETED" : "PAYMENT_DEV_TEST_FAILED",
      entityType: "Order",
      entityId: order.id,
      metadata: { paymentOrderId: order.paymentOrderId, status, isRealPayment: false },
    });
    return {
      verified: status === "PAID",
      mode: "dev_test",
      isRealPayment: false,
      orderId: updated.id,
      paymentStatus: updated.paymentStatus,
      message:
        status === "PAID"
          ? "Development test payment marked PAID (simulated — no real money charged)."
          : "Development test payment marked FAILED.",
    };
  }

  if (!config.razorpayConfigured || !env.RAZORPAY_KEY_SECRET) {
    throw new ApiError(503, "Razorpay credentials are not configured on the server.");
  }

  const payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
  const isValid = verifyHmacSha256Hex(
    payload,
    env.RAZORPAY_KEY_SECRET,
    params.razorpaySignature
  );

  if (!isValid) {
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: "FAILED" },
    });
    await recordAudit({
      userId,
      action: "PAYMENT_SIGNATURE_INVALID",
      entityType: "Order",
      entityId: order.id,
      metadata: { paymentOrderId: order.paymentOrderId },
    });
    throw new ApiError(400, "Invalid payment signature verification failed.");
  }

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: {
      paymentStatus: "PAID",
      paymentId: params.razorpayPaymentId,
    },
  });

  await recordAudit({
    userId,
    action: "PAYMENT_VERIFIED_RAZORPAY",
    entityType: "Order",
    entityId: order.id,
    metadata: { paymentOrderId: order.paymentOrderId, paymentId: params.razorpayPaymentId },
  });

  return {
    verified: true,
    mode: "razorpay",
    isRealPayment: true,
    orderId: updated.id,
    paymentStatus: updated.paymentStatus,
  };
}

export async function processRazorpayWebhook(params: {
  rawBody: string;
  signature: string | undefined;
  eventId: string | undefined;
}) {
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw new ApiError(503, "Razorpay webhook secret is not configured.");
  }
  if (!params.signature) {
    throw new ApiError(400, "Missing X-Razorpay-Signature header.");
  }

  const valid = verifyHmacSha256Hex(params.rawBody, webhookSecret, params.signature);
  if (!valid) {
    throw new ApiError(401, "Invalid webhook signature.");
  }

  let parsed: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          status?: string;
        };
      };
    };
  };

  try {
    parsed = JSON.parse(params.rawBody);
  } catch {
    throw new ApiError(400, "Invalid webhook JSON payload.");
  }

  const eventType = parsed.event ?? "unknown";
  const paymentEntity = parsed.payload?.payment?.entity;
  const dedupeId =
    params.eventId?.trim() ||
    createHmac("sha256", webhookSecret).update(params.rawBody).digest("hex");

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.paymentWebhookEvent.findUnique({
      where: { eventId: dedupeId },
    });
    if (existing) {
      return { duplicate: true, eventId: dedupeId, eventType };
    }

    await tx.paymentWebhookEvent.create({
      data: {
        eventId: dedupeId,
        eventType,
        payload: parsed as Prisma.InputJsonValue,
      },
    });

    if (paymentEntity?.order_id) {
      const order = await tx.order.findFirst({
        where: { paymentOrderId: paymentEntity.order_id },
      });

      if (order) {
        if (eventType === "payment.captured" || eventType === "order.paid") {
          await tx.order.update({
            where: { id: order.id },
            data: {
              paymentStatus: "PAID",
              ...(paymentEntity.id ? { paymentId: paymentEntity.id } : {}),
            },
          });
        } else if (eventType === "payment.failed" && order.paymentStatus !== "PAID") {
          await tx.order.update({
            where: { id: order.id },
            data: {
              paymentStatus: "FAILED",
              ...(paymentEntity.id ? { paymentId: paymentEntity.id } : {}),
            },
          });
        } else if (eventType === "refund.processed") {
          await tx.order.update({
            where: { id: order.id },
            data: { paymentStatus: "REFUNDED" },
          });
        }
      }
    }

    return { duplicate: false, eventId: dedupeId, eventType };
  });

  await recordAudit({
    action: result.duplicate ? "PAYMENT_WEBHOOK_DUPLICATE" : "PAYMENT_WEBHOOK_PROCESSED",
    entityType: "PaymentWebhookEvent",
    entityId: result.eventId,
    metadata: { eventType: result.eventType },
  });

  return result;
}

export async function refundOrderPayment(userId: string, orderId: string, reason?: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new ApiError(404, `Order "${orderId}" not found.`);
  if (order.userId !== userId) {
    throw new ApiError(403, "You do not have permission to refund this order.");
  }
  if (order.status !== "CANCELLED") {
    throw new ApiError(400, "Refunds are only permitted for cancelled orders.");
  }
  if (order.paymentStatus !== "PAID") {
    throw new ApiError(400, "Only paid orders can be refunded.");
  }

  if (order.paymentProvider === "dev_test") {
    const refundId = `dev_rfnd_${randomUUID().slice(0, 12)}`;
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: "REFUNDED", refundId },
    });
    await recordAudit({
      userId,
      action: "PAYMENT_REFUNDED_DEV_TEST",
      entityType: "Order",
      entityId: order.id,
      metadata: { refundId, reason },
    });
    return { mode: "dev_test", isRealPayment: false, refundId, paymentStatus: updated.paymentStatus };
  }

  const config = getPaymentConfigStatus();
  if (!config.razorpayConfigured || !order.paymentId) {
    throw new ApiError(503, "Razorpay credentials or payment ID missing for refund.");
  }

  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(order.paymentId)}/refund`,
    {
      method: "POST",
      headers: {
        Authorization: razorpayAuthHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: order.total * 100,
        notes: { reason: reason ?? "Order cancelled" },
      }),
    }
  );

  if (!response.ok) {
    throw new ApiError(502, `Razorpay refund failed (HTTP ${response.status}).`);
  }

  const rfnd = (await response.json()) as { id: string };
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { paymentStatus: "REFUNDED", refundId: rfnd.id },
  });

  await recordAudit({
    userId,
    action: "PAYMENT_REFUNDED_RAZORPAY",
    entityType: "Order",
    entityId: order.id,
    metadata: { refundId: rfnd.id, reason },
  });

  return { mode: "razorpay", isRealPayment: true, refundId: rfnd.id, paymentStatus: updated.paymentStatus };
}
