import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";

// Load apps/api/.env if local env vars are missing (shared local dev setup)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../api/.env") });

import { prisma } from "@twiggy/api/lib/prisma";
import { createTwiggyMcpServer } from "@twiggy/api/services/mcp-tools";

const PORT = Number(process.env.MCP_PORT || process.env.PORT || 5001);
const JWT_SECRET = process.env.JWT_SECRET;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:5173";

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("FATAL: JWT_SECRET (>= 32 chars) is required for Twiggy Genie MCP Server.");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: CORS_ORIGIN.split(",").map((o) => o.trim()),
    credentials: true,
    exposedHeaders: ["Mcp-Session-Id"],
  })
);
app.use(express.json({ limit: "1mb" }));

interface SessionEntry {
  userId: string;
  transport: StreamableHTTPServerTransport;
  server: ReturnType<typeof createTwiggyMcpServer>;
  lastSeenAt: number;
}

// Per-user isolated Streamable HTTP MCP sessions
const sessions = new Map<string, SessionEntry>();

function verifyBearerToken(authHeader?: string): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET!) as JwtPayload;
    const userId =
      typeof payload.userId === "string"
        ? payload.userId
        : typeof payload.sub === "string"
          ? payload.sub
          : null;
    return userId;
  } catch {
    return null;
  }
}

function requireMcpAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const userId = verifyBearerToken(req.headers.authorization);
  if (!userId) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: "Unauthorized: valid Bearer JWT token required.",
      },
      id: null,
    });
    return;
  }
  (req as express.Request & { mcpUserId?: string }).mcpUserId = userId;
  next();
}

// Periodic cleanup of idle sessions (> 30 minutes)
const cleanupTimer = setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [sid, entry] of sessions.entries()) {
    if (entry.lastSeenAt < cutoff) {
      entry.transport.close().catch(() => {});
      entry.server.close().catch(() => {});
      sessions.delete(sid);
    }
  }
}, 5 * 60 * 1000);
cleanupTimer.unref?.();

app.get("/", (_req, res) => {
  res.json({
    success: true,
    name: "Twiggy Genie Remote MCP Server",
    version: "1.0.0",
    transport: "streamable-http",
    endpoint: "/mcp",
    auth: "Bearer JWT (Authorization: Bearer <token>)",
    tools: [
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ],
  });
});

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      service: "twiggy-genie-mcp",
      transport: "streamable-http",
      database: "connected",
      activeSessions: sessions.size,
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      success: false,
      service: "twiggy-genie-mcp",
      database: "disconnected",
    });
  }
});

// Streamable HTTP POST /mcp (initialization + tool calls)
app.post("/mcp", requireMcpAuth, async (req, res) => {
  const userId = (req as express.Request & { mcpUserId: string }).mcpUserId;
  const sessionId =
    typeof req.headers["mcp-session-id"] === "string"
      ? req.headers["mcp-session-id"]
      : undefined;

  try {
    // Existing session lookup with strict user ownership isolation
    if (sessionId && sessions.has(sessionId)) {
      const entry = sessions.get(sessionId)!;
      if (entry.userId !== userId) {
        res.status(403).json({
          jsonrpc: "2.0",
          error: {
            code: -32003,
            message: "Forbidden: session belongs to a different authenticated user.",
          },
          id: null,
        });
        return;
      }
      entry.lastSeenAt = Date.now();
      await entry.transport.handleRequest(req, res, req.body);
      return;
    }

    // New session initialization
    if (!sessionId && isInitializeRequest(req.body)) {
      const server = createTwiggyMcpServer(userId);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, {
            userId,
            transport,
            server,
            lastSeenAt: Date.now(),
          });
        },
      });

      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid && sessions.has(sid)) {
          sessions.delete(sid);
        }
        server.close().catch(() => {});
      };

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    // Stateless fallback for clients sending direct JSON-RPC calls without Mcp-Session-Id
    if (!sessionId) {
      const server = createTwiggyMcpServer(userId);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    res.status(400).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Bad Request: invalid or expired Mcp-Session-Id.",
      },
      id: null,
    });
  } catch (err) {
    console.error("MCP POST error:", err instanceof Error ? err.message : "unknown");
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP server error" },
        id: null,
      });
    }
  }
});

// Streamable HTTP GET /mcp (SSE server-to-client notifications)
app.get("/mcp", requireMcpAuth, async (req, res) => {
  const userId = (req as express.Request & { mcpUserId: string }).mcpUserId;
  const sessionId =
    typeof req.headers["mcp-session-id"] === "string"
      ? req.headers["mcp-session-id"]
      : undefined;

  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Invalid or missing Mcp-Session-Id header." });
    return;
  }
  const entry = sessions.get(sessionId)!;
  if (entry.userId !== userId) {
    res.status(403).json({ error: "Session belongs to another user." });
    return;
  }
  entry.lastSeenAt = Date.now();
  await entry.transport.handleRequest(req, res);
});

// Streamable HTTP DELETE /mcp (explicit session close)
app.delete("/mcp", requireMcpAuth, async (req, res) => {
  const userId = (req as express.Request & { mcpUserId: string }).mcpUserId;
  const sessionId =
    typeof req.headers["mcp-session-id"] === "string"
      ? req.headers["mcp-session-id"]
      : undefined;

  if (!sessionId || !sessions.has(sessionId)) {
    res.status(404).json({ error: "Session not found." });
    return;
  }
  const entry = sessions.get(sessionId)!;
  if (entry.userId !== userId) {
    res.status(403).json({ error: "Session belongs to another user." });
    return;
  }
  await entry.transport.close();
  await entry.server.close();
  sessions.delete(sessionId);
  res.status(200).json({ success: true, message: "MCP session closed." });
});

async function start() {
  await prisma.$connect();
  const httpServer = app.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("     TWIGGY GENIE MCP SERVER");
    console.log("------------------------------------");
    console.log(`Transport: Streamable HTTP`);
    console.log(`Endpoint: http://localhost:${PORT}/mcp`);
    console.log(`Health: http://localhost:${PORT}/health`);
    console.log(`Tools: 8 authenticated tools`);
    console.log("------------------------------------");
  });

  const shutdown = async () => {
    for (const entry of sessions.values()) {
      await entry.transport.close().catch(() => {});
      await entry.server.close().catch(() => {});
    }
    sessions.clear();
    httpServer.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch(async (err) => {
  console.error("Failed to start MCP server:", err);
  await prisma.$disconnect();
  process.exit(1);
});
