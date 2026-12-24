/** True when the visitor asked for less motion, on the device or in the app's own settings. */
export const isCalm = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches !== false || document.documentElement.dataset.reduceMotion === "true";
