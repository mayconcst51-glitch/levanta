/* Guarda o app inteiro no aparelho: depois da primeira abertura, funciona sem sinal.
   O número tem de ser o mesmo de VERSION em core.js. */
const N = 15, V = 'levanta-' + N, F = ['./', 'index.html', 'app.css', 'core.js', 'app.js', 'obra.js', 'teste.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
/* Se o sinal cair no meio, joga fora o que baixou e fica na versão que já funciona. */
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).catch(x => caches.delete(V).then(() => { throw x; })).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('levanta-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'versao' && e.ports[0]) e.ports[0].postMessage(N); });
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
