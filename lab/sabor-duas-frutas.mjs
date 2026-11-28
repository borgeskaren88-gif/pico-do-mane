// "NAS CAIPIRA EU PRECISO ADICIONAR UM SABOR QUE É MARACUJÁ COM LIMÃO E ALI ELE
//  SÓ DEIXA EU ADICIONAR UM SABOR [UMA FRUTA]."
//
// Cada sabor apontava pra UMA fruta do estoque. Agora o sabor leva `mais`:
// outras frutas que saem junto. A conta feita na mão:
//   Sabor "Maracujá com limão" = 100 g de maracujá (R$ 10/kg) + 50 g de limão (R$ 6/kg)
//                              = R$ 1,00 + R$ 0,30 = R$ 1,30
//   Sabor "Limão"              = 80 g de limão = R$ 0,48
//   Cachaça 50 ml (R$ 30/L)    = R$ 1,50 na ficha
// Venda de 1 "Maracujá com limão": maracujá 10 → 9,9 kg e limão 10 → 9,95 kg.
// Cortesia de 2: maracujá → 9,7 kg e limão → 9,85 kg.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ');
const sal = async (id) => Number(String((await painel()).estoque.find((i) => i.id === id).saldo).replace(',', '.'));

const p0 = await painel();
await gravar({ ...p0,
  estoque: [
    { id: 'mar', nome: 'Maracujá', custo: '10', unidade: 'kg', saldo: '10', categoria: 'Cozinha' },
    { id: 'lim', nome: 'Limão', custo: '6', unidade: 'kg', saldo: '10', categoria: 'Cozinha' },
    { id: 'cac', nome: 'Cachaça', custo: '30', unidade: 'L', saldo: '5', categoria: 'Bebidas' },
  ],
  cardapio: [{ id: 'cai', nome: 'Caipirinha', categoria: 'Drinks', preco: '20', ativo: true, saboresTotal: 0, sabores: [
    { nome: 'Maracujá com limão', estoqueId: 'mar', qtd: '100', unidade: 'g', mais: [{ estoqueId: 'lim', qtd: '50', unidade: 'g' }] },
    { nome: 'Limão', estoqueId: 'lim', qtd: '80', unidade: 'g' },
  ] }],
  fichas: [{ cardapioId: 'cai', itens: [{ estoqueId: 'cac', qtd: '50', unidade: 'ml' }] }],
  compras: [], despesas: [], receitas: [], diario: [],
  precoBase: { impostos: '0', cartao: '3,15', comissao: '', delivery: '', margem: '65' },
});

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1280, height: 1100 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const api = (corpo) => pg.evaluate(async (c) => { const r = await fetch('/api/comandas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { status: r.status, j: await r.json() }; }, corpo);

console.log('\n### vender 1 caipirinha "Maracujá com limão" baixa AS DUAS frutas');
const ab = await api({ acao: 'abrir', mesa: '1', pessoas: 2 });
const cid = ab.j.comanda && ab.j.comanda.id;
cobra('abriu a comanda', !!cid);
const ad = await api({ acao: 'add', comandaId: cid, cardapioId: 'cai', sabor: 'Maracujá com limão' });
cobra('adicionou com o sabor', ad.status === 200 && ad.j.ok !== false, JSON.stringify(ad.j).slice(0, 120));
const fe = await api({ acao: 'fechar', comandaId: cid, pessoas: 2, pagamentos: [{ forma: 'Dinheiro', valor: 22 }] });
cobra('fechou a conta', fe.status === 200 && fe.j.ok, JSON.stringify(fe.j).slice(0, 140));
await pg.waitForTimeout(800);
cobra('maracujá 10 → 9,9 kg', Math.abs(await sal('mar') - 9.9) < 0.001, String(await sal('mar')));
cobra('limão 10 → 9,95 kg (os 50 g da segunda fruta)', Math.abs(await sal('lim') - 9.95) < 0.001, String(await sal('lim')));
cobra('cachaça 5 → 4,95 L (a ficha)', Math.abs(await sal('cac') - 4.95) < 0.001, String(await sal('cac')));

console.log('\n### cortesia de 2 também baixa as duas');
const co = await api({ acao: 'cortesia', cardapioId: 'cai', qtd: 2, motivo: 'Cortesia', sabor: 'Maracujá com limão' });
cobra('registrou a cortesia', co.status === 200 && co.j.ok, JSON.stringify(co.j).slice(0, 140));
cobra('maracujá → 9,7 kg', Math.abs(await sal('mar') - 9.7) < 0.001, String(await sal('mar')));
cobra('limão → 9,85 kg', Math.abs(await sal('lim') - 9.85) < 0.001, String(await sal('lim')));

console.log('\n### sabor de UMA fruta continua igual');
const ab2 = await api({ acao: 'abrir', mesa: '2', pessoas: 1 });
await api({ acao: 'add', comandaId: ab2.j.comanda.id, cardapioId: 'cai', sabor: 'Limão' });
await api({ acao: 'fechar', comandaId: ab2.j.comanda.id, pessoas: 1, pagamentos: [{ forma: 'Dinheiro', valor: 22 }] });
await pg.waitForTimeout(800);
cobra('limão 9,85 → 9,77 kg (80 g)', Math.abs(await sal('lim') - 9.77) < 0.001, String(await sal('lim')));
cobra('maracujá não mexeu (9,7)', Math.abs(await sal('mar') - 9.7) < 0.001, String(await sal('mar')));

console.log('\n### o custo da caipirinha soma as duas frutas (Preço certo)');
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3600);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
await clicar('Abastecimento'); await pg.waitForTimeout(1700);
await clicar('Preço certo'); await pg.waitForTimeout(1700);
await pg.evaluate(() => {
  const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => /Caipirinha/.test(o.textContent)));
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  if (s) { set.call(s, 'cai'); s.dispatchEvent(new Event('change', { bubbles: true })); }
});
await pg.waitForTimeout(1500);
const txt = limpa(await pg.locator('body').innerText());
// cachaça 1,50 + média dos sabores (1,30 e 0,48 → 0,89) = 2,39
cobra('custo R$ 2,39 (1,50 + média 0,89 dos sabores)', /R\$ 2,39/.test(txt), (txt.match(/[^\n]*Custo de uma unidade[^\n]*\n[^\n]*/) || ['(não achou)'])[0].replace(/\n/g, ' ⇢ '));

