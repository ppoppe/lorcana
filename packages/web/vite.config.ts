import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./", // relative paths: works from any host path (GitHub Pages project site, Netlify, ...)
  plugins: [react()],
  server: { host: true, fs: { allow: ["../.."] } },
});
