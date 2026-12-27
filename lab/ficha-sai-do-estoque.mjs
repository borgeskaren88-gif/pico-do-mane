// "PRECISO QUE OS PRODUTOS DA FICHA TÉCNICA REALMENTE SAIAM DO ESTOQUE QUANDO UM
//  PRODUTO É VENDIDO."
//
// O que acontecia no bar (dezembro de 2026):
//   1. A carne foi ensacada (27 sacos de 300 g) e a ficha pede a carne SOLTA, que
//      ficou em zero: 29 porções vendidas, nenhum saco saiu.
//   2. O contrário: a ficha pede o saco, o saco acabou, e a caixa de batata não
//      descia.
//   3. Vendeu com o saldo zerado e lançou a compra depois: a compra entrava cheia.
//   4. 48 ml de óleo num balde de 14 L viravam 0,003 em vez de 0,00343.
//   5. Ingrediente apagado (o gelo) e produto sem ficha: não saía nada e ninguém
//      avisava.
//   6. Dois salvando ao mesmo tempo: a baixa sumia.
import { chromium } from 'playwright';

await import('./sem-extensao.mjs');
const E = await import('../lib/estoque.js');
const { diaOperacional, addDays } = await import('../lib/util.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/ /g, ' ');
const HOJE = diaOperacional();

const linhas = async (pre) => (await (await fetch(`${BANCO}?select=chave,valor&chave=like.${MARCA}${pre}*`)).json());
const painel = async () => (await linhas('painel')).find((l) => l.chave === `${MARCA}painel`)?.valor || {};
const gravar = (chave, valor) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: MARCA + chave, valor }]) });

const saco = (id, nome, bruto, gramas, linha, salva) => ({ id, nome, unidade: 'saco', saldo: linha + salva, linha, salva, separar: { brutoId: bruto, gramas, unidade: 'g', minLinha: 0, minSalva: 0 } });
const ESTOQUE = () => [
  { id: 'carne', nome: 'Carne em tiras', unidade: 'kg', saldo: 0, custo: 40 },
  saco('carne300', 'Carne 300g', 'carne', 300, 2, 3),
  { id: 'batata', nome: 'Batata frita', unidade: 'kg', saldo: 4.2, custo: 10 },
  saco('batata400', 'Batata 400g', 'batata', 400, 0, 0),
  { id: 'oleo', nome: 'Óleo 14L', unidade: 'un', saldo: 1, custo: 100, conteudo: 14000, conteudoUnid: 'ml' },
  { id: 'gelo', nome: 'Gelo', unidade: 'pct', saldo: 10, custo: 6, conteudo: 3000, conteudoUnid: 'g' },
  { id: 'lata', nome: 'Guaraná lata', unidade: 'un', saldo: 2, custo: 3 },
  { id: 'piteira', nome: 'Piteira', unidade: 'un', saldo: 5, custo: 1 },
];
const CARDAPIO = [
  { id: 'fav', nome: 'A Favorita', preco: 60, categoria: 'Porções' },
  { id: 'fri', nome: 'Batata Frita', preco: 30, categoria: 'Porções' },
  { id: 'gua', nome: 'Guaraná', preco: 8, categoria: 'Bebidas' },
  { id: 'gpc', nome: 'Gelo - Pacote', preco: 10, categoria: 'Bebidas' },
  { id: 'app', nome: 'Apple Green', preco: 200, categoria: 'Bebidas' },
  { id: 'pit', nome: 'Piteira', preco: 2, categoria: 'Outros' },
  { id: 'caf', nome: 'Café', preco: 5, categoria: 'Outros' },
  { id: 'cou', nome: 'Couvert artístico', preco: 10, categoria: 'Outros' },
];
const FICHAS = [
  { cardapioId: 'fav', itens: [{ estoqueId: 'carne', qtd: '300', unidade: 'g' }, { estoqueId: 'batata', qtd: '200', unidade: 'g' }, { estoqueId: 'oleo', qtd: '48', unidade: 'ml' }] },
  { cardapioId: 'fri', itens: [{ estoqueId: 'batata400', qtd: '1', unidade: 'saco' }] },
  { cardapioId: 'gua', itens: [{ estoqueId: 'lata', qtd: '1', unidade: 'un' }] },
  { cardapioId: 'gpc', itens: [{ estoqueId: 'geloVelho', qtd: '3', unidade: 'kg' }] },
  { cardapioId: 'app', itens: [{ estoqueId: 'geloVelho', qtd: '3', unidade: 'kg' }, { estoqueId: 'lata', qtd: '0', unidade: 'un' }] },
];
const venda = (id, itens, data = HOJE) => ({ id, data, mesa: '1', total: 1, itens: itens.map(([c, q]) => ({ cardapioId: c, nome: c, qtd: q, preco: 1 })) });
const de = (est, id) => est.find((x) => x.id === id);

