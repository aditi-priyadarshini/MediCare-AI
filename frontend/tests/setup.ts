import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";
import { misnamed } from "./names";

afterEach(() => {
  const wrong = misnamed(document);
  cleanup(); // first, so that one failure does not spill into the next test
  expect(wrong, "buttons or links whose name leaves out the words on them").toEqual([]);
});

// axe probes <canvas> for colour checks; jsdom has no canvas and logs "Not implemented" noise.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
