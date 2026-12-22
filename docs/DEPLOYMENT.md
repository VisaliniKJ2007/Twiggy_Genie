# Twiggy Genie — Deployment Guide

Twiggy Genie is designed for zero-drama deployment with **Vercel** (frontend) and **Railway** (API, Remote MCP Server, PostgreSQL).

## 1. PostgreSQL (Railway)
1. Provision a managed PostgreSQL 16–18 service in Railway.
2. Copy its `DATABASE_URL`.
3. Run production migrations and seed the dataset:
   ```powershell
   npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
   npm run db:seed
   ```

## 2. Commerce API Service (Railway)
- **Root Directory:** `/` (monorepo root)
- **Build Command:** `npm install && npx prisma generate --schema=apps/api/prisma/schema.prisma && npm run build --workspace=@twiggy/api`
- **Start Command:** `node apps/api/dist/server.js`
- **Healthcheck Path:** `/api/health`
- **Required Env Vars:**
  - `NODE_ENV=production`
  - `API_PORT=5000`
  - `DATABASE_URL`
  - `JWT_SECRET` (32+ random chars)
  - `CORS_ORIGIN=https://your-frontend.vercel.app`
  - `FRONTEND_URL=https://your-frontend.vercel.app`
  - `MCP_PUBLIC_URL=https://your-mcp.up.railway.app/mcp`
  - `GROQ_API_KEY`, `GROQ_MODEL=openai/gpt-oss-120b`
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`

## 3. Remote MCP Server Service (Railway)
- **Root Directory:** `/`
- **Build Command:** `npm install && npx prisma generate --schema=apps/api/prisma/schema.prisma && npm run build --workspace=@twiggy/api && npm run build --workspace=@twiggy/mcp-server`
- **Start Command:** `node apps/mcp-server/dist/server.js`
- **Healthcheck Path:** `/health`
- **Required Env Vars:**
  - `NODE_ENV=production`
  - `MCP_PORT=5001`
  - `DATABASE_URL` (same DB as API)
  - `JWT_SECRET` (exact same secret as API)
  - `CORS_ORIGIN=https://your-frontend.vercel.app`

## 4. Frontend (Vercel)
- **Root Directory:** `apps/web`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Required Env Var:** `VITE_API_URL=https://your-api.up.railway.app`
- SPA routing rewrite is pre-configured in `apps/web/vercel.json`.

## 5. Production Verification Checklist
- `GET https://your-api.up.railway.app/api/health` → `database: "connected"`
- `GET https://your-mcp.up.railway.app/health` → `transport: "streamable-http"`
- `POST https://your-mcp.up.railway.app/mcp` without token → HTTP `401`
- Frontend loads restaurants & connects to Socket.IO over HTTPS/WSS.
