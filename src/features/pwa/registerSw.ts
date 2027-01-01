/**
 * Registers the offline-first PWA Service Worker (`./sw.js`).
 * Uses a relative URL so installation works on both root domains and GitHub Pages subpaths.
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const register = () => {
    void navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch((error: unknown) => {
        console.warn('[pwa:registerServiceWorker] Service worker registration skipped:', error);
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
