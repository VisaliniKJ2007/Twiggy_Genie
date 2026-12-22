import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import { env } from "./config/env.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import evalRoutes from "./routes/eval.routes.js";
import profileRoutes from "./routes/profile.routes.js";
import restaurantsRoutes from "./routes/restaurants.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import ordersRoutes from "./routes/orders.routes.js";
import paymentsRoutes from "./routes/payments.routes.js";
import genieRoutes from "./routes/genie.routes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) => origin.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS policy blocked origin: ${origin}`));
    },
    credentials: true,
    exposedHeaders: ["Mcp-Session-Id"],
  })
);

// Preserve rawBody for Razorpay webhook HMAC verification
app.use(
  express.json({
    limit: "1mb",
    verify: (req, _res, buf) => {
      (req as unknown as { rawBody?: string }).rawBody = buf.toString("utf8");
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

if (env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// Rate limiting (relaxed in test environment)
if (env.NODE_ENV !== "test") {
  const apiLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: "Too many requests. Please try again shortly.",
    },
  });

  const authLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: "Too many authentication attempts. Please try again later.",
    },
  });

  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/signup", authLimiter);
  app.use("/api", apiLimiter);
}

app.get("/", (_req, res) => {
  res.json({
    success: true,
    name: "Twiggy Genie Commerce API",
    version: "1.0.0",
    health: "/api/health",
    endpoints: {
      auth: "/api/auth",
      eval: "/api/eval/token",
      profile: "/api/profile/me",
      addresses: "/api/profile/addresses",
      restaurants: "/api/restaurants",
      cart: "/api/cart",
      orders: "/api/orders",
      payments: "/api/payments",
      genie: "/api/genie",
    },
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/eval", evalRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/restaurants", restaurantsRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/payments", paymentsRoutes);
app.use("/api/genie", genieRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
