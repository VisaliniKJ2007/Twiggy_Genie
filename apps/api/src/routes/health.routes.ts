import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { env, getAiConfigStatus, getPaymentConfigStatus } from "../config/env.js";

const router = Router();

router.get("/", async (_req, res) => {
  const ai = getAiConfigStatus();
  const payment = getPaymentConfigStatus();

  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: "Twiggy Genie API is healthy",
      services: {
        api: "up",
        database: "connected",
        mcp: {
          configuredUrl: env.MCP_PUBLIC_URL,
          port: env.MCP_PORT,
        },
        ai: {
          provider: ai.configuredProvider,
          activeProvider: ai.activeProvider,
          model: ai.model,
          configured: ai.activeProvider !== null,
        },
        payment: {
          mode: payment.mode,
          razorpayConfigured: payment.razorpayConfigured,
          webhookConfigured: payment.webhookConfigured,
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check failed:", error);

    res.status(503).json({
      success: false,
      message: "Twiggy Genie API is running, but the database is unavailable",
      services: {
        api: "up",
        database: "disconnected",
      },
    });
  }
});

export default router;
