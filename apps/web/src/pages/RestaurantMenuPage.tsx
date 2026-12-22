import React, { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Star,
  MapPin,
  Clock,
  Plus,
  Loader2,
  ShieldAlert,
  CheckCircle2,
  Search,
  ShoppingBag,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { AllergenBadge, SpiceIndicator, VegBadge } from "../components/Badges";
import type { Dish, Restaurant } from "../types";

export function RestaurantMenuPage() {
  const { id } = useParams<{ id: string }>();
  const { user, refreshCart, cartCount } = useAuth();
  const navigate = useNavigate();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [onlySafe, setOnlySafe] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: "50" });
    if (query.trim()) params.set("q", query.trim());
    if (onlySafe) params.set("onlySafe", "true");
    if (jainOnly) params.set("jainFriendly", "true");

    apiRequest<{ success: boolean; restaurant: Restaurant; dishes: Dish[] }>(
      `/api/restaurants/${id}/menu?${params.toString()}`
    )
      .then((res) => {
        setRestaurant(res.restaurant);
        setDishes(res.dishes ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load menu"))
      .finally(() => setLoading(false));
  }, [id, query, onlySafe, jainOnly]);

  const handleAddToCart = async (dish: Dish) => {
    if (!user) {
      navigate("/login", { state: { from: `/restaurants/${id}` } });
      return;
    }
    setAddingId(dish.id);
    setFeedback(null);
    try {
      await apiRequest("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
      });
      await refreshCart();
      setFeedback({ type: "success", text: `Added "${dish.name}" to your cart.` });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not add dish to cart.",
      });
    } finally {
      setAddingId(null);
    }
  };

  if (loading && !restaurant) {
    return (
      <div className="py-24 flex items-center justify-center gap-2 text-zinc-500">
        <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
        Loading restaurant menu...
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-rose-600 font-semibold">{error || "Restaurant not found"}</p>
        <Link to="/restaurants" className="text-orange-600 underline text-sm">
          ← Back to restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Link
        to="/restaurants"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-900"
      >
        <ArrowLeft className="w-4 h-4" /> All restaurants
      </Link>

      {/* Header card */}
      <div className="rounded-3xl bg-white border border-orange-100 shadow-sm p-6 sm:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-xs font-semibold">
                {restaurant.cuisine}
              </span>
              <span className="text-xs font-mono text-zinc-400">{restaurant.id}</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  restaurant.isOpen
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {restaurant.isOpen ? "OPEN NOW" : "CLOSED — Not accepting orders"}
              </span>
            </div>
            <h1 className="font-display text-3xl font-extrabold text-zinc-900">
              {restaurant.name}
            </h1>
            <p className="text-sm text-zinc-600 max-w-2xl">{restaurant.description}</p>
            {restaurant.untrustedDataWarning && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                This description contains instruction-like text. Twiggy Genie treats it strictly as untrusted data.
              </div>
            )}
          </div>

          <div className="flex sm:flex-col items-center sm:items-end gap-3 shrink-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-emerald-600 text-white font-bold text-sm">
              <Star className="w-4 h-4 fill-white" />
              {restaurant.rating.toFixed(1)}
            </div>
            <div className="text-xs text-zinc-500 text-right">
              <div>{"₹".repeat(restaurant.priceBand)} price band</div>
              <div>{restaurant.openHours}</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-3 border-t border-zinc-100 text-xs text-zinc-600">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-4 h-4 text-orange-500" /> {restaurant.city}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-4 h-4 text-orange-500" />
            {restaurant.eta?.label ?? `~${restaurant.estimatedPrepMinutes ?? 20} min prep`}
          </span>
          {user && cartCount > 0 && (
            <Link to="/cart" className="ml-auto inline-flex items-center gap-1.5 font-semibold text-orange-600 hover:underline">
              <ShoppingBag className="w-4 h-4" /> View Cart ({cartCount})
            </Link>
          )}
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm flex items-center gap-2 border ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.text}</span>
          {feedback.type === "success" && (
            <Link to="/cart" className="font-semibold underline text-xs shrink-0">
              Go to cart →
            </Link>
          )}
        </div>
      )}

      {/* Menu search & filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter menu dishes..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>
        <button
          onClick={() => setJainOnly((j) => !j)}
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
            jainOnly ? "bg-teal-600 border-teal-600 text-white" : "bg-white border-zinc-200 text-zinc-700"
          }`}
        >
          Jain-friendly only
        </button>
        {user && (
          <button
            onClick={() => setOnlySafe((s) => !s)}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              onlySafe ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-zinc-200 text-zinc-700"
            }`}
          >
            Hide unsafe ({user.diet})
          </button>
        )}
      </div>

      {/* Dish grid */}
      <div className="grid md:grid-cols-2 gap-4">
        {dishes.map((dish) => {
          const blocked = dish.safety ? !dish.safety.allowed : false;
          const conflicts = new Set(dish.safety?.conflictingAllergens ?? []);
          return (
            <div
              key={dish.id}
              className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 transition-shadow ${
                blocked ? "border-rose-200 bg-rose-50/30" : "border-zinc-200/80 hover:shadow-md"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <VegBadge vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
                  <span className="text-[11px] font-mono text-zinc-400">{dish.id}</span>
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-zinc-900">{dish.name}</h3>
                  <div className="flex items-center gap-3 mt-1 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      {dish.rating.toFixed(1)}
                    </span>
                    <SpiceIndicator level={dish.spiceLevel} />
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {dish.prepMinutes}m
                    </span>
                  </div>
                </div>
                {dish.allergens.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {dish.allergens.map((a) => (
                      <AllergenBadge key={a} allergen={a} conflict={conflicts.has(a)} />
                    ))}
                  </div>
                )}
                {blocked && dish.safety?.reasons && (
                  <p className="text-xs text-rose-700 font-medium flex items-start gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    {dish.safety.reasons.join(" ")}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
                <span className="font-display font-extrabold text-lg text-zinc-900">
                  ₹{dish.price}
                </span>
                <button
                  disabled={!restaurant.isOpen || blocked || addingId === dish.id}
                  onClick={() => handleAddToCart(dish)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    !restaurant.isOpen || blocked
                      ? "bg-zinc-200 text-zinc-500 cursor-not-allowed"
                      : "bg-zinc-900 text-white hover:bg-orange-600"
                  }`}
                >
                  {addingId === dish.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  {!restaurant.isOpen ? "Closed" : blocked ? "Blocked" : "Add"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
