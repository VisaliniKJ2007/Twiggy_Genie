export type DietType = "VEG" | "EGGETARIAN" | "NONVEG" | "JAIN";
export type VegType = "VEG" | "EGG" | "NONVEG";
export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";
export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED";

export interface Address {
  id: string;
  label: string;
  fullAddress: string;
  city: string;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isDefault: boolean;
  createdAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  diet: DietType;
  allergens: string[];
  budget: number;
  createdAt?: string;
  addresses?: Address[];
}

export interface EtaInfo {
  etaMinutes: number | null;
  prepMinutes: number;
  travelMinutes: number | null;
  distanceKm: number | null;
  speedKmph: number;
  status: "estimated" | "approximate_prep_only" | "unavailable";
  isEstimate: true;
  source: "haversine_estimate" | "prep_only";
  label: string;
}

export interface SafetyResult {
  allowed: boolean;
  code?: string;
  reasons: string[];
  conflictingAllergens: string[];
}

export interface Dish {
  id: string;
  restaurantId?: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  safety?: SafetyResult | null;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrustedDataWarning?: boolean;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  dishCount?: number;
  estimatedPrepMinutes?: number;
  minMatchingDishPrice?: number | null;
  eta?: EtaInfo;
  matchingDishes?: Dish[];
  priceRange?: { min: number; max: number };
}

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

export interface CartItem {
  id: string;
  dishId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  safetyAllowed: boolean;
  safetyReasons: string[];
}

export interface CartView {
  cartId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
    rating: number;
  } | null;
  items: CartItem[];
  pricing: PricingBreakdown;
  eta: EtaInfo | null;
  warnings: string[];
  highValueOrderWarning: boolean;
  snapshotHash: string;
  canCheckout: boolean;
}

export interface OrderPreview {
  confirmationId: string;
  status: string;
  expiresAt: string;
  ttlSeconds: number;
  requiresExplicitConfirmation: boolean;
  highValueApprovalRequired: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    rating: number;
  };
  deliveryAddress: {
    id: string;
    label: string;
    fullAddress: string;
    city: string;
    postalCode?: string | null;
  } | null;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  pricing: PricingBreakdown;
  eta: EtaInfo | null;
  warnings: string[];
}

export interface OrderStatusEvent {
  id: string;
  status: OrderStatus;
  message?: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  userId: string;
  restaurantId: string;
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  estimatedMinutes?: number | null;
  etaStatus?: string | null;
  notes?: string | null;
  paymentStatus: PaymentStatus;
  paymentProvider?: string | null;
  paymentOrderId?: string | null;
  cancelReason?: string | null;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating?: number;
  };
  address?: {
    id: string;
    label: string;
    fullAddress: string;
    city: string;
    postalCode?: string | null;
  } | null;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  statusEvents: OrderStatusEvent[];
}

export interface ToolTraceEvent {
  id: string;
  tool: string;
  label: string;
  status: "running" | "success" | "blocked" | "error";
  durationMs?: number;
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTraceEvent[];
  metadata?: {
    preview?: OrderPreview | null;
    placedOrder?: Order | null;
    recommendedRestaurants?: Restaurant[];
    cartSnapshot?: CartView | null;
  };
  createdAt?: string;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count?: { messages: number };
}

export interface PaymentConfig {
  mode: "razorpay" | "dev_test" | "unavailable";
  razorpayConfigured: boolean;
  webhookConfigured: boolean;
  keyId: string | null;
  currency: string;
  disclaimer: string;
}
