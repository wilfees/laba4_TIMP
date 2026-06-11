import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient, { clearToken, getToken, setToken } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [token, setTokenState] = useState(() => getToken());
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Загрузка текущего пользователя через /auth/me.
  const loadCurrentUser = useCallback(async () => {
    if (!getToken()) {
      setCurrentUser(null);
      setLoading(false);
      return null;
    }
    try {
      const { data } = await apiClient.get("/auth/me");
      setCurrentUser(data);
      return data;
    } catch {
      // 401 обрабатывается интерсептором; здесь просто сбрасываем пользователя.
      setCurrentUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const login = useCallback(
    async (username, password) => {
      const { data } = await apiClient.post("/auth/login", { username, password });
      setToken(data.access_token);
      setTokenState(data.access_token);
      await loadCurrentUser();
    },
    [loadCurrentUser]
  );

  const register = useCallback(async (payload) => {
    // Публичная регистрация всегда создаёт employee (роль не передаём).
    const { data } = await apiClient.post("/auth/register", {
      email: payload.email,
      username: payload.username,
      password: payload.password,
    });
    return data;
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setTokenState(null);
    setCurrentUser(null);
    navigate("/login");
  }, [navigate]);

  // Начальная загрузка пользователя при наличии токена.
  useEffect(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  // Реакция на 401 из интерсептора: сбрасываем состояние и уходим на /login.
  useEffect(() => {
    function handleUnauthorized() {
      setTokenState(null);
      setCurrentUser(null);
      navigate("/login");
    }
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, [navigate]);

  const value = useMemo(
    () => ({
      token,
      currentUser,
      isAuthenticated: Boolean(token),
      loading,
      login,
      register,
      logout,
      loadCurrentUser,
    }),
    [token, currentUser, loading, login, register, logout, loadCurrentUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth должен использоваться внутри AuthProvider");
  }
  return ctx;
}
