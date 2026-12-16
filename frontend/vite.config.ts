import path from "node:path";
import fs from "node:fs"
import { defineConfig, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { visualEdits } from "@emergentbase/visual-edits/vite";
const rootDir = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

// Supervisor exports DISABLE_HOT_RELOAD=true when the platform sets ENABLE_RELOAD=false.
const hotReloadDisabled = process.env.DISABLE_HOT_RELOAD === "true";

// Visual Edits (x-* JSX tagging, overlay, /edit-file endpoint) is dev-server-only by
// default (apply: serve); escape hatch mirrors DISABLE_HOT_RELOAD.
const visualEditsDisabled = process.env.DISABLE_VISUAL_EDITS === "true";

// Branded error overlay (build + runtime errors); escape hatch mirrors the two above.
const emergentOverlayDisabled = process.env.DISABLE_EMERGENT_OVERLAY === "true";

// Fails open: a broken overlay package must degrade to "no overlay" (Vite's own overlay
// takes over), never to "no dev server". Never let a preview aid take the app down.
async function loadEmergentOverlay() {
  if (emergentOverlayDisabled) return null;
  try {
    const mod = await import("@emergentbase/overlay/vite");
    return mod.emergentOverlay();
  } catch (e) {
    console.warn("[emergent-overlay] plugin failed to load; using Vite's overlay instead:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Pod inotify quota is node-shared and routinely exhausted; native fs.watch EMFILEs at
// boot. Polling is the load-bearing default (set before Vite evaluates the config).
if (!hotReloadDisabled) {
  process.env.CHOKIDAR_USEPOLLING = "true";
}

// https://vite.dev/config/
export default defineConfig(async () => {
  const emergentOverlay = await loadEmergentOverlay();
  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(visualEditsDisabled ? [] : [visualEdits()]),
      // No isServe guard: this factory takes no ConfigEnv arg, so build purity here rests
      // on the package's own `apply: "serve"`.
      ...(emergentOverlay ? [emergentOverlay] : []),
{
  name: "case-insensitive-path-fallback",
  enforce: "pre",
  resolveId(source, importer) {
    try {
      if (!importer || source.startsWith("\0")) return null;
      const resolvedBase = source.startsWith("@/")
        ? path.resolve(rootDir, "src", source.slice(2))
        : source.startsWith(".")
          ? path.resolve(path.dirname(importer), source)
          : null;
      if (!resolvedBase) return null;

      const relFromRoot = path.relative(rootDir, resolvedBase);
      if (relFromRoot.startsWith("..")) return null;

      const segments = relFromRoot.split(path.sep).filter(Boolean);
      let currentPath = rootDir;

      for (let i = 0; i < segments.length; i++) {
        if (!fs.existsSync(currentPath) || !fs.statSync(currentPath).isDirectory()) {
          return null;
        }
        const seg = segments[i];
        const segLower = seg.toLowerCase();
        const entries = fs.readdirSync(currentPath);
        const isLast = i === segments.length - 1;

        const matched = entries.find((entry) => {
          if (!isLast) return entry.toLowerCase() === segLower;
          const cleanName = entry.replace(/\.(tsx?|jsx?|d\.ts|mjs|cjs|json)$/i, "").toLowerCase();
          return entry.toLowerCase() === segLower || cleanName === segLower;
        });

        if (!matched) {
          if (isLast) {
            const subDir = path.join(currentPath, seg);
            if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
              const subIndex = fs
                .readdirSync(subDir)
                .find((entry) => /^index\.(tsx?|jsx?)$/i.test(entry));
              if (subIndex) return path.join(subDir, subIndex);
            }
            const indexMatch = entries.find((entry) => /^index\.(tsx?|jsx?)$/i.test(entry));
            if (indexMatch) return path.join(currentPath, indexMatch);
          }
          return null;
        }

        currentPath = path.join(currentPath, matched);
      }

      if (fs.existsSync(currentPath) && fs.statSync(currentPath).isDirectory()) {
        const idx = fs.readdirSync(currentPath).find((entry) => /^index\.(tsx?|jsx?)$/i.test(entry));
        if (idx) currentPath = path.join(currentPath, idx);
      }

      return fs.existsSync(currentPath) ? currentPath : null;
    } catch {
      return null;
    }
  },
},


    ],
    resolve: {
      alias: [
        { find: "html5-qrcode", replacement: path.resolve(rootDir, "node_modules/html5-qrcode/html5-qrcode.min.js") },

        { find: "@", replacement: path.resolve(rootDir, "./src") },
        // lucide 1.x dropped brand logos; src/lib/lucide-react.tsx restores them on top of the real package.
        { find: /^lucide-react$/, replacement: path.resolve(rootDir, "./src/lib/lucide-react.tsx") },
        { find: "lucide-react-upstream", replacement: path.resolve(rootDir, "./node_modules/lucide-react") },
        // recharts 3's Tooltip callback types reject the annotations agents write; src/lib/recharts.tsx adapts them.
        { find: /^recharts$/, replacement: path.resolve(rootDir, "./src/lib/recharts.tsx") },
        { find: "recharts-upstream", replacement: path.resolve(rootDir, "./node_modules/recharts") },
      ],
    },
    // Every shipped dep, pre-bundled up front. Vite discovers deps lazily, so the first
    // import outside the initial graph would trigger a re-optimize + reload mid-session.
    optimizeDeps: {
      include: [
        "@base-ui/react/button",
        "@base-ui/react/checkbox",
        "@base-ui/react/dialog",
        "@base-ui/react/input",
        "@base-ui/react/menu",
        "@base-ui/react/merge-props",
        "@base-ui/react/popover",
        "@base-ui/react/select",
        "@base-ui/react/tabs",
        "@base-ui/react/use-render",
        "@tanstack/react-query",
        "class-variance-authority",
        "clsx",
        "date-fns",
        "@icons-pack/react-simple-icons",
        "lucide-react-upstream",
        "motion/react",
        "next-themes",
        "react",
        "react-day-picker",
        "react-dom/client",
        "react-is",
        "react-router-dom",
        "recharts-upstream",
        "sonner",
        "tailwind-merge",
      ],
    },
    server: {
      host: true,
      port: 3000,
      allowedHosts: true,
      // Preview probe + /edit-file are cross-origin from the Emergent tab; Vite defaults to localhost-only CORS.
      cors: true,
      // No hmr.clientPort override: Vite infers the WS target from window.location, which
      // is correct on both localhost:3000 (smoke) and the https/:443 preview proxy.
      // Build-error rendering: emergent-overlay when it loaded, else Vite's own overlay.
      hmr: hotReloadDisabled ? false : { overlay: !emergentOverlay },
      watch: hotReloadDisabled ? null : { usePolling: true, interval: 300 },
      // The /api proxy convention: frontend code calls relative /api/*, never an
      // absolute backend URL. Target is the FastAPI dev server (supervisor: backend).
      proxy: {
        "/api": {
          target: "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
  } satisfies UserConfig;
});
