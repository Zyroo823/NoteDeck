(() => {
  let theme = "dark";
  let textSize = "normal";
  let reduceMotion = false;
  try {
    theme = localStorage.getItem("notedeck-theme") || theme;
    textSize = localStorage.getItem("notedeck-text-size") || textSize;
    reduceMotion = localStorage.getItem("notedeck-reduce-motion") === "true";
  } catch {
    // Keep the defaults when browser storage is unavailable.
  }
  const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  if (/Android/i.test(navigator.userAgent)) {
    // Let Android browsers reserve the system navigation area themselves.
    root.dataset.android = "true";
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.content = viewport.content.replace("viewport-fit=cover", "viewport-fit=auto");
  }
  root.classList.toggle("dark", theme !== "light" && (theme !== "system" || !prefersLight));
  root.dataset.textSize = textSize === "large" ? "large" : "normal";
  root.dataset.reduceMotion = String(reduceMotion || prefersReducedMotion);
})();
