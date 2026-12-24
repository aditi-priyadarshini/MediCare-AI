import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import PageError from "@/app/(app)/error";

it("a broken page offers a retry and the way to emergency help, and shows no technical text", async () => {
  const reset = vi.fn();
  render(<PageError error={Object.assign(new Error("Cannot read x of undefined"), { digest: "abc1" })} reset={reset} />);
  expect(screen.getByRole("alert")).toHaveTextContent("This page stopped working");
  expect(screen.queryByText(/undefined/)).toBeNull();
  expect(screen.getByText(/abc1/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Emergency help" })).toHaveAttribute("href", "/emergency");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledOnce();
});
