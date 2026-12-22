const TOKEN_KEY = "twiggy_genie_token";

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export class ApiClientError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errMsg =
      typeof data?.error === "string"
        ? data.error
        : typeof data?.message === "string"
          ? data.message
          : `Request failed (HTTP ${response.status})`;
    throw new ApiClientError(response.status, errMsg, data?.details);
  }

  return data as T;
}

export interface StreamHandlers {
  onStatus?: (label: string) => void;
  onTrace?: (trace: import("../types").ToolTraceEvent) => void;
  onResult?: (result: Record<string, unknown>) => void;
  onError?: (error: string) => void;
}

export async function streamGenieChat(
  payload: { message: string; sessionId?: string },
  handlers: StreamHandlers
): Promise<void> {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE}/api/genie/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok || !response.body) {
    const errData = await response.json().catch(() => ({}));
    handlers.onError?.(errData?.error || `Chat request failed (${response.status})`);
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      let eventName = "message";
      let dataLine = "";
      for (const line of lines) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        if (line.startsWith("data:")) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      try {
        const parsed = JSON.parse(dataLine);
        if (eventName === "status") handlers.onStatus?.(parsed.label);
        else if (eventName === "trace") handlers.onTrace?.(parsed);
        else if (eventName === "result") handlers.onResult?.(parsed);
        else if (eventName === "error") handlers.onError?.(parsed.error);
      } catch {
        // ignore malformed partial frame
      }
    }
  }
}
