import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter"; // self-hosted: no runtime request to a font CDN
import { NativeEvents } from "@/components/native/NativeBridge";
import { IS_NATIVE } from "@/lib/platform";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { AuthProvider } from "@/lib/auth-context";
import { ExperienceProvider } from "@/lib/experience";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";

/** The website sends this as a header (next.config.mjs). Packed pages have no server to send one. */
const NATIVE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${process.env.NEXT_PUBLIC_API_ORIGIN ?? ""}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const metadata: Metadata = {
  title: { default: "MediCare AI", template: "%s · MediCare AI" },
  description: "Your health, connected.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#123B43" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>{/* the script below sets data-theme before React starts */}
      <head>
        {IS_NATIVE && <meta httpEquiv="Content-Security-Policy" content={NATIVE_CSP} />}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen font-sans">
        <ExperienceProvider>
          <ToastProvider>
            <AuthProvider>
              {IS_NATIVE && <NativeEvents />}
              {children}
            </AuthProvider>
          </ToastProvider>
        </ExperienceProvider>
      </body>
    </html>
  );
}
