/* global browser, chrome */
const api = typeof browser === "undefined" ? chrome : browser;
const statusText = document.getElementById("status");
const release = document.getElementById("release");

async function update() {
  const result = await api.runtime.sendMessage({ type: "status" });
  statusText.textContent = result?.active
    ? "Website blocking is on in your Focus window."
    : "Start a Focus timer with study sites to open a filtered window.";
  release.hidden = !result?.active;
}

release.addEventListener("click", async () => {
  const result = await api.runtime.sendMessage({ type: "release" });
  if (result?.ok) await update();
  else
    statusText.textContent = "Couldn’t end blocking. Closing the Focus window also ends blocking.";
});

void update();
