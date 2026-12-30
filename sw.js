const CACHE_NAME = 'prepmcat-super-v10-profile-reconcile-free-access';
const CORE = [
  './', './index.html', './login.html', './registration.html', './student.html', './lms.html', './teacher.html', './admin.html', './ambassadors.html',
  './css/prepm.css', './js/boot.js', './js/main.js', './js/firebase-config.js', './src/lib/smartPrepEngine.js', './assets/prepm-logo.png', './manifest.webmanifest',
  './lms/', './lms/notes/', './lms/resources/', './lms/questionbank/', './lms/questionbank/biology/', './lms/questionbank/chemistry/', './lms/questionbank/physics/', './lms/questionbank/english/', './lms/questionbank/logical-reasoning/', './lms/tests/', './lms/accountability/',
  './admin/', './teacher/', './register/', './sign-in/', './ambassadors/',
  './courses/max-bundle/', './courses/infinity-bundle/', './courses/infinity-pro-bundle/', './courses/accountability-monthly/',
  './checkout/max-bundle/', './checkout/infinity-bundle/', './checkout/infinity-pro-bundle/', './checkout/accountability-monthly/'
];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => { if (response.ok) { const clone=response.clone(); caches.open(CACHE_NAME).then(cache=>cache.put(event.request,clone)); } return response; }).catch(() => caches.match(event.request).then(hit => hit || caches.match('./index.html'))));
});
