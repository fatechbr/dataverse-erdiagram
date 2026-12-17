// Applies the saved theme before the app renders (kept external: extension pages forbid inline scripts).
try {
  if (localStorage.getItem("theme") === "light") {
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");
  }
} catch (e) {}
