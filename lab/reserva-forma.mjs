// "Preciso botar algo como RESERVA: a pessoa paga R$ 100 antes pra garantir a
// mesa, e depois consome esses R$ 100. Eu fico botando no Pix, e aí dá
// duplicado na maquininha."
//
// A reserva abate a conta, mas o dinheiro JÁ entrou no dia em que foi pago.
// Então: não é Pix, não é cartão, não é gaveta. Este teste guarda isso.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarPainel = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });

const p0 = await painel();
await gravarPainel({ ...p0, mesasQtd: 8, modoComanda: 'mesa',
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  cardapio: [{ id: 'm100', nome: 'Consumação', categoria: 'Cozinha', preco: '100', ativo: true }, { id: 'm50', nome: 'Petisco', categoria: 'Cozinha', preco: '50', ativo: true }],
  clientes: [], estoque: [], fichas: [], receitas: [], despesas: [], compras: [], diario: [] });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const entrar = async (ctxOpts, papel, senha) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...ctxOpts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/status of 40/.test(x)) { console.log('[console]', x.slice(0, 160)); ruim++; } });
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
  await pg.locator('select[data-quem]').selectOption(papel);
  await pg.locator('input[type="password"]').fill(senha);
  await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(3800);
  return pg;
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* sem json */ } return { status: r.status, j };
}, { url, corpo });

const dona = await entrar({ viewport: { width: 1280, height: 900 } }, 'dona', 'Teste@123');
const garcom = await entrar({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'garcom', '1234');
const cx = await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });
const caixaId = cx.j?.caixa?.id;

// Mesa com consumo, sem a taxa de serviço (a conta fica redonda).
let mesaN = 0;
const mesa = async (itens) => {
  mesaN += 1;
  const ab = await pedir(garcom, '/api/comandas', { acao: 'abrir', mesa: String(mesaN), pessoas: 2 });
  const id = ab.j.comanda.id;
  for (const it of itens) await pedir(garcom, '/api/comandas', { acao: 'add', comandaId: id, cardapioId: it });
  await pedir(garcom, '/api/comandas', { acao: 'infos', comandaId: id, servico: false });
  return id;
};
const fechar = (id, pagamentos) => pedir(garcom, '/api/comandas', { acao: 'fechar', comandaId: id, pessoas: 2, pagamentos });
const caixaHoje = async () => (await pedir(dona, '/api/caixa')).j;

console.log('\n### a reserva paga a conta inteira');
let id = await mesa(['m100']);
let fe = await fechar(id, [{ forma: 'Reserva', valor: 100 }]);
cobra('fechou com R$ 100 de reserva', fe.status === 200, JSON.stringify(fe.j).slice(0, 110));
cobra('a venda guarda a forma "Reserva" e o total de R$ 100', fe.j?.venda?.pagamento === 'Reserva' && fe.j?.venda?.total === 100, JSON.stringify(fe.j?.venda?.pagamentos));
let c = await caixaHoje();
cobra('no caixa: o Pix NÃO subiu (era o duplicado)', (c.entradas?.Pix || 0) === 0, JSON.stringify(c.entradas));
cobra('nem dinheiro, crédito ou débito', !c.entradas?.Dinheiro && !c.entradas?.['Crédito'] && !c.entradas?.['Débito']);
cobra('a reserva aparece à parte: R$ 100', c.entradas?.Reserva === 100);
cobra('"recebido" não conta a reserva (já tinha entrado antes)', (c.recebido || 0) === 0, `recebido=${c.recebido}`);
cobra('a gaveta continua só com o troco inicial (R$ 50)', c.dinheiroFinal === 50, `gaveta=${c.dinheiroFinal}`);

console.log('\n### reserva + o que passou do sinal');
id = await mesa(['m100', 'm50']);
fe = await fechar(id, [{ forma: 'Reserva', valor: 100 }, { forma: 'Pix', valor: 50 }]);
cobra('fechou R$ 150: R$ 100 de reserva + R$ 50 no Pix', fe.status === 200 && fe.j?.venda?.pagamento === 'Dividido', JSON.stringify(fe.j).slice(0, 100));
c = await caixaHoje();
cobra('só os R$ 50 entram no Pix', c.entradas?.Pix === 50, JSON.stringify(c.entradas));
cobra('a reserva soma R$ 200 no dia', c.entradas?.Reserva === 200);
cobra('recebido = R$ 50', c.recebido === 50, `recebido=${c.recebido}`);