console.log('\n### a conta, sem tela');
{
  let r = E.aplicarBaixasVendas(ESTOQUE(), FICHAS, [venda('v1', [['fav', 2]])], [], false);
  const s = de(r.estoque, 'carne300');
  cobra('ficha pede carne solta, só tem saco: saem 2 sacos, da frente', s.saldo === 3 && s.linha === 0 && s.salva === 3, `${s.saldo} (${s.linha}+${s.salva})`);
  cobra('nada fica como "vendeu sem saldo"', E.semSaldoDe(de(r.estoque, 'carne')).length === 0);
  cobra('a batata da porção (200 g) sai da caixa', de(r.estoque, 'batata').saldo === 3.8, de(r.estoque, 'batata').saldo);
  cobra('48 ml de óleo por porção não se perdem no arredondamento', Math.abs(de(r.estoque, 'oleo').saldo - (1 - 96 / 14000)) < 0.00002, de(r.estoque, 'oleo').saldo);
  cobra('quem chamou não teve os dados mexidos', de(ESTOQUE(), 'carne300').saldo === 5);

  r = E.aplicarBaixasVendas(ESTOQUE(), FICHAS, [venda('v2', [['fav', 7]])], [], false);
  cobra('acabaram os sacos: o que faltou fica anotado na carne', de(r.estoque, 'carne300').saldo === 0 && E.semSaldoDe(de(r.estoque, 'carne'))[0]?.qtd === 0.6, JSON.stringify(E.semSaldoDe(de(r.estoque, 'carne'))));

  r = E.aplicarBaixasVendas(ESTOQUE(), FICHAS, [venda('v3', [['fri', 3]])], [], false);
  cobra('ficha pede saco, não tem saco: sai da caixa (3 × 400 g)', de(r.estoque, 'batata').saldo === 3 && de(r.estoque, 'batata400').saldo === 0, de(r.estoque, 'batata').saldo);
  const naCaixa = de(r.estoque, 'batata').movimentos[0];
  cobra('e aparece no extrato da caixa', naCaixa?.tipo === 'venda' && naCaixa.qtd === 1.2, naCaixa?.qtd);

  const umSaco = ESTOQUE().map((x) => (x.id === 'batata400' ? { ...x, saldo: 1, linha: 1 } : x));
  r = E.aplicarBaixasVendas(umSaco, FICHAS, [venda('v4', [['fri', 3]])], [], false);
  cobra('1 saco e 2 da caixa', de(r.estoque, 'batata400').saldo === 0 && de(r.estoque, 'batata').saldo === 3.4, de(r.estoque, 'batata').saldo);
  const volta = E.devolverVenda(r.estoque, r.bilhetes[0], [1], 'Estorno', {});
  cobra('corrigiu 1: volta pra caixa, de onde saiu por último', de(volta.estoque, 'batata').saldo === 3.8 && de(volta.estoque, 'batata400').saldo === 0, de(volta.estoque, 'batata').saldo);
  const tudo = E.devolverVenda(r.estoque, r.bilhetes[0], [3], 'Estorno', {});
  cobra('cancelou tudo: 1 saco no freezer e 0,8 kg na caixa', de(tudo.estoque, 'batata').saldo === 4.2 && de(tudo.estoque, 'batata400').saldo === 1, `${de(tudo.estoque, 'batata').saldo} / ${de(tudo.estoque, 'batata400').saldo}`);

  r = E.aplicarBaixasVendas(ESTOQUE(), FICHAS, [venda('v5', [['gua', 5]], addDays(HOJE, -2))], [], false);
  const lata = de(r.estoque, 'lata');
  cobra('vendeu 5, tinha 2: zera e anota 3', lata.saldo === 0 && E.semSaldoDe(lata)[0].qtd === 3);
  cobra('o extrato conta 5 vendidos, 3 sem saldo', lata.movimentos[0].qtd === 5 && lata.movimentos[0].semSaldo === 3);
  const compra = (data) => ({ id: 'c1', produto: 'Guaraná lata', qtdCompra: '12', valor: '36', data, estoqueId: 'lata' });
  let c = E.aplicarEntradasEstoque(r.estoque, [compra(addDays(HOJE, -3))]);
  cobra('compra de antes da venda, lançada depois: entra 12 e já saem 3', de(c, 'lata').saldo === 9 && !E.semSaldoDe(de(c, 'lata')).length, de(c, 'lata').saldo);
  c = E.aplicarEntradasEstoque(r.estoque, [compra(HOJE)]);
  cobra('compra de depois da venda: entra cheia', de(c, 'lata').saldo === 12, de(c, 'lata').saldo);
  cobra('contou: esquece a anotação', !E.semSaldoDe(E.aplicarMovimentoItem(lata, 'contagem', 4)).length);
  const est = E.devolverVenda(r.estoque, r.bilhetes[0], [4], 'Estorno', {});
  cobra('corrigiu 4 de 5: 3 nunca saíram, volta 1', de(est.estoque, 'lata').saldo === 1 && !E.semSaldoDe(de(est.estoque, 'lata')).length, de(est.estoque, 'lata').saldo);

  const pote = E.aplicarBaixasVendas([{ id: 'acai', nome: 'Açaí', unidade: 'pote', saldo: 5 }], [{ cardapioId: 'x', itens: [{ estoqueId: 'acai', qtd: '300', unidade: 'ml' }] }], [venda('v6', [['x', 1]])], [], false);
  cobra('300 ml de um "pote" sem conteúdo: não inventa 295 potes devendo', !E.semSaldoDe(pote.estoque[0]).length);

  // O mesmo produto com dois nomes.
  const dois = [{ id: 'onion', nome: 'Onion rings', unidade: 'kg', saldo: 0, semSaldo: [{ data: HOJE, qtd: 0.4 }] }, { id: 'aneis', nome: 'Anéis de Cebola 1,5kg', unidade: 'kg', saldo: 10.4 }, saco('aneis200', 'Anéis 200g', 'onion', 200, 0, 0)];
  const j = E.fundirItens(dois, [{ cardapioId: 'fav', itens: [{ estoqueId: 'onion', qtd: '200', unidade: 'g' }] }], [], 'aneis', ['onion']);
  cobra('juntou: a ficha aponta pro que fica, o vendido sai dele, o saco também', j.fichas[0].itens[0].estoqueId === 'aneis' && de(j.estoque, 'aneis').saldo === 10 && de(j.estoque, 'aneis200').separar.brutoId === 'aneis', de(j.estoque, 'aneis').saldo);

  const disp = E.disponibilidadeCardapio(CARDAPIO, FICHAS, ESTOQUE());
  cobra('com 5 sacos no freezer, a Favorita não está "em falta"', disp.fav.disp === 5, disp.fav.disp);
}

