import { env } from "../config/env.js";

export interface Coordinates {
  lat: number;
  lng: number;
}

export type EtaStatus =
  | "estimated"
  | "approximate_prep_only"
  | "unavailable";

export interface EtaResult {
  etaMinutes: number | null;
  prepMinutes: number;
  travelMinutes: number | null;
  distanceKm: number | null;
  speedKmph: number;
  status: EtaStatus;
  isEstimate: true;
  source: "haversine_estimate" | "prep_only";
  label: string;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in km between two WGS84 points using Haversine.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Reusable ETA estimator:
 *   ETA = Preparation Time + Estimated Travel Time
 *
 * Clearly marks output as an estimate (not live traffic or courier GPS).
 * When delivery coordinates are missing, does NOT fabricate a distance-based ETA.
 */
export function estimateDeliveryEta(params: {
  prepMinutes: number;
  restaurantCoords: Coordinates;
  deliveryCoords?: { lat: number | null | undefined; lng: number | null | undefined } | null;
  speedKmph?: number;
}): EtaResult {
  const speedKmph = params.speedKmph ?? env.AVG_DELIVERY_SPEED_KMPH;
  const prepMinutes = Math.max(0, Math.round(params.prepMinutes));

  const hasDeliveryCoords =
    params.deliveryCoords !== null &&
    params.deliveryCoords !== undefined &&
    typeof params.deliveryCoords.lat === "number" &&
    typeof params.deliveryCoords.lng === "number" &&
    Number.isFinite(params.deliveryCoords.lat) &&
    Number.isFinite(params.deliveryCoords.lng);

  if (!hasDeliveryCoords) {
    return {
      etaMinutes: null,
      prepMinutes,
      travelMinutes: null,
      distanceKm: null,
      speedKmph,
      status: "approximate_prep_only",
      isEstimate: true,
      source: "prep_only",
      label: `~${prepMinutes} min kitchen prep (delivery coordinates unavailable for travel-time ETA)`,
    };
  }

  const distanceKm = haversineDistanceKm(params.restaurantCoords, {
    lat: params.deliveryCoords!.lat!,
    lng: params.deliveryCoords!.lng!,
  });

  // Apply 1.25 road-distance factor over straight-line Haversine distance, minimum 4 min travel.
  const effectiveRoadKm = distanceKm * 1.25;
  const rawTravelMin = (effectiveRoadKm / speedKmph) * 60;
  const travelMinutes = Math.max(4, Math.ceil(rawTravelMin));
  const etaMinutes = prepMinutes + travelMinutes;

  return {
    etaMinutes,
    prepMinutes,
    travelMinutes,
    distanceKm,
    speedKmph,
    status: "estimated",
    isEstimate: true,
    source: "haversine_estimate",
    label: `Estimated ${etaMinutes} min (${prepMinutes} min prep + ${travelMinutes} min est. travel for ${distanceKm} km)`,
  };
}
