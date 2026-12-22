import React, { useEffect, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowLeft,
  CreditCard,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
  SimulatedNotice,
} from "../components/Badges";
import type { Order, OrderStatus, PaymentConfig } from "../types";

const LIFECYCLE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export function OrdersListPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const { lastOrderEvent } = useAuth();

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: Order[] }>("/api/orders");
      setOrders(res.items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders, lastOrderEvent]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-zinc-900">Your Orders</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Track status history with real-time Socket.IO updates.
          </p>
        </div>
        <SimulatedNotice />
      </div>

      {loading ? (
        <div className="py-20 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
        </div>
      ) : orders.length === 0 ? (
        <div className="py-16 text-center rounded-3xl bg-white border border-dashed border-zinc-300 space-y-3">
          <Package className="w-10 h-10 text-zinc-300 mx-auto" />
          <p className="font-semibold text-zinc-800">No orders placed yet.</p>
          <Link to="/restaurants" className="text-sm text-orange-600 font-semibold underline">
            Explore restaurants →
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Link
              key={order.id}
              to={`/orders/${order.id}`}
              className="block rounded-3xl bg-white border border-zinc-200/80 p-5 hover:shadow-md transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-bold text-lg text-zinc-900">
                      {order.restaurant.name}
                    </h3>
                    <OrderStatusBadge status={order.status} />
                    <PaymentStatusBadge status={order.paymentStatus} />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    {order.items.map((i) => `${i.quantity}× ${i.dishName}`).join(", ")}
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono mt-1">
                    ID: {order.id} • {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="font-display font-extrabold text-xl text-zinc-900">
                    ₹{order.total}
                  </div>
                  <span className="text-xs font-semibold text-orange-600">Track →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { lastOrderEvent } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadOrder = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${id}`);
      setOrder(res.order);
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Failed to load order" });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOrder();
    apiRequest<{ payment: PaymentConfig }>("/api/payments/config")
      .then((res) => setPaymentConfig(res.payment))
      .catch(() => {});
  }, [loadOrder]);

  useEffect(() => {
    if (lastOrderEvent && lastOrderEvent.orderId === id) {
      void loadOrder();
    }
  }, [lastOrderEvent, id, loadOrder]);

  const handleCancel = async () => {
    if (!order) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user from order tracker" }),
      });
      setOrder(res.order);
      setMessage({ type: "ok", text: "Order cancelled." });
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Cancellation failed" });
    } finally {
      setBusy(false);
    }
  };

  const handlePayDevTest = async () => {
    if (!order) return;
    setBusy(true);
    setMessage(null);
    try {
      const createRes = await apiRequest<{
        paymentOrder: { paymentOrderId: string; mode: string; keyId?: string | null };
      }>("/api/payments/create-order", {
        method: "POST",
        body: JSON.stringify({ orderId: order.id }),
      });

      if (createRes.paymentOrder.mode === "dev_test") {
        await apiRequest("/api/payments/verify", {
          method: "POST",
          body: JSON.stringify({
            orderId: order.id,
            razorpayOrderId: createRes.paymentOrder.paymentOrderId,
            razorpayPaymentId: `dev_pay_${Date.now()}`,
            razorpaySignature: "dev_test_mode",
            devTestOutcome: "PAID",
          }),
        });
        await loadOrder();
        setMessage({
          type: "ok",
          text: "Development test payment completed (simulated — no real money charged).",
        });
      } else {
        setMessage({
          type: "ok",
          text: `Razorpay payment order ${createRes.paymentOrder.paymentOrderId} created. Complete payment via Razorpay Checkout widget.`,
        });
      }
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Payment failed" });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3">
        <p className="text-rose-600 font-semibold">{message?.text ?? "Order not found"}</p>
        <Link to="/orders" className="text-orange-600 underline text-sm">← Back to orders</Link>
      </div>
    );
  }

  const activeIdx = LIFECYCLE.indexOf(order.status);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="w-4 h-4" /> All orders
        </Link>
        <button
          onClick={loadOrder}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-900 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <SimulatedNotice text="Order progress updates automatically every few seconds via Socket.IO [Simulated workflow]." />

      {message && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm border ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Main status card */}
      <div className="rounded-3xl bg-white border border-orange-100 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-900 mt-2">
              {order.restaurant.name}
            </h1>
            <p className="text-xs text-zinc-500 font-mono mt-1">Order ID: {order.id}</p>
          </div>
          <div className="text-left sm:text-right">
            <div className="font-display font-extrabold text-3xl text-zinc-900">₹{order.total}</div>
            {order.estimatedMinutes && order.status !== "DELIVERED" && order.status !== "CANCELLED" && (
              <div className="text-xs text-orange-600 font-semibold mt-1 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Est. ~{order.estimatedMinutes} min
              </div>
            )}
          </div>
        </div>

        {/* Stepper */}
        {order.status !== "CANCELLED" ? (
          <div className="grid grid-cols-5 gap-2 pt-2">
            {LIFECYCLE.map((step, i) => {
              const done = activeIdx >= i;
              return (
                <div key={step} className="text-center space-y-2">
                  <div className={`h-2 rounded-full transition-colors ${done ? "bg-emerald-500" : "bg-zinc-200"}`} />
                  <div className={`text-[10px] sm:text-xs font-semibold ${done ? "text-emerald-700" : "text-zinc-400"}`}>
                    {step.replaceAll("_", " ")}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-3 text-rose-800 text-sm">
            <XCircle className="w-5 h-5 shrink-0" />
            <span>Cancelled: {order.cancelReason ?? "Cancelled by customer."}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap gap-3 pt-2 border-t border-zinc-100">
          {order.status !== "CANCELLED" && order.paymentStatus === "PENDING" && paymentConfig && paymentConfig.mode !== "unavailable" && (
            <button
              disabled={busy}
              onClick={handlePayDevTest}
              className="px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-orange-600 transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              {paymentConfig.mode === "dev_test" ? "Pay (Dev Test Mode)" : "Pay with Razorpay"}
            </button>
          )}
          {order.status === "PLACED" && (
            <button
              disabled={busy}
              onClick={handleCancel}
              className="px-5 py-2.5 rounded-xl border border-rose-200 text-rose-700 bg-rose-50 text-sm font-semibold hover:bg-rose-100 transition-colors cursor-pointer"
            >
              Cancel order
            </button>
          )}
        </div>
      </div>

      {/* Items & Timeline */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="rounded-3xl bg-white border border-zinc-200/80 p-6 space-y-4">
          <h2 className="font-display font-bold text-lg">Items & Bill</h2>
          <div className="divide-y divide-zinc-100">
            {order.items.map((item) => (
              <div key={item.id} className="py-2.5 flex justify-between text-sm">
                <span>{item.quantity}× {item.dishName}</span>
                <span className="font-semibold">₹{item.lineTotal}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-zinc-100 pt-3 space-y-1 text-sm">
            <div className="flex justify-between text-zinc-500"><span>Subtotal</span><span>₹{order.subtotal}</span></div>
            <div className="flex justify-between text-zinc-500"><span>Delivery</span><span>₹{order.deliveryFee}</span></div>
            <div className="flex justify-between text-zinc-500"><span>Tax</span><span>₹{order.tax}</span></div>
            <div className="flex justify-between font-bold text-zinc-900 pt-1"><span>Total</span><span>₹{order.total}</span></div>
          </div>
          {order.address && (
            <div className="rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 flex items-start gap-2">
              <MapPin className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
              <span><strong>{order.address.label}:</strong> {order.address.fullAddress}, {order.address.city}</span>
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-white border border-zinc-200/80 p-6 space-y-4">
          <h2 className="font-display font-bold text-lg">Status History</h2>
          <div className="space-y-4">
            {order.statusEvents.map((ev) => (
              <div key={ev.id} className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold text-zinc-900">{ev.status.replaceAll("_", " ")}</div>
                  {ev.message && <p className="text-zinc-600 mt-0.5">{ev.message}</p>}
                  <span className="text-zinc-400">{new Date(ev.createdAt).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
