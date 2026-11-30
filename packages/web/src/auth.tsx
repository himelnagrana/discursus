import type { AuthResponse, AuthUser } from "@discursus/shared";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { get, post, tokenStore, UNAUTHORIZED_EVENT } from "./api";

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const login = useCallback(async (token: string) => {
    tokenStore.set(token);
    setUser(await get<AuthUser>("/auth/me"));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    if (!tokenStore.get()) {
      setLoading(false);
      return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
    // Sliding session: a valid token gets a fresh expiry on every visit.
    post<AuthResponse>("/auth/refresh")
      .then((res) => {
        tokenStore.set(res.token);
        setUser(res.user);
      })
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));

    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [logout]);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
