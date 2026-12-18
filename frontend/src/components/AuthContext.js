import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AuthApiError, authApi } from "../services/authApi";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");

  const restoreSession = useCallback(async (signal) => {
    setStatus("loading");
    setError("");
    try {
      const account = await authApi.me({ signal });
      if (signal?.aborted) return;
      setUser(account);
      setStatus("ready");
    } catch (problem) {
      if (signal?.aborted || problem.name === "AbortError") return;
      if (problem instanceof AuthApiError && problem.status === 401) {
        setUser(null);
        setStatus("anonymous");
      } else {
        setStatus("error");
        setError(problem.message);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    restoreSession(controller.signal);
    return () => controller.abort();
  }, [restoreSession]);

  const login = useCallback(async (credentials) => {
    const account = await authApi.login(credentials);
    setUser(account);
    setError("");
    setStatus("ready");
    return account;
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
    setError("");
    setStatus("anonymous");
    window.location.hash = "overview";
  }, []);

  const value = useMemo(() => ({
    user,
    status,
    error,
    login,
    logout,
    retry: () => restoreSession(),
  }), [user, status, error, login, logout, restoreSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
