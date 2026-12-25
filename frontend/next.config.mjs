/** @type {import('next').NextConfig} */
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

// 'wasm-unsafe-eval' lets the barcode reader (WebAssembly, our own file) start; it does not allow eval().
// Content-Security-Policy. Next.js injects small inline scripts and styles for hydration, so
// script-src/style-src keep 'unsafe-inline' (a nonce-based policy needs a middleware and
// dynamic rendering for every page; documented as a known limitation). Everything else is
// locked down: no plugins, no framing, no foreign form targets, and requests only to this origin.
const isDev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Ignored over plain http (local development); effective behind the TLS reverse proxy.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation and microphone are allowed for this origin only: Find care and Emergency ask for
  // location, and voice dictation asks for the microphone, each only after a button press.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
];

// `npm run build:native`: a static bundle for the Android app. It has no server, so the API is
// called directly (lib/platform.ts) and the policy moves into a <meta> tag (app/layout.tsx).
const native = process.env.NEXT_PUBLIC_NATIVE === "1";

const nativeConfig = {
  reactStrictMode: true,
  output: "export",
  images: { unoptimized: true },
};

const webConfig = {
  reactStrictMode: true,
  pageExtensions: ["web.ts", "tsx", "ts"], // route.web.ts needs a server, so the Android bundle leaves it out
  poweredByHeader: false,
  // Same-origin proxy: the browser only ever talks to the web origin, so session cookies stay
  // first-party and no CORS is needed. The backend remains the authorization boundary.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${BACKEND_URL}/api/v1/:path*` }];
  },
  // Links to a doctor from before the id moved into the query string.
  async redirects() {
    return [{ source: "/care/book/:doctor", destination: "/care/book?doctor=:doctor", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default native ? nativeConfig : webConfig;
