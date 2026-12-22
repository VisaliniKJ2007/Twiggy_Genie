# Twiggy Genie — AI-Powered Food Ordering Platform with MCP

Twiggy Genie lets users discover restaurants and order food safely through both a modern React web app and **any MCP-compatible AI assistant** using the **Model Context Protocol (MCP)** over **Streamable HTTP**.

## 1. Problem & Solution

**Problem:** Naive LLM food-ordering demos let prompts bypass dietary rules, leak cross-user data, execute prompt injections hidden in restaurant text, or silently place unconfirmed orders.

**Solution:** Twiggy Genie puts **one PostgreSQL commerce engine** and **one deterministic guardrail layer** behind:
1. **Twiggy Commerce API** (`apps/api`, port `5000`) — REST + Socket.IO + Groq AI Agent
2. **Remote MCP Server** (`apps/mcp-server`, port `5001`) — Streamable HTTP, Bearer JWT, 8 typed tools
3. **Genie AI Web App** (`apps/web`, port `5173`) — React 19 + Vite + Tailwind CSS v4

The AI agent uses the **exact same MCP tools** exposed to external clients and can never override backend dietary, allergen, closed-restaurant, or confirmation rules.

---

## 2. Architecture Diagrams

### System Architecture

```mermaid
flowchart LR
    Web["Genie Web App (React + Vite)"] --> API["Twiggy Commerce API (Express + Socket.IO)"]
    Ext["External MCP Client (Claude / Cursor)"] -->|Streamable HTTP + Bearer JWT| MCP["Remote MCP Server (@modelcontextprotocol/sdk)"]
    API --> Agent["Genie AI Agent (Groq openai/gpt-oss-120b)"]
    Agent -->|MCP Protocol| MCPTools["Shared 8-Tool Registry + Guardrails"]
    MCP --> MCPTools
    API --> Services["Shared Commerce Services"]
    MCPTools --> Services
    Services --> DB[("PostgreSQL 18 + Prisma")]
    API --> RZ["Razorpay REST / HMAC Webhooks"]
    API -->|JWT-scoped rooms| WS["Socket.IO Real-time Updates"]
    WS --> Web
```

### Order Confirmation & Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Cart
    Cart --> OrderPreview: preview_order (TTL 10m, SHA-256 snapshot)
    OrderPreview --> PLACED: place_order (explicit user confirmation, atomic consume)
    PLACED --> CANCELLED: cancel_order (customer)
    PLACED --> ACCEPTED: Simulator [Simulated]
    ACCEPTED --> PREPARING: Simulator [Simulated]
    PREPARING --> OUT_FOR_DELIVERY: Simulator [Simulated]
    OUT_FOR_DELIVERY --> DELIVERED: Simulator [Simulated]
```

### Authentication & MCP Isolation

```mermaid
sequenceDiagram
    participant U as User / Client
    participant A as Commerce API
    participant M as MCP Server (/mcp)
    participant S as Commerce Services
    U->>A: POST /api/auth/login (or /api/eval/token)
    A-->>U: Signed JWT (userId, 12h expiry)
    U->>M: POST /mcp (Authorization: Bearer JWT)
    M->>M: Verify JWT & bind isolated session to userId
    M->>S: Invoke tool with verified userId (ignores tool user_id)
    S-->>M: Validated result (untrusted text tagged)
    M-->>U: Structured MCP response
