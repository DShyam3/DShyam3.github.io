import { defineConfig, loadEnv, type Plugin, type Rollup } from "vite";
import react from "@vitejs/plugin-react-swc";
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import SITE from "./src/config/site.json" with { type: "json" };

/**
 * Content-Security-Policy is injected as a <meta> tag because GitHub Pages
 * cannot serve custom response headers. Build-only: the dev server needs inline
 * scripts and eval for the react-refresh preamble and HMR.
 *
 * Note: `frame-ancestors` is ignored in a <meta> CSP — clickjacking is handled
 * by src/lib/frame-guard.ts instead.
 */
const cspPlugin = (supabaseUrl: string | undefined, umamiScriptUrl: string | null): Plugin => {
  const supabaseOrigins = supabaseUrl
    ? [supabaseUrl, supabaseUrl.replace(/^https:/, "wss:")]
    : [];
  // Allowed from wherever the configured script is served, so a self-hosted
  // Umami is not injected and then silently blocked. Umami Cloud's script
  // reports to a separate gateway host, which is added only for that host.
  const umamiOrigin = umamiScriptUrl ? new URL(umamiScriptUrl).origin : null;
  const umamiScriptOrigins = umamiOrigin ? [umamiOrigin] : [];
  const umamiConnectOrigins = umamiOrigin
    ? [umamiOrigin, ...(umamiOrigin === "https://cloud.umami.is" ? ["https://gateway.umami.is"] : [])]
    : [];

  const policy = [
    "default-src 'self'",
    ["script-src 'self'", ...umamiScriptOrigins].join(" "),
    // 'unsafe-inline': sonner injects a <style> element, and React renders
    // inline style attributes (Recharts sizing among them).
    "style-src 'self' 'unsafe-inline'",
    // Fonts are bundled from @fontsource (src/theme/fonts.ts), so no font CDN.
    // data: covers pdf.js's data: font fallback, which only its render path
    // reaches; payslip text extraction does not. Unchecked without it, so kept.
    "font-src 'self' data:",
    // Images come from Supabase storage, TMDB, flagcdn and Google Books thumbnails,
    // plus arbitrary cover URLs stored in the database.
    "img-src 'self' data: blob: https:",
    [
      "connect-src 'self'",
      ...supabaseOrigins,
      ...umamiConnectOrigins,
      // TMDB is not here: the browser reaches it only through tmdb-proxy.
      "https://www.googleapis.com",
      "https://openlibrary.org",
      "https://www.gov.uk",
      // Travel journal stop picker (stations, ports, bus stops) via OpenStreetMap Nominatim.
      "https://nominatim.openstreetmap.org",
      "https://vector.openstreetmap.org",
    ].join(" "),
    "object-src 'none'",
    // Watchlist trailers only (TrailerButton). The privacy-enhanced YouTube
    // host, and only it: trailer.ts builds every embed URL on this host.
    "frame-src https://www.youtube-nocookie.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join("; ");

  return {
    name: "inject-csp-meta",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend",
        },
      ];
    },
  };
};

/**
 * Fills in the site owner's identity — %SITE_*% tokens in index.html — from
 * src/config/site.json, and adds the Umami script tag when analytics is
 * configured. Runs before Vite's own %VITE_*% env substitution so both kinds
 * of token resolve regardless of order.
 */
/** For values dropped into HTML attributes: a quote in the description
 *  would otherwise end the attribute and break every tag after it. */