console.log('\n### no bar de verdade: vende na mesa e confere a prateleira');
const p0 = await painel();
await gravar('painel', { ...p0, estoque: ESTOQUE(), fichas: FICHAS, cardapio: CARDAPIO, estoqueBaixas: [], compras: [], modoComanda: 'mesa', naoUsamEstoque: [] });
for (const l of await linhas('venda:')) await fetch(`${BANCO}?chave=eq.${l.chave}`, { method: 'DELETE' });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(3500);
const api = (rota, corpo) => pg.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { status: r.status, ...(await r.json()) }; }, [rota, corpo]);

// Sem dizer as formas, o servidor cobra o total certo (com os 10%).
const fechar = (id, pessoas) => api('/api/comandas', { acao: 'fechar', comandaId: id, pagamento: 'Dinheiro', pessoas, confirmarRepetida: true });
const vender = async (mesa, itens) => {
  const a = await api('/api/comandas', { acao: 'abrir', mesa, pessoas: 2 });
  const id = a.comanda.id;
  for (const [c, q] of itens) for (let i = 0; i < q; i += 1) await api('/api/comandas', { acao: 'add', comandaId: id, cardapioId: c }); // cada toque, um
  const f = await fechar(id, 2);
  if (!f.ok) console.log('   fechar:', f.erro);
  return f.venda;
};
const v1 = await vender('1', [['fav', 1], ['fri', 2]]);
let est = (await painel()).estoque;
cobra('vendeu 1 Favorita e 2 Batatas: saiu 1 saco de carne', de(est, 'carne300').saldo === 4, de(est, 'carne300').saldo);
cobra('saiu 1 kg da caixa de batata (200 g + 2 × 400 g)', de(est, 'batata').saldo === 3.2, de(est, 'batata').saldo);
cobra('a venda guardou de onde saiu', (await linhas(`baixa:${v1?.id}`)).length === 1);

