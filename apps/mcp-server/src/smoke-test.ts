import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../api/.env") });

import { prisma } from "@twiggy/api/lib/prisma";

const TEST_PORT = 5091;
const MCP_URL = `http://127.0.0.1:${TEST_PORT}/mcp`;
const HEALTH_URL = `http://127.0.0.1:${TEST_PORT}/health`;

async function waitForHealth(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(HEALTH_URL);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("MCP server did not become healthy in time");
}

async function main() {
  const userA = await prisma.user.create({
    data: {
      name: "MCP Smoke User A",
      email: `mcp-smoke-a-${randomUUID()}@test.twiggy.local`,
      passwordHash: "smoke",
      diet: "VEG",
      allergens: ["peanut"],
      budget: 600,
    },
  });
  const userB = await prisma.user.create({
    data: {
      name: "MCP Smoke User B",
      email: `mcp-smoke-b-${randomUUID()}@test.twiggy.local`,
      passwordHash: "smoke",
      diet: "VEG",
      allergens: [],
      budget: 600,
    },
  });

  const tokenA = jwt.sign({ userId: userA.id }, process.env.JWT_SECRET!, {
    subject: userA.id,
    expiresIn: "15m",
  });
  const tokenB = jwt.sign({ userId: userB.id }, process.env.JWT_SECRET!, {
    subject: userB.id,
    expiresIn: "15m",
  });

  const child = spawn(
    process.execPath,
    [path.resolve(__dirname, "../dist/server.js")],
    {
      env: { ...process.env, MCP_PORT: String(TEST_PORT) },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d.toString()));

  try {
    const health = await waitForHealth();
    assert.equal(health.success, true);
    assert.equal(health.transport, "streamable-http");

    // 1. Unauthenticated request MUST return 401
    const unauth = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(unauth.status, 401, "Expected 401 without Bearer JWT");

    // 2. Invalid JWT MUST return 401
    const badAuth = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer totally.invalid.token",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(badAuth.status, 401, "Expected 401 with invalid Bearer JWT");

    // 3. Connect real MCP Client via StreamableHTTPClientTransport
    const transportA = new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { Authorization: `Bearer ${tokenA}` } },
    });
    const clientA = new Client({ name: "external-http-mcp-client", version: "1.0.0" });
    await clientA.connect(transportA);

    const tools = await clientA.listTools();
    assert.equal(tools.tools.length, 8);

    const menuRes = await clientA.callTool({
      name: "get_menu",
      arguments: { restaurant_id: "R001" },
    });
    const menuData = JSON.parse((menuRes.content as Array<{ text: string }>)[0].text);
    assert.equal(menuData.dishes.length, 25);

    const addRes = await clientA.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1 },
    });
    assert.equal(addRes.isError, undefined);

    // 4. Cross-user session hijacking MUST fail with 403
    if (transportA.sessionId) {
      const hijack = await fetch(MCP_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenB}`,
          "Mcp-Session-Id": transportA.sessionId,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list", params: {} }),
      });
      assert.equal(hijack.status, 403, "Expected 403 on cross-user session reuse");
    }

    await clientA.close();
    console.log("Streamable HTTP MCP smoke test PASSED (health, 401 unauth, 401 invalid, 8 tools, R001, D0001, 403 session isolation).");
  } finally {
    child.kill();
    await prisma.order.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => {});
    await prisma.$disconnect();
    if (stderr.trim()) {
      console.error("MCP stderr:", stderr.trim());
    }
  }
}

main().catch((err) => {
  console.error("MCP smoke test FAILED:", err);
  process.exit(1);
});