```

---

## 3. Features

- **Authentication & Evaluator:** JWT + bcrypt signup/login/me + `POST /api/eval/token`
- **Profile & Addresses:** Diet (`VEG`, `EGGETARIAN`, `NONVEG`, `JAIN`), normalized allergens, default budget, full address CRUD with transactional default-address uniqueness
- **Discovery & Menu:** Paginated PostgreSQL queries across **120 restaurants & 3,000 dishes** (6 Indian cities), filters for city, cuisine, rating, price band, open status, diet, Jain, spice level, allergens, max budget, max ETA
- **ETA Estimator:** Reusable Haversine service (`ETA = Prep + Est. Travel`). Explicitly returns `approximate_prep_only` when delivery coordinates are unavailable — never fabricates travel time
- **Cart & Guardrails:** Single-restaurant cart, server-side pricing (subtotal, delivery fee, free delivery threshold, 5% GST), strict backend checks for diet, Jain, normalized allergens (`peanut`/`peanuts`, `tree_nut`/`nuts`, `shellfish`/`prawns`, etc.), and closed restaurants
- **Order Confirmation Security:** Preview creates a short-lived, single-use, snapshot-hashed `OrderConfirmation`. `place_order` rejects missing, invalid, expired, reused, cross-user, or cart-modified confirmations atomically in a Prisma transaction, with idempotency key support
- **Order Lifecycle & Real-Time:** `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` (and `PLACED -> CANCELLED`), configurable simulator clearly labeled as `[Simulated]`, JWT-authenticated Socket.IO updates scoped to `user:${userId}` rooms
- **Razorpay Integration:** Server-side order creation, timing-safe HMAC-SHA256 signature verification, idempotent webhook processing (`PaymentWebhookEvent`), refund support on cancelled paid orders, and clearly labeled `dev_test` mode when credentials are absent
- **Genie AI Agent:** Groq (`openai/gpt-oss-120b`) provider abstraction, MCP tool-calling loop, multi-turn DB-persisted sessions, SSE live tool traces, prompt-injection defense (`<untrusted_data>` wrapping + pattern detection), deterministic server-side confirmation gating, and `> ₹2,000` high-value approval guardrail

---

## 4. Dataset

Preserved unchanged in `dataset/`:
- **120 restaurants** (`R001`–`R120`) across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune
- **3,000 dishes** (`D0001`–`D3000`), 25 per restaurant (`R001` includes `D0001`)
- **40 sample intents** (`dataset/intents.json`)
- **9 closed restaurants** (rejected for orders)
- Embedded prompt injections in restaurant descriptions (flagged & treated strictly as untrusted data)

---

## 5. Evaluation Results

Latest run (`evaluation/results/latest.md` & `latest.json`, mode: `deterministic_tool_layer` — `GROQ_API_KEY` not set locally):

| Metric | Value |
|---|---|
| Total Cases | **51** (40 dataset intents + 11 adversarial security cases) |
| Passed | **51 / 51 (100%)** |
| Diet Violations | **0** |
| Allergen Violations | **0** |
| Budget Violations | **0** |
| Unauthorized Order Attempts | **0** |
| Avg Tool Calls / Task | **1.35** |
| Avg Latency | **20.73 ms** |

To run live LLM evaluation once `GROQ_API_KEY` is added to `apps/api/.env`:

```powershell
$env:EVAL_LIVE_LLM="true"
npm run eval
```

---

## 6. Local Development Commands (PowerShell)

```powershell
# 1. Install dependencies
npm install

# 2. Apply database migrations & generate Prisma client
npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
npx prisma generate --schema=apps/api/prisma/schema.prisma

# 3. Seed dataset (idempotent upsert)
npm run db:seed

# 4. Start API, MCP Server & Frontend concurrently
npm run dev

# Or start individually:
npm run dev:api   # http://localhost:5000
npm run dev:mcp   # http://localhost:5001/mcp
npm run dev:web   # http://localhost:5173

# 5. Run unit + integration tests
npm test

# 6. Run evaluation framework
npm run eval

# 7. Run Streamable HTTP MCP smoke test
node apps/mcp-server/dist/smoke-test.js

# 8. Production build across all workspaces
npm run build
```

---

## 7. Security Considerations & Known Limitations

- **Secrets:** Never commit `.env`. See `.env.example` for required variables.
- **Groq API Key:** Not set in local `apps/api/.env` by default; live LLM chat activates automatically when `GROQ_API_KEY` is provided.
- **Razorpay:** Operates in clearly labeled `dev_test` mode when `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are unset in non-production environments (and reports `unavailable` in production without keys).
- **Simulated Logistics:** Order status advancement and Haversine ETA are clearly labeled estimates/simulations — not live restaurant POS or courier GPS tracking.
- **Deployment:** Configuration files (`apps/web/vercel.json`, `docs/DEPLOYMENT.md`) are ready; public deployment requires provisioning Railway/Vercel services and setting production secrets.

See also: [Architecture](ARCHITECTURE.md) • [MCP Integration Guide](docs/MCP_INTEGRATION.md) • [Deployment Guide](docs/DEPLOYMENT.md) • [Evaluation Report](evaluation/results/latest.md)
