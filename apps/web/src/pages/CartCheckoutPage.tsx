import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ArrowRight,
  Clock,
  ShieldAlert,
  Loader2,
  MapPin,
  Lock,
  CheckCircle2,
  CreditCard,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { VegBadge } from "../components/Badges";
import type { Address, Order, OrderPreview, PaymentConfig } from "../types";

export function CartPage() {
  const { cart, refreshCart, setCartState } = useAuth();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const updateQty = async (itemId: string, quantity: number) => {
    setBusyId(itemId);
    setError("");
    try {
      const res = await apiRequest<{ cart: import("../types").CartView }>(
        `/api/cart/items/${itemId}`,
        { method: "PATCH", body: JSON.stringify({ quantity }) }
      );
      setCartState(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update cart");
    } finally {
      setBusyId(null);
    }
  };

  const clearAll = async () => {
    setBusyId("clear");
    setError("");
    try {
      const res = await apiRequest<{ cart: import("../types").CartView }>("/api/cart", {
        method: "DELETE",
      });
      setCartState(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear cart");
    } finally {
      setBusyId(null);
    }
  };

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
        <div className="w-16 h-16 rounded-3xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-zinc-900">Your cart is empty</h1>
        <p className="text-sm text-zinc-500">
          Browse restaurants or ask Genie AI to build a safe, personalized meal for you.
        </p>
        <div className="flex justify-center gap-3">
          <Link
            to="/restaurants"
            className="px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-orange-600 transition-colors"
          >
            Browse restaurants
          </Link>
          <Link
            to="/chat"
            className="px-5 py-2.5 rounded-xl bg-orange-100 text-orange-800 text-sm font-semibold hover:bg-orange-200 transition-colors"
          >
            Ask Genie AI
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-zinc-900">Your Cart</h1>
          {cart.restaurant && (
            <p className="text-sm text-zinc-500 mt-1">
              From{" "}
              <Link to={`/restaurants/${cart.restaurant.id}`} className="font-semibold text-orange-600 hover:underline">
                {cart.restaurant.name}
              </Link>{" "}
              ({cart.restaurant.city})
            </p>
          )}
        </div>
        <button
          disabled={busyId === "clear"}
          onClick={clearAll}
          className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" /> Clear cart
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {cart.warnings.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-1.5">
          {cart.warnings.map((w, idx) => (
            <p key={idx} className="text-xs font-medium text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              {w}
            </p>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {cart.items.map((item) => (
            <div
              key={item.id}
              className={`rounded-2xl bg-white border p-4 flex items-center justify-between gap-4 ${
                item.safetyAllowed ? "border-zinc-200/80" : "border-rose-300 bg-rose-50/40"
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <VegBadge vegType={item.vegType} jainFriendly={item.jainFriendly} />
                <h3 className="font-semibold text-zinc-900 truncate">{item.name}</h3>
                <div className="text-xs text-zinc-500">₹{item.unitPrice} each</div>
                {!item.safetyAllowed && (
                  <p className="text-xs text-rose-700 flex items-center gap-1 font-medium">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {item.safetyReasons.join(" ")}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="inline-flex items-center rounded-xl border border-zinc-200 bg-zinc-50">
                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateQty(item.id, item.quantity - 1)}
                    className="p-2 hover:bg-zinc-200/70 rounded-l-xl cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateQty(item.id, item.quantity + 1)}
                    className="p-2 hover:bg-zinc-200/70 rounded-r-xl cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="w-16 text-right font-display font-bold text-zinc-900">
                  ₹{item.lineTotal}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-orange-100 shadow-sm p-6 space-y-4">
          <h2 className="font-display font-bold text-lg">Bill Summary (Server-calculated)</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-zinc-600">
              <span>Subtotal ({cart.pricing.itemCount} items)</span>
              <span>₹{cart.pricing.subtotal}</span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>Delivery fee</span>
              <span>
                {cart.pricing.freeDeliveryApplied ? (
                  <span className="text-emerald-600 font-semibold">FREE</span>
                ) : (
                  `₹${cart.pricing.deliveryFee}`
                )}
              </span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>GST ({cart.pricing.taxRatePercent}%)</span>
              <span>₹{cart.pricing.tax}</span>
            </div>
            <div className="border-t border-zinc-100 pt-3 flex justify-between font-display font-extrabold text-lg text-zinc-900">
              <span>Total</span>
              <span>₹{cart.pricing.total}</span>
            </div>
          </div>

          {cart.eta && (
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-xs text-zinc-600 flex items-start gap-2">
              <Clock className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
              <span>{cart.eta.label}</span>
            </div>
          )}

          <button
            disabled={!cart.canCheckout}
            onClick={() => navigate("/checkout")}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-semibold shadow-md hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            Proceed to Checkout Preview <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function CheckoutPage() {
  const { user, cart, refreshCart } = useAuth();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [notes, setNotes] = useState("");
  const [explicitChecked, setExplicitChecked] = useState(false);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void refreshCart();
    apiRequest<{ addresses: Address[] }>("/api/profile/addresses")
      .then((res) => {
        setAddresses(res.addresses ?? []);
        const def = res.addresses?.find((a) => a.isDefault) ?? res.addresses?.[0];
        if (def) setSelectedAddressId(def.id);
      })
      .catch(() => {});
    apiRequest<{ payment: PaymentConfig }>("/api/payments/config")
      .then((res) => setPaymentConfig(res.payment))
      .catch(() => {});
  }, [refreshCart]);

  const generatePreview = async () => {
    setError("");
    setLoadingPreview(true);
    setExplicitChecked(false);
    setHighValueChecked(false);
    try {
      const res = await apiRequest<{ preview: OrderPreview }>("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify(selectedAddressId ? { addressId: selectedAddressId } : {}),
      });
      setPreview(res.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate preview");
    } finally {
      setLoadingPreview(false);
    }
  };

  const confirmAndPlace = async () => {
    if (!preview) return;
    if (!explicitChecked) {
      setError("Please check the explicit confirmation box before placing your order.");
      return;
    }
    if (preview.highValueApprovalRequired && !highValueChecked) {
      setError("This order exceeds ₹2,000. Please approve the high-value total to continue.");
      return;
    }
    setError("");
    setPlacing(true);
    try {
      const res = await apiRequest<{ order: Order }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          notes: notes.trim() || undefined,
          acknowledgeHighValue: highValueChecked,
        }),
      });
      await refreshCart();
      navigate(`/orders/${res.order.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setPlacing(false);
    }
  };

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="font-semibold text-zinc-800">No items in cart to check out.</p>
        <Link to="/restaurants" className="text-orange-600 underline text-sm">
          Browse restaurants →
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-zinc-900">
          Secure Checkout Preview
        </h1>
        <p className="text-sm text-zinc-500 mt-1">
          Step 1: Generate a single-use server confirmation ID • Step 2: Explicitly approve & place order.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Delivery address */}
      <div className="rounded-3xl bg-white border border-zinc-200/80 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-lg flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange-500" /> Delivery Address
          </h2>
          <Link to="/profile" className="text-xs font-semibold text-orange-600 hover:underline">
            Manage addresses
          </Link>
        </div>

        {addresses.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No saved address yet. You can still preview (ETA will be prep-only), or{" "}
            <Link to="/profile" className="text-orange-600 underline">add an address with coordinates</Link>.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {addresses.map((addr) => (
              <button
                key={addr.id}
                type="button"
                onClick={() => {
                  setSelectedAddressId(addr.id);
                  setPreview(null);
                }}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                  selectedAddressId === addr.id
                    ? "border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20"
                    : "border-zinc-200 hover:bg-zinc-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{addr.label}</span>
                  {addr.isDefault && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                      DEFAULT
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-600 mt-1">{addr.fullAddress}, {addr.city}</p>
                {addr.latitude !== null && addr.longitude !== null && (
                  <p className="text-[11px] text-zinc-400 mt-1 font-mono">
                    {addr.latitude?.toFixed(4)}, {addr.longitude?.toFixed(4)}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-zinc-600 mb-1">Delivery instructions (optional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            placeholder="e.g., Less spicy, leave at door"
            className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 text-sm"
          />
        </div>
      </div>

      {/* Payment mode info */}
      {paymentConfig && (
        <div className="rounded-2xl bg-white border border-zinc-200/80 p-4 flex items-start gap-3">
          <CreditCard className="w-5 h-5 text-zinc-500 shrink-0 mt-0.5" />
          <div className="text-xs text-zinc-600">
            <span className="font-bold text-zinc-900 uppercase">
              Payment Mode: {paymentConfig.mode.replace("_", " ")}
            </span>
            <p className="mt-0.5">{paymentConfig.disclaimer}</p>
          </div>
        </div>
      )}

      {/* Step 1: Preview */}
      {!preview ? (
        <div className="rounded-3xl bg-white border border-orange-100 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <div className="font-display font-bold text-lg">
              Ready to validate {cart.pricing.itemCount} items?
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Server rechecks {user?.diet} diet, allergen exclusions, open status & prices.
            </p>
          </div>
          <button
            disabled={loadingPreview}
            onClick={generatePreview}
            className="px-6 py-3 rounded-2xl bg-zinc-900 text-white font-semibold hover:bg-orange-600 transition-colors flex items-center gap-2 cursor-pointer"
          >
            {loadingPreview ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            Generate Order Preview
          </button>
        </div>
      ) : (
        <div className="rounded-3xl bg-white border-2 border-emerald-500/40 shadow-lg p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Preview Validated
              </div>
              <h2 className="font-display text-xl font-extrabold text-zinc-900 mt-2">
                {preview.restaurant.name}
              </h2>
              <p className="text-xs text-zinc-500 font-mono mt-0.5">
                Confirmation ID: {preview.confirmationId}
              </p>
            </div>
            <div className="text-right text-xs text-zinc-500">
              <div>Expires at</div>
              <div className="font-semibold text-zinc-800">
                {new Date(preview.expiresAt).toLocaleTimeString()}
              </div>
            </div>
          </div>

          <div className="divide-y divide-zinc-100 border-y border-zinc-100">
            {preview.items.map((item) => (
              <div key={item.dishId} className="py-2.5 flex justify-between text-sm">
                <span>{item.quantity}× {item.name}</span>
                <span className="font-semibold">₹{item.lineTotal}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-zinc-600"><span>Subtotal</span><span>₹{preview.pricing.subtotal}</span></div>
            <div className="flex justify-between text-zinc-600"><span>Delivery</span><span>{preview.pricing.freeDeliveryApplied ? "FREE" : `₹${preview.pricing.deliveryFee}`}</span></div>
            <div className="flex justify-between text-zinc-600"><span>Tax ({preview.pricing.taxRatePercent}%)</span><span>₹{preview.pricing.tax}</span></div>
            <div className="flex justify-between font-display font-extrabold text-xl pt-2"><span>Total</span><span>₹{preview.pricing.total}</span></div>
          </div>

          {preview.eta && (
            <div className="text-xs text-zinc-600 bg-zinc-50 rounded-xl p-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-500 shrink-0" />
              {preview.eta.label}
            </div>
          )}

          {preview.highValueApprovalRequired && (
            <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={highValueChecked}
                onChange={(e) => setHighValueChecked(e.target.checked)}
                className="mt-0.5 accent-amber-600"
              />
              <span>
                <strong>High-value approval required:</strong> This order total of{" "}
                <strong>₹{preview.pricing.total}</strong> exceeds ₹2,000. I explicitly approve placing this order.
              </span>
            </label>
          )}

          <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 cursor-pointer">
            <input
              type="checkbox"
              checked={explicitChecked}
              onChange={(e) => setExplicitChecked(e.target.checked)}
              className="mt-0.5 accent-emerald-600"
            />
            <span>
              I have reviewed the restaurant, items, dietary warnings, ETA, and total of{" "}
              <strong>₹{preview.pricing.total}</strong> and explicitly confirm placing this order.
            </span>
          </label>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={generatePreview}
              className="px-4 py-3 rounded-2xl border border-zinc-200 text-sm font-semibold hover:bg-zinc-50 cursor-pointer"
            >
              Refresh preview
            </button>
            <button
              disabled={placing || !explicitChecked || (preview.highValueApprovalRequired && !highValueChecked)}
              onClick={confirmAndPlace}
              className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold shadow-md hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {placing && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm & Place Order (₹{preview.pricing.total})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
