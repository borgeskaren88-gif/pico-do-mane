// "Não abre o sistema no computador."
//
// A foto dela mostrava a capa parada em "Está demorando mais que o normal", num
// notebook que já tinha aberto o PicoOS antes. Os pedaços do app estavam
// guardados ali dentro, e mesmo assim ele esperava a internet entregar tudo de
// novo: o guardado só servia quando a rede dava ERRO, e internet fraca não dá
// erro — fica pendurada.
import { chromium } from 'playwright';
import http from 'node:http';

let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };

// Uma internet que a gente estraga quando quer: fica na frente do app e, no modo
// "pendurada", engole os pedidos sem responder.
let pendura = () => false;
const pedidos = [];
const ponte = http.createServer((req, res) => {
  pedidos.push(req.url);
  if (pendura(req.url)) return; // nunca responde
  const p = http.request({ host: '127.0.0.1', port: 3100, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => res.destroy());
  req.pipe(p);
});
await new Promise((ok) => ponte.listen(3199, ok));
const BASE = 'http://localhost:3199';

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
const pg = await ctx.newPage();
const abriu = () => pg.waitForFunction(() => window.__picoosAbriu === true && !document.getElementById('picoos-abrindo'), null, { timeout: 7000 }).then(() => true, () => false);

console.log('\n### abre normal e guarda o app no aparelho');
await pg.goto(BASE, { waitUntil: 'load' });
cobra('abriu', await abriu());
await pg.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
await pg.reload({ waitUntil: 'load' });
await abriu();
await pg.waitForTimeout(1500);

console.log('\n### a internet engasga nos pedaços do app: abre com o que já está guardado');
// Sem a memória curta do navegador, senão quem salva é ela e não o app.
const cdp = await ctx.newCDPSession(pg);
await cdp.send('Network.clearBrowserCache');
pendura = (u) => u.startsWith('/_next/static/');
pedidos.length = 0;
const t0 = Date.now();
await pg.reload({ waitUntil: 'commit' });
cobra('abriu sem esperar a internet', await abriu(), `${Date.now() - t0} ms`);
cobra('e nem pediu de novo o que já tinha', !pedidos.some((u) => u.startsWith('/_next/static/')), `${pedidos.filter((u) => u.startsWith('/_next/static/')).length} pedidos`);

ponte.closeAllConnections?.(); ponte.close();
await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} COISA(S) RUIM(NS)`);
process.exit(ruim === 0 ? 0 : 1);
