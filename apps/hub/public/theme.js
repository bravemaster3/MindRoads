((dark) => {
  // The device decides, until somebody chooses. A browser may refuse to remember it.
  const chosen = () => {
    try {
      return localStorage.getItem("theme");
    } catch {
      return null;
    }
  };
  const root = document.documentElement;
  const apply = () => (root.dataset.theme = chosen() ?? (dark.matches ? "dark" : "light"));
  apply();
  dark.addEventListener("change", apply);
  addEventListener("storage", apply);
  // Here and not in the page, so that it also works before the other scripts are there.
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.(".hub-theme")) return;
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("theme", root.dataset.theme);
    } catch {
      // Then it holds for this page only.
    }
  });
})(matchMedia("(prefers-color-scheme: dark)"));