console.log('\n### o CARDÁPIO deixa pôr mais de uma fruta no sabor');
await clicar('Central de Operações'); await pg.waitForTimeout(1500);
await clicar('Cardápio'); await pg.waitForTimeout(1500);
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Editar'); if (x) x.click(); });
await pg.waitForTimeout(800);
cobra('o sabor já salvo mostra a segunda fruta', await pg.locator('[data-fruta-extra]').count() === 1, String(await pg.locator('[data-fruta-extra]').count()));
const btn = pg.locator('button:has-text("Outra fruta neste sabor")');
cobra('tem o botão "+ Outra fruta neste sabor"', await btn.count() === 2, String(await btn.count()));
await btn.nth(1).click();
await pg.waitForTimeout(400);
cobra('clicar acrescenta uma linha de fruta', await pg.locator('[data-fruta-extra]').count() === 2);

// Preenche a fruta nova (Maracujá, 10 g) no sabor "Limão" e salva: tem que
// FICAR GRAVADO em `mais`, e a linha vazia nunca vira lixo no cardápio.
await pg.evaluate(() => {
  const linha = document.querySelectorAll('[data-fruta-extra]')[1];
  const sel = linha.querySelector('select');
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  const op = [...sel.options].find((o) => /Maracujá/.test(o.textContent));
  set.call(sel, op.value); sel.dispatchEvent(new Event('change', { bubbles: true }));
});
await pg.waitForTimeout(300);
await pg.evaluate(() => {
  const linha = document.querySelectorAll('[data-fruta-extra]')[1];
  const inp = linha.querySelector('input');
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(inp, '10'); inp.dispatchEvent(new Event('input', { bubbles: true }));
  const un = linha.querySelectorAll('select')[1];
  const setS = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setS.call(un, 'g'); un.dispatchEvent(new Event('change', { bubbles: true }));
});
await pg.waitForTimeout(300);
await clicar('Salvar'); await pg.waitForTimeout(2500);
const salvo = ((await painel()).cardapio || []).find((i) => i.id === 'cai');
const sMar = salvo && salvo.sabores.find((x) => x.nome === 'Maracujá com limão');
const sLim = salvo && salvo.sabores.find((x) => x.nome === 'Limão');
cobra('o sabor "Maracujá com limão" continua com o limão extra', sMar && sMar.mais && sMar.mais.length === 1 && sMar.mais[0].estoqueId === 'lim' && sMar.mais[0].qtd === '50', JSON.stringify(sMar));
cobra('o sabor "Limão" ganhou o maracujá (10 g)', sLim && sLim.mais && sLim.mais.length === 1 && sLim.mais[0].estoqueId === 'mar' && sLim.mais[0].qtd === '10' && sLim.mais[0].unidade === 'g', JSON.stringify(sLim));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
