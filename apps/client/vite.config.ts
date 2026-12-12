import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Plugin, defineConfig, minifySync } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import svgr from "vite-plugin-svgr";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ENTRIES_AWARE_MERGE_THRESHOLD = 20_000;
const MAPLIBRE_DIST = resolve(__dirname, "node_modules/maplibre-gl/dist");
const MAPLIBRE_FILES = ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs"];
const MAPLIBRE_VERSION = JSON.parse(readFileSync(resolve(MAPLIBRE_DIST, "../package.json"), "utf8")).version as string;
const MAPLIBRE_FOLDER = `assets/maplibre-gl-${MAPLIBRE_VERSION}`;

const INDEX_HTML_ASSET_PATTERN = /(?:src|href)="\/(assets\/[^"]+)"/g;
const TOP_LEVEL_SCRIPT_OR_STYLE = /^assets\/[^/]+\.(?:js|css)$/;

function precacheIndexHtmlAssets<Entry extends { url: string }>(entries: Entry[]): { manifest: Entry[] } {
  const html = readFileSync(resolve(__dirname, "dist/index.html"), "utf8");
  const loadedByIndexHtml = new Set(Array.from(html.matchAll(INDEX_HTML_ASSET_PATTERN), (match) => match[1]));
  return { manifest: entries.filter((entry) => !TOP_LEVEL_SCRIPT_OR_STYLE.test(entry.url) || loadedByIndexHtml.has(entry.url)) };
}

function maplibreFromDist(): Plugin {
  return {
    name: "maplibre-from-dist",
    apply: "build",
    enforce: "pre",
    resolveId(id) {
      if (id === "maplibre-gl") return { id: `/${MAPLIBRE_FOLDER}/maplibre-gl.mjs`, external: true };
      return null;
    },
    generateBundle() {
      for (const fileName of MAPLIBRE_FILES) {
        this.emitFile({ type: "asset", fileName: `${MAPLIBRE_FOLDER}/${fileName}`, source: readFileSync(resolve(MAPLIBRE_DIST, fileName)) });
      }
    },
  };
}

const INLINE_SCRIPT_PATTERN = /<script>([\s\S]*?)<\/script>/g;

function minifyInlineScripts(): Plugin {
  return {
    name: "minify-inline-scripts",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        return html.replace(INLINE_SCRIPT_PATTERN, (_, code: string) => {
          const result = minifySync("inline.js", code);
          if (result.errors.length > 0) throw new Error(`Inline script in index.html does not minify: ${result.errors[0].message}`);
          return `<script>${result.code}</script>`;
        });
      },
    },
  };
}

function getGitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return process.env.COMMIT_SHA ?? "";
  }
}

function getAppVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf8"));
    return (pkg.version as string) ?? "";
  } catch {
    return "";
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(getAppVersion()),
    "import.meta.env.VITE_GIT_COMMIT": JSON.stringify(getGitCommit()),
    "import.meta.env.VITE_MAPLIBRE_FOLDER": JSON.stringify(`/${MAPLIBRE_FOLDER}/`),
  },
  plugins: [
    maplibreFromDist(),
    minifyInlineScripts(),
    svgr(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react({ compiler: true }),
    tailwindcss(),
    {
      name: "react-scan",
      transformIndexHtml: {
        order: "pre",
        handler: (_, ctx) =>
          ctx.server
            ? [{ tag: "script", attrs: { src: "//unpkg.com/react-scan/dist/auto.global.js", crossorigin: "anonymous" }, injectTo: "head" }]
            : [],
      },
    },
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      manifest: {
        name: "BTSearch",
        short_name: "BTSearch",
        description:
          "Baza stacji bazowych sieci komórkowych w Polsce; mapa lokalizacji stacji bazowych w oparciu o ogólnodostępny wykaz pozwoleń radiowych",
        lang: "pl-PL",
        theme_color: "#0c0c0c",
        display: "standalone",
        display_override: ["window-controls-overlay", "standalone"],
        shortcuts: [
          {
            name: "Map",
            short_name: "Map",
            url: "/",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Stations",
            short_name: "Stations",
            url: "/stations",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "My Submissions",
            short_name: "Submissions",
            url: "/account/submissions",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
        share_target: {
          action: "/share-target",
          method: "GET",
          params: { title: "title", text: "text", url: "url" },
        },
      },
      injectManifest: {
        globPatterns: ["index.html", "assets/*.{js,css}", "assets/fonts/nunito-sans-latin*.woff2", "favicon.ico", "btsearch.webp"],
        globIgnores: ["sw.js"],
        manifestTransforms: [precacheIndexHtmlAssets],
      },
      pwaAssets: { disabled: false, config: true },
    }),
  ],
  optimizeDeps: {
    include: ["react", "react-dom", "react-i18next", "@hugeicons/react", "recharts"],
    exclude: ["maplibre-gl"],
  },
  build: {
    rolldownOptions: {
      experimental: { lazyBarrel: true },
      output: {
        entryFileNames: "assets/[name]-[hash:8].js",
        chunkFileNames: (chunk) => `assets/${chunk.name.replace(/~.*/, "")}-[hash:8].js`,
        assetFileNames: "assets/[name]-[hash:8][extname]",
        comments: {
          annotation: true,
        },
        codeSplitting: {
          groups: [
            {
              name: "locale-pl",
              test: /src[\\/]i18n[\\/]locales[\\/]pl-PL/,
              priority: 35,
            },
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler)\//,
              priority: 25,
            },
            {
              name: "router-vendor",
              test: /node_modules[\\/]@tanstack[\\/](react-router|router)/,
              priority: 20,
            },
            {
              name: "i18n-vendor",
              test: /node_modules[\\/](i18next|react-i18next)/,
              priority: 18,
            },
            {
              name: "initial-vendor",
              test: /node_modules/,
              tags: ["$initial"],
              priority: 16,
            },
            {
              name: "ui-vendor",
              test: /node_modules[\\/](@base-ui|@hugeicons|@floating-ui)/,
              priority: 15,
              entriesAware: true,
              entriesAwareMergeThreshold: ENTRIES_AWARE_MERGE_THRESHOLD,
            },
            {
              name: "tanstack-vendor",
              test: /node_modules[\\/]@tanstack[\\/](react-query|react-table|react-form|react-virtual|query-core|table-core|form-core|virtual-core)/,
              priority: 13,
              entriesAware: true,
              entriesAwareMergeThreshold: ENTRIES_AWARE_MERGE_THRESHOLD,
            },
            {
              name: "auth-vendor",
              test: /node_modules[\\/]@?better-auth/,
              priority: 12,
              entriesAware: true,
              entriesAwareMergeThreshold: ENTRIES_AWARE_MERGE_THRESHOLD,
            },
            {
              name: "vendor",
              test: /node_modules/,
              priority: 10,
              entriesAware: true,
              entriesAwareMergeThreshold: ENTRIES_AWARE_MERGE_THRESHOLD,
            },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
    dedupe: ["zod"],
  },
  server: {
    allowedHosts: ["dev.btsearch.pl"],
    warmup: {
      clientFiles: ["./src/components/**/*.tsx", "./src/features/**/*.tsx"],
    },
  },
});
