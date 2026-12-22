import React, { useEffect, useState } from "react";
import {
  User as UserIcon,
  MapPin,
  Plus,
  Trash2,
  Star,
  Loader2,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { Address, DietType } from "../types";

const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [diet, setDiet] = useState<DietType>(user?.diet ?? "VEG");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState<number>(user?.budget ?? 500);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // New address form
  const [label, setLabel] = useState("Home");
  const [fullAddress, setFullAddress] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [postalCode, setPostalCode] = useState("");
  const [lat, setLat] = useState("12.9716");
  const [lng, setLng] = useState("77.5946");
  const [addingAddr, setAddingAddr] = useState(false);

  const loadAddresses = async () => {
    const res = await apiRequest<{ addresses: Address[] }>("/api/profile/addresses");
    setAddresses(res.addresses ?? []);
  };

  useEffect(() => {
    if (user) {
      setName(user.name);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setBudget(user.budget);
    }
    void loadAddresses().catch(() => {});
  }, [user]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiRequest("/api/profile/me", {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), diet, allergens, budget: Number(budget) }),
      });
      await refreshUser();
      setMsg({ type: "ok", text: "Profile & dietary guardrails updated!" });
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Update failed" });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingAddr(true);
    setMsg(null);
    try {
      await apiRequest("/api/profile/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: label.trim(),
          fullAddress: fullAddress.trim(),
          city: city.trim(),
          postalCode: postalCode.trim() || null,
          latitude: lat ? Number(lat) : null,
          longitude: lng ? Number(lng) : null,
          isDefault: addresses.length === 0,
        }),
      });
      setFullAddress("");
      setPostalCode("");
      await loadAddresses();
      await refreshUser();
      setMsg({ type: "ok", text: "Delivery address added." });
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Could not add address" });
    } finally {
      setAddingAddr(false);
    }
  };

  const handleSetDefault = async (addrId: string) => {
    await apiRequest(`/api/profile/addresses/${addrId}/default`, { method: "PATCH" });
    await loadAddresses();
  };

  const handleDeleteAddr = async (addrId: string) => {
    await apiRequest(`/api/profile/addresses/${addrId}`, { method: "DELETE" });
    await loadAddresses();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-zinc-900">Profile & Guardrails</h1>
        <p className="text-sm text-zinc-500 mt-1">
          Your diet & allergen settings are enforced strictly across REST API, MCP Server & Genie AI.
        </p>
      </div>

      {msg && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm flex items-center gap-2 border ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {msg.type === "ok" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          {msg.text}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Profile form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-6 rounded-3xl bg-white border border-orange-100 shadow-xs p-6 space-y-5"
        >
          <div className="flex items-center gap-2 font-display font-bold text-lg">
            <UserIcon className="w-5 h-5 text-orange-500" /> Account & Safety Preferences
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-600 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user?.email ?? ""}
              className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-sm text-zinc-500"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-600 mb-1">Full name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-600 mb-1">Default budget (₹)</label>
              <input
                type="number"
                min={50}
                max={100000}
                required
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-600 mb-1.5 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Dietary Preference
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["VEG", "JAIN", "EGGETARIAN", "NONVEG"] as DietType[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDiet(opt)}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                    diet === opt
                      ? "bg-emerald-600 border-emerald-600 text-white"
                      : "bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-600 mb-1.5">
              Allergens to block
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border cursor-pointer ${
                      active
                        ? "bg-rose-600 border-rose-600 text-white"
                        : "bg-zinc-50 border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    {a.replaceAll("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-zinc-900 text-white font-semibold hover:bg-orange-600 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Profile
          </button>
        </form>

        {/* Addresses */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-3xl bg-white border border-zinc-200/80 p-6 space-y-4">
            <div className="flex items-center gap-2 font-display font-bold text-lg">
              <MapPin className="w-5 h-5 text-orange-500" /> Saved Addresses ({addresses.length})
            </div>

            {addresses.length === 0 ? (
              <p className="text-xs text-zinc-500">No addresses saved yet.</p>
            ) : (
              <div className="space-y-3">
                {addresses.map((addr) => (
                  <div key={addr.id} className="rounded-2xl border border-zinc-200 p-4 flex items-start justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-zinc-900">{addr.label}</span>
                        {addr.isDefault && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            DEFAULT
                          </span>
                        )}
                      </div>
                      <p className="text-zinc-600">
                        {addr.fullAddress}, {addr.city} {addr.postalCode ?? ""}
                      </p>
                      {addr.latitude !== null && addr.longitude !== null && (
                        <p className="text-zinc-400 font-mono">
                          ETA coords: {addr.latitude?.toFixed(4)}, {addr.longitude?.toFixed(4)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!addr.isDefault && (
                        <button
                          onClick={() => handleSetDefault(addr.id)}
                          className="p-2 rounded-lg border border-zinc-200 text-zinc-500 hover:text-amber-600 cursor-pointer"
                          title="Set as default"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteAddr(addr.id)}
                        className="p-2 rounded-lg border border-zinc-200 text-zinc-500 hover:text-rose-600 cursor-pointer"
                        title="Delete address"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddAddress}
            className="rounded-3xl bg-white border border-zinc-200/80 p-6 space-y-3"
          >
            <h3 className="font-display font-bold text-base flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-orange-500" /> Add Delivery Address
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Label (Home/Work)"
                className="px-3 py-2 rounded-xl border border-zinc-200 text-sm"
              />
              <select
                value={city}
                onChange={(e) => {
                  const c = e.target.value;
                  setCity(c);
                  if (CITY_COORDS[c]) {
                    setLat(String(CITY_COORDS[c].lat));
                    setLng(String(CITY_COORDS[c].lng));
                  }
                }}
                className="px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm"
              >
                {Object.keys(CITY_COORDS).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              minLength={5}
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
              placeholder="Street, landmark, apartment"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm"
            />
            <div className="grid grid-cols-3 gap-3">
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="Postal code"
                className="px-3 py-2 rounded-xl border border-zinc-200 text-sm"
              />
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="Latitude"
                className="px-3 py-2 rounded-xl border border-zinc-200 text-sm"
              />
              <input
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="Longitude"
                className="px-3 py-2 rounded-xl border border-zinc-200 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={addingAddr}
              className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-500 transition-colors cursor-pointer"
            >
              {addingAddr ? "Adding..." : "Add Address"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
