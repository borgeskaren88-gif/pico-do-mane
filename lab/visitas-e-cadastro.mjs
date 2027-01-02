// "VOCÊ CONSEGUE SABER SE ALGUÉM JÁ FEZ O TESTE GRÁTIS NO PicoOS?" / "QUERO OS DOIS"
//
// O QUE ESTE TESTE GUARDA:
//   - O AVISO: criou o teste grátis, o celular da DONA DO PICO apita na hora —
//     só o dela, uma vez, sem o WhatsApp da pessoa escrito, e tocar abre /admin.
//   - O CADASTRO NÃO DEPENDE DO AVISO: com o serviço de avisos travado, a pessoa
//     se cadastra igual, sem ficar esperando.
//   - AS VISITAS: cada pessoa conta uma vez por dia; equipe logada, aparelho que
//     já usa o PicoOS e robô não contam; e ninguém enche o banco de uma rede só.
//   - Só a sala de máquinas vê os números, e dá pra voltar de lá pro PicoOS.
//
// LAB_ENV: ADMIN_PASSWORD=Admin@123
// LAB_ENV: LISTA_CACHE_MS=0
// LAB_ENV: NODE_TLS_REJECT_UNAUTHORIZED=0
import https from 'https';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { readFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { createRequire } from 'module';
import { chromium } from 'playwright';

const ece = createRequire(import.meta.url)('http_ece');
const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(linhas.map(([chave, valor]) => ({ chave, valor }))) });
const chaves = async (comeco) => (await (await fetch(`${BANCO}?select=chave&chave=like.${encodeURIComponent(comeco + '%')}`)).json()).map((r) => r.chave);

await import('./sem-extensao.mjs');
const V = await import('../lib/visitas.js');

console.log('\n### a conta (lib/visitas)');
{
  const k = (d, q, p) => V.chaveDaVisita(d, q, p);
  const r = V.resumirVisitas([
    k('2027-01-20', 'a-1', 'conheca'), k('2027-01-20', 'a-1', 'criar'), k('2027-01-20', 'b-1', 'flyer'),
    k('2027-01-14', 'a-1', 'conheca'), k('2027-01-13', 'c-1', 'criar'), k('2026-12-22', 'd-1', 'conheca'), k('2026-12-21', 'e-1', 'conheca'),
    'visita:lixo', 'visita:2027-01-20:z-1:outra', null,
  ], ['2027-01-20T02:30:00.000Z', '2027-01-20T15:00:00.000Z', null, 'x'], '2027-01-20');
  cobra('hoje: 2 pessoas (a mesma em duas páginas é uma), 1 no formulário', r.hoje.abriram === 2 && r.hoje.formulario === 1, JSON.stringify(r.hoje));
  cobra('cadastro às 23h30 do dia 19 é do dia 19, não do 20', r.hoje.criaram === 1 && r.semana.criaram === 2);
  cobra('7 dias vão do dia 14 ao 20', r.semana.abriram === 3 && r.semana.formulario === 1, JSON.stringify(r.semana));
  cobra('30 dias vão de 22/12 a 20/01', r.mes.abriram === 5 && r.mes.formulario === 2, JSON.stringify(r.mes));
  cobra('linha velha vence com mais de 60 dias, a outra fica', JSON.stringify(V.visitasVencidas([k('2026-11-20', 'a-1', 'criar'), k('2026-11-21', 'a-1', 'criar'), 'negocios'], '2027-01-20')) === JSON.stringify([k('2026-11-20', 'a-1', 'criar')]));
  const f = (abriram, formulario, criaram) => V.leituraDasVisitas({ mes: { abriram, formulario, criaram } });
  cobra('a frase muda conforme onde as pessoas param', /divulgar/.test(f(0, 0, 0)) && /ninguém foi até/.test(f(5, 0, 0)) && /ninguém terminou/.test(f(5, 2, 0)) && f(5, 2, 1) === '');
  cobra('robô não é gente; celular Cubot é', V.ehRobo('Mozilla/5.0 (compatible; Googlebot/2.1)') && V.ehRobo('WhatsApp/2.23.20.0') && V.ehRobo('') && !V.ehRobo('Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 21) Chrome/120 Mobile Safari/537.36'));
}

