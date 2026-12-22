import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";
import { apiRequest, getStoredToken, setStoredToken, API_BASE } from "../api/client";
import type { CartView, User, DietType } from "../types";

export interface OrderToastEvent {
  orderId: string;
  status: string;
  message?: string;
  restaurantName?: string;
  isSimulated?: boolean;
  timestamp: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  cart: CartView | null;
  cartCount: number;
  lastOrderEvent: OrderToastEvent | null;
  clearOrderEvent: () => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshCart: () => Promise<void>;
  setCartState: (cart: CartView | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastOrderEvent, setLastOrderEvent] = useState<OrderToastEvent | null>(null);

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) {
      setCart(null);
      return;
    }
    try {
      const res = await apiRequest<{ success: boolean; cart: CartView }>("/api/cart");
      setCart(res.cart);
    } catch {
      setCart(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setCart(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<{ success: boolean; user: User }>("/api/auth/me");
      setUser(res.user);
      await refreshCart();
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [refreshCart]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  // Real-time Socket.IO connection bound to the authenticated user's JWT
  useEffect(() => {
    if (!token || !user) return;
    const socketUrl = API_BASE || window.location.origin;
    const socket: Socket = io(socketUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
    });

    socket.on("order:created", (payload: OrderToastEvent) => {
      setLastOrderEvent({ ...payload, message: `Order placed at ${payload.restaurantName ?? "restaurant"}` });
      void refreshCart();
    });

    socket.on("order:status_updated", (payload: OrderToastEvent) => {
      setLastOrderEvent(payload);
    });

    return () => {
      socket.disconnect();
    };
  }, [token, user?.id, refreshCart]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ success: boolean; token: string; user: User }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }
    );
    setStoredToken(res.token);
    setToken(res.token);
    await refreshUser();
  };

  const signup = async (payload: {
    name: string;
    email: string;
    password: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }) => {
    const res = await apiRequest<{ success: boolean; token: string; user: User }>(
      "/api/auth/signup",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    setStoredToken(res.token);
    setToken(res.token);
    await refreshUser();
  };

  const logout = () => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setCart(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        cart,
        cartCount: cart?.pricing.itemCount ?? 0,
        lastOrderEvent,
        clearOrderEvent: () => setLastOrderEvent(null),
        login,
        signup,
        logout,
        refreshUser,
        refreshCart,
        setCartState: setCart,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
