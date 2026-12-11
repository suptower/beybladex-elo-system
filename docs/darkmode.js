// The site is dark only. The class stays on <body> so the legacy `body.dark` rules keep applying;
// pages also ship it in their markup to avoid a flash of the old light theme.
document.body.classList.add("dark");
try {
    localStorage.setItem("theme", "dark");
} catch (e) {
    // storage may be unavailable (private mode); nothing depends on it
}