const cor = await api('/api/vendas', { acao: 'corrigir', id: v1.id, qtds: [1, 1], motivo: 'teste' });
est = (await painel()).estoque;
cobra('corrigiu 1 Batata: voltaram 400 g pra caixa (não um saco)', cor.ok && de(est, 'batata').saldo === 3.6 && de(est, 'batata400').saldo === 0, `${de(est, 'batata').saldo} / ${de(est, 'batata400').saldo}`);

console.log('\n### dez coisas salvando ao mesmo tempo: nenhuma baixa some');
{
  const antes = (await painel()).estoque;
  const mesas = [];
  for (let i = 0; i < 6; i += 1) {
    const a = await api('/api/comandas', { acao: 'abrir', mesa: String(10 + i), pessoas: 1 });
    await api('/api/comandas', { acao: 'add', comandaId: a.comanda.id, cardapioId: 'fav' });
    mesas.push(a.comanda.id);
  }
  const rs = await Promise.all([
    ...mesas.map((id) => fechar(id, 1)),
    api('/api/estoque', { acao: 'mov', id: 'gelo', tipo: 'entrada', qtd: 5 }),
    api('/api/estoque', { acao: 'mov', id: 'lata', tipo: 'saida', qtd: 1 }),
    api('/api/data', { ideias: [{ id: 'i1', texto: 'ideia salva junto' }] }),
    api('/api/data', { mesasQtd: 33 }),
  ]);
  cobra('tudo respondeu certo', rs.every((r) => r.ok), rs.filter((r) => !r.ok).map((r) => r.erro).join('; '));
  const p = await painel();
  cobra('as 6 Favoritas baixaram a batata (1,2 kg)', Math.abs(de(antes, 'batata').saldo - de(p.estoque, 'batata').saldo - 1.2) < 0.0001, `${de(antes, 'batata').saldo} → ${de(p.estoque, 'batata').saldo}`);
  cobra('4 sacos que tinha + 2 porções anotadas sem saldo', de(p.estoque, 'carne300').saldo === 0 && Math.abs((E.semSaldoDe(de(p.estoque, 'carne'))[0]?.qtd || 0) - 0.6) < 0.0001, JSON.stringify(E.semSaldoDe(de(p.estoque, 'carne'))));
  cobra('a entrada do gelo ficou', de(p.estoque, 'gelo').saldo === 15, de(p.estoque, 'gelo').saldo);
  cobra('a saída da lata ficou', de(p.estoque, 'lata').saldo === 1, de(p.estoque, 'lata').saldo);
  cobra('a ideia e as mesas ficaram', p.ideias?.some((i) => i.id === 'i1') && p.mesasQtd === 33);
}

console.log('\n### a tela mostra o que vendeu e não saiu, e resolve ali');
await vender('2', [['gpc', 2], ['pit', 1], ['caf', 3], ['cou', 2]]);
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3500);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r && e.offsetParent); if (x) { x.click(); return true; } return false; }, rot);
if (!(await clicar('Abastecimento'))) { await clicar('Mais'); await pg.waitForTimeout(500); await clicar('Abastecimento'); }
await pg.waitForTimeout(2200);
const card = pg.locator('[data-nao-saiu]');
cobra('o cartão aparece no Estoque', await card.count() === 1);
let t = limpa(await card.innerText());
cobra('carne vendida com saldo zero', /Carne em tiras/.test(t) && /0,6 kg/.test(t));
cobra('Piteira e Café sem ficha', /Piteira/.test(t) && /Café/.test(t) && /Vendeu 3 em 30 dias/.test(t));
cobra('Couvert não é mercadoria: não aparece', !/Couvert/.test(t));
const apagado = pg.locator('[data-ingrediente-apagado="geloVelho"]');
cobra('o gelo apagado aparece, já com o palpite certo', await apagado.locator('select').inputValue() === 'gelo' && /Vendeu 2 em 30 dias/.test(limpa(await apagado.innerText())));
await pg.screenshot({ path: 'lab/tela-nao-saiu.png', fullPage: false });
await card.scrollIntoViewIfNeeded();
await pg.screenshot({ path: 'lab/tela-nao-saiu2.png', fullPage: false });

