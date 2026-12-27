export async function registerServiceWorker(): Promise<void> {
  // Absent hors HTTPS et localhost : l'app marche, mais ne se recharge pas sans réseau.
  if (!('serviceWorker' in navigator)) {
    return;
  }
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
  registration.active?.postMessage({ type: 'cache-loaded-files', urls: [...new Set(urls)] });
}
