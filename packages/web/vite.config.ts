import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";
import { VitePWA } from "vite-plugin-pwa";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Plugin } from "vite";

/** Dev only: the app POSTs its game state after every move; it is saved under .debug/ at the repo root so it can be read while a game is running. */
const debugState = (): Plugin => ({
  name: "lorcana-debug-state",
  apply: "serve",
  configureServer(server) {
    const dir = new URL("../../.debug/", import.meta.url).pathname;
    server.middlewares.use("/__debug/state", (req, res) => {
      if (req.method !== "POST") { res.statusCode = 405; res.end(); return; }
      let body = "";
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        try {
          const seed = String((JSON.parse(body) as { seed?: unknown }).seed ?? "unknown").replace(/\W/g, "");
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${dir}game-${seed}.json`, body);
          writeFileSync(`${dir}latest.json`, body);
          res.statusCode = 204;
        } catch { res.statusCode = 400; }
        res.end();
      });
    });
  },
});

export default defineConfig({
  base: "./", // relative paths: works from any host path (GitHub Pages project site, Netlify, ...)
  plugins: [
    debugState(),
    react(),
    // Old iPads (iOS 12 = Safari 12): transpile for them and bundle polyfills (structuredClone, ...) into the one modern bundle. Build only; `npm run dev` is for modern browsers.
    legacy({ targets: ["ios >= 12"], renderLegacyChunks: false, modernPolyfills: true }),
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
  build: { target: ["safari12"] }, // iOS 12 iPads: esbuild lowers ??, ?., class fields, ...
  preview: { host: true, allowedHosts: [".local"] }, // reach it by the Mac's Bonjour name (e.g. narnia.local), not just the IP
  server: { host: true, allowedHosts: [".local"], fs: { allow: ["../.."] } },
});
