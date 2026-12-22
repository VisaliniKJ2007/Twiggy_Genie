import { createServer } from "node:http";
import app from "./app.js";
import { env, getAiConfigStatus, getPaymentConfigStatus } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { attachSocketIO, closeSocketIO } from "./realtime/socket.js";
import {
  startOrderSimulator,
  stopOrderSimulator,
} from "./services/order-simulator.service.js";
import { logStructured } from "./services/audit.service.js";

async function startServer() {
  try {
    await prisma.$connect();

    const httpServer = createServer(app);
    attachSocketIO(httpServer);
    startOrderSimulator();

    httpServer.listen(env.PORT, () => {
      const ai = getAiConfigStatus();
      const payment = getPaymentConfigStatus();
      console.log("------------------------------------");
      console.log("       TWIGGY GENIE API");
      console.log("------------------------------------");
      console.log(`Environment: ${env.NODE_ENV}`);
      console.log(`Port: ${env.PORT}`);
      console.log(`Health: http://localhost:${env.PORT}/api/health`);
      console.log(`Database: Connected`);
      console.log(`Socket.IO: Enabled (JWT-authenticated)`);
      console.log(`Order Simulator: ${env.ORDER_SIMULATOR_ENABLED ? `Enabled (${env.ORDER_SIMULATOR_INTERVAL_MS}ms)` : "Disabled"}`);
      console.log(`AI Provider: ${ai.activeProvider ?? `${ai.configuredProvider} (missing key)`} / ${ai.model}`);
      console.log(`Payment Mode: ${payment.mode}`);
      console.log("------------------------------------");
    });

    let shuttingDown = false;

    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;

      logStructured("info", "server_shutdown_initiated", { signal });
      stopOrderSimulator();
      closeSocketIO();

      httpServer.close(async (error) => {
        if (error) {
          logStructured("error", "http_server_shutdown_error", {
            error: error.message,
          });
          process.exitCode = 1;
        }

        await prisma.$disconnect();
        process.exit();
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("Failed to start Twiggy Genie API:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

startServer();
