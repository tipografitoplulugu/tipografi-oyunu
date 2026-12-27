export interface SWRegistrationCallbacks {
  onUpdateReady?: (applyUpdate: () => void) => void;
}

export function registerServiceWorker(callbacks: SWRegistrationCallbacks = {}): (() => void) | undefined {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  // Başka bir sekme, bu sayfanın load olayından önce yeni sürümü etkinleştirebilir.
  let sw: ServiceWorkerContainer;
  let pageController: ServiceWorker | null;
  try {
    sw = navigator.serviceWorker;
    pageController = sw.controller;
  } catch {
    // Gizlilik ayarları Service Worker erişimini kısıtlayabilir.
    return;
  }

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
      const registration = await sw.register(`${baseUrl}sw.js`, {
        scope: baseUrl, updateViaCache: 'none',
      });
      if (signal.aborted) return;

      let notified = false;
      const notifyUpdate = (worker: ServiceWorker) => {
        if (!pageController || notified) return;
        notified = true;
        callbacks.onUpdateReady?.(() => {
          if (signal.aborted || reloading) return;
          updateApproved = true;
          // Başka sekme bu sürümü çoktan etkinleştirmiş olabilir.
          if (sw.controller !== pageController) {
            reloadIfApproved();
          } else {
            (registration.waiting ?? worker).postMessage({ type: 'SKIP_WAITING' });
          }
        });
      };

      // Arka plandaki sekme kurulum adımını kaçırıp doğrudan yeni sürüme bağlanabilir.
      const onControllerChange = () => {
        if (updateApproved) {
          reloadIfApproved();
        } else if (!pageController) {
          pageController = sw.controller;
        } else if (sw.controller && sw.controller !== pageController) {
          notifyUpdate(sw.controller);
        }
      };
      sw.addEventListener('controllerchange', onControllerChange, { signal });
      onControllerChange();

      let watched: ServiceWorker | null = null;
      const watchInstallation = () => {
        const worker = registration.installing;
        if (!worker || worker === watched) return;
        watched = worker;
        const onStateChange = () => {
          if (worker.state === 'installing') return;
          worker.removeEventListener('statechange', onStateChange);
          if (worker.state === 'installed') notifyUpdate(worker);
        };
        worker.addEventListener('statechange', onStateChange, { signal });
      };

      if (registration.waiting) notifyUpdate(registration.waiting);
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
      // Kayıt başarısız olduğunda açık oyun çalışmaya devam eder.
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', register, { once: true, signal });
  }
  return () => controller.abort();
}
