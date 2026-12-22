import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { env } from "../config/env.js";
import { registerOrderEventEmitter } from "../services/order.service.js";
import { logStructured } from "../services/audit.service.js";

let ioInstance: SocketIOServer | null = null;

export function attachSocketIO(httpServer: HttpServer): SocketIOServer {
  const allowedOrigins = env.CORS_ORIGIN.split(",").map((o) => o.trim());

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use((socket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : undefined) ??
        (socket.handshake.headers.authorization?.startsWith("Bearer ")
          ? socket.handshake.headers.authorization.slice(7).trim()
          : undefined);

      if (!authToken) {
        return next(new Error("Authentication token required"));
      }

      const payload = jwt.verify(authToken, env.JWT_SECRET) as JwtPayload;
      const userId =
        typeof payload.userId === "string"
          ? payload.userId
          : typeof payload.sub === "string"
            ? payload.sub
            : undefined;

      if (!userId) {
        return next(new Error("Invalid authentication token"));
      }

      socket.data.userId = userId;
      return next();
    } catch {
      return next(new Error("Invalid or expired authentication token"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    const room = `user:${userId}`;
    socket.join(room);
    logStructured("info", "socket_connected", { socketId: socket.id });

    socket.on("disconnect", () => {
      logStructured("info", "socket_disconnected", { socketId: socket.id });
    });
  });

  registerOrderEventEmitter((userId, event, payload) => {
    io.to(`user:${userId}`).emit(event, payload);
  });

  ioInstance = io;
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

export function closeSocketIO() {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
}