await apagado.locator('button', { hasText: 'Usar esse' }).click();
await pg.waitForTimeout(1200);
await pg.locator('[data-sem-ficha="pit"] button', { hasText: 'Tirar 1 un de Piteira' }).click();
await pg.waitForTimeout(1200);
await pg.locator('[data-sem-ficha="caf"] button', { hasText: 'Não usa estoque' }).click();
await pg.waitForTimeout(1200);
await pg.locator('[data-sem-saldo="carne"] input').fill('1,5');
await pg.locator('[data-sem-saldo="carne"] button', { hasText: 'Tem isso' }).click();
await pg.waitForTimeout(1500);
cobra('resolveu os quatro: o cartão some', await card.count() === 0 && await apagado.count() === 0);
{
  const p = await painel();
  cobra('contou 1,5 kg de carne', de(p.estoque, 'carne').saldo === 1.5, de(p.estoque, 'carne').saldo);
  const f = (id) => p.fichas.find((x) => x.cardapioId === id)?.itens[0];
  cobra('Gelo - Pacote usa o gelo novo', f('gpc')?.estoqueId === 'gelo');
  cobra('Apple Green também, e continua com a lata', f('app')?.estoqueId === 'gelo' && p.fichas.find((x) => x.cardapioId === 'app').itens.length === 2);
  cobra('as outras fichas continuam inteiras', p.fichas.find((x) => x.cardapioId === 'fav')?.itens.length === 3);
}
await vender('3', [['gpc', 2], ['pit', 1]]);
est = (await painel()).estoque;
cobra('agora o gelo sai: 15 − 2 pacotes', de(est, 'gelo').saldo === 13, de(est, 'gelo').saldo);
cobra('e a piteira também', de(est, 'piteira').saldo === 4, de(est, 'piteira').saldo);

console.log('\n### o mesmo produto com dois nomes: junta ali mesmo');
{
  const p = await painel();
  await gravar('painel', { ...p, estoque: [...p.estoque, { id: 'lata2', nome: 'Guaraná Antarctica 350', unidade: 'un', saldo: 20, custo: 3 }].map((x) => (x.id === 'lata' ? { ...x, saldo: 0 } : x)) });
  await vender('4', [['gua', 2]]);
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(3500);
  if (!(await clicar('Abastecimento'))) { await clicar('Mais'); await pg.waitForTimeout(500); await clicar('Abastecimento'); }
  await pg.waitForTimeout(2200);
  const l = pg.locator('[data-sem-saldo="lata"]');
  await l.locator('button', { hasText: 'Tenho com outro nome' }).click();
  await l.locator('select').selectOption('lata2');
  await pg.screenshot({ path: 'lab/tela-nao-saiu3.png' });
  pg.once('dialog', (d) => d.accept());
  await l.locator('button', { hasText: 'Juntar os dois' }).click();
  await pg.waitForTimeout(1500);
  const n = await painel();
  cobra('ficou um só, com 18, e a ficha tira dele', !de(n.estoque, 'lata') && de(n.estoque, 'lata2').saldo === 18 && n.fichas.find((x) => x.cardapioId === 'gua').itens[0].estoqueId === 'lata2', de(n.estoque, 'lata2').saldo);
}

console.log('\n### cortesia sai do mesmo lugar, e o desfazer devolve');
const ct = await api('/api/comandas', { acao: 'cortesia', cardapioId: 'fri', qtd: 2, motivo: 'Cortesia' });
const antesDesfazer = de((await painel()).estoque, 'batata').saldo;
await api('/api/comandas', { acao: 'desfazerCortesia', id: ct.id });
const depois = de((await painel()).estoque, 'batata').saldo;
cobra('cortesia de 2 Batatas sem saco: 0,8 kg da caixa, e volta', ct.ok && Math.abs(depois - antesDesfazer - 0.8) < 0.0001, `${antesDesfazer} → ${depois}`);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
