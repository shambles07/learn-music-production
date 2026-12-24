// Runs before the page is drawn, so a dark page never flashes white first. The switch is in view.js.
try {
  const { theme } = JSON.parse(localStorage.getItem('first-patch-view')) ?? {};
  document.documentElement.dataset.theme = theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch {
  document.documentElement.dataset.theme = 'light';
}
