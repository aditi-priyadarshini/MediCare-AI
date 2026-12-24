export const KEY = "medicare.theme";
export const CHANGED = "medicare:theme";

/**
 * Runs in the page before anything is painted, so a dark screen never flashes white. It is also the
 * only code that sets data-theme: the choice, another tab, or the phone's own setting changing.
 * `medicareTheme` keeps the choice for this visit when storage is blocked.
 */
export const THEME_SCRIPT = `(function(){var m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");function a(){var t=window.medicareTheme;if(!t)try{t=localStorage.getItem("${KEY}")}catch(e){}document.documentElement.dataset.theme=t==="dark"||(t!=="light"&&m&&m.matches)?"dark":"light"}a();if(m&&m.addEventListener)m.addEventListener("change",a);addEventListener("storage",a);addEventListener("${CHANGED}",a)})()`;
