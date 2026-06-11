import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// В dev-режиме фронтенд обращается к относительному пути /api,
// а Vite проксирует его на backend, чтобы не хардкодить localhost в коде клиента.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.VITE_DEV_PROXY_TARGET || "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
