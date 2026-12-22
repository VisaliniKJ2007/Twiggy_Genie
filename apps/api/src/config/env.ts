import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dir, "../../.env") });
dotenv.config(); // fallback: allow process-level env overrides

const booleanFromEnv = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),
  API_PORT: z.coerce.number().int().positive().optional(),

  DATABASE_URL: z.string().url(),

  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("12h"),

  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  FRONTEND_URL: z.string().default("http://localhost:5173"),

  // MCP Server
  MCP_PORT: z.coerce.number().int().positive().default(5001),
  MCP_PUBLIC_URL: z.string().default("http://localhost:5001/mcp"),
  MCP_INTERNAL_URL: z.string().optional(),

  // AI Provider (Groq default)
  AI_PROVIDER: z.enum(["groq", "openai"]).default("groq"),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
  GROQ_BASE_URL: z.string().default("https://api.groq.com/openai/v1"),
  GROQ_INPUT_COST_PER_1M: z.coerce.number().nonnegative().optional(),
  GROQ_OUTPUT_COST_PER_1M: z.coerce.number().nonnegative().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),

  // Payments (Razorpay)
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  PAYMENT_MODE: z.enum(["auto", "razorpay", "dev_test", "disabled"]).default("auto"),

  // Pricing, ETA, Confirmation, Simulator
  AVG_DELIVERY_SPEED_KMPH: z.coerce.number().positive().default(24),
  DELIVERY_BASE_FEE: z.coerce.number().int().nonnegative().default(25),
  DELIVERY_PER_KM_FEE: z.coerce.number().int().nonnegative().default(8),
  FREE_DELIVERY_THRESHOLD: z.coerce.number().int().nonnegative().default(699),
  TAX_RATE_PERCENT: z.coerce.number().nonnegative().max(30).default(5),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  HIGH_VALUE_ORDER_THRESHOLD: z.coerce.number().int().positive().default(2000),
  ORDER_SIMULATOR_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === "true" || v === "1")),
  ORDER_SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(1000).default(15000),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(40),
  _BOOL_UNUSED: booleanFromEnv.optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  console.error(
    result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }))
  );
  process.exit(1);
}

const parsed = result.data;

export const env = {
  ...parsed,
  PORT: parsed.API_PORT ?? parsed.PORT,
};

export function getAiConfigStatus() {
  const groqConfigured = Boolean(env.GROQ_API_KEY && env.GROQ_API_KEY.trim().length > 0);
  const openaiConfigured = Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 0);
  const activeProvider =
    env.AI_PROVIDER === "groq"
      ? groqConfigured
        ? "groq"
        : null
      : openaiConfigured
        ? "openai"
        : null;

  return {
    configuredProvider: env.AI_PROVIDER,
    activeProvider,
    model: env.AI_PROVIDER === "groq" ? env.GROQ_MODEL : env.OPENAI_MODEL,
    groqConfigured,
    openaiConfigured,
  };
}

export function getPaymentConfigStatus() {
  const razorpayConfigured = Boolean(
    env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim()
  );
  const webhookConfigured = Boolean(env.RAZORPAY_WEBHOOK_SECRET?.trim());

  let mode: "razorpay" | "dev_test" | "unavailable" = "unavailable";
  if (env.PAYMENT_MODE === "disabled") {
    mode = "unavailable";
  } else if (env.PAYMENT_MODE === "razorpay") {
    mode = razorpayConfigured ? "razorpay" : "unavailable";
  } else if (env.PAYMENT_MODE === "dev_test") {
    mode = env.NODE_ENV === "production" ? "unavailable" : "dev_test";
  } else {
    // auto
    if (razorpayConfigured) {
      mode = "razorpay";
    } else if (env.NODE_ENV !== "production") {
      mode = "dev_test";
    }
  }

  return {
    mode,
    razorpayConfigured,
    webhookConfigured,
    keyId: razorpayConfigured ? env.RAZORPAY_KEY_ID : null,
  };
}
