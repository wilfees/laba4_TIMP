# --- Этап 1: сборка React frontend (только здесь доступен npm) ---
FROM node:20-alpine AS frontend-build
WORKDIR /app/frontend

# Сначала манифесты зависимостей — для кэширования слоя установки.
COPY frontend/package*.json ./
RUN npm install

# Затем исходники frontend и production-сборка.
# VITE_API_BASE_URL не задаём — клиент использует относительный baseURL "/api".
COPY frontend/ ./
RUN npm run build

# --- Этап 2: раздача статики через Nginx (без npm) ---
FROM nginx:1.27-alpine
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
EXPOSE 443
CMD ["nginx", "-g", "daemon off;"]
