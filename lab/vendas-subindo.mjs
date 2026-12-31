// "Quero que acima da meta eu consiga vê igual essa tela as vendas se está
// subindo ou descendo."
//
// O que este teste guarda:
//   - dia se compara com o mesmo dia da semana, pulando feriado quase sem venda;
//   - o que ainda está correndo só se compara até a mesma hora;
//   - mês contra os mesmos dias do mês passado (31 contra 30 = mês inteiro), sem
//     inventar comparação com época em que o sistema não existia;
//   - na tela: fica logo ACIMA da meta, troca de período, lembra a escolha,
//     esconde os valores no "Ocultar" e não vaza pro lado.
import './sem-extensao.mjs';
import { chromium } from 'playwright';

const { compararVendas } = await import('../lib/vendasPeriodo.js');
const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${typeof e === 'string' ? e : JSON.stringify(e)}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

console.log('== A CONTA, COM O RELÓGIO PARADO');
let n = 0;
// hora de Florianópolis; hora < 6 é a madrugada do dia seguinte no relógio
const v = (data, total, hora = 20) => { n += 1; const t = Date.parse(`${data}T00:00:00-03:00`) + (hora < 6 ? hora + 24 : hora) * 3600000; return { id: `v${n}`, data, total, fechadaEm: new Date(t).toISOString() }; };
const em = (s) => Date.parse(`${s}:00-03:00`);
const base = [
  v('2026-11-01', 100), v('2026-11-15', 200), v('2026-11-30', 100, 1), v('2026-11-30', 100, 23),
  v('2026-12-01', 300), v('2026-12-17', 50, 12), v('2026-12-17', 150, 21), v('2026-12-23', 40), v('2026-12-23', 60),
  v('2026-12-24', 30, 10), v('2026-12-30', 50), v('2026-12-31', 80, 11),
];
let r = compararVendas({ vendas: base, periodo: 'hoje', agora: em('2026-12-31T14:00') });
cobra('hoje soma só o dia', r.total === 80 && r.qtd === 1, r);
cobra('quinta compara com quinta, pulando a véspera de Natal, e só até esta hora', r.comparacoes[0]?.total === 50 && r.comparacoes[0]?.vs === 60 && r.comparacoes[0]?.rotulo === 'quinta, 17/12 até esta hora', r.comparacoes);
r = compararVendas({ vendas: base, periodo: 'hoje', agora: em('2026-12-31T11:30') });
cobra('nada do outro lado: sem porcentagem inventada', r.comparacoes[0]?.total === 0 && r.comparacoes[0]?.vs === null, r.comparacoes);
r = compararVendas({ vendas: base, periodo: 'hoje', agora: em('2027-01-01T02:00') });
cobra('2h da manhã ainda é a noite de ontem', r.total === 80 && r.quando === 'quinta, 31/12', r);
r = compararVendas({ vendas: base, periodo: 'ontem', agora: em('2026-12-31T14:00') });
cobra('ontem (quarta) contra a quarta passada inteira: descendo 50%', r.total === 50 && r.comparacoes[0]?.vs === -50 && r.comparacoes[0]?.rotulo === 'quarta, 23/12', r);
r = compararVendas({ vendas: base, periodo: 'mes', agora: em('2026-12-31T14:00') });
cobra('dia 31 contra novembro inteiro (que tem 30), com a última noite toda', r.total === 760 && r.comparacoes.length === 1 && r.comparacoes[0].total === 500 && r.comparacoes[0].vs === 52 && r.comparacoes[0].rotulo === '1 a 30 de novembro' && r.quando === '1 a 31 de dezembro', r);
r = compararVendas({ vendas: base, periodo: 'mes', agora: em('2026-12-15T14:00') });
cobra('no meio do mês, só até o mesmo dia e a mesma hora', r.comparacoes[0]?.total === 100 && r.comparacoes[0]?.rotulo === '1 a 15 de novembro', r.comparacoes);
r = compararVendas({ vendas: [...base, v('2027-01-01', 90, 10)], periodo: 'mes', agora: em('2027-01-01T21:00') });
cobra('janeiro compara com dezembro do ano anterior, com o ano escrito', r.comparacoes[0]?.total === 300 && r.comparacoes[0]?.rotulo === '1 de dezembro/2026' && r.quando === '1 de janeiro', r);
r = compararVendas({ vendas: [...base, v('2027-12-01', 900)], periodo: 'mes', agora: em('2027-12-01T23:00') });
cobra('com um ano de história aparece também o ano passado', r.comparacoes.some((c) => c.rotulo === '1 de dezembro/2026' && c.vs === 200), r.comparacoes);
r = compararVendas({ vendas: base.slice(1), periodo: 'mes', agora: em('2026-12-31T14:00') });
cobra('o sistema começou no meio de novembro: não compara mês com pedaço de mês', r.comparacoes.length === 0, r.comparacoes);
r = compararVendas({ vendas: null, periodo: 'mes' });
cobra('sem venda nenhuma não quebra', r.total === 0 && r.qtd === 0);

console.log('== NA TELA');
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, x]) => ({ chave: `${MARCA}${k}`, valor: x }))) });
const p0 = (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const { diaOperacional, addDays } = await import('../lib/util.js');
const HOJE = diaOperacional(); const MES = HOJE.slice(0, 7);
const antes = new Date(`${MES}-01T12:00:00Z`); antes.setUTCDate(0); const MES_ANTES = antes.toISOString().slice(0, 7);
await gravar([['painel', { ...p0, mesasQtd: 10, metas: { padrao: '30000' },
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento', cozinha: 'Cozinha' } },
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: '21000' }],
  despesas: [], clientes: [], estoque: [], fichas: [], compras: [], diario: [] }]]);
