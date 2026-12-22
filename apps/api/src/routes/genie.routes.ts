import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/error.js";
import { runGenieAgent } from "../services/agent.service.js";
import { getAiConfigStatus } from "../config/env.js";

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  sessionId: z.string().trim().min(1).max(120).optional(),
});

router.use(authenticate);

// GET /api/genie/status
router.get("/status", (_req, res) => {
  const ai = getAiConfigStatus();
  res.json({
    success: true,
    ai: {
      provider: ai.configuredProvider,
      activeProvider: ai.activeProvider,
      model: ai.model,
      configured: ai.activeProvider !== null,
    },
  });
});

// GET /api/genie/sessions
router.get("/sessions", async (req, res) => {
  const sessions = await prisma.chatSession.findMany({
    where: { userId: req.user!.userId },
    orderBy: { updatedAt: "desc" },
    take: 30,
    select: {
      id: true,
      title: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: true } },
    },
  });
  res.json({ success: true, sessions });
});

// GET /api/genie/sessions/:id
router.get("/sessions/:id", async (req, res) => {
  const session = await prisma.chatSession.findFirst({
    where: { id: String(req.params.id), userId: req.user!.userId },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!session) throw new ApiError(404, "Chat session not found.");
  res.json({ success: true, session });
});

// DELETE /api/genie/sessions/:id
router.delete("/sessions/:id", async (req, res) => {
  const session = await prisma.chatSession.findFirst({
    where: { id: String(req.params.id), userId: req.user!.userId },
  });
  if (!session) throw new ApiError(404, "Chat session not found.");
  await prisma.chatSession.delete({ where: { id: session.id } });
  res.json({ success: true, message: "Chat session deleted." });
});

// POST /api/genie/chat
router.post("/chat", async (req, res) => {
  const input = chatSchema.parse(req.body);
  const result = await runGenieAgent({
    userId: req.user!.userId,
    sessionId: input.sessionId,
    message: input.message,
  });
  res.json({ success: true, ...result });
});

// POST /api/genie/chat/stream (Server-Sent Events with live tool traces)
router.post("/chat/stream", async (req, res) => {
  const input = chatSchema.parse(req.body);

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent("status", { label: "Understanding your request..." });

  try {
    const result = await runGenieAgent({
      userId: req.user!.userId,
      sessionId: input.sessionId,
      message: input.message,
      onTrace: (trace) => {
        sendEvent("trace", trace);
      },
    });

    sendEvent("result", { success: true, ...result });
    sendEvent("done", { sessionId: result.sessionId });
  } catch (err) {
    sendEvent("error", {
      success: false,
      error:
        err instanceof ApiError
          ? err.message
          : "Unable to process your request right now.",
    });
  } finally {
    res.end();
  }
});

export default router;
