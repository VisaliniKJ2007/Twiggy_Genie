
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";

const router = Router();

const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  city: z.string().trim().min(2).max(100),
  budget: z.number().int().min(1).max(100000).default(500),
});

router.post("/token", async (req, res) => {
  const profile = profileSchema.parse(req.body);

  const dietMapping = {
    veg: "VEG",
    jain: "JAIN",
    eggetarian: "EGGETARIAN",
    nonveg: "NONVEG",
  } as const;

  const userIdSeed = randomUUID();
  const email = `eval-${userIdSeed}@evaluation.twiggy.local`;
  const passwordHash = await bcrypt.hash(randomUUID(), 10);

  const user = await prisma.user.create({
    data: {
      name: "Evaluation User",
      email,
      passwordHash,
      diet: dietMapping[profile.diet],
      allergens: [...new Set(profile.allergens)],
      budget: profile.budget,
      addresses: {
        create: {
          label: "Evaluation City",
          fullAddress: profile.city,
          city: profile.city,
          isDefault: true,
        },
      },
    },
  });

  const token = jwt.sign(
    { userId: user.id },
    env.JWT_SECRET,
    {
      subject: user.id,
      expiresIn: "12h",
    }
  );

  res.status(201).json({ token });
});

export default router;
