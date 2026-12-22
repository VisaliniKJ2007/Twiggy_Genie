import type { OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { advanceOrderStatus } from "./order.service.js";
import { logStructured } from "./audit.service.js";

const NEXT_SIMULATED_STATUS: Partial<Record<OrderStatus, { next: OrderStatus; message: string }>> = {
  PLACED: {
    next: "ACCEPTED",
    message: "Restaurant accepted your order. [Simulated progress]",
  },
  ACCEPTED: {
    next: "PREPARING",
    message: "Kitchen is preparing your dishes fresh. [Simulated progress]",
  },
  PREPARING: {
    next: "OUT_FOR_DELIVERY",
    message: "Delivery partner picked up your order and is on the way. [Simulated progress]",
  },
  OUT_FOR_DELIVERY: {
    next: "DELIVERED",
    message: "Order delivered! Enjoy your meal. [Simulated progress]",
  },
};

let simulatorTimer: NodeJS.Timeout | null = null;
let ticking = false;

export async function runOrderSimulatorTick(): Promise<number> {
  if (ticking) return 0;
  ticking = true;
  let advancedCount = 0;

  try {
    const cutoff = new Date(Date.now() - env.ORDER_SIMULATOR_INTERVAL_MS);
    const activeOrders = await prisma.order.findMany({
      where: {
        isSimulated: true,
        status: { in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"] },
        updatedAt: { lte: cutoff },
      },
      select: { id: true, status: true },
      take: 25,
      orderBy: { updatedAt: "asc" },
    });

    for (const order of activeOrders) {
      const transition = NEXT_SIMULATED_STATUS[order.status];
      if (!transition) continue;
      try {
        const updated = await advanceOrderStatus(
          order.id,
          transition.next,
          transition.message
        );
        if (updated) advancedCount++;
      } catch (err) {
        logStructured("warn", "order_simulator_transition_skipped", {
          orderId: order.id,
          from: order.status,
          error: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  } finally {
    ticking = false;
  }

  return advancedCount;
}

export function startOrderSimulator() {
  if (!env.ORDER_SIMULATOR_ENABLED || env.NODE_ENV === "test") {
    logStructured("info", "order_simulator_disabled");
    return;
  }
  if (simulatorTimer) return;

  simulatorTimer = setInterval(() => {
    void runOrderSimulatorTick().catch((err) => {
      logStructured("error", "order_simulator_tick_failed", {
        error: err instanceof Error ? err.message : "unknown",
      });
    });
  }, Math.max(5000, env.ORDER_SIMULATOR_INTERVAL_MS));

  simulatorTimer.unref?.();
  logStructured("info", "order_simulator_started", {
    intervalMs: env.ORDER_SIMULATOR_INTERVAL_MS,
  });
}

export function stopOrderSimulator() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}
