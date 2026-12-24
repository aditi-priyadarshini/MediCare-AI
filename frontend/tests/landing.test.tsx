import { render, screen } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import manifest from "@/app/manifest";
import { Landing } from "@/components/landing/Landing";

vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ status: "anonymous" }) }));

it("says everything in text, without depending on the pictures or on scrolling", () => {
  render(<Landing />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your medicines, hour by hour");
  for (const title of ["A nudge when it is time", "Check the pack in your hand", "See where your results are heading", "Let someone close keep an eye"]) {
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  }
  expect(screen.getAllByRole("link", { name: "Create your account" })[0]).toHaveAttribute("href", "/register");
  expect(screen.getByRole("link", { name: /Emergency help/ })).toHaveAttribute("href", "/emergency");
});

it("does not promise what the app cannot do", () => {
  const { container } = render(<Landing />);
  const text = container.textContent!;
  expect(text).toContain("cannot prove a medicine is genuine");
  expect(text).toContain("not a medical device");
  expect(text).not.toMatch(/find doctors|look up doctors|clinically (reviewed|proven)|100%|trusted by/i);
});

it("every icon in the manifest exists, and the server image contains them", () => {
  for (const icon of manifest().icons!) expect(existsSync(`public${icon.src}`) || existsSync(`app${icon.src}`), icon.src).toBe(true);
  expect(readFileSync("Dockerfile", "utf8")).toContain("COPY --from=build /app/public ./public");
});