const escapeHtmlAttribute = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const sitePlugin = (): Plugin => {
  const { name, siteTitle, tagline, role, description, url, twitterHandle, socials, analytics } = SITE;
  const tokens: Record<string, string> = {
    SITE_TITLE: siteTitle,
    SITE_DESCRIPTION: description,
    SITE_AUTHOR: name,
    SITE_FIRST_NAME: name.split(" ")[0],
    SITE_URL: `${url}/`,
    SITE_OG_IMAGE: `${url}/og-image.png`,
    SITE_OG_IMAGE_ALT: `${name} — ${tagline.toLowerCase()}`,
    SITE_TWITTER_HANDLE: twitterHandle,
  };
  const sameAs = socials
    .map((s) => s.href)
    .filter((href) => href.startsWith("https://") || href.startsWith("http://"));
  const structuredData = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        name,
        jobTitle: role,
        url: `${url}/`,
        sameAs,
      },
      {
        "@type": "WebSite",
        name: siteTitle,
        url: `${url}/`,
        description,
        author: { "@type": "Person", name },
      },
    ],
  }).replace(/</g, "\\u003c");

  const fill = (text: string, escape: (value: string) => string) =>
    Object.entries(tokens).reduce((acc, [key, value]) => acc.replaceAll(`%${key}%`, escape(value)), text);

  return {
    name: "inject-site-meta",
    // The manifest is a public file, copied as it is, so its tokens are filled in the copy.
    writeBundle({ dir }) {
      const file = path.join(dir ?? "dist", "manifest.webmanifest");
      fs.writeFileSync(file, fill(fs.readFileSync(file, "utf8"), (value) => JSON.stringify(value).slice(1, -1)));
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const withTokens = fill(html, escapeHtmlAttribute);
        const tags: Array<{
          tag: string;
          attrs?: Record<string, string | boolean>;
          children?: string;
          injectTo: "head";
        }> = [
          {
            tag: "script",
            attrs: { type: "application/ld+json" },
            children: structuredData,
            injectTo: "head",
          },
        ];
        if (analytics.umamiWebsiteId) {
          tags.push({
            tag: "script",
            attrs: {
              defer: true,
              src: analytics.umamiScriptUrl,
              "data-website-id": analytics.umamiWebsiteId,
              "data-exclude-search": "true",
              // src/lib/visit-counter.ts
              "data-before-send": "beforeVisitIsCounted",
            },
            injectTo: "head",
          });
        }
        return { html: withTokens, tags };
      },
    },
  };
};

/** Chunks of the Watchlist's pages, which reopen offline. */
const OFFLINE_MODULES = /\/src\/features\/watchlist\//;
/** Small public files a Watchlist page draws: platform logos and the app icons. */
const FONT_FILE = /\.(woff2?|ttf|otf)$/;
const OFFLINE_PUBLIC = ["platform-logos", "manifest.webmanifest", "favicon.ico", "icon-192.png", "apple-touch-icon.png"];

/**
 * Emits /sw.js from scripts/service-worker.js with this build's version and
 * the files it precaches: the index, the entry's code, every Watchlist page's
 * code and what it imports, the fonts, and OFFLINE_PUBLIC. Other sections'
 * code is not precached, so a visitor's first load does not fetch all of it.
 * Build-only; src/lib/service-worker.ts registers it.
 */
