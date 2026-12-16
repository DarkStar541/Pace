let stored = [];
try {
  stored = JSON.parse(sessionStorage.getItem("pace-study-window") ?? "[]");
} catch {
  /* Show the empty state when storage is unavailable. */
}

const list = document.getElementById("sites");
for (const value of Array.isArray(stored) ? stored.slice(0, 8) : []) {
  if (typeof value !== "string" || value.length > 2048) continue;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    const link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = url.hostname + (url.pathname === "/" ? "" : url.pathname);
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  } catch {
    /* Ignore invalid stored links. */
  }
}
document.getElementById("empty").hidden = list.childElementCount > 0;
