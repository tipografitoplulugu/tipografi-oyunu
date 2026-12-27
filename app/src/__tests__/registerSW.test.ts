import { afterEach, describe, expect, it, vi } from 'vitest';

function mockRegistration() {
  const worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), {
    installing: worker, waiting: null, update: vi.fn(async () => {}),
  });
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: {} as object | null, register: vi.fn(async () => registration),
  });
  const reload = vi.fn();
  const win = Object.assign(new EventTarget(), { location: { reload } });
  vi.stubEnv('PROD', true);
  vi.stubGlobal('navigator', { serviceWorker });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { readyState: 'complete' }));
  return { worker, registration, serviceWorker, reload, win };
}

describe('Service Worker güncelleme bildirimi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('kayıt tamamlandığında kurulumu başlamış güncellemeyi bir kez bildirir', async () => {
    const { worker, serviceWorker, reload } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const onUpdateReady = vi.fn<(apply: () => void) => void>();
    registerServiceWorker({ onUpdateReady });
    await Promise.resolve();
    worker.state = 'installed';
    worker.dispatchEvent(new Event('statechange'));
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    onUpdateReady.mock.calls[0][0]();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('başka sekmede etkinleşen güncellemede onay bekler ve ikinci bir controllerchange beklemez', async () => {
    const { worker, registration, serviceWorker, reload } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const onUpdateReady = vi.fn<(apply: () => void) => void>();
    registerServiceWorker({ onUpdateReady });
    await Promise.resolve();
    registration.dispatchEvent(new Event('updatefound'));
    worker.state = 'installed';
    worker.dispatchEvent(new Event('statechange'));
    worker.state = 'activated';
    serviceWorker.controller = worker;
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    onUpdateReady.mock.calls[0][0]();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('arka planda kurulum bildirimini kaçıran sekme de Güncelle ile geçiş yapar', async () => {
    const { worker, serviceWorker, reload } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const onUpdateReady = vi.fn<(apply: () => void) => void>();
    registerServiceWorker({ onUpdateReady });
    await Promise.resolve();
    worker.state = 'activated';
    serviceWorker.controller = worker;
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    onUpdateReady.mock.calls[0][0]();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it.each(['loading', 'complete'])('sayfa %s durumundayken kayıt öncesi sürüm değişimini fark eder', async (readyState) => {
    const { worker, serviceWorker, win } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const onUpdateReady = vi.fn();
    Object.assign(document, { readyState });
    registerServiceWorker({ onUpdateReady });
    serviceWorker.controller = worker;
    win.dispatchEvent(new Event('load'));
    await Promise.resolve();
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
  });

  it('ilk kurulumda güncelleme bildirimi göstermez', async () => {
    const { worker, serviceWorker } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const onUpdateReady = vi.fn();
    serviceWorker.controller = null;
    registerServiceWorker({ onUpdateReady });
    await Promise.resolve();
    serviceWorker.controller = worker;
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    expect(onUpdateReady).not.toHaveBeenCalled();
  });

  it('uygulama kapandığında güncelleme denetimi dinleyicilerini kaldırır', async () => {
    const { registration, win } = mockRegistration();
    const { registerServiceWorker } = await import('../pwa/registerSW');
    const dispose = registerServiceWorker();
    await Promise.resolve();
    win.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(1);
    if (typeof dispose === 'function') dispose();
    win.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});
