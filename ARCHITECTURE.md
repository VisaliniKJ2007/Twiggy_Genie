# Twiggy Genie — Architecture

## Overview

Twiggy Genie is a monorepo with three deployable services sharing one PostgreSQL database via Prisma. All AI safety rules are enforced deterministically in the backend — the LLM cannot override them.

```
apps/
  api/          Commerce API + Genie AI Agent   (Express, port 5000)
  mcp-server/   Remote MCP Server               (Express, port 5001)
  web/          React frontend                  (Vite, port 5173)
```

---

## Service Responsibilities

### Commerce API (`apps/api`, port 5000)
- REST endpoints: auth, profile, restaurants, cart, orders, payments
- Socket.IO: JWT-scoped real-time order status updates (`user:${userId}` rooms)
- Genie AI Agent: Groq LLM + MCP tool-calling loop with server-side guardrails
- Shared services used by both the agent and the MCP server

### Remote MCP Server (`apps/mcp-server`, port 5001)
- Streamable HTTP transport (`POST/GET/DELETE /mcp`)
- Per-request Bearer JWT verification — identity is always derived from the token, never from tool arguments
- Per-user isolated MCP sessions with 30-minute idle cleanup
- Exposes the exact same 8 tools as the agent's in-process InMemoryTransport

### Web App (`apps/web`, port 5173)
- React 19 + Vite + Tailwind CSS v4
- Connects to Commerce API over HTTP + Socket.IO
- Genie AI chat UI with live SSE tool traces

---

## Data Flow

### Restaurant Discovery
```
Client → GET /api/restaurants?city=Chennai&diet=VEG
       → searchRestaurants() applies diet/allergen/ETA filters in PostgreSQL
       → Haversine ETA computed per restaurant using user's default address
       → untrustedDataWarning=true flagged on restaurants with injection patterns
```

### Order Placement (6-step safety chain)
```
1. add_to_cart     → backend checks diet, allergens, open status, single-restaurant rule
2. view_cart       → server-side pricing: subtotal + delivery fee + 5% GST
3. preview_order   → creates OrderConfirmation (TTL 10m, SHA-256 cart snapshot)
4. [Agent gate]    → blocks place_order in same turn as preview_order
5. [Agent gate]    → blocks place_order if user message is vague (not explicit confirm)
6. place_order     → atomic Prisma transaction: verify ownership, expiry, snapshot hash,
                     consume confirmation, create order, clear cart
```

### MCP Authentication
```
Client → POST /mcp  Authorization: Bearer <JWT>
       → verifyBearerToken() extracts userId from JWT
       → createTwiggyMcpServer(userId) binds all tools to that userId
       → tool arguments cannot override userId (deleted before tool call)
```

---

## Guardrail Layers

| Layer | Where | What it enforces |
|---|---|---|
| Cart service | `cart.service.ts` | Diet, allergens, open status, single-restaurant |
| Order service | `order.service.ts` | Re-validates diet+allergens at checkout, snapshot hash, expiry, cross-user |
| Agent orchestrator | `agent.service.ts` | Blocks `place_order` in same turn as `preview_order`; requires explicit confirmation; >₹2,000 high-value approval |
| MCP tool layer | `mcp-tools.ts` | Strips `user_id` from all tool arguments; wraps all restaurant/dish text in `<untrusted_data>` |
| Guardrails service | `guardrails.service.ts` | Allergen normalization (peanut/peanuts/groundnut → `peanut`, etc.), diet matrix, prompt injection detection |

---

## Database Schema (key models)

```
User          — diet, allergens[], budget, addresses, carts, orders, chatSessions
Restaurant    — id (R001–R120), city, cuisine, isOpen, lat/lng
Dish          — id (D0001–D3000), vegType, jainFriendly, allergens[], price, spiceLevel
Cart/CartItem — single active cart per user, single-restaurant enforced
OrderConfirmation — snapshotHash, expiresAt, status (PENDING→CONSUMED/EXPIRED)
Order         — full lifecycle, idempotencyKey, isSimulated=true
AuditLog      — every blocked/placed/cancelled action recorded
ChatSession/ChatMessage — multi-turn agent history with toolTraces metadata
```

---

## Security Properties

- **No user_id in tool args** — MCP server and agent both delete `user_id`/`userId` from LLM-generated arguments before execution
- **Untrusted data isolation** — all restaurant/dish text wrapped in `<untrusted_data>` tags; 10 injection patterns detected and flagged
- **Atomic confirmation** — `updateMany` with `status=PENDING` condition prevents race-condition double-placement
- **Cross-user isolation** — confirmation ID, order tracking, session lookup all verify `userId` ownership
- **JWT scoping** — Socket.IO rooms are `user:${userId}`; MCP sessions are bound to verified JWT subject

---

## Bonus Features

| Feature | Implementation |
|---|---|
| Razorpay payments | Server-side order creation, timing-safe HMAC-SHA256 webhook verification, idempotent event processing, refund on cancellation |
| Real-time order updates | Socket.IO with JWT-authenticated rooms, SSE tool traces in agent chat |
| Haversine ETA | `eta.service.ts` — prep + travel time; returns `approximate_prep_only` when delivery coords unavailable |
| Prompt injection defense | Pattern detection + `<untrusted_data>` wrapping on all LLM-visible restaurant/dish text |
| Evaluator endpoint | `POST /api/eval/token` creates isolated ephemeral users for reproducible testing |
| External MCP client support | Any MCP-compatible client (Claude Desktop, Cursor) can connect via `http://localhost:5001/mcp` with a Bearer JWT |
