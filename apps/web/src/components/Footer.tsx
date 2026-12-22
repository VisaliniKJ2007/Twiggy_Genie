import React from "react";
import { Link } from "react-router-dom";
import { Sparkles, ShieldCheck, Cpu, Database } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-orange-100 bg-white mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-display font-extrabold text-lg">
              Twiggy <span className="text-orange-600">Genie</span>
            </span>
          </div>
          <p className="text-sm text-zinc-500 max-w-md leading-relaxed">
            AI-powered food ordering powered by the Model Context Protocol (MCP). Every restaurant recommendation, cart validation, and order confirmation passes through strict server-side guardrails.
          </p>
          <div className="flex flex-wrap gap-3 mt-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Backend Diet & Allergen Guardrails</span>
            <span className="inline-flex items-center gap-1"><Cpu className="w-3.5 h-3.5 text-orange-500" /> Streamable HTTP MCP</span>
            <span className="inline-flex items-center gap-1"><Database className="w-3.5 h-3.5 text-blue-500" /> 120 Restaurants • 3,000 Dishes</span>
          </div>
        </div>

        <div>
          <h4 className="font-semibold text-sm text-zinc-900 mb-3">Explore</h4>
          <ul className="space-y-2 text-sm text-zinc-500">
            <li><Link to="/restaurants" className="hover:text-orange-600">Restaurants</Link></li>
            <li><Link to="/chat" className="hover:text-orange-600">Genie AI Assistant</Link></li>
            <li><Link to="/orders" className="hover:text-orange-600">Order Tracking</Link></li>
            <li><Link to="/profile" className="hover:text-orange-600">Dietary Profile</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="font-semibold text-sm text-zinc-900 mb-3">Cities</h4>
          <p className="text-sm text-zinc-500 leading-relaxed">
            Bengaluru • Mumbai • Delhi • Hyderabad • Chennai • Pune
          </p>
          <p className="text-xs text-zinc-400 mt-4">
            Note: ETA estimates use Haversine distance + prep time. Order status progression is simulated for demonstration.
          </p>
        </div>
      </div>
      <div className="border-t border-zinc-100 py-4 text-center text-xs text-zinc-400">
        © {new Date().getFullYear()} Twiggy Genie — Built with React, Express, Prisma, PostgreSQL, Socket.IO & MCP.
      </div>
    </footer>
  );
}
