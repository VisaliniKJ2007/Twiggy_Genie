import { env } from "../config/env.js";

export interface PricingBreakdown {
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  taxRatePercent: number;
  total: number;
  freeDeliveryApplied: boolean;
  freeDeliveryThreshold: number;
  currency: "INR";
}

/**
 * Single server-side pricing calculator.
 * Frontend and AI-provided totals/prices are never trusted.
 */
export function calculatePricing(params: {
  items: Array<{ unitPrice: number; quantity: number }>;
  distanceKm?: number | null;
}): PricingBreakdown {
  const itemCount = params.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = params.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  if (subtotal <= 0) {
    return {
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      tax: 0,
      taxRatePercent: env.TAX_RATE_PERCENT,
      total: 0,
      freeDeliveryApplied: false,
      freeDeliveryThreshold: env.FREE_DELIVERY_THRESHOLD,
      currency: "INR",
    };
  }

  const freeDeliveryApplied = subtotal >= env.FREE_DELIVERY_THRESHOLD;
  let deliveryFee = 0;

  if (!freeDeliveryApplied) {
    const distanceComponent =
      typeof params.distanceKm === "number" && Number.isFinite(params.distanceKm)
        ? Math.min(80, Math.round(params.distanceKm * env.DELIVERY_PER_KM_FEE))
        : 15; // flat base estimate when coordinates unavailable
    deliveryFee = env.DELIVERY_BASE_FEE + distanceComponent;
  }

  const tax = Math.round((subtotal * env.TAX_RATE_PERCENT) / 100);
  const total = subtotal + deliveryFee + tax;

  return {
    itemCount,
    subtotal,
    deliveryFee,
    tax,
    taxRatePercent: env.TAX_RATE_PERCENT,
    total,
    freeDeliveryApplied,
    freeDeliveryThreshold: env.FREE_DELIVERY_THRESHOLD,
    currency: "INR",
  };
}
