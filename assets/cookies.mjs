const clear = document.querySelector("#clear-favorites");
clear.onclick = () => {
  const status = document.querySelector("#clear-status");
  try {
    const keys = Object.keys(localStorage).filter((key) =>
      /^evs-[0-9a-f-]{36}$/.test(key),
    );
    if (!keys.length) {
      status.textContent = "No gallery favorites saved in this browser.";
      return;
    }
    if (
      !confirm(
        "Remove all saved gallery favorites in this browser? This cannot be undone.",
      )
    )
      return;
    keys.forEach((key) => localStorage.removeItem(key));
    status.textContent = "Favorites cleared. Refresh any open gallery tabs.";
  } catch {
    status.textContent =
      "Browser storage is unavailable. Use your browser’s site data settings.";
  }
};
