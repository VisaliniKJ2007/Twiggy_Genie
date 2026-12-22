import React from "react";
import { Flame, ShieldAlert, Leaf, CheckCircle2, Info } from "lucide-react";
import type { OrderStatus, PaymentStatus, VegType } from "../types";

export function VegBadge({ vegType, jainFriendly }: { vegType: VegType; jainFriendly?: boolean }) {
  const styles =
    vegType === "VEG"
      ? "border-emerald-600 text-emerald-700 bg-emerald-50"
      : vegType === "EGG"
        ? "border-amber-600 text-amber-700 bg-amber-50"
        : "border-rose-600 text-rose-700 bg-rose-50";
  const dot =
    vegType === "VEG"
      ? "bg-emerald-600"
      : vegType === "EGG"
        ? "bg-amber-600"
        : "bg-rose-600";
  const label = vegType === "VEG" ? "Veg" : vegType === "EGG" ? "Egg" : "Non-Veg";

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${styles}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        {label}
      </span>
      {jainFriendly && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200">
          <Leaf className="w-3 h-3" />
          Jain
        </span>
      )}
    </span>
  );
}

export function SpiceIndicator({ level }: { level: number }) {
  const clamped = Math.max(1, Math.min(5, level));
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice level ${clamped}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Flame
          key={i}
          className={`w-3.5 h-3.5 ${
            i <= clamped ? "text-orange-500 fill-orange-500" : "text-zinc-200"
          }`}
        />
      ))}
    </span>
  );
}

export function AllergenBadge({ allergen, conflict }: { allergen: string; conflict?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium capitalize ${
        conflict
          ? "bg-rose-100 text-rose-800 border border-rose-300 font-semibold"
          : "bg-zinc-100 text-zinc-600 border border-zinc-200"
      }`}
    >
      {conflict && <ShieldAlert className="w-3 h-3" />}
      {allergen.replaceAll("_", " ")}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, string> = {
    PLACED: "bg-blue-50 text-blue-700 border-blue-200",
    ACCEPTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    PREPARING: "bg-amber-50 text-amber-800 border-amber-200",
    OUT_FOR_DELIVERY: "bg-orange-50 text-orange-700 border-orange-200",
    DELIVERED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${map[status]}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const map: Record<PaymentStatus, string> = {
    PENDING: "bg-zinc-100 text-zinc-700 border-zinc-200",
    PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
    FAILED: "bg-rose-50 text-rose-700 border-rose-200",
    REFUNDED: "bg-purple-50 text-purple-700 border-purple-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${map[status]}`}>
      {status === "PAID" && <CheckCircle2 className="w-3 h-3" />}
      {status}
    </span>
  );
}

export function SimulatedNotice({ text }: { text?: string }) {
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
      <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
      <span>{text ?? "Simulated order progress — not live restaurant or courier GPS."}</span>
    </div>
  );
}
