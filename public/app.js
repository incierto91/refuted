const params = new URLSearchParams(location.search);
const requested = params.get("theme");
const saved = localStorage.getItem("refuted-theme");
const systemLight = window.matchMedia("(prefers-color-scheme: light)").matches;
const themeMeta = document.querySelector('meta[name="theme-color"]');
function paint(theme, explicit) {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else if (explicit) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  if (themeMeta) themeMeta.setAttribute("content", theme === "light" ? "#f6faf9" : "#081013");
  const toggle = document.querySelector("[data-theme-toggle]");
  if (toggle) toggle.textContent = theme === "light" ? toggle.getAttribute("data-dark") || "Dark" : toggle.getAttribute("data-light") || "Light";
}
const initial = requested === "light" || requested === "dark" ? requested : saved === "light" || saved === "dark" ? saved : systemLight ? "light" : "dark";
paint(initial, requested === "light" || requested === "dark" || saved === "light" || saved === "dark");
if (saved !== "light" && saved !== "dark" && requested !== "light" && requested !== "dark") {
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", (event) => {
    if (localStorage.getItem("refuted-theme")) return;
    paint(event.matches ? "light" : "dark", false);
  });
}
const themeToggle = document.querySelector("[data-theme-toggle]");
if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const explicit = document.documentElement.dataset.theme;
    const current = explicit === "light" || (!explicit && systemLight) ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    paint(next, true);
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

function spotlightConnect() {
  const card = document.getElementById("connect");
  if (!card) return false;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.remove("spotlight");
  void card.offsetWidth;
  card.classList.add("spotlight");
  const copyBtn = card.querySelector("[data-copy]");
  if (copyBtn instanceof HTMLElement) copyBtn.focus({ preventScroll: true });
  window.setTimeout(() => card.classList.remove("spotlight"), 1600);
  return true;
}
for (const link of document.querySelectorAll('a[href$="#connect"]')) {
  link.addEventListener("click", (event) => {
    if (document.getElementById("connect")) {
      event.preventDefault();
      spotlightConnect();
    }
  });
}
if (location.hash === "#connect") {
  window.setTimeout(spotlightConnect, 120);
}
