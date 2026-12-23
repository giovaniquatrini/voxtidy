import { defineConfig } from "vite";

export default defineConfig({
  clearScreen: false,
  server: { port: 5183, strictPort: true },
  build: {
    target: "chrome120",
    rollupOptions: { input: ["index.html", "settings.html"] },
  },
});
