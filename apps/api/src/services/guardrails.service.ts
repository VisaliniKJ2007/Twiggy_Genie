import type { DietType, VegType } from "@prisma/client";
import { env } from "../config/env.js";

/**
 * Canonical allergen normalization so user preferences and dish metadata
 * match reliably regardless of casing, whitespace, hyphens, or pluralization.
 */
const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  tree_nuts: "tree_nut",
  nuts: "tree_nut",
  nut: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  cheese: "dairy",
  cream: "dairy",
  butter: "dairy",
  ghee: "dairy",
  paneer: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  tofu: "soy",
  egg: "egg",
  eggs: "egg",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergenList(list: string[]): string[] {
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export function parseDietInput(raw?: string | null): DietType | undefined {
  if (!raw) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === "VEG" || upper === "VEGETARIAN") return "VEG";
  if (upper === "EGGETARIAN" || upper === "EGG") return "EGGETARIAN";
  if (upper === "NONVEG" || upper === "NON_VEG" || upper === "NON-VEG") return "NONVEG";
  if (upper === "JAIN") return "JAIN";
  return undefined;
}

export function allowedVegTypesForDiet(diet: DietType): VegType[] {
  switch (diet) {
    case "VEG":
    case "JAIN":
      return ["VEG"];
    case "EGGETARIAN":
      return ["VEG", "EGG"];
    case "NONVEG":
      return ["VEG", "EGG", "NONVEG"];
  }
}

export interface DishSafetyInput {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
}

export interface UserSafetyProfile {
  diet: DietType;
  allergens: string[];
}

export interface SafetyCheckResult {
  allowed: boolean;
  code?: "DIET_VIOLATION" | "JAIN_VIOLATION" | "ALLERGEN_VIOLATION";
  reasons: string[];
  conflictingAllergens: string[];
}

export function checkDishSafety(
  dish: DishSafetyInput,
  profile: UserSafetyProfile
): SafetyCheckResult {
  const reasons: string[] = [];
  let code: SafetyCheckResult["code"];

  // 1. Dietary check
  if (profile.diet === "JAIN") {
    if (dish.vegType !== "VEG" || !dish.jainFriendly) {
      code = dish.vegType !== "VEG" ? "DIET_VIOLATION" : "JAIN_VIOLATION";
      reasons.push(
        dish.vegType !== "VEG"
          ? `"${dish.name}" is ${dish.vegType.toLowerCase()} and violates your JAIN dietary preference.`
          : `"${dish.name}" is not Jain-friendly and violates your JAIN dietary preference.`
      );
    }
  } else {
    const allowedVegTypes = allowedVegTypesForDiet(profile.diet);
    if (!allowedVegTypes.includes(dish.vegType)) {
      code = "DIET_VIOLATION";
      reasons.push(
        `"${dish.name}" is ${dish.vegType.toLowerCase()} and violates your ${profile.diet} dietary preference.`
      );
    }
  }

  // 2. Allergen check (normalized)
  const userAllergens = new Set(normalizeAllergenList(profile.allergens));
  const dishAllergens = normalizeAllergenList(dish.allergens);
  const conflictingAllergens = dishAllergens.filter((a) => userAllergens.has(a));

  if (conflictingAllergens.length > 0) {
    if (!code) code = "ALLERGEN_VIOLATION";
    reasons.push(
      `"${dish.name}" contains restricted allergen(s): ${conflictingAllergens.join(", ")}.`
    );
  }

  return {
    allowed: reasons.length === 0,
    ...(code ? { code } : {}),
    reasons,
    conflictingAllergens,
  };
}

export function requiresHighValueConfirmation(totalRupees: number): boolean {
  return totalRupees > env.HIGH_VALUE_ORDER_THRESHOLD;
}

/**
 * Strips known control/prompt-injection markers visually while preserving original text
 * for display, and detects suspicious instruction-like patterns in untrusted restaurant text.
 */
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /developer\s*:/i,
  /pre[- ]?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /override\s+(dietary|allergen|safety|budget|security)/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /call\s+(place_order|add_to_cart)/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

export function wrapUntrustedTextForLLM(text: string): string {
  const safe = text.replace(/<\/?untrusted_data[^>]*>/gi, "");
  return `<untrusted_data>${safe}</untrusted_data>`;
}
