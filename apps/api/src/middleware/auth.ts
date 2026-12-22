
import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { env } from "../config/env.js";

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({
      success: false,
      error: "Authentication token is required",
    });
    return;
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    res.status(401).json({
      success: false,
      error: "Authentication token is empty",
    });
    return;
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;

    const userId =
      typeof payload.userId === "string"
        ? payload.userId
        : typeof payload.sub === "string"
          ? payload.sub
          : undefined;

    if (!userId) {
      res.status(401).json({
        success: false,
        error: "Invalid authentication token",
      });
      return;
    }

    req.user = { userId };
    next();
  } catch {
    res.status(401).json({
      success: false,
      error: "Invalid or expired authentication token",
    });
  }
}

export function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    next();
    return;
  }

  const token = authorization.slice(7).trim();
  if (!token) {
    next();
    return;
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    const userId =
      typeof payload.userId === "string"
        ? payload.userId
        : typeof payload.sub === "string"
          ? payload.sub
          : undefined;
    if (userId) {
      req.user = { userId };
    }
  } catch {
    // Ignore invalid optional token on public browsing endpoints.
  }
  next();
}
