// "Agora vamos lá as cores das mesas quero que apareça em todos os logins,
// inclusive quero a central de operações em todos os logins."
//
// Depois: "A cozinha não precisa ter o central de operação."
//
// O que este teste guarda:
//   - NA PULSEIRA (o modo do bar da casa) as comandas ganham as MESMAS cores do
//     mapa de mesas: 30 min sem pedir fica amarela, 1 hora fica vermelha, com
//     a etiqueta "X sem pedir" e a legenda. Antes a pulseira era toda azul;
//   - as cores aparecem na Central de todos os acessos que têm a Central:
//     dona, gerente, reservas e atendimento;
//   - a COZINHA não tem a Central: menu de sempre (com Reservas), e as
//     comandas e o caixa continuam fechados pra ela;
//   - no modo mesa as cores e a mesa reservada continuam.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: `${MARCA}${k}`, valor: v }))) });
const lerChave = async (k) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${k}`)).json())[0]?.valor ?? null;
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const horaBR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HOJE = horaBR < 6 ? maisDias(calBR, -1) : calBR;
const agora = Date.now();
const atras = (min) => new Date(agora - min * 60000).toISOString();
const SENHA_GERENTE = 'gerente123';

// ---------------------------------------------------------------- semente
const p0 = await painel();
const semente = (modo) => gravar([['painel', { ...p0, mesasQtd: 10, modoComanda: modo,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento', cozinha: 'Cozinha', reservas: 'Reservas' } },
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  receitas: [], despesas: [], clientes: [], estoque: [], fichas: [], compras: [], diario: [], emprestimos: [], aportes: [] }]]);
await semente('pulseira');
for (const p of ['venda:', 'comanda:', 'reserva:', 'caixa:', 'cortesia:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const pulseira = (n, extra) => [`comanda:p${n}`, { id: `p${n}`, mesa: String(n), pulseira: true, nome: `Cliente ${n}`, telefone: '48999990000', pessoas: 2, status: 'aberta', abertaEm: atras(150), itens: [{ id: `i${n}`, cardapioId: 'hk', nome: 'Heineken', qtd: 2, preco: 14 }], ...extra }];
await gravar([
  pulseira(101, { pedidoEm: atras(70) }), // vermelha: 1h10 sem pedir
  pulseira(102, { pedidoEm: atras(35) }), // amarela
  pulseira(103, { pedidoEm: atras(5) }), // acabou de pedir
  pulseira(104, {}), // de antes do app saber a hora do pedido: não pinta
  pulseira(105, { abertaEm: atras(45), itens: [] }), // pegou a pulseira há 45 min e não pediu nada: amarela
  // Amanhã, no calendário: de madrugada (até as 6h) a reserva de cima é de ontem, e a
  // lista da cozinha só mostra o que ainda vem.
  ['reserva:rsv2', { id: 'rsv2', nome: 'Paula Nunes', pessoas: 3, data: maisDias(calBR, 1), hora: '19:30', mesa: '' }],
  ['reserva:rsv1', { id: 'rsv1', nome: 'Carlos Mendes', pessoas: 2, data: HOJE, hora: '19:30', mesa: '4' }],
]);
const ESPERADO = { 101: 'vermelho', 102: 'amarelo', 103: '', 104: '', 105: 'amarelo' };

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async (opts) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...opts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/status of 40/.test(x)) { console.log('[console]', x.slice(0, 160)); ruim++; } });
  pg.on('dialog', (d) => d.accept());
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
  return pg;
};
const entrar = async (pg, papel, senha) => {
  await pg.locator('select[data-quem]').selectOption(papel);
  await pg.locator('input[type="password"]').fill(senha);
  await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(4000);
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* sem json */ } return { status: r.status, j };
}, { url, corpo });
const vaza = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// Toca no item do menu (o da dona, da gerente e o do diretor de criação).
const tocarMenu = (pg, rot) => pg.evaluate((r) => {
  const lim = (t) => String(t || '').replace(/ /g, ' ').trim();
  const x = [...document.querySelectorAll('.pos-navitem, button, a')].find((e) => lim(e.innerText) === r && e.offsetParent !== null);
  if (x) { x.click(); return true; }
  return false;
}, rot);
const lerPulseiras = (pg) => pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-lista-pulseiras] [data-pulseira]')].map((x) => [x.getAttribute('data-pulseira'), {
  parado: x.getAttribute('data-parado') || '', contorno: getComputedStyle(x).outlineStyle, txt: (x.innerText || '').replace(/\s+/g, ' ').trim(),
}])));
const CEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 860 } };

// As cores, iguais em qualquer acesso.
const conferirCores = async (pg, quem) => {
  await pg.waitForSelector('[data-lista-pulseiras] [data-pulseira]', { timeout: 8000 }).catch(() => null);
  const m = await lerPulseiras(pg);
  const certas = Object.entries(ESPERADO).every(([n, cor]) => m[n] && m[n].parado === cor);
  cobra(`${quem}: as pulseiras pintam pelo tempo sem pedir`, certas, JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.parado]))));
  cobra(`${quem}: a 101 diz "1h10 sem pedir" e tem contorno`, /1h1[01] sem pedir/.test(m['101']?.txt || '') && m['101']?.contorno === 'solid', JSON.stringify(m['101']));
  cobra(`${quem}: a 103 (pediu agora) não tem etiqueta nem contorno`, m['103'] && !/sem pedir/.test(m['103'].txt) && m['103'].contorno !== 'solid', JSON.stringify(m['103']));
  const leg = await pg.locator('[data-legenda-mesas]').innerText().catch(() => '');
  cobra(`${quem}: a legenda aparece (sem "reservada", que é coisa de mesa)`, /30 min sem pedir/.test(leg) && /1 hora sem pedir/.test(leg) && !/reservada/.test(leg), leg);
  cobra(`${quem}: nada vaza pro lado`, (await vaza(pg)) <= 0, `${await vaza(pg)}px`);
};

// ---------------------------------------------------------------- dona
console.log('\n### A DONA (computador)');
const dona = await novo(PC);
await entrar(dona, 'dona', 'Teste@123');
const abriuG = await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_GERENTE });
cobra('(a dona abre o acesso da gerente)', abriuG.status === 200, JSON.stringify(abriuG.j).slice(0, 90));
cobra('abre a Central de Operações', await tocarMenu(dona, 'Central de Operações'));
await dona.waitForTimeout(2500);
await conferirCores(dona, 'dona');

// ---------------------------------------------------------------- gerente
console.log('\n### A GERENTE (computador)');
const ger = await novo(PC);
await entrar(ger, 'gerente', SENHA_GERENTE);
cobra('abre a Central de Operações', await tocarMenu(ger, 'Central de Operações'));
await ger.waitForTimeout(2500);
await conferirCores(ger, 'gerente');

// ---------------------------------------------------------------- reservas
console.log('\n### RESERVAS (computador)');
const res = await novo(PC);
await entrar(res, 'reservas', '1234');
cobra('abre a Central de Operações', await tocarMenu(res, 'Central de Operações'));
await res.waitForTimeout(2500);
await conferirCores(res, 'reservas');

// ---------------------------------------------------------------- atendimento
console.log('\n### O ATENDIMENTO (celular)');
const gar = await novo(CEL);
await entrar(gar, 'garcom', '1234');
await gar.locator('[data-aba-equipe="comandas"]').click(); await gar.waitForTimeout(2500);
await conferirCores(gar, 'atendimento');

// ---------------------------------------------------------------- cozinha
// "A cozinha não precisa ter o central de operação": ela continua com as telas
// dela (e as Reservas no menu de baixo), sem as comandas.
console.log('\n### A COZINHA (celular): SEM A CENTRAL');
const coz = await novo(CEL);
await entrar(coz, 'cozinha', '1234');
const nav = await coz.evaluate(() => {
  const n = document.querySelector('nav[data-abas-equipe]');
  if (!n) return null;
  const bts = [...n.querySelectorAll('[data-aba-equipe]')].map((x) => { const r = x.getBoundingClientRect(); return { v: x.getAttribute('data-aba-equipe'), l: r.left, r: r.right }; });
  return { pos: getComputedStyle(n).position, abas: bts.map((x) => x.v), sobra: n.scrollWidth - n.clientWidth, cabe: bts.every((x) => x.l >= -1 && x.r <= window.innerWidth + 1) };
});
cobra('o menu da cozinha é o de sempre (com Reservas, sem Central)', !!nav && JSON.stringify(nav.abas) === JSON.stringify(['ponto', 'compras', 'reservas', 'porcoes', 'estoque', 'fichas', 'garrafas']), JSON.stringify(nav?.abas));
cobra('7 abas, todas à vista no celular', !!nav && nav.sobra <= 1 && nav.cabe && nav.pos === 'fixed', JSON.stringify(nav));
cobra('nenhuma "Central de Operações" na tela da cozinha', !/Central de Operações/.test(limpa(await coz.locator('body').innerText())));
await coz.locator('[data-aba-equipe="reservas"]').click(); await coz.waitForTimeout(1800);
{ const t = limpa(await coz.locator('body').innerText());
  cobra('as Reservas continuam no menu dela', /pra cozinha se preparar/.test(t) && /Paula Nunes/.test(t) && (horaBR < 6 || (t.match(/Carlos Mendes/g) || []).length >= 2), (t.match(/Carlos Mendes|Paula Nunes/g) || []).join()); }
cobra('a cozinha não lê as comandas', (await pedir(coz, '/api/comandas')).status === 401);
cobra('nem abre comanda', (await pedir(coz, '/api/comandas', { acao: 'abrir', mesa: '120', nome: 'Joana', telefone: '48988887777', pessoas: 3 })).status === 401);
cobra('e o caixa continua fechado pra ela', (await pedir(coz, '/api/caixa')).status === 401);

// ---------------------------------------------------------------- modo mesa
console.log('\n### NO MODO MESA AS CORES CONTINUAM (atendimento)');
for (const p of ['comanda:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
await semente('mesa');
const mesa = (n, extra) => [`comanda:m${n}`, { id: `m${n}`, mesa: String(n), pessoas: 2, status: 'aberta', abertaEm: atras(150), itens: [{ id: `i${n}`, cardapioId: 'hk', nome: 'Heineken', qtd: 2, preco: 14 }], ...extra }];
await gravar([mesa(2, { pedidoEm: atras(70) }), mesa(3, { pedidoEm: atras(35) }), mesa(5, { pedidoEm: atras(5) })]);
await gar.reload({ waitUntil: 'domcontentloaded' }); await gar.waitForTimeout(3000);
await gar.locator('[data-aba-equipe="comandas"]').click(); await gar.waitForTimeout(2500);
const mapa = await gar.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-mapa-mesas] [data-mesa]')].map((x) => [x.getAttribute('data-mesa'), { parado: x.getAttribute('data-parado') || '', reservada: x.getAttribute('data-reservada') || '' }])));
cobra('mesa 2 vermelha, 3 amarela, 5 sem cor', mapa['2']?.parado === 'vermelho' && mapa['3']?.parado === 'amarelo' && mapa['5'] && !mapa['5'].parado, JSON.stringify([mapa['2'], mapa['3'], mapa['5']]));
cobra('a mesa 4 aparece guardada pra reserva de hoje', mapa['4']?.reservada === '1', JSON.stringify(mapa['4']));
const legM = await gar.locator('[data-legenda-mesas]').innerText().catch(() => '');
cobra('no modo mesa a legenda tem também a reservada', /reservada hoje/.test(legM), legM);
cobra('a tela não vaza pro lado', (await vaza(gar)) <= 0, `${await vaza(gar)}px`);

await b.close();
console.log(`\n${ruim === 0 ? 'TUDO OK' : `${ruim} PROBLEMA(S)`}`);
process.exit(ruim ? 1 : 0);
