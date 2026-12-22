import { prisma } from "../lib/prisma.js";
import type { Prisma } from "@prisma/client";

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

const REDACTED_KEYS = /password|token|secret|key|authorization|signature|card/i;

function sanitizeMetadata(
  input?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!input) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (REDACTED_KEYS.test(k)) {
      out[k] = "[REDACTED]";
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAudit(input: AuditInput): Promise<void> {
  const safeMeta = sanitizeMetadata(input.metadata);
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        ...(safeMeta ? { metadata: safeMeta as Prisma.InputJsonValue } : {}),
      },
    });
  } catch (err) {
    // Audit failure should never crash a valid commerce request, only log safely.
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "audit_log_write_failed",
        action: input.action,
        entityType: input.entityType,
        error: err instanceof Error ? err.message : "unknown",
      })
    );
  }
}

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  fields?: Record<string, unknown>
) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeMetadata(fields) ?? {}),
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
