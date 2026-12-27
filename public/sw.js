// Service worker enxuto do PicoOS.
// Estratégia conservadora: a PÁGINA sempre tenta a rede primeiro (assim o site
// nunca "trava" numa versão antiga) e só cai no cache quando está offline / sem
// internet. Os pedaços do app, que nunca mudam de conteúdo, saem do guardado. As chamadas de dados (/api/...) nunca são cacheadas, pra não
// mostrar número velho nem atrapalhar o salvamento.
const CACHE = 'picoos-v6';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return; // POST de dados passa direto pra rede
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // recursos externos: não intervém
  if (url.pathname.startsWith('/api/')) return; // dados: sempre rede, sem cache

  // OS PEDAÇOS DO APP: SE JÁ ESTÃO NO APARELHO, NÃO ESPERA A INTERNET.
  //
  // "Não abre o sistema no computador", com a capa parada em "Está demorando".
  // O guardado só servia quando a rede dava ERRO, e internet fraca não dá erro:
  // fica pendurada, e o app esperando junto por um arquivo que já tinha.
  //
  // Aqui não existe risco de versão velha: o nome do arquivo muda quando o
  // conteúdo muda. Quem decide a versão é a página, e essa continua vindo da rede.
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      caches.match(req).catch(() => null).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
        }
        return res;
      }))
    );
    return;
  }

  // "É a abertura de uma página?" Só pra essas faz sentido devolver a página
  // guardada quando a internet cai — é assim que o app abre offline.
  const ehPagina = req.mode === 'navigate' || (req.destination === 'document');

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => {
        if (hit) return hit;
        // AQUI MORAVA UM DEFEITO CARO.
        //
        // Antes, qualquer coisa que faltasse caía em `caches.match('/')` — ou
        // seja, a PÁGINA. Um pedaço do programa (/_next/static/...js) que
        // falhasse na rede e ainda não estivesse guardado recebia HTML de
        // volta, onde o navegador esperava JavaScript. Resultado: o app inteiro
        // caía com "Application error: a client-side exception has occurred".
        //
        // E a hora exata em que isso acontece é a pior possível: no primeiro
        // acesso DEPOIS de uma versão nova, quando os pedaços têm nomes novos
        // que este aparelho nunca baixou. Internet de bar num sábado à noite
        // basta pra disparar.
        //
        // Devolver a página só serve pra quem pediu uma página. Pro resto, a
        // resposta honesta é "não consegui" — o navegador sabe lidar com isso,
        // e tentar de novo funciona.
        if (ehPagina) return caches.match('/').then((raiz) => raiz || Response.error());
        return Response.error();
      }))
  );
});

// --- Notificações (push) ---
// Chega um aviso do servidor mesmo com o app fechado: mostra a notificação.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = {}; }
  const title = data.title || 'PicoOS';
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: data.url || '/' },
    tag: data.tag || undefined,
    renotify: !!data.tag,
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

// Tocar na notificação: foca uma aba já aberta ou abre o app na tela certa.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      for (const c of lista) { if ('focus' in c) { c.navigate && c.navigate(alvo); return c.focus(); } }
      if (self.clients.openWindow) return self.clients.openWindow(alvo);
    })
  );
});
