import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        environment: "jsdom",
        maxWorkers: 2,
        include: ["src/**/*.test.{js,jsx,ts,tsx}"],
        setupFiles: [],
      },
    }),
  ),
);
