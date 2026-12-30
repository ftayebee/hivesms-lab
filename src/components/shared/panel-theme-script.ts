/** localStorage key of the panels' theme choice: "system" (default), "light" or "dark". */
export const PANEL_THEME_KEY = "smsflow-theme";

/** Runs in <head> before first paint: puts the resolved theme on <html data-theme>. Mirrors resolvePanelTheme. */
export const PANEL_THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${PANEL_THEME_KEY}")||"system";if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})()`;
