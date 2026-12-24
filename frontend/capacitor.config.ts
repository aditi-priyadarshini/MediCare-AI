import type { CapacitorConfig } from "@capacitor/cli";

/** Android packaging. See docs/MOBILE_ARCHITECTURE_DECISION.md and docs/ANDROID_RELEASE.md. */
const config: CapacitorConfig = {
  // Different from the Expo app (org.example.medicare), so both can be installed side by side while
  // they are compared. Choose the final id before the first Play release: it can never change.
  appId: "org.example.medicare.web",
  appName: "MediCare AI",
  webDir: "out",
  backgroundColor: "#f8f7f3",
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  // No server.url on purpose: the app runs only the pages packed inside it.
  plugins: {
    // Calls go through Android's HTTP client: no CORS, and the HttpOnly session cookie stays in the
    // app's private cookie store, out of reach of page scripts.
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
    // A message that arrives while the app is open is shown like any other.
    PushNotifications: { presentationOptions: ["alert", "sound"] },
    LocalNotifications: { smallIcon: "ic_stat_medicare", iconColor: "#157873" },
  },
};

export default config;