// ---------- O SERVIÇO DE AVISOS DE MENTIRA (o "Google/Apple" do push) ----------
const dir = mkdtempSync(`${tmpdir()}/lab-push-`);
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${dir}/k.pem`, '-out', `${dir}/c.pem`, '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
const chegou = []; let travado = false;
const aparelhos = {};
for (const nome of ['dona', 'cozinha', 'gerente']) {
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  aparelhos[nome] = { ec, auth: crypto.randomBytes(16) };
}
const srv = https.createServer({ key: readFileSync(`${dir}/k.pem`), cert: readFileSync(`${dir}/c.pem`) }, (req, res) => {
  const p = []; req.on('data', (c) => p.push(c)); req.on('end', () => {
    const quem = req.url.slice(1); const a = aparelhos[quem];
    chegou.push({ quem, ...JSON.parse(ece.decrypt(Buffer.concat(p), { version: 'aes128gcm', privateKey: a.ec, authSecret: a.auth.toString('base64url') }).toString()) });
    if (travado) return; // nunca responde
    res.statusCode = 201; res.end();
  });
});
await new Promise((ok) => srv.listen(54443, '127.0.0.1', ok));

await gravar([
  ['adm:negocios', { 'pico-do-mane': { nome: 'Pico do Mané', ativo: true, criadoEm: '2026-01-01T00:00:00.000Z' } }],
  ['adm:visita:2026-09-01:velha-1:conheca', {}],
  ...Object.entries(aparelhos).map(([nome, a]) => [`${MARCA}push:lab-${nome}`, { papel: nome, sub: { endpoint: `https://127.0.0.1:54443/${nome}`, keys: { p256dh: a.ec.getPublicKey('base64url'), auth: a.auth.toString('base64url') } } }]),
]);

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch();
const pessoa = (ip) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: 'block', extraHTTPHeaders: { 'x-forwarded-for': ip } });
// Abre a página e espera a resposta do contador (ou a falta dela).
async function abrir(pg, caminho) {
  const r = pg.waitForResponse((x) => x.url().endsWith('/api/visita'), { timeout: 2500 }).then((x) => x.json()).catch(() => null);
  await pg.goto(BASE + caminho);
  return r;
}
const visitar = (corpo, h = {}) => fetch(`${BASE}/api/visita`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'user-agent': UA, ...h }, body: JSON.stringify(corpo) }).then((r) => r.json());

