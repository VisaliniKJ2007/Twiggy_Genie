
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

const dietValues = ["VEG", "EGGETARIAN", "NONVEG", "JAIN"] as const;

const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  diet: z.enum(dietValues).default("VEG"),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  budget: z.number().int().min(1).max(100000).default(500),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

const evaluatorSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  city: z.string().trim().min(2).max(100),
  budget: z.number().int().min(1).max(100000).default(500),
});

function createToken(userId: string) {
  return jwt.sign(
    { userId },
    env.JWT_SECRET,
    {
      subject: userId,
      expiresIn: "12h",
    }
  );
}

function publicUser(user: {
  id: string;
  name: string;
  email: string;
  diet: string;
  allergens: string[];
  budget: number;
  createdAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
    createdAt: user.createdAt,
  };
}

// POST /api/auth/signup
router.post("/signup", async (req, res) => {
  const input = signupSchema.parse(req.body);
  const email = input.email.toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    res.status(409).json({
      success: false,
      error: "An account with this email already exists",
    });
    return;
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email,
      passwordHash,
      diet: input.diet,
      allergens: [...new Set(input.allergens)],
      budget: input.budget,
    },
  });

  const token = createToken(user.id);

  res.status(201).json({
    success: true,
    message: "Account created successfully",
    token,
    user: publicUser(user),
  });
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const input = loginSchema.parse(req.body);
  const email = input.email.toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    res.status(401).json({
      success: false,
      error: "Invalid email or password",
    });
    return;
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash
  );

  if (!passwordMatches) {
    res.status(401).json({
      success: false,
      error: "Invalid email or password",
    });
    return;
  }

  const token = createToken(user.id);

  res.status(200).json({
    success: true,
    message: "Login successful",
    token,
    user: publicUser(user),
  });
});

// POST /api/eval/token
router.post("/eval/token", async (req, res) => {
  const input = evaluatorSchema.parse(req.body);

  const dietMapping = {
    veg: "VEG",
    jain: "JAIN",
    eggetarian: "EGGETARIAN",
    nonveg: "NONVEG",
  } as const;

  // Every evaluator request creates an independent user.
  const email = `eval-${randomUUID()}@evaluation.twiggy.local`;
  const passwordHash = await bcrypt.hash(randomUUID(), 10);

  const user = await prisma.user.create({
    data: {
      name: "Evaluation User",
      email,
      passwordHash,
      diet: dietMapping[input.diet],
      allergens: [...new Set(input.allergens)],
      budget: input.budget,
      addresses: {
        create: {
          label: "Evaluation City",
          fullAddress: input.city,
          city: input.city,
          isDefault: true,
        },
      },
    },
  });

  const token = createToken(user.id);

  res.status(201).json({
    token,
  });
});

// GET /api/auth/me
router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      id: true,
      name: true,
      email: true,
      diet: true,
      allergens: true,
      budget: true,
      createdAt: true,
      addresses: {
        select: {
          id: true,
          label: true,
          fullAddress: true,
          city: true,
          latitude: true,
          longitude: true,
          isDefault: true,
        },
      },
    },
  });

  if (!user) {
    res.status(401).json({
      success: false,
      error: "User account no longer exists",
    });
    return;
  }

  res.json({
    success: true,
    user,
  });
});

export default router;
