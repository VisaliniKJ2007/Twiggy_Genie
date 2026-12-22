import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Sparkles,
  ShoppingBag,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  UtensilsCrossed,
  Package,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { user, cartCount, logout, lastOrderEvent, clearOrderEvent } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (path: string) =>
    location.pathname === path || (path !== "/" && location.pathname.startsWith(path));

  const navLinkClass = (path: string) =>
    `px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center gap-1.5 ${
      isActive(path)
        ? "bg-orange-100 text-orange-800"
        : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80"
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-orange-100/80 bg-[#FFFBF7]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-md shadow-orange-500/25 group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <span className="font-display font-extrabold text-lg tracking-tight text-zinc-900">
                Twiggy <span className="text-orange-600">Genie</span>
              </span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                MCP Food Commerce
              </span>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1">
            <Link to="/restaurants" className={navLinkClass("/restaurants")}>
              <UtensilsCrossed className="w-4 h-4" />
              Restaurants
            </Link>
            {user && (
              <>
                <Link to="/chat" className={navLinkClass("/chat")}>
                  <Sparkles className="w-4 h-4 text-orange-500" />
                  Genie AI
                </Link>
                <Link to="/orders" className={navLinkClass("/orders")}>
                  <Package className="w-4 h-4" />
                  Orders
                </Link>
              </>
            )}
          </nav>

          {/* Right controls */}
          <div className="hidden md:flex items-center gap-2.5">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                  title="Dietary & allergen guardrails active"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {user.diet}
                  {user.allergens.length > 0 && ` • ${user.allergens.length} excl.`}
                </Link>
                <Link
                  to="/cart"
                  className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Cart
                  {cartCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-orange-500 text-white">
                      {cartCount}
                    </span>
                  )}
                </Link>
                <Link
                  to="/profile"
                  className="p-2 rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors"
                  title={user.name}
                >
                  <UserIcon className="w-4 h-4" />
                </Link>
                <button
                  onClick={() => {
                    logout();
                    navigate("/");
                  }}
                  className="p-2 rounded-xl border border-zinc-200 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
                  title="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow-sm shadow-orange-500/25 hover:brightness-105 transition-all"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>

          {/* Mobile button */}
          <div className="flex md:hidden items-center gap-2">
            {user && (
              <Link
                to="/cart"
                className="relative p-2 rounded-xl bg-zinc-900 text-white"
              >
                <ShoppingBag className="w-4 h-4" />
                {cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-orange-500">
                    {cartCount}
                  </span>
                )}
              </Link>
            )}
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="p-2 rounded-xl border border-zinc-200 bg-white"
              aria-label="Toggle menu"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <div className="md:hidden border-t border-orange-100 bg-white px-4 py-3 space-y-1">
            <Link to="/restaurants" onClick={() => setMenuOpen(false)} className={navLinkClass("/restaurants")}>
              <UtensilsCrossed className="w-4 h-4" /> Restaurants
            </Link>
            {user ? (
              <>
                <Link to="/chat" onClick={() => setMenuOpen(false)} className={navLinkClass("/chat")}>
                  <Sparkles className="w-4 h-4 text-orange-500" /> Genie AI Chat
                </Link>
                <Link to="/orders" onClick={() => setMenuOpen(false)} className={navLinkClass("/orders")}>
                  <Package className="w-4 h-4" /> Orders
                </Link>
                <Link to="/profile" onClick={() => setMenuOpen(false)} className={navLinkClass("/profile")}>
                  <UserIcon className="w-4 h-4" /> Profile ({user.diet})
                </Link>
                <button
                  onClick={() => {
                    logout();
                    setMenuOpen(false);
                    navigate("/");
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" /> Log out
                </button>
              </>
            ) : (
              <div className="pt-2 flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex-1 text-center px-4 py-2 rounded-xl border border-zinc-200 text-sm font-semibold"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="flex-1 text-center px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Live Socket.IO order update toast */}
      {lastOrderEvent && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-zinc-900 text-white p-4 shadow-2xl border border-zinc-700 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-orange-400">
              Live Order Update {lastOrderEvent.isSimulated ? "(Simulated)" : ""}
            </div>
            <div className="text-sm font-medium mt-0.5">
              {lastOrderEvent.message ?? `Order moved to ${lastOrderEvent.status}`}
            </div>
            <Link
              to={`/orders/${lastOrderEvent.orderId}`}
              onClick={clearOrderEvent}
              className="text-xs text-orange-300 underline mt-1 inline-block"
            >
              Track order →
            </Link>
          </div>
          <button
            onClick={clearOrderEvent}
            className="text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
