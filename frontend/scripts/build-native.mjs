/**
 * Builds the static bundle for the Android app and copies it into android/.
 *
 *   MOBILE_API_ORIGIN=https://app.example.com npm run build:native
 *
 * MOBILE_API_ORIGIN  address of the server, without a path. Must be https, except with
 *                    MOBILE_ALLOW_HTTP=1 for a debug build on your own network.
 * MOBILE_VERSION     version name sent to the server (default: package.json).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fail = (m) => {
  console.error(`build:native: ${m}`);
  process.exit(1);
};

let url;
try {
  url = new URL(process.env.MOBILE_API_ORIGIN ?? "");
} catch {
  fail("set MOBILE_API_ORIGIN to the server address, for example https://app.example.com");
}
if (url.origin !== process.env.MOBILE_API_ORIGIN.replace(/\/$/, "")) fail("MOBILE_API_ORIGIN must not contain a path");
if (url.protocol !== "https:" && process.env.MOBILE_ALLOW_HTTP !== "1") {
  fail("MOBILE_API_ORIGIN must use https. Health data and sessions travel over it.");
}

const version = process.env.MOBILE_VERSION ?? JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`MOBILE_VERSION must look like 1.2.3 (got ${version})`);

const push = existsSync(path.join(root, "android/app/google-services.json"));

const env = {
  ...process.env,
  NEXT_PUBLIC_NATIVE: "1",
  NEXT_PUBLIC_API_ORIGIN: url.origin,
  NEXT_PUBLIC_APP_VERSION: version,
  NEXT_PUBLIC_PUSH: push ? "1" : "",
  NEXT_TELEMETRY_DISABLED: "1",
};
const run = (pkg, ...args) => execFileSync(process.execPath, [path.join(root, "node_modules", pkg), ...args], { cwd: root, env, stdio: "inherit" });

rmSync(path.join(root, "out"), { recursive: true, force: true });
run("next/dist/bin/next", "build");
rmSync(path.join(root, "out/landing"), { recursive: true, force: true }); // the front page video: the app never shows it
run("@capacitor/cli/bin/capacitor", "sync", "android");
console.log(`\nAndroid assets are ready: version ${version}, server ${url.origin}, messages from the server ${push ? "on" : "off (no google-services.json)"}`);
