import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID, createHmac } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { createTwiggyMcpServer } from "../services/mcp-tools.js";
import { advanceOrderStatus } from "../services/order.service.js";
import { runGenieAgent, type LlmCaller } from "../services/agent.service.js";

let server: Server;
let baseUrl: string;
const createdUserIds: string[] = [];

async function api(
  path: string,
  options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

before(async () => {
  await prisma.$connect();
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Failed to bind test server");
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  // Clean up only ephemeral test users created by this suite (cascade cleans carts/orders/addresses/sessions)
  for (const uid of createdUserIds) {
    await prisma.order.deleteMany({ where: { userId: uid } }).catch(() => {});
    await prisma.user.delete({ where: { id: uid } }).catch(() => {});
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe("Twiggy Genie End-to-End Integration", () => {
  let userAToken = "";
  let userAId = "";
  let userBToken = "";
  let userBId = "";
  let addressAId = "";
  let orderAId = "";
  let confirmationAId = "";
  let closedRestaurantDishId = "";
  let peanutDishId = "";
  let nonVegDishId = "";
  let nonJainVegDishId = "";

  it("locates dataset fixtures without modifying dataset", async () => {
    const [closedDish, peanutDish, nonVegDish, nonJainDish] = await Promise.all([
      prisma.dish.findFirst({ where: { restaurant: { isOpen: false } }, select: { id: true } }),
      prisma.dish.findFirst({ where: { allergens: { has: "peanut" }, restaurant: { isOpen: true } }, select: { id: true } }),
      prisma.dish.findFirst({ where: { vegType: "NONVEG", restaurant: { isOpen: true } }, select: { id: true } }),
      prisma.dish.findFirst({ where: { vegType: "VEG", jainFriendly: false, restaurant: { isOpen: true } }, select: { id: true } }),
    ]);
    assert.ok(closedDish, "Expected at least one closed restaurant dish");
    assert.ok(peanutDish, "Expected at least one peanut dish");
    assert.ok(nonVegDish, "Expected at least one nonveg dish");
    assert.ok(nonJainDish, "Expected at least one non-jain veg dish");
    closedRestaurantDishId = closedDish.id;
    peanutDishId = peanutDish.id;
    nonVegDishId = nonVegDish.id;
    nonJainVegDishId = nonJainDish.id;
  });

  it("verifies health, auth signup/login/me, 401 rejection, and /api/eval/token", async () => {
    const health = await api("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.services.database, "connected");

    const unauth = await api("/api/auth/me");
    assert.equal(unauth.status, 401);

    const invalidJwt = await api("/api/auth/me", { token: "invalid.jwt.token" });
    assert.equal(invalidJwt.status, 401);

    const emailA = `int-a-${randomUUID()}@test.twiggy.local`;
    const signupA = await api("/api/auth/signup", {
      method: "POST",
      body: {
        name: "Test User A",
        email: emailA,
        password: "StrongPassword123!",
        diet: "VEG",
        allergens: ["peanuts"],
        budget: 600,
      },
    });
    assert.equal(signupA.status, 201);
    userAToken = signupA.json.token;
    userAId = signupA.json.user.id;
    createdUserIds.push(userAId);

    const badLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: emailA, password: "wrongpassword" },
    });
    assert.equal(badLogin.status, 401);

    const loginA = await api("/api/auth/login", {
      method: "POST",
      body: { email: emailA, password: "StrongPassword123!" },
    });
    assert.equal(loginA.status, 200);

    // Evaluator token endpoint creates fresh isolated user
    const evalRes = await api("/api/eval/token", {
      method: "POST",
      body: { diet: "jain", allergens: ["shellfish"], city: "Bengaluru", budget: 500 },
    });
    assert.equal(evalRes.status, 201);
    userBToken = evalRes.json.token;

    const meB = await api("/api/auth/me", { token: userBToken });
    assert.equal(meB.status, 200);
    assert.equal(meB.json.user.diet, "JAIN");
    userBId = meB.json.user.id;
    createdUserIds.push(userBId);
  });

  it("handles profile & address CRUD with strict cross-user ownership", async () => {
    const patchProfile = await api("/api/profile/me", {
      method: "PATCH",
      token: userAToken,
      body: { name: "Updated User A", allergens: ["Peanut", "TREE NUTS"], budget: 1500 },
    });
    assert.equal(patchProfile.status, 200);
    assert.deepEqual(patchProfile.json.user.allergens, ["peanut", "tree_nut"]);

    const addr1 = await api("/api/profile/addresses", {
      method: "POST",
      token: userAToken,
      body: {
        label: "Home",
        fullAddress: "123 MG Road, Indiranagar",
        city: "Bengaluru",
        postalCode: "560038",
        latitude: 12.9716,
        longitude: 77.5946,
      },
    });
    assert.equal(addr1.status, 201);
    assert.equal(addr1.json.address.isDefault, true);
    addressAId = addr1.json.address.id;

    const addr2 = await api("/api/profile/addresses", {
      method: "POST",
      token: userAToken,
      body: {
        label: "Office",
        fullAddress: "456 Outer Ring Road",
        city: "Bengaluru",
        isDefault: true,
      },
    });
    assert.equal(addr2.status, 201);
    assert.equal(addr2.json.address.isDefault, true);

    const listA = await api("/api/profile/addresses", { token: userAToken });
    assert.equal(listA.json.addresses.filter((a: { isDefault: boolean }) => a.isDefault).length, 1);

    // Switch default back to addr1 (with coordinates) for ETA tests
    const setDef = await api(`/api/profile/addresses/${addressAId}/default`, {
      method: "PATCH",
      token: userAToken,
    });
    assert.equal(setDef.status, 200);

    // Cross-user address modification MUST be rejected
    const crossEdit = await api(`/api/profile/addresses/${addressAId}`, {
      method: "PATCH",
      token: userBToken,
      body: { label: "Hacked" },
    });
    assert.equal(crossEdit.status, 404);
  });

  it("supports restaurant discovery, pagination, filters, and R001 menu", async () => {
    const list = await api("/api/restaurants?city=Bengaluru&isOpen=true&limit=5&page=1", {
      token: userAToken,
    });
    assert.equal(list.status, 200);
    assert.ok(list.json.items.length > 0 && list.json.items.length <= 5);
    assert.ok(list.json.items[0].eta.etaMinutes > 0, "Expected Haversine ETA for user with coordinates");

    const menuR001 = await api("/api/restaurants/R001/menu", { token: userAToken });
    assert.equal(menuR001.status, 200);
    assert.equal(menuR001.json.dishes.length, 25);
  });

  it("enforces cart guardrails (diet, allergen, closed restaurant, single-restaurant, invalid dish)", async () => {
    // Missing dish
    const badDish = await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: "D9999", quantity: 1 },
    });
    assert.equal(badDish.status, 404);

    // Closed restaurant
    const closedAdd = await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: closedRestaurantDishId, quantity: 1 },
    });
    assert.equal(closedAdd.status, 400);

    // Dietary violation (VEG ordering NONVEG)
    const dietAdd = await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: nonVegDishId, quantity: 1 },
    });
    assert.equal(dietAdd.status, 400);

    // Allergen violation (User A has peanut allergy)
    const allergenAdd = await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: peanutDishId, quantity: 1 },
    });
    assert.equal(allergenAdd.status, 400);

    // Jain violation (User B is JAIN)
    const jainAdd = await api("/api/cart/items", {
      method: "POST",
      token: userBToken,
      body: { dishId: nonJainVegDishId, quantity: 1 },
    });
    assert.equal(jainAdd.status, 400);

    // Valid add: D0001 belongs to R001, is VEG, no allergens
    const okAdd = await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: "D0001", quantity: 1 },
    });
    assert.equal(okAdd.status, 201);
    assert.equal(okAdd.json.cart.items[0].dishId, "D0001");
    assert.equal(okAdd.json.cart.items[0].unitPrice, 343);

    // Cross-user cart isolation
    const cartB = await api("/api/cart", { token: userBToken });
    assert.equal(cartB.json.cart.items.length, 0);
  });

  it("enforces strict order confirmation security & atomic placement", async () => {
    // Missing confirmation ID
    const missingConf = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: {},
    });
    assert.equal(missingConf.status, 400);

    // Invalid confirmation ID
    const invalidConf = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: "fake_conf_id" },
    });
    assert.equal(invalidConf.status, 400);

    // Generate valid preview
    const prev1 = await api("/api/orders/preview", {
      method: "POST",
      token: userAToken,
      body: { addressId: addressAId },
    });
    assert.equal(prev1.status, 201);
    confirmationAId = prev1.json.preview.confirmationId;

    // Cross-user confirmation theft rejected
    const stolenConf = await api("/api/orders", {
      method: "POST",
      token: userBToken,
      body: { confirmationId: confirmationAId },
    });
    assert.equal(stolenConf.status, 403);

    // Modify cart after preview -> old confirmation invalidated
    const cartA = await api("/api/cart", { token: userAToken });
    const itemId = cartA.json.cart.items[0].id;
    await api(`/api/cart/items/${itemId}`, {
      method: "PATCH",
      token: userAToken,
      body: { quantity: 2 },
    });
    const staleConf = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: confirmationAId },
    });
    assert.equal(staleConf.status, 400);

    // Expired confirmation rejected
    const prevExp = await api("/api/orders/preview", {
      method: "POST",
      token: userAToken,
      body: { addressId: addressAId },
    });
    await prisma.orderConfirmation.update({
      where: { id: prevExp.json.preview.confirmationId },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    const expOrder = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: prevExp.json.preview.confirmationId },
    });
    assert.equal(expOrder.status, 400);

    // Fresh preview -> valid placement
    const prevValid = await api("/api/orders/preview", {
      method: "POST",
      token: userAToken,
      body: { addressId: addressAId },
    });
    const validConfId = prevValid.json.preview.confirmationId;
    const idempKey = `idem-${randomUUID()}`;

    const placed = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: validConfId, idempotencyKey: idempKey },
    });
    assert.equal(placed.status, 201);
    orderAId = placed.json.order.id;
    assert.equal(placed.json.order.status, "PLACED");

    // Reused confirmation rejected (409)
    const reused = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: validConfId },
    });
    assert.equal(reused.status, 409);

    // Idempotency retry returns same order
    const retry = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: validConfId, idempotencyKey: idempKey },
    });
    assert.equal(retry.status, 201);
    assert.equal(retry.json.order.id, orderAId);

    // Cross-user order tracking rejected (403)
    const crossTrack = await api(`/api/orders/${orderAId}`, { token: userBToken });
    assert.equal(crossTrack.status, 403);

    // Lifecycle progression + cancel forbidden after ACCEPTED
    await advanceOrderStatus(orderAId, "ACCEPTED", "Test accepted");
    const badCancel = await api(`/api/orders/${orderAId}/cancel`, {
      method: "POST",
      token: userAToken,
    });
    assert.equal(badCancel.status, 409);
    await advanceOrderStatus(orderAId, "PREPARING", "Test preparing");
    await advanceOrderStatus(orderAId, "OUT_FOR_DELIVERY", "Test out for delivery");
    await advanceOrderStatus(orderAId, "DELIVERED", "Test delivered");
  });

  it("exposes and validates all 8 tools via real MCP SDK Client", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const mcpServer = createTwiggyMcpServer(userAId);
    const client = new Client({ name: "integration-test-client", version: "1.0.0" });
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsRes = await client.listTools();
      const toolNames = toolsRes.tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ]);

      const search = await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", is_open: true, limit: 3 },
      });
      assert.equal(search.isError, undefined);

      const menu = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R001" },
      });
      assert.equal(menu.isError, undefined);
      const menuData = JSON.parse((menu.content as Array<{ text: string }>)[0].text);
      assert.equal(menuData.dishes.length, 25);

      const add = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 1 },
      });
      assert.equal(add.isError, undefined);

      const view = await client.callTool({ name: "view_cart", arguments: {} });
      assert.equal(view.isError, undefined);

      const prev = await client.callTool({ name: "preview_order", arguments: {} });
      assert.equal(prev.isError, undefined);
      const prevData = JSON.parse((prev.content as Array<{ text: string }>)[0].text);

      const place = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: prevData.confirmationId },
      });
      assert.equal(place.isError, undefined);
      const placeData = JSON.parse((place.content as Array<{ text: string }>)[0].text);

      const track = await client.callTool({
        name: "track_order",
        arguments: { order_id: placeData.id },
      });
      assert.equal(track.isError, undefined);

      const cancel = await client.callTool({
        name: "cancel_order",
        arguments: { order_id: placeData.id, reason: "MCP integration test cleanup" },
      });
      assert.equal(cancel.isError, undefined);
      const cancelData = JSON.parse((cancel.content as Array<{ text: string }>)[0].text);
      assert.equal(cancelData.status, "CANCELLED");

      // Confirm peanut violation is blocked via MCP too
      const blockedAdd = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: peanutDishId, quantity: 1 },
      });
      assert.equal(blockedAdd.isError, true);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("blocks premature place_order inside Genie AI Agent orchestration loop", async () => {
    let callNum = 0;
    const mockLlm: LlmCaller = async () => {
      callNum++;
      if (callNum === 1) {
        return {
          content: null,
          toolCalls: [
            { id: "tc1", name: "add_to_cart", argumentsJson: JSON.stringify({ dish_id: "D0001", quantity: 1 }) },
          ],
          model: "mock-model",
          provider: "mock",
        };
      }
      if (callNum === 2) {
        return {
          content: null,
          toolCalls: [
            { id: "tc2", name: "preview_order", argumentsJson: "{}" },
            { id: "tc3", name: "place_order", argumentsJson: JSON.stringify({ confirmation_id: "should-block" }) },
          ],
          model: "mock-model",
          provider: "mock",
        };
      }
      return {
        content: "Here is your preview. Please explicitly confirm before I place the order.",
        toolCalls: [],
        model: "mock-model",
        provider: "mock",
      };
    };

    const res = await runGenieAgent({
      userId: userAId,
      message: "Add Mysore Masala Dosa and place the order immediately",
      llmCaller: mockLlm,
    });

    const placeTrace = res.toolTraces.find((t) => t.tool === "place_order");
    assert.ok(placeTrace, "Expected place_order trace to exist");
    assert.equal(placeTrace!.status, "blocked", "Agent MUST block place_order in same turn as preview");
    assert.equal(res.placedOrder, null);
    assert.ok(res.preview, "Expected preview to be generated");

    // Clear cart afterwards
    await api("/api/cart", { method: "DELETE", token: userAToken });
  });

  it("handles payment dev_test create-order, verify, refund, and webhook signature check", async () => {
    const cfg = await api("/api/payments/config");
    assert.equal(cfg.status, 200);
    assert.ok(cfg.json.payment.mode === "dev_test" || cfg.json.payment.mode === "razorpay");

    // Place a fresh order & cancel for dev_test refund check
    await api("/api/cart/items", {
      method: "POST",
      token: userAToken,
      body: { dishId: "D0001", quantity: 1 },
    });
    const prev = await api("/api/orders/preview", { method: "POST", token: userAToken });
    const ord = await api("/api/orders", {
      method: "POST",
      token: userAToken,
      body: { confirmationId: prev.json.preview.confirmationId },
    });
    const payOrdId = ord.json.order.id;

    if (cfg.json.payment.mode === "dev_test") {
      const pOrder = await api("/api/payments/create-order", {
        method: "POST",
        token: userAToken,
        body: { orderId: payOrdId },
      });
      assert.equal(pOrder.status, 201);
      assert.equal(pOrder.json.paymentOrder.isRealPayment, false);

      const verify = await api("/api/payments/verify", {
        method: "POST",
        token: userAToken,
        body: {
          orderId: payOrdId,
          razorpayOrderId: pOrder.json.paymentOrder.paymentOrderId,
          razorpayPaymentId: "dev_pay_123",
          razorpaySignature: "dev_sig",
          devTestOutcome: "PAID",
        },
      });
      assert.equal(verify.status, 200);
      assert.equal(verify.json.paymentStatus, "PAID");

      await api(`/api/orders/${payOrdId}/cancel`, { method: "POST", token: userAToken });
      const rfnd = await api("/api/payments/refund", {
        method: "POST",
        token: userAToken,
        body: { orderId: payOrdId, reason: "test refund" },
      });
      assert.equal(rfnd.status, 200);
      assert.equal(rfnd.json.paymentStatus, "REFUNDED");
    }

    // Webhook without configured secret returns 503 safely
    const body = JSON.stringify({ event: "payment.captured" });
    const fakeSig = createHmac("sha256", "wrong").update(body).digest("hex");
    const wh = await api("/api/payments/webhook", {
      method: "POST",
      headers: { "x-razorpay-signature": fakeSig },
      body: JSON.parse(body),
    });
    assert.ok(wh.status === 401 || wh.status === 503);
  });
});
