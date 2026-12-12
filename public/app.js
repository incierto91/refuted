const params = new URLSearchParams(location.search);
const requested = params.get("theme");
const stored = requested === "light" || requested === "dark" ? requested : localStorage.getItem("refuted-theme");
const themeMeta = document.querySelector('meta[name="theme-color"]');
function paint(theme) {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  if (themeMeta) themeMeta.setAttribute("content", theme === "light" ? "#B86E00" : "#FFB020");
  const toggle = document.querySelector("[data-theme-toggle]");
  if (toggle) toggle.textContent = theme === "light" ? toggle.getAttribute("data-dark") || "Dark" : toggle.getAttribute("data-light") || "Light";
}
if (stored === "light" || stored === "dark") paint(stored);
const themeToggle = document.querySelector("[data-theme-toggle]");
if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    paint(next);
    localStorage.setItem("refuted-theme", next);
  });
}
const copy = document.querySelectorAll("[data-copy]");
for (const node of copy) {
  node.addEventListener("click", async () => {
    const button = node;
    const value = button.getAttribute("data-copy") || "";
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    const previous = button.textContent;
    button.textContent = button.getAttribute("data-copied") || "Copied";
    window.setTimeout(() => {
      button.textContent = previous;
    }, 1600);
  });
}