console.log('\n### o servidor continua conferindo a soma');
id = await mesa(['m100', 'm50']);
fe = await fechar(id, [{ forma: 'Reserva', valor: 100 }]);
cobra('reserva de R$ 100 numa conta de R$ 150: recusa (faltam R$ 50)', fe.status === 400 && /não bate|Faltam/i.test(fe.j?.erro || ''), JSON.stringify(fe.j).slice(0, 100));
cobra('e nada foi gravado: a comanda continua aberta', !!(await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}comanda:${id}`)).json())[0]);
await pedir(garcom, '/api/comandas', { acao: 'cancelar', comandaId: id });

console.log('\n### no balcão não tem reserva');
const bl = await pedir(garcom, '/api/comandas', { acao: 'balcao', itens: [{ cardapioId: 'm50', qtd: 1 }], pagamentos: [{ forma: 'Reserva', valor: 50 }] });
cobra('balcão com Reserva: recusa', bl.status === 400 && /balcão não tem reserva/i.test(bl.j?.erro || ''), JSON.stringify(bl.j).slice(0, 110));

console.log('\n### a tela de fechar conta');
id = await mesa(['m100']);
await garcom.reload({ waitUntil: 'domcontentloaded' }); await garcom.waitForTimeout(3200);
await garcom.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim().toLowerCase() === 'comandas'); if (x) x.click(); });
await garcom.waitForTimeout(1500);
const entrouNaMesa = await garcom.evaluate((m) => {
  const x = [...document.querySelectorAll('button')].find((e) => { const ls = (e.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean); return /^ocupada$/i.test(ls[0] || '') && ls[1] === m; });
  if (x) { x.click(); return true; } return false;
}, String(mesaN));
await garcom.waitForTimeout(1500);
cobra('entrou na mesa', entrouNaMesa);
await garcom.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /^Fechar conta/i.test((e.innerText || '').trim())); if (x) x.click(); });
await garcom.waitForTimeout(800);
const formTxt = await garcom.locator('body').innerText();
cobra('a lista de formas tem "Reserva" ao lado do Fiado', /Fiado[\s\S]{0,200}Reserva/.test(formTxt));
cobra('e explica que não entra de novo no caixa', (await garcom.locator('[data-ajuda-reserva]').count()) === 1 && /não entra de novo/i.test(await garcom.locator('[data-ajuda-reserva]').innerText()));
await garcom.evaluate(() => {
  const linhas = [...document.querySelectorAll('span')].filter((e) => (e.innerText || '').trim() === 'Reserva');
  const lin = linhas[linhas.length - 1]?.parentElement;
  const resto = [...(lin?.querySelectorAll('button') || [])].find((e) => (e.innerText || '').trim() === 'resto');
  if (resto) resto.click();
});
await garcom.waitForTimeout(500);
cobra('"resto" na Reserva fecha a soma: Confere!', /Confere!/.test(await garcom.locator('body').innerText()));
await garcom.evaluate(() => localStorage.setItem('x', '1'));

console.log('\n### a tela do Caixa mostra a reserva à parte');
await dona.evaluate(() => localStorage.setItem('picoos-tab', 'salao'));
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(3500);
await dona.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Caixa'); if (x) x.click(); });
await dona.waitForTimeout(1800);
const tx = await dona.locator('body').innerText();
cobra('tem a linha "Reserva abatida" com R$ 200', (await dona.locator('[data-reserva-caixa]').count()) === 1 && /200,00/.test(await dona.locator('[data-reserva-caixa]').innerText()), tx.slice(0, 80));

console.log('\n### fechar o caixa guarda a reserva sem somar no recebido');
const fc = await pedir(dona, '/api/caixa', { acao: 'fechar', id: caixaId, contado: 50 });
cobra('caixa fechado: recebido R$ 50, gaveta R$ 50, sem diferença', fc.status === 200 && fc.j?.caixa?.recebido === 50 && fc.j?.caixa?.dinheiroFinal === 50 && fc.j?.caixa?.diferenca === 0, JSON.stringify({ r: fc.j?.caixa?.recebido, g: fc.j?.caixa?.dinheiroFinal, d: fc.j?.caixa?.diferenca }));
cobra('e a reserva do dia ficou registrada: R$ 200', fc.j?.caixa?.entradas?.Reserva === 200);

console.log('\n### corrigir uma venda com reserva não mexe no "recebido"');
await import('./sem-extensao.mjs');
const { ajustarCaixaFechado } = await import('../lib/corrigirVenda.js');
const aj = ajustarCaixaFechado({ aberto: false, entradas: { Reserva: 200, Pix: 50 }, recebido: 50, dinheiroFinal: 50, contado: 50 }, { Reserva: 40 }, 0);
cobra('tirar R$ 40 da reserva: reserva R$ 160 e recebido continua R$ 50', aj?.entradas?.Reserva === 160 && aj?.recebido === 50, JSON.stringify({ e: aj?.entradas, r: aj?.recebido }));
const aj2 = ajustarCaixaFechado({ aberto: false, entradas: { Reserva: 200, Pix: 50 }, recebido: 50, dinheiroFinal: 50, contado: 50 }, { Pix: 20 }, 0);
cobra('tirar R$ 20 do Pix: recebido cai pra R$ 30 (comportamento de sempre)', aj2?.recebido === 30);

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} FALHA(S)`);
process.exit(ruim ? 1 : 0);