const serviceWorkerPlugin = (): Plugin => ({
  name: "emit-service-worker",
  apply: "build",
  enforce: "post",
  generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter((file): file is Rollup.OutputChunk => file.type === "chunk");
    const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
    const files = new Set<string>();
    const visit = (chunk: Rollup.OutputChunk | undefined) => {
      if (!chunk || files.has(chunk.fileName)) return;
      files.add(chunk.fileName);
      chunk.viteMetadata?.importedCss.forEach((file) => files.add(file));
      // Fonts are picked below, by subset; the CSS names every subset and format.
      chunk.viteMetadata?.importedAssets.forEach((file) => { if (!FONT_FILE.test(file)) files.add(file); });
      chunk.imports.forEach((file) => visit(byFile.get(file)));
      // A lazy part of a Watchlist page is followed; another section's is not.
      chunk.dynamicImports
        .map((file) => byFile.get(file))
        .filter((next) => next?.facadeModuleId && OFFLINE_MODULES.test(next.facadeModuleId))
        .forEach(visit);
    };
    chunks
      .filter((chunk) => chunk.isEntry || (chunk.facadeModuleId && OFFLINE_MODULES.test(chunk.facadeModuleId)))
      .forEach(visit);
    // Latin and Latin Extended cover every title; other subsets load on first use.
    for (const file of Object.keys(bundle)) if (file.endsWith(".woff2") && file.includes("-latin-")) files.add(file);

    const publicFiles = OFFLINE_PUBLIC.flatMap((name) => {
      const full = path.resolve(import.meta.dirname, "public", name);
      if (!fs.existsSync(full)) return [];
      return fs.statSync(full).isDirectory() ? fs.readdirSync(full).map((file) => `${name}/${file}`) : [name];
    });
    const precache = ["/", ...[...files].sort().map((file) => `/${file}`), ...publicFiles.map((file) => `/${file}`)];
    const template = fs.readFileSync(path.resolve(import.meta.dirname, "scripts/service-worker.js"), "utf8");
    // A new version whenever anything it serves could differ: hashed names
    // cover /assets/; the index, the worker and public files (unhashed) are
    // hashed by content, so a changed logo is fetched again.
    const index = bundle["index.html"];
    const hash = createHash("sha256")
      .update(precache.join("\n"))
      .update(index && index.type === "asset" ? String(index.source) : "")
      .update(template);
    for (const file of publicFiles) hash.update(fs.readFileSync(path.resolve(import.meta.dirname, "public", file)));
    const version = hash.digest("hex").slice(0, 12);
    this.emitFile({
      type: "asset",
      fileName: "sw.js",
      source: template.replace("__SW_VERSION__", version).replace("__SW_PRECACHE__", JSON.stringify(precache)),
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  return {
    base: "/",
    // Which build is live, shown on /dev. GitHub Actions sets these; a local build has none.
    define: {
      __BUILD__: JSON.stringify({
        commit: process.env.GITHUB_SHA ?? "",
        runId: process.env.GITHUB_RUN_ID ?? "",
        repository: process.env.GITHUB_REPOSITORY ?? "",
        builtAt: new Date().toISOString(),
      }),
    },
    server: {
      host: "::",
      port: 8080,
      fs: {
        allow: [
          import.meta.dirname,
          fs.realpathSync(path.resolve(import.meta.dirname, "node_modules")),
        ],
      },
    },
    plugins: [
      react(),
      cspPlugin(env.VITE_SUPABASE_URL, SITE.analytics.umamiWebsiteId ? SITE.analytics.umamiScriptUrl : null),
      sitePlugin(),
      serviceWorkerPlugin(),
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    // Pre-bundle deps lazily loaded by the Travel H3 worker and vector tiles so
    // zooming in during dev does not re-optimize mid-session (504 Outdated Optimize Dep).
    optimizeDeps: {
      include: ["h3-js", "@mapbox/vector-tile", "pbf"],
    },
    // Vitest reads this config too. Node environment only: the suites here
    // cover pure logic (sync decisions, formatting), which is the part worth
    // testing without a DOM.
    test: {
      include: ["src/**/*.test.ts"],
      environment: "node",
      setupFiles: ["src/test-date.ts"],
    },
    build: {
      // Fonts always ship as files. Doto's subsets fall under the 4 kB inline
      // limit, and inlined they put every weight and subset into the
      // render-blocking CSS instead of letting unicode-range fetch only the
      // faces a page draws.
      assetsInlineLimit: (filePath: string) => (/\.woff2?$/.test(filePath) ? false : undefined),
      rollupOptions: {
        output: {
          /**
           * Group node_modules into a few stable chunks.
           *
           * Vite's default splitting produced ~20 chunks of 4 kB each -- one
           * per icon, one per Radix primitive -- and a route pulled
           * about twenty of them before it could render. On the dev server
           * that is free; on GitHub Pages it is twenty cold round trips every
           * time you open a section you have not visited yet, which is why
           * navigation felt fine locally and slow in production.
           *
           * Only libraries every page already needs are grouped. Route chunks
           * and route-specific libraries are left alone -- recharts above all,
           * which is reachable only from the finance page and would push
           * ~400 kB onto every other page if it were hoisted.
           */
          manualChunks(id: string) {
            if (!id.includes("node_modules")) return;
            if (id.includes("recharts") || id.includes("/d3-")) return;
            if (id.includes("react-router")) return "vendor-react";
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) {
              return "vendor-react";
            }
            if (id.includes("@supabase")) return "vendor-supabase";
            if (id.includes("@tanstack")) return "vendor-query";
            if (
              id.includes("pixelarticons") ||
              id.includes("class-variance-authority") ||
              id.includes("clsx") ||
              id.includes("tailwind-merge")
            ) {
              return "vendor-ui";
            }
            // No catch-all bucket. Anything not named above (sonner, ...)
            // is reachable from only some routes, and a catch-all would make
            // the entry chunk eagerly pull it on every page load.
            return undefined;
          },
        },
      },
    },
  };
});
