export interface SWRegistrationCallbacks {
  onUpdateReady?: (applyUpdate: () => void) => void;
}

export function registerServiceWorker(callbacks: SWRegistrationCallbacks = {}): (() => void) | undefined {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  const baseUrl = import.meta.env.BASE_URL;
  const controller = new AbortController();
  const { signal } = controller;
  let updateApproved = false;
  let reloading = false;

  const reloadIfApproved = () => {
    if (!updateApproved || reloading || signal.aborted) return;
    reloading = true;
    window.location.reload();
  };

  const register = async () => {
    try {
      const sw = navigator.serviceWorker;
      const registration = await sw.register(`${baseUrl}sw.js`, {
        scope: baseUrl, updateViaCache: 'none',
      });
      if (signal.aborted) return;
      sw.addEventListener('controllerchange', reloadIfApproved, { signal });

      const notifyWaiting = (worker: ServiceWorker) => {
        if (!sw.controller) return;
        const previousController = sw.controller;
        callbacks.onUpdateReady?.(() => {
          if (signal.aborted || reloading) return;
          updateApproved = true;
          // Başka sekme bu sürümü çoktan etkinleştirmiş olabilir.
          if (sw.controller !== previousController) {
            reloadIfApproved();
          } else {
            (registration.waiting ?? worker).postMessage({ type: 'SKIP_WAITING' });
          }
        });
      };

      let watched: ServiceWorker | null = null;
      const watchInstallation = () => {
        const worker = registration.installing;
        if (!worker || worker === watched) return;
        watched = worker;
        const onStateChange = () => {
          if (worker.state === 'installing') return;
          worker.removeEventListener('statechange', onStateChange);
          if (worker.state === 'installed') notifyWaiting(worker);
        };
        worker.addEventListener('statechange', onStateChange, { signal });
      };

      if (registration.waiting) notifyWaiting(registration.waiting);
      registration.addEventListener('updatefound', watchInstallation, { signal });
      // updatefound olayı register() sonuçlanmadan önce de gerçekleşebilir.
      watchInstallation();

      const checkForUpdate = () => {
        void registration.update().catch(() => {
          // Ağ çevrimdışıyken mevcut sürüm çalışmaya devam eder.
        });
      };
      window.addEventListener('online', checkForUpdate, { signal });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      }, { signal });
    } catch {
      // Gizlilik ayarları Service Worker erişimini kısıtlayabilir.
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', register, { once: true, signal });
  }
  return () => controller.abort();
}
