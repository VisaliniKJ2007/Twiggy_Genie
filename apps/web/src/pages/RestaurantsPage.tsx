import React, { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  Star,
  MapPin,
  Clock,
  SlidersHorizontal,
  Loader2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "../api/client";
import type { Restaurant } from "../types";

const CUISINE_GRADIENTS: Record<string, string> = {
  "South Indian": "from-amber-500 to-orange-600",
  "North Indian": "from-orange-500 to-rose-600",
  Biryani: "from-amber-600 to-red-600",
  Chinese: "from-rose-500 to-pink-600",
  "Street Food": "from-yellow-500 to-orange-500",
  Healthy: "from-emerald-500 to-teal-600",
  Desserts: "from-pink-500 to-purple-600",
  Seafood: "from-cyan-500 to-blue-600",
};

export function RestaurantsPage() {
  const [cities, setCities] = useState<string[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [minRating, setMinRating] = useState("");
  const [priceBand, setPriceBand] = useState("");
  const [diet, setDiet] = useState("");
  const [openOnly, setOpenOnly] = useState(false);

  useEffect(() => {
    apiRequest<{ cities: string[]; cuisines: string[] }>("/api/restaurants/meta")
      .then((res) => {
        setCities(res.cities ?? []);
        setCuisines(res.cuisines ?? []);
      })
      .catch(() => {});
  }, []);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (city) params.set("city", city);
    if (cuisine) params.set("cuisine", cuisine);
    if (minRating) params.set("minRating", minRating);
    if (priceBand) params.set("priceBand", priceBand);
    if (diet) params.set("diet", diet);
    if (openOnly) params.set("isOpen", "true");
    params.set("page", String(page));
    params.set("limit", "12");

    try {
      const res = await apiRequest<{
        success: boolean;
        items: Restaurant[];
        pagination: { total: number; totalPages: number };
      }>(`/api/restaurants?${params.toString()}`);
      setRestaurants(res.items ?? []);
      setTotal(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.totalPages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load restaurants");
    } finally {
      setLoading(false);
    }
  }, [query, city, cuisine, minRating, priceBand, diet, openOnly, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRestaurants();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadRestaurants]);

  const resetFilters = () => {
    setQuery("");
    setCity("");
    setCuisine("");
    setMinRating("");
    setPriceBand("");
    setDiet("");
    setOpenOnly(false);
    setPage(1);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-zinc-900">
            Discover Restaurants
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            {total} matching restaurants across India • Filters respect your dietary & allergen profile when signed in.
          </p>
        </div>
        <button
          onClick={resetFilters}
          className="text-xs font-semibold text-orange-600 hover:underline self-start md:self-auto cursor-pointer"
        >
          Reset all filters
        </button>
      </div>

      {/* Filters bar */}
      <div className="rounded-3xl bg-white border border-zinc-200/80 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search restaurants, dishes (e.g., masala dosa, biryani, paneer)..."
            className="w-full pl-11 pr-4 py-3 rounded-2xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-orange-500/40 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <select
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm"
          >
            <option value="">All cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => {
              setCuisine(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm"
          >
            <option value="">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={minRating}
            onChange={(e) => {
              setMinRating(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5+ stars</option>
            <option value="4.0">4.0+ stars</option>
            <option value="3.5">3.5+ stars</option>
          </select>

          <select
            value={priceBand}
            onChange={(e) => {
              setPriceBand(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm"
          >
            <option value="">Any price</option>
            <option value="1">₹ Budget</option>
            <option value="2">₹₹ Moderate</option>
            <option value="3">₹₹₹ Upscale</option>
            <option value="4">₹₹₹₹ Fine</option>
          </select>

          <select
            value={diet}
            onChange={(e) => {
              setDiet(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm"
          >
            <option value="">Diet filter</option>
            <option value="VEG">Veg options</option>
            <option value="JAIN">Jain-friendly</option>
            <option value="EGGETARIAN">Eggetarian</option>
            <option value="NONVEG">All (Non-veg)</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setOpenOnly((o) => !o);
              setPage(1);
            }}
            className={`px-3 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
              openOnly
                ? "bg-emerald-600 border-emerald-600 text-white"
                : "bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Open only
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-20 flex items-center justify-center gap-2 text-zinc-500">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          Loading restaurants...
        </div>
      ) : restaurants.length === 0 ? (
        <div className="py-16 text-center rounded-3xl bg-white border border-dashed border-zinc-300 space-y-2">
          <p className="font-semibold text-zinc-800">No restaurants match your filters.</p>
          <p className="text-sm text-zinc-500">Try broadening your city, cuisine, or budget constraints.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map((r) => {
            const grad = CUISINE_GRADIENTS[r.cuisine] ?? "from-orange-500 to-amber-500";
            return (
              <Link
                key={r.id}
                to={`/restaurants/${r.id}`}
                className={`group rounded-3xl bg-white border overflow-hidden shadow-xs hover:shadow-lg transition-all flex flex-col ${
                  r.isOpen ? "border-zinc-200/80" : "border-zinc-200 opacity-80"
                }`}
              >
                <div className={`h-24 bg-gradient-to-br ${grad} p-4 flex flex-col justify-between text-white`}>
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/25 text-[11px] font-semibold">
                      {r.cuisine}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-zinc-900 text-xs font-bold">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-white/95">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {r.city}
                    </span>
                    <span>{"₹".repeat(r.priceBand)}</span>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-bold text-lg text-zinc-900 group-hover:text-orange-600 transition-colors">
                        {r.name}
                      </h3>
                      <span className="text-[11px] text-zinc-400 font-mono">{r.id}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        r.isOpen
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {r.isOpen ? "OPEN" : "CLOSED"}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-500 mt-2 line-clamp-2 flex-1">
                    {r.description}
                  </p>

                  {r.untrustedDataWarning && (
                    <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 w-fit">
                      <AlertTriangle className="w-3 h-3" /> Untrusted text flagged (ignored by AI)
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-orange-500" />
                      {r.eta?.etaMinutes
                        ? `~${r.eta.etaMinutes} min est.`
                        : `~${r.estimatedPrepMinutes ?? 20} min prep`}
                    </span>
                    <span className="font-semibold text-orange-600">View menu →</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-4">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-medium disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" /> Prev
          </button>
          <span className="text-sm text-zinc-600 font-medium">
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-medium disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
