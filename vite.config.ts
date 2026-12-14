import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwind()],
  build: {
    target: "chrome116",
    rollupOptions: {
      input: [
        "popup.html",
        "studio.html",
        "offscreen.html",
        "src/background.ts",
      ],
      output: { entryFileNames: "[name].js" },
    },
  },
});
