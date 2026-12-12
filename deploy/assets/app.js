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
