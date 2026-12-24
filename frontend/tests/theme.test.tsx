import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeChoice } from "@/components/settings/PreferenceControls";
import { THEME_SCRIPT } from "@/lib/theme-script";

const shown = () => document.documentElement.dataset.theme;
let deviceDark: boolean;
let deviceChanged: () => void;
let listeners: Array<[string, EventListenerOrEventListenerObject]>;

/** Runs the script as the page does, and remembers its listeners so tests do not affect each other. */
function start() {
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, "addEventListener").mockImplementation((type: string, fn: EventListenerOrEventListenerObject) => {
    listeners.push([type, fn]);
    add(type, fn);
  });
  new Function(THEME_SCRIPT)();
  spy.mockRestore();
}

beforeEach(() => {
  deviceDark = false;
  listeners = [];
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ get matches() { return deviceDark; }, addEventListener: (_: string, fn: () => void) => (deviceChanged = fn), removeEventListener: () => {} }));
});
afterEach(() => {
  listeners.forEach(([type, fn]) => window.removeEventListener(type, fn));
  delete (window as { medicareTheme?: string }).medicareTheme;
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("follows the device until the person chooses", () => {
  start();
  expect(shown()).toBe("light");
  deviceDark = true;
  deviceChanged();
  expect(shown()).toBe("dark");
});

it("a choice applies at once, is kept, and wins over the device", async () => {
  start();
  render(<ThemeChoice />);
  expect(screen.getByRole("radio", { name: "Same as device" })).toBeChecked();
  await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
  expect(shown()).toBe("dark");
  expect(localStorage.getItem("medicare.theme")).toBe("dark");
  await userEvent.click(screen.getByRole("radio", { name: "Light" }));
  deviceDark = true;
  deviceChanged();
  expect(shown()).toBe("light");
  await userEvent.click(screen.getByRole("radio", { name: "Same as device" }));
  expect(shown()).toBe("dark");
});

it("follows a change made in another tab", () => {
  start();
  render(<ThemeChoice />);
  localStorage.setItem("medicare.theme", "dark");
  act(() => void window.dispatchEvent(new Event("storage")));
  expect(shown()).toBe("dark");
  expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
});

it("still works for this visit when storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  start();
  render(<ThemeChoice />);
  await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
  expect(shown()).toBe("dark");
  expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
});
