import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiBlob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiBlob }));

import { PagePreview } from "@/components/records/PagePreview";
import { ApiError } from "@/lib/api-client";

const made: string[] = [];
const revoked: string[] = [];
beforeEach(() => {
  made.length = revoked.length = 0;
  URL.createObjectURL = vi.fn(() => `blob:${made.push("x")}`);
  URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u));
  apiBlob.mockReset().mockResolvedValue(new Blob(["x"], { type: "image/jpeg" }));
});

it("loads nothing until it is opened, then shows the page", async () => {
  const user = userEvent.setup();
  const { container } = render(<PagePreview recordId="r1" pages={1} />);
  expect(apiBlob).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Show the document" }));
  expect(await screen.findByRole("img", { name: "Page 1 of your document" })).toHaveAttribute("src", "blob:1");
  expect(apiBlob.mock.calls[0]![0]).toBe("/documents/r1/preview?page=1");
  expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Hide the document" }));
  expect(revoked).toEqual(["blob:1"]); // the picture does not stay in memory
});

it("turns pages within the document", async () => {
  const user = userEvent.setup();
  render(<PagePreview recordId="r1" pages={2} />);
  await user.click(screen.getByRole("button", { name: "Show the document" }));
  await screen.findByRole("img");
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByRole("img", { name: "Page 2 of your document" })).toHaveAttribute("src", "blob:2");
  expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  expect(revoked).toEqual(["blob:1"]);
});

it("says when a page cannot be shown", async () => {
  apiBlob.mockRejectedValue(new ApiError(422, "PREVIEW_UNAVAILABLE", "This page can't be shown here."));
  render(<PagePreview recordId="r1" pages={1} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "Show the document" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("can't be shown"));
});
