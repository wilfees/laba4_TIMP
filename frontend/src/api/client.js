import axios from "axios";

// Базовый URL берётся из переменной окружения, иначе — относительный /api
// (через Vite-proxy в dev и через Nginx в production). Никакого хардкода localhost.
const baseURL = import.meta.env.VITE_API_BASE_URL || "/api";

export const TOKEN_KEY = "access_token";
export const FORBIDDEN_MESSAGE = "Недостаточно прав для выполнения действия";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

const apiClient = axios.create({
  baseURL,
  headers: { "Content-Type": "application/json" },
});

// Подставляем Authorization: Bearer <token> в каждый запрос, если токен есть.
apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;

    if (status === 401) {
      // Токен невалиден/истёк — чистим и уведомляем приложение для редиректа на /login.
      clearToken();
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }

    if (status === 403) {
      // Прокидываем понятное пользователю сообщение о нехватке прав.
      error.userMessage = FORBIDDEN_MESSAGE;
    }

    return Promise.reject(error);
  }
);

// Унифицированное извлечение текста ошибки из ответа backend.
export function extractErrorMessage(error, fallback = "Произошла ошибка") {
  if (error?.userMessage) return error.userMessage;
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg).filter(Boolean).join("; ") || fallback;
  }
  return error?.message || fallback;
}

export default apiClient;