for (const p of ['venda:', 'comanda:', 'reserva:', 'caixa:', 'cortesia:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const agora = Date.now();
const linha = (id, data, total, quando) => [`venda:${id}`, { id, data, mesa: '1', total, pessoas: 2, fechadaEm: new Date(quando).toISOString(), itens: [{ nome: 'Heineken', qtd: 1, preco: total }] }];
const vendas = [
  linha('a1', `${MES_ANTES}-01`, 1000, `${MES_ANTES}-01T09:01:00Z`),
  linha('h1', HOJE, 1200.5, agora - 60000),
  linha('s1', addDays(HOJE, -7), 200, agora - 7 * 86400000 - 60000), linha('s2', addDays(HOJE, -7), 100, agora - 7 * 86400000 - 60000),
  linha('s3', addDays(HOJE, -7), 5000, agora - 7 * 86400000 + 1800000),
  linha('o1', addDays(HOJE, -1), 100, agora - 86400000),
  linha('w1', addDays(HOJE, -8), 200, agora - 8 * 86400000), linha('w2', addDays(HOJE, -8), 200, agora - 8 * 86400000),
];
await gravar(vendas);
const lista = vendas.map(([, x]) => x);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const abrir = async (opts) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...opts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  const senha = pg.locator('input[type=password]').first(); await senha.waitFor({ timeout: 15000 });
  return { ctx, pg, senha };
};
const entrar = async ({ pg }) => {
  const dona = pg.getByRole('button', { name: /CEO|Karen|dona/i }).first(); if (await dona.count()) await dona.click().catch(() => {});
  await pg.locator('input[type=password]').first().fill('Teste@123'); await pg.keyboard.press('Enter');
  await pg.locator('[data-card="vendas-periodo"]').waitFor({ timeout: 25000 });
};
const ler = async (pg) => limpa(await pg.locator('[data-card="vendas-periodo"]').innerText());

const cel = await abrir({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await entrar(cel); const pg = cel.pg; await pg.waitForTimeout(1200);
const cartao = pg.locator('[data-card="vendas-periodo"]');
const meta = pg.locator('button[title^="Meta de"]').first();
const [cv, cm] = [await cartao.boundingBox(), await meta.boundingBox()];
cobra('o cartão de vendas fica logo acima da meta', cv && cm && cv.y + cv.height <= cm.y + 1 && cm.y - (cv.y + cv.height) < 30, { vendas: cv, meta: cm });
cobra('abre em "Este mês"', await pg.locator('[data-periodo=mes]').getAttribute('aria-pressed') === 'true');
const br = (x) => limpa(x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
cobra('mostra o total do mês', (await ler(pg)).includes(br(compararVendas({ vendas: lista, periodo: 'mes' }).total)), await ler(pg));
await cartao.scrollIntoViewIfNeeded(); await pg.evaluate(() => window.scrollBy(0, 120)); await pg.waitForTimeout(300);
await pg.screenshot({ path: 'lab/tela-vendas-mes.png' });
await pg.locator('[data-periodo=hoje]').click(); await pg.waitForTimeout(250);
let t = await ler(pg);
cobra('hoje: subindo 300,2% contra o mesmo dia da semana passada até esta hora', /R\$ 1\.200,50/.test(t) && /▲ 300,2% vs .*até esta hora/.test(t) && await pg.locator('[data-vendas-vs=subindo]').count() === 1, t);
await pg.locator('[data-periodo=ontem]').click(); await pg.waitForTimeout(250);
t = await ler(pg);
cobra('ontem: descendo 75%', /▼ 75,0% vs/.test(t) && await pg.locator('[data-vendas-vs=descendo]').count() === 1, t);
await pg.screenshot({ path: 'lab/tela-vendas-ontem.png' });
cobra('nada vaza pro lado no celular', await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await pg.getByRole('button', { name: 'Ocultar', exact: true }).click(); await pg.waitForTimeout(250);
t = await ler(pg);
cobra('"Ocultar" esconde o valor e a quantidade, e deixa a seta', t.includes('R$ ••••') && t.includes('•• vendas') && !/100,00/.test(t) && t.includes('75,0%'), t);
await pg.reload({ waitUntil: 'domcontentloaded' }); await cartao.waitFor({ timeout: 25000 }); await pg.waitForTimeout(500);
cobra('lembra o período escolhido', await pg.locator('[data-periodo=ontem]').getAttribute('aria-pressed') === 'true');
await cartao.locator('[data-vendas-total]').click(); await pg.waitForTimeout(900);
cobra('tocar no valor leva pras vendas', await cartao.count() === 0);
await cel.ctx.close();

const pc = await abrir({ viewport: { width: 1280, height: 800 } });
await entrar(pc); await pc.pg.waitForTimeout(1200);
const [pv, pm] = [await pc.pg.locator('[data-card="vendas-periodo"]').boundingBox(), await pc.pg.locator('button[title^="Meta de"]').first().boundingBox()];
cobra('no computador também fica acima da meta, na mesma coluna', pv && pm && pv.y + pv.height <= pm.y + 1 && Math.abs(pv.x - pm.x) < 2, { vendas: pv, meta: pm });
await pc.pg.screenshot({ path: 'lab/tela-vendas-pc.png' });
await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
