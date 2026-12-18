import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./", // relative paths: works from any host path (GitHub Pages project site, Netlify, ...)
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate", // a new deploy replaces the cached app on the next launch
      includeAssets: ["icons/apple-touch-icon.png"],
      manifest: {
        name: "Lorcana Lab",
        short_name: "Lorcana",
        description: "Offline Lorcana practice board with bots and pass-and-play",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "landscape",
        background_color: "#0b0f16",
        theme_color: "#0b0f16",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // Card art (public/cards/*.webp) is precached only when it exists locally; the hosted build has none and uses CSS cards.
      workbox: { globPatterns: ["**/*.{js,css,html,png,svg,webp}"], navigateFallback: "index.html" },
    }),
  ],
  server: { host: true, fs: { allow: ["../.."] } },
});
