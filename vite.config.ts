import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// Cada compilación publicada tiene un identificador distinto y consultable sin caché.
const alfaroBuildId = new Date().toISOString();

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  define: { __ALFARO_BUILD_ID__: JSON.stringify(alfaroBuildId) },
  plugins: [
    react(),
    {
      name: "alfaro-version-published",
      apply: "build" as const,
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ buildId: alfaroBuildId }),
        });
      },
    } as Plugin,
    mode === "development" && componentTagger(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      includeAssets: ["alfaro-logo-oficial.webp", "favicon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"],
      manifest: {
        id: "/", // Identidad anterior del PWA: conservar instalación existente en iPhone
        name: "AlFaroCafé Manager",
        short_name: "AlFaroCafé",
        description: "Cuadres, almacén y cuentas por cobrar de AlFaroCafé.",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        // Cuando el sistema entrega el enlace a la PWA, reutiliza su ventana.
        launch_handler: { client_mode: "navigate-existing" },
        orientation: "portrait",
        background_color: "#F7F1E6",
        theme_color: "#F7F1E6",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
