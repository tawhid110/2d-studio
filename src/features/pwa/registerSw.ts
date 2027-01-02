/**
 * Registers the offline-capable PWA Service Worker (`./sw.js`) in production builds,
 * and unregisters stale service workers in dev mode so preview reloads always show fresh code.
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  if (import.meta.env.DEV) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((registration) => registration.unregister())),
      )
      .catch((error: unknown) => {
        console.warn('[pwa:registerServiceWorker] Dev SW cleanup skipped:', error);
      });
    if ('caches' in window) {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch((error: unknown) => {
          console.warn('[pwa:registerServiceWorker] Dev cache cleanup skipped:', error);
        });
    }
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