console.log('\n### a visita');
const c1 = await pessoa('10.0.0.1'); const p1 = await c1.newPage();
cobra('abriu a apresentação: contou', (await abrir(p1, '/conheca'))?.contou === true);
await abrir(p1, '/conheca'); await abrir(p1, '/conheca');
cobra('a mesma pessoa abrindo 3 vezes é uma linha só', (await chaves('adm:visita:2')).filter((k) => !k.includes('velha')).length === 1);
const c2 = await pessoa('10.0.0.1'); const p2 = await c2.newPage();
await abrir(p2, '/flyer');
cobra('outro celular, no mesmo Wi-Fi, é outra pessoa', new Set((await chaves('adm:visita:2')).filter((k) => !k.includes('velha')).map((k) => k.split(':')[3])).size === 2);
cobra('a linha não guarda endereço nem aparelho', (await chaves('adm:visita:')).every((k) => !k.includes('10.0.0.1')));
const antes = (await chaves('adm:visita:')).length;
cobra('robô não conta', (await visitar({ pagina: 'conheca' }, { 'user-agent': 'Googlebot/2.1' })).contou === false);
cobra('página inventada não conta', (await visitar({ pagina: 'qualquer:coisa' })).contou === false);
const adm = (await fetch(`${BASE}/api/admin/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: 'Admin@123' }) })).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
cobra('a sala de máquinas logada também não conta', adm !== '' && (await visitar({ pagina: 'conheca' }, { cookie: adm })).contou === false);
await fetch(`${BASE}/api/admin/negocios`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: adm }, body: JSON.stringify({ acao: 'senha', codigo: 'pico-do-mane', senha: 'Pico@2026' }) });
const login = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: 'pico-do-mane', papel: 'dona', senha: 'Pico@2026', lembrar: true }) });
const daDona = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
cobra('quem está logado no PicoOS não conta', login.ok && (await visitar({ pagina: 'conheca' }, { cookie: daDona })).contou === false);
const c3 = await pessoa('10.0.0.3'); const p3 = await c3.newPage();
await c3.addInitScript(() => localStorage.setItem('picoos-codigo', 'pico-do-mane'));
cobra('aparelho que já entrou no PicoOS nem chama o contador', (await abrir(p3, '/criar')) === null);
cobra('nada disso virou linha', (await chaves('adm:visita:')).length === antes);
await Promise.all(Array.from({ length: 150 }, (_, i) => visitar({ pagina: 'conheca', aparelho: `x${i}` }, { 'x-forwarded-for': '10.9.9.9' })));
const daRede = (await chaves('adm:visita:')).length - antes;
cobra('150 aparelhos inventados numa rede só: no máximo 64 linhas', daRede > 40 && daRede <= 64, daRede);

console.log('\n### o cadastro e o aviso');
await p1.locator('[data-criar-bar]').click().catch(() => {});
await p1.waitForURL(/\/criar$/); await p1.waitForSelector('[data-form-cadastro]');
const preencher = async (pg, nome) => {
  const c = pg.locator('[data-form-cadastro] input:not([type=checkbox]):not([name=site])');
  for (const [i, v] of [nome, 'Florianópolis', 'Ana Souza', '48 99999-1234', '', 'segredo1', 'segredo1'].entries()) await c.nth(i).fill(v);
  await pg.locator('[data-aceite]').check();
  const t = Date.now(); await pg.locator('[data-form-cadastro] button[type=submit]').click();
  await pg.waitForSelector('[data-cadastro-pronto]', { timeout: 15000 });
  return Date.now() - t;
};
await preencher(p1, 'Boteco da Ana');
cobra('o aviso chegou, uma vez, só no celular da dona do Pico', chegou.length === 1 && chegou[0].quem === 'dona', chegou.map((x) => x.quem).join());
const av = chegou[0] || {};
console.log(`        ${av.title} | ${av.body}`);
cobra('diz o nome do negócio, quem é, a cidade e até quando vai o teste', /Boteco da Ana/.test(av.title) && /Ana Souza, Florianópolis/.test(av.body) && /teste grátis até \d\d\/\d\d/.test(av.body));
cobra('não escreve o WhatsApp da pessoa no aviso', !/99999/.test(JSON.stringify(av)));
cobra('tocar no aviso abre a sala de máquinas', av.url === '/admin');
travado = true;
const c4 = await pessoa('10.0.0.4'); const p4 = await c4.newPage(); await abrir(p4, '/criar');
await p4.waitForSelector('[data-form-cadastro]');
const ms = await preencher(p4, 'Bar Sem Aviso');
cobra('serviço de avisos travado: a pessoa se cadastra igual, sem esperar', ms < 8000, `${ms} ms`);

console.log('\n### a sala de máquinas');
cobra('sem a senha, ninguém vê os números', (await fetch(`${BASE}/api/admin/negocios`, { headers: { cookie: daDona } })).status === 401);
const cA = await pessoa('10.0.0.9'); const pg = await cA.newPage();
await pg.goto(`${BASE}/admin`);
cobra('na tela da senha dá pra voltar pro PicoOS', await pg.locator('[data-voltar-picoos]').getAttribute('href') === '/');
await pg.locator('input[type=password]').fill('Admin@123'); await pg.locator('button:has-text("Entrar")').click();
await pg.waitForSelector('[data-visitas] table');
const n = async (k) => Number(await pg.locator(`[data-visita="${k}"]`).innerText());
cobra('abriram hoje: as pessoas de verdade', await n('abriram-hoje') === 3 + daRede, `${await n('abriram-hoje')} = 3 + ${daRede}`);
cobra('foram ao formulário: 2; criaram: 2', await n('formulario-hoje') === 2 && await n('criaram-hoje') === 2 && await n('criaram-mes') === 2);
cobra('a visita de mais de 60 dias foi apagada', !(await chaves('adm:visita:')).some((k) => k.includes('velha')));
cobra('e a lista de negócios continua lá', (await chaves('adm:negocios')).length === 1);
cobra('mostra quem se cadastrou pela página', await pg.getByText('se cadastrou pela página').count() === 2);
cobra('a tela cabe no celular', await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await pg.screenshot({ path: 'lab/tela-visitas.png' });
await pg.route('**/api/admin/negocios', async (r) => { const x = await r.fetch(); const j = await x.json(); await r.fulfill({ json: { ...j, visitas: null } }); });
await pg.reload(); await pg.waitForSelector('[data-visitas]');
cobra('se não conseguiu ler, diz isso em vez de mostrar zero', /Não consegui ler/.test(await pg.locator('[data-visitas]').innerText()));
await pg.locator('[data-voltar-picoos]').click(); await pg.waitForURL(`${BASE}/`);
cobra('voltou pro PicoOS', true);

await browser.close(); srv.closeAllConnections(); srv.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
