import React, { useEffect, useState, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  Send,
  Plus,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  Wrench,
  Trash2,
  Star,
  AlertTriangle,
  MessageSquare,
} from "lucide-react";
import { apiRequest, streamGenieChat } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type {
  ChatMessage,
  ChatSessionSummary,
  ToolTraceEvent,
  OrderPreview,
} from "../types";

const SUGGESTIONS = [
  "Find vegetarian restaurants in Bengaluru",
  "Suggest Jain-friendly food under ₹500",
  "Find a less spicy paneer dish",
  "Show my cart",
];

export function GenieChatPage() {
  const { user, refreshCart } = useAuth();
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [liveTraces, setLiveTraces] = useState<ToolTraceEvent[]>([]);
  const [statusText, setStatusText] = useState("");
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; provider: string; model: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadSessions = useCallback(async () => {
    const res = await apiRequest<{ sessions: ChatSessionSummary[] }>("/api/genie/sessions");
    setSessions(res.sessions ?? []);
  }, []);

  useEffect(() => {
    void loadSessions().catch(() => {});
    apiRequest<{ ai: { configured: boolean; provider: string; model: string } }>("/api/genie/status")
      .then((res) => setAiStatus(res.ai))
      .catch(() => {});
  }, [loadSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveTraces, sending]);

  const openSession = async (id: string) => {
    const res = await apiRequest<{ session: { id: string; messages: ChatMessage[] } }>(
      `/api/genie/sessions/${id}`
    );
    setActiveSessionId(id);
    setMessages(res.session.messages ?? []);
  };

  const deleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await apiRequest(`/api/genie/sessions/${id}`, { method: "DELETE" });
    if (activeSessionId === id) {
      setActiveSessionId(undefined);
      setMessages([]);
    }
    await loadSessions();
  };

  const startNewChat = () => {
    setActiveSessionId(undefined);
    setMessages([]);
    setLiveTraces([]);
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    setInput("");
    setSending(true);
    setLiveTraces([]);
    setStatusText("Understanding your request...");

    const userMsg: ChatMessage = {
      id: `local-user-${Date.now()}`,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      await streamGenieChat(
        { message: text, sessionId: activeSessionId },
        {
          onStatus: (label) => setStatusText(label),
          onTrace: (trace) => {
            setLiveTraces((prev) => {
              const idx = prev.findIndex((t) => t.id === trace.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = trace;
                return copy;
              }
              return [...prev, trace];
            });
          },
          onResult: (result) => {
            const sid = typeof result.sessionId === "string" ? result.sessionId : activeSessionId;
            if (sid) setActiveSessionId(sid);

            const assistantMsg: ChatMessage = {
              id: `assistant-${Date.now()}`,
              role: "assistant",
              content: String(result.reply ?? ""),
              toolTraces: (result.toolTraces as ToolTraceEvent[]) ?? [],
              metadata: {
                preview: (result.preview as OrderPreview | null) ?? null,
                placedOrder: (result.placedOrder as import("../types").Order | null) ?? null,
                recommendedRestaurants:
                  (result.recommendedRestaurants as import("../types").Restaurant[]) ?? [],
              },
              createdAt: new Date().toISOString(),
            };
            setMessages((prev) => [...prev, assistantMsg]);
            void refreshCart();
            void loadSessions();
          },
          onError: (errText) => {
            setMessages((prev) => [
              ...prev,
              {
                id: `err-${Date.now()}`,
                role: "assistant",
                content: `⚠️ ${errText}`,
                createdAt: new Date().toISOString(),
              },
            ]);
          },
        }
      );
    } finally {
      setSending(false);
      setLiveTraces([]);
      setStatusText("");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid lg:grid-cols-12 gap-5 min-h-[calc(100vh-8rem)]">
      {/* Sidebar */}
      <aside className="lg:col-span-3 rounded-3xl bg-white border border-zinc-200/80 p-4 flex flex-col gap-3 max-h-[75vh] lg:max-h-[calc(100vh-9rem)]">
        <button
          onClick={startNewChat}
          className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-orange-600 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Conversation
        </button>

        {user && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-emerald-900 space-y-0.5">
            <div className="font-bold">Active Safety Guardrails</div>
            <div>Diet: <strong>{user.diet}</strong> • Budget: <strong>₹{user.budget}</strong></div>
            <div>Allergens: {user.allergens.length > 0 ? user.allergens.join(", ") : "None"}</div>
          </div>
        )}

        <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1 pt-1">
          History
        </div>
        <div className="flex-1 overflow-y-auto space-y-1">
          {sessions.length === 0 ? (
            <p className="text-xs text-zinc-400 px-2 py-4">No past conversations yet.</p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => openSession(s.id)}
                className={`group px-3 py-2.5 rounded-xl text-xs cursor-pointer flex items-center justify-between gap-2 ${
                  activeSessionId === s.id
                    ? "bg-orange-100 text-orange-900 font-semibold"
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <span className="truncate flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  {s.title}
                </span>
                <button
                  onClick={(e) => deleteSession(s.id, e)}
                  className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-600 cursor-pointer"
                  aria-label="Delete session"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Chat Panel */}
      <section className="lg:col-span-9 rounded-3xl bg-white border border-orange-100 shadow-sm flex flex-col h-[calc(100vh-9rem)] min-h-[540px] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3 bg-gradient-to-r from-orange-50/60 to-amber-50/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-base text-zinc-900">
                Twiggy Genie AI Agent
              </h1>
              <p className="text-[11px] text-zinc-500">
                Uses the exact 8 authenticated MCP tools • {aiStatus?.provider ?? "groq"} / {aiStatus?.model ?? "openai/gpt-oss-120b"}
              </p>
            </div>
          </div>
          {aiStatus && !aiStatus.configured && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> API key missing
            </span>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.length === 0 && (
            <div className="max-w-xl mx-auto py-10 text-center space-y-5">
              <div className="w-14 h-14 rounded-3xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto">
                <Sparkles className="w-7 h-7" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-zinc-900">
                  What are you craving today, {user?.name?.split(" ")[0]}?
                </h2>
                <p className="text-sm text-zinc-500 mt-1">
                  I enforce your dietary preference ({user?.diet}) & allergen exclusions via MCP before every cart addition and always ask for explicit confirmation before ordering.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => sendMessage(s)}
                    className="px-3.5 py-2 rounded-full bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-medium text-orange-900 transition-colors cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"} gap-2`}
            >
              {/* Tool trace pills */}
              {msg.toolTraces && msg.toolTraces.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-w-[90%]">
                  {msg.toolTraces.map((t) => (
                    <span
                      key={t.id}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                        t.status === "blocked"
                          ? "bg-amber-50 border-amber-300 text-amber-900"
                          : t.status === "error"
                            ? "bg-rose-50 border-rose-300 text-rose-800"
                            : "bg-zinc-50 border-zinc-200 text-zinc-600"
                      }`}
                      title={t.summary}
                    >
                      {t.status === "blocked" ? (
                        <ShieldAlert className="w-3 h-3 text-amber-600" />
                      ) : (
                        <Wrench className="w-3 h-3 text-orange-500" />
                      )}
                      {t.tool}
                      {t.durationMs !== undefined && <span className="text-zinc-400">({t.durationMs}ms)</span>}
                    </span>
                  ))}
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-zinc-900 text-white rounded-tr-sm"
                    : "bg-orange-50/70 border border-orange-100 text-zinc-800 rounded-tl-sm"
                }`}
              >
                {msg.content}
              </div>

              {/* Embedded Restaurant Cards */}
              {msg.metadata?.recommendedRestaurants && msg.metadata.recommendedRestaurants.length > 0 && (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-w-[92%] w-full">
                  {msg.metadata.recommendedRestaurants.slice(0, 3).map((r) => (
                    <Link
                      key={r.id}
                      to={`/restaurants/${r.id}`}
                      className="rounded-2xl bg-white border border-zinc-200 p-3 hover:border-orange-400 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-zinc-900 truncate">{r.name}</span>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-600 shrink-0">
                          <Star className="w-3 h-3 fill-amber-500" /> {r.rating.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-1">
                        {r.cuisine} • {r.city} • {r.isOpen ? "Open" : "Closed"}
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              {/* Embedded Order Preview Card with Explicit Confirmation Button */}
              {msg.metadata?.preview && (
                <div className="max-w-[90%] w-full sm:w-[420px] rounded-2xl bg-white border-2 border-emerald-500/40 p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Order Preview Ready
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      {msg.metadata.preview.confirmationId.slice(0, 14)}…
                    </span>
                  </div>
                  <div className="text-xs text-zinc-600">
                    <strong>{msg.metadata.preview.restaurant.name}</strong>
                    <div className="mt-1 space-y-0.5">
                      {msg.metadata.preview.items.map((it) => (
                        <div key={it.dishId} className="flex justify-between">
                          <span>{it.quantity}× {it.name}</span>
                          <span>₹{it.lineTotal}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-zinc-100 pt-2 flex justify-between font-bold text-sm">
                    <span>Total</span>
                    <span>₹{msg.metadata.preview.pricing.total}</span>
                  </div>
                  {msg.metadata.preview.highValueApprovalRequired && (
                    <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      ⚠️ High-value order (&gt; ₹2,000). Explicit approval required.
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      disabled={sending}
                      onClick={() =>
                        sendMessage(
                          msg.metadata?.preview?.highValueApprovalRequired
                            ? "Yes, I explicitly approve this high-value order and confirm placing it."
                            : "Yes, confirm and place the order."
                        )
                      }
                      className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 cursor-pointer"
                    >
                      Confirm & Place Order
                    </button>
                    <button
                      disabled={sending}
                      onClick={() => sendMessage("No, do not place the order yet. I want to change it.")}
                      className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Embedded Placed Order Card */}
              {msg.metadata?.placedOrder && (
                <Link
                  to={`/orders/${msg.metadata.placedOrder.id}`}
                  className="max-w-[90%] rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 hover:bg-emerald-100/70 transition-colors"
                >
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  <div className="text-xs">
                    <div className="font-bold text-emerald-900">
                      Order Placed! (₹{msg.metadata.placedOrder.total})
                    </div>
                    <div className="text-emerald-700 mt-0.5">
                      Track live simulated progress →
                    </div>
                  </div>
                </Link>
              )}
            </div>
          ))}

          {/* Streaming traces */}
          {sending && (
            <div className="flex flex-col items-start gap-2">
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                {liveTraces.length > 0
                  ? liveTraces[liveTraces.length - 1].label
                  : statusText || "Thinking..."}
              </div>
              {liveTraces.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {liveTraces.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-[10px] font-medium text-orange-800"
                    >
                      {t.status === "running" && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                      {t.tool}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-4 border-t border-zinc-100 bg-white flex gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Genie AI: 'Find spicy veg food under ₹350, no peanuts'..."
            disabled={sending}
            className="flex-1 px-4 py-3 rounded-2xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-5 py-3 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-semibold shadow-sm hover:brightness-105 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}
