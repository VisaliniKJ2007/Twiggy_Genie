import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  ShieldCheck,
  ArrowRight,
  Star,
  Clock,
  Cpu,
  MessageSquare,
  CheckCircle2,
  MapPin,
  Lock,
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

export function LandingPage() {
  const [featured, setFeatured] = useState<Restaurant[]>([]);

  useEffect(() => {
    apiRequest<{ success: boolean; items: Restaurant[] }>(
      "/api/restaurants?isOpen=true&limit=6&sort=rating_desc"
    )
      .then((res) => setFeatured(res.items ?? []))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-20 pb-8">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-orange-100/70 via-[#FFFBF7] to-amber-50/80 -z-10" />
        <div className="absolute -top-32 -right-32 w-96 h-96 bg-orange-300/20 rounded-full blur-3xl -z-10" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-emerald-200/25 rounded-full blur-3xl -z-10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-16 lg:pt-20 lg:pb-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-orange-200 shadow-xs text-xs font-semibold text-orange-700">
              <Sparkles className="w-3.5 h-3.5" />
              Powered by Model Context Protocol (MCP) • Streamable HTTP
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-zinc-900 leading-[1.08]">
              Order food safely with{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-600 to-amber-500">
                Twiggy Genie AI
              </span>
            </h1>

            <p className="text-lg text-zinc-600 max-w-2xl leading-relaxed">
              Speak naturally to discover dishes across <strong>120 curated restaurants</strong> and{" "}
              <strong>3,000 dishes</strong> in 6 Indian cities. Every dietary preference, allergen exclusion,
              and order confirmation is strictly enforced on the backend — never just by the AI prompt.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/chat"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-semibold shadow-lg shadow-orange-500/25 hover:brightness-105 transition-all"
              >
                <MessageSquare className="w-4 h-4" />
                Try Genie AI Assistant
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/restaurants"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white border border-zinc-200 text-zinc-800 font-semibold hover:bg-zinc-50 transition-colors"
              >
                Browse Restaurants
              </Link>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-sm text-zinc-600">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Veg, Egg, Non-Veg & Jain guardrails</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Single-use confirmation IDs</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Prompt-injection resistant</span>
            </div>
          </div>

          {/* Interactive preview card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-white border border-orange-100 shadow-2xl shadow-orange-900/10 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Genie AI • Live MCP Trace</div>
                    <div className="text-[11px] text-emerald-600 font-medium">Jain • No Peanuts • Budget ₹500</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600">
                  8 Tools
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-zinc-900 text-white px-4 py-2.5">
                  "Find spicy vegetarian dinner under ₹350, no peanuts!"
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-[11px] font-medium">
                    ✓ search_restaurants
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
                    ✓ Allergen check: peanut-free
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-medium">
                    ✓ preview_order
                  </span>
                </div>

                <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-orange-50/70 border border-orange-100 px-4 py-3 text-zinc-800 space-y-2">
                  <p className="font-medium">
                    Here's your verified order preview from <strong>Chaat Hub 1</strong>:
                  </p>
                  <div className="text-xs bg-white rounded-xl p-2.5 border border-orange-100 flex justify-between">
                    <span>1× Mysore Masala Dosa</span>
                    <span className="font-bold">₹343</span>
                  </div>
                  <p className="text-xs text-zinc-600">
                    Shall I explicitly confirm and place this order?
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="font-display text-3xl font-extrabold text-zinc-900">
            How Twiggy Genie Works
          </h2>
          <p className="text-zinc-600 mt-2">
            One shared PostgreSQL commerce engine exposed through both REST APIs and authenticated remote MCP tools.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            {
              icon: Cpu,
              title: "1. Connect Any MCP Client",
              desc: "External AI assistants or the built-in Genie AI chat connect via Streamable HTTP with per-user Bearer JWT authentication.",
              color: "bg-orange-100 text-orange-700",
            },
            {
              icon: ShieldCheck,
              title: "2. Deterministic Guardrails",
              desc: "Backend services strictly reject incompatible diets, allergens, closed restaurants, and untrusted prompt injections.",
              color: "bg-emerald-100 text-emerald-700",
            },
            {
              icon: Lock,
              title: "3. Preview & Confirm Atomically",
              desc: "Every order requires a short-lived, single-use confirmation ID matched to the cart snapshot and explicit user approval.",
              color: "bg-blue-100 text-blue-700",
            },
          ].map((step) => (
            <div
              key={step.title}
              className="rounded-3xl bg-white border border-zinc-200/80 p-6 shadow-xs hover:shadow-md transition-shadow"
            >
              <div className={`w-11 h-11 rounded-2xl ${step.color} flex items-center justify-center mb-4`}>
                <step.icon className="w-5 h-5" />
              </div>
              <h3 className="font-display font-bold text-lg text-zinc-900">{step.title}</h3>
              <p className="text-sm text-zinc-600 mt-2 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Restaurants Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-zinc-900">
              Top-Rated Open Restaurants
            </h2>
            <p className="text-zinc-600 mt-1">
              Live from our PostgreSQL dataset across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai & Pune.
            </p>
          </div>
          <Link
            to="/restaurants"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-600 hover:text-orange-700"
          >
            Explore all 120 restaurants <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featured.map((r) => {
            const grad = CUISINE_GRADIENTS[r.cuisine] ?? "from-orange-500 to-amber-500";
            return (
              <Link
                key={r.id}
                to={`/restaurants/${r.id}`}
                className="group rounded-3xl bg-white border border-zinc-200/80 overflow-hidden shadow-xs hover:shadow-lg transition-all"
              >
                <div className={`h-28 bg-gradient-to-br ${grad} p-4 flex flex-col justify-between text-white relative`}>
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/25 backdrop-blur-xs text-[11px] font-semibold">
                      {r.cuisine}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 text-zinc-900 text-xs font-bold">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-white/90">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {r.city}
                    </span>
                    <span className="font-semibold">{"₹".repeat(r.priceBand)}</span>
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-lg text-zinc-900 group-hover:text-orange-600 transition-colors">
                      {r.name}
                    </h3>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      OPEN
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-2 line-clamp-2">{r.description}</p>
                  <div className="flex items-center gap-3 mt-4 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> ~{r.estimatedPrepMinutes ?? 20} min prep
                    </span>
                    <span>•</span>
                    <span>{r.openHours}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* CTA Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-zinc-900 text-white p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
              Connect Claude, Cursor, or any MCP client
            </h2>
            <p className="text-zinc-400 text-sm sm:text-base">
              Twiggy Genie exposes 8 authenticated tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) over Streamable HTTP.
            </p>
          </div>
          <Link
            to="/signup"
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-orange-500 hover:bg-orange-400 text-white font-semibold transition-colors"
          >
            Create free account <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
