import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/fred-api": {
        target: "https://api.stlouisfed.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/fred-api/, ""),
        secure: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.js"],
  },
});
