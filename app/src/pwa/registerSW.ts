export interface SWRegistrationCallbacks {
  onUpdateReady?: (applyUpdate: () => void) => void;
}

let pendingApply: (() => void) | null = null;
let updateApproved = false;
let reloading = false;
let controllerListenerBound = false;
let updateCheckListenersBound = false;

export function registerServiceWorker(callbacks: SWRegistrationCallbacks = {}): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }

  const baseUrl = import.meta.env.BASE_URL;
  const swUrl = `${baseUrl}sw.js`;

  const register = () => {
    if (!controllerListenerBound) {
      controllerListenerBound = true;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        // Yalnızca kullanıcı güncelleme düğmesiyle onayladığında sayfayı yenile.
        if (updateApproved && pendingApply) {
          reloading = true;
          window.location.reload();
        }
      });
    }

    navigator.serviceWorker
      .register(swUrl, { scope: baseUrl, updateViaCache: 'none' })
      .then((registration) => {
        const notifyWaiting = (worker: ServiceWorker | null) => {
          if (!worker || !navigator.serviceWorker.controller) return;
          const applyUpdate = () => {
            updateApproved = true;
            worker.postMessage({ type: 'SKIP_WAITING' });
          };
          pendingApply = applyUpdate;
          callbacks.onUpdateReady?.(applyUpdate);
        };

        if (registration.waiting) {
          notifyWaiting(registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              notifyWaiting(installing);
            }
          });
        });

        if (!updateCheckListenersBound) {
          updateCheckListenersBound = true;
          const checkForUpdate = () => {
            registration.update().catch(() => {
              // Çevrimdışı ortamda sessizce geç
            });
          };
          window.addEventListener('online', checkForUpdate);
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              checkForUpdate();
            }
          });
        }
      })
      .catch(() => {
        // Çevrimdışı ortamda veya desteklenmeyen bağlamda sessizce geç
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
