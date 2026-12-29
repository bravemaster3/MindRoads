((dark) => {
  const apply = () => (document.documentElement.dataset.theme = dark.matches ? "dark" : "light");
  apply();
  dark.addEventListener("change", apply);
})(matchMedia("(prefers-color-scheme: dark)"));
