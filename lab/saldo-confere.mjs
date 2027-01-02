// "QUERO QUE VOCÊ ANALISE ENTRADA E SAÍDA, POIS ACHO QUE TEM ALGO ERRADO, ALI
//  DIZ QUE TEMOS MAIS DINHEIRO DO QUE DE FATO TEMOS."  E depois: "ARRUMA ISSO
//  PARA MIM."
//
// O que este teste guarda:
//   1. A TAXA DA MAQUININHA sai sozinha, uma por caixa, nunca duas, e só depois
//      que ela liga. A que ela apaga não volta; a que ela corrige na mão fica.
//   2. A TELA DO SALDO acha o que está errado (caixa fora das receitas, comanda
//      fechada duas vezes, despesa repetida) e resolve num toque.
//   3. A MESMA COMANDA não vira duas vendas, nem se o banco falhar na hora.
//   4. A CONTAGEM soma gaveta, maquininha e banco, e não aceita número negativo.
//   5. O PREÇO não cobra a taxa duas vezes, e a previsão promete já sem ela.
import { chromium } from 'playwright';

await import('./sem-extensao.mjs');
const T = await import('../lib/taxaCartao.js');
const S = await import('../lib/conferirSaldo.js');
const { rateioDoMes } = await import('../lib/rateio.js');
const { previsao30 } = await import('../lib/previsao.js');

const BASE = 'http://127.0.0.1:3100';
const LAB = 'http://127.0.0.1:54321';
const BANCO = `${LAB}/rest/v1/pdm_dados`;
const MARCA = process.env.LAB_MARCA || '';
const FOTOS = process.env.LAB_FOTOS || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${String(e).slice(0, 400)}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/\u00a0/g, ' ');
const linha = async (k) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${k}`)).json())[0]?.valor;
const painel = async () => (await linha('painel')) || {};
const por = (chave, valor) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor }]) });
const vendas = async () => (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}venda:*`)).json()).map((x) => x.valor);
const taxas = (p) => (p.despesas || []).filter((d) => d.origem === 'taxa-cartao');

console.log('\n### A TAXA: SÓ PRA QUEM LIGOU, UMA POR CAIXA');
const lig = { taxa: { ligada: true, debito: 1.37, credito: 3.15, desde: '2026-11-07' } };
const recs = [
  { id: 'r1', data: '2026-11-20', categoria: 'Caixa', valor: 1000, refCaixa: 'c1', criadoEm: '2026-11-21T12:00:00.000Z' },
  { id: 'r2', data: '2026-11-21', categoria: 'Caixa', valor: 300, refCaixa: 'c2' },
  { id: 'r0', data: '2026-10-20', categoria: 'Caixa', valor: 900, refCaixa: 'c0' },
];
const cxs = [{ id: 'c1', debito: 400, credito: 200 }, { id: 'c2', debito: 0, credito: 0 }, { id: 'c0', debito: 500, credito: 0 }, { id: 'c9', debito: 100, credito: 0 }];
cobra('desligada: não inventa despesa', !T.porTaxasEmDia({ receitas: recs, despesas: [], caixas: cxs, cfg: null }).mudou && !T.faltaTaxa({ receitas: recs, despesas: [], cfg: null }));
const um = T.porTaxasEmDia({ receitas: recs, despesas: [], caixas: cxs, cfg: lig });
// 400 × 1,37% = 5,48 · 200 × 3,15% = 6,30 → 11,78
cobra('ligada: R$ 11,78 no caixa de 400 débito + 200 crédito', um.novas.length === 1 && um.novas[0].valor === 11.78, JSON.stringify(um.novas));
cobra('na data do caixa, em Taxas (cartões), com a hora da receita', um.novas[0].data === '2026-11-20' && um.novas[0].categoria === 'Taxas (cartões)' && um.novas[0].criadoEm === '2026-11-21T12:00:00.000Z');
cobra('caixa que não foi pra Receitas (c9) e o de antes de ligar (c0) ficam de fora', !um.despesas.some((d) => ['c9', 'c0'].includes(d.refCaixa)));
const dois = T.porTaxasEmDia({ receitas: recs, despesas: um.despesas, caixas: cxs, cfg: um.cfg });
cobra('de novo: nada muda (nem a noite sem cartão é procurada outra vez)', !dois.mudou && !T.faltaTaxa({ receitas: recs, despesas: um.despesas, cfg: um.cfg }));
const apagou = T.anotarTaxasApagadas(um.cfg, um.despesas, []);
cobra('a que ela apagou não volta', !T.porTaxasEmDia({ receitas: recs, despesas: [], caixas: cxs, cfg: apagou }).novas.length);
cobra('apagar outra despesa não mexe na configuração', T.anotarTaxasApagadas(um.cfg, [...um.despesas, { id: 'x' }], um.despesas) === um.cfg);
const corr = T.porTaxasEmDia({ receitas: recs, despesas: um.despesas, caixas: [{ id: 'c1', debito: 300, credito: 200 }], cfg: um.cfg });
cobra('caixa corrigido depois (100 a menos no débito): a taxa desce junto pra 10,41', corr.despesas[0].valor === 10.41, corr.despesas[0].valor);
const naMao = [{ ...um.despesas[0], valor: '15,00' }];
cobra('a que ela corrigiu na mão fica', T.porTaxasEmDia({ receitas: recs, despesas: naMao, caixas: [{ id: 'c1', debito: 300, credito: 200 }], cfg: um.cfg }).despesas === naMao && T.refazerTaxas(naMao, { taxa: { ...lig.taxa, debito: 5 } }) === naMao);
cobra('tirou o caixa de Receitas: a taxa dele sai', T.porTaxasEmDia({ receitas: recs.slice(1), despesas: um.despesas, caixas: cxs, cfg: um.cfg }).despesas.length === 0);
const outra = { taxa: { ...lig.taxa, debito: 0.85, credito: 2.89 } };
cobra('mudou a taxa: refaz a partir do dia escolhido (3,40 + 5,78 = 9,18)', T.refazerTaxas(um.despesas, outra, '2026-11-01')[0].valor === 9.18 && T.refazerTaxas(um.despesas, outra, '2026-12-01') === um.despesas);
cobra('fiado pago no cartão e troca por cartão também pagam taxa', JSON.stringify(T.cartaoDoCaixa({ entradas: { 'Débito': 100, 'Crédito': 50 }, fiadoRecebido: { 'Débito': 20, total: 20 }, movimentos: [{ tipo: 'troca', forma: 'Crédito', valor: 30 }] })) === '{"debito":120,"credito":80}');

console.log('\n### O PREÇO E A PREVISÃO');
const desp = [{ data: '2026-11-05', valor: '1000', categoria: 'Aluguel' }, { data: '2026-11-20', valor: 100, categoria: 'Taxas (cartões)', origem: 'taxa-cartao' }];
cobra('o rateio do preço não soma a taxa (ela já é descontada em % no preço)', rateioDoMes({ despesas: desp, vendas: [{ data: '2026-11-10', itens: [{ qtd: 100 }] }], mes: '2026-11' }).porUnidade === 10);
const vd = Array.from({ length: 30 }, (_, i) => ({ id: `v${i}`, data: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), total: 100, pagamentos: [{ forma: 'Crédito', valor: 100 }] }));
const sem = previsao30({}, vd, '2026-12-01'); const com = previsao30({ saldoCfg: lig }, vd, '2026-12-01');
cobra('a previsão promete o que cai no banco: 96,85 de cada 100', sem.entra === 3000 && Math.abs(com.entra - 2905.5) < 0.2, `${sem.entra} → ${com.entra}`);

console.log('\n### O QUE A CONFERÊNCIA ACHA');
const v0 = { id: 'a', mesa: '001', data: '2026-12-16', abertaEm: '2026-12-17T00:53:32.822Z', fechadaEm: '2026-12-17T02:15:59.948Z', total: 89.09, itens: [{ cardapioId: 'x', qtd: 2 }], pagamentos: [{ forma: 'Pix', valor: 89.09 }] };
const v1 = { ...v0, id: 'b', fechadaEm: '2026-12-17T02:16:56.990Z' };
cobra('a mesma comanda duas vezes: aponta a SEGUNDA', S.vendasEmDobro([v1, v0]).map((v) => v.id).join() === 'b');
cobra('outra comanda igual na mesma mesa não é repetida', S.vendasEmDobro([v0, { ...v1, abertaEm: '2026-12-17T03:00:00.000Z' }]).length === 0);
const ds = [
  { id: 'd1', data: '2026-11-30', valor: '159,01', categoria: 'Reposição Emergencial', descricao: 'Komprão' },
  { id: 'd2', data: '2026-11-30', valor: '159.01', categoria: 'Reposição Emergencial', descricao: 'Queimadas Bar' },
  { id: 'd3', data: '2026-11-02', valor: '80', categoria: 'Supermercado', descricao: 'Antes' },
  { id: 'd4', data: '2026-11-02', valor: '80', categoria: 'Supermercado', descricao: 'Antes' },
  { id: 'd5', data: '2026-12-02', valor: '1,99', categoria: 'Juros e multas por atraso' }, { id: 'd6', data: '2026-12-02', valor: '1,99', categoria: 'Juros e multas por atraso' },
];
const anc = { data: '2026-11-07', criadoEm: '2026-11-07T23:53:05.453Z' };
const ig = S.despesasIguais(ds, { ancora: anc });
cobra('mesmo dia e mesmo valor (159,01 e 159.01): um par só; o de antes da contagem não entra', ig.length === 1 && ig[0].chave === 'd1+d2', JSON.stringify(ig.map((x) => x.chave)));
cobra('"são duas contas mesmo" tira da lista', S.despesasIguais(ds, { ancora: anc, diferentes: ['d1+d2'] }).length === 0);
const gav = S.saidasDaGaveta([{ id: 'g1', dia: '2026-12-20', abertoEm: '2026-12-20T20:00:00Z', gavetaFim: 750, saldoInicial: 250 }, { id: 'g2', dia: '2026-12-22', abertoEm: '2026-12-22T20:00:00Z', gavetaFim: 55, saldoInicial: 0 }]);
cobra('a gaveta fechou com 750 e abriu com 0: saíram 750', gav.total === 750 && gav.itens.length === 1);

// ---------------------------------------------------------------- na tela
const agora = Date.now(); const D = 86400000;
const br = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ms));
const HOJE = br(agora);
const dia = (n) => br(agora - n * D);
const caixa = (id, n, x) => {
  const ab = new Date(Date.parse(`${dia(n)}T18:00:00-03:00`)).toISOString();
  return { id, aberto: false, abertoEm: ab, fechadoEm: new Date(Date.parse(ab) + 6 * 3600e3).toISOString(), saldoInicial: 0, movimentos: [], fiadoRecebido: { total: 0 }, fiado: 0, dinheiroFinal: 0, servico: 0, ...x };
};
await por('caixa:k1', caixa('k1', 6, { entradas: { Dinheiro: 0, Pix: 189.09, 'Crédito': 200, 'Débito': 400, Fiado: 0 }, recebido: 789.09, dinheiroFinal: 300, contado: 300, servico: 50 }));
await por('caixa:k2', caixa('k2', 4, { entradas: { Dinheiro: 168.6, Pix: 0, 'Crédito': 0, 'Débito': 0, Fiado: 0 }, recebido: 168.6, dinheiroFinal: 168.6 }));
await por('caixa:k3', caixa('k3', 2, { entradas: { Dinheiro: 0, Pix: 0, 'Crédito': 100, 'Débito': 0, Fiado: 0 }, recebido: 100, saldoInicial: 168.6, dinheiroFinal: 168.6 }));
const itens = [{ id: 'i1', cardapioId: 'rl', nome: 'RedLabel - Dose', preco: 81, qtd: 1 }];
const venda = { data: dia(6), mesa: '1', total: 89.1, subtotal: 81, servico: 8.1, itens, pagamentos: [{ forma: 'Pix', valor: 89.1 }], pagamento: 'Pix', fiado: 0, pago: true, caixaId: 'k1', abertaEm: new Date(Date.parse(`${dia(6)}T21:53:32.822-03:00`)).toISOString() };
await por('venda:va', { ...venda, id: 'va', fechadaEm: new Date(Date.parse(`${dia(6)}T23:15:59-03:00`)).toISOString() });
await por('venda:vb', { ...venda, id: 'vb', fechadaEm: new Date(Date.parse(`${dia(6)}T23:16:56-03:00`)).toISOString() });
const p0 = await painel();
await por('painel', { ...p0,
  negocio: { nome: 'Pico do Mané', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } }, mesasQtd: 10,
  cardapio: [{ id: 'rl', nome: 'RedLabel - Dose', categoria: 'Doses', preco: '81', ativo: true }], fichas: [], estoque: [], compras: [], diario: [], contasFixas: null, saldoCfg: null,
  receitas: [{ id: 'rk1', data: dia(6), categoria: 'Caixa', descricao: 'Fechamento do caixa', valor: 789.09, obs: '', refCaixa: 'k1' }],
  despesas: [
    { id: 'e1', data: dia(5), valor: '54,00', categoria: 'Supermercado', descricao: 'Brasil Atacadista', obs: '' },
    { id: 'e2', data: dia(5), valor: '54.00', categoria: 'Compras Estratégicas (Supermercados)', descricao: 'Brasil Atacadista', obs: '' },
  ],
  conferenciasCaixa: [{ id: 'c1', data: dia(10), valor: -92.15, esperado: -92.15, criadoEm: new Date(agora - 10 * D).toISOString() }],
});

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 1500 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: FOTOS ? 2 : 1 });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
pg.on('dialog', (d) => d.accept());
const clica = async (r, espera = 900) => {
  const ok = await pg.evaluate((x) => { const e = [...document.querySelectorAll('button')].find((y) => (y.innerText || '').trim() === x); if (e) { e.click(); return true; } return false; }, r);
  if (!ok) cobra(`achou o botão "${r}"`, false);
  await pg.waitForTimeout(espera);
};
const texto = async () => limpa(await pg.locator('body').innerText());
const deveria = async () => { const l = (await texto()).split('\n').map((x) => x.trim()).filter(Boolean); const i = l.findIndex((x) => /^deveria ter hoje$/i.test(x)); return i < 0 ? '(não achou)' : l[i + 1]; };
const foto = async (n) => { if (FOTOS) await pg.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true }); };
const abrir = async () => { await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3200); };
await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1500);
await pg.locator('select[data-quem]').selectOption({ label: 'Karen' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(3500);

console.log('\n### "QUANTO EU TENHO" MOSTRA O QUE ESTÁ ERRADO');
await clica('Finanças'); await clica('Quanto eu tenho', 1500);
// −92,15 + 789,09 − 54 − 54 = 588,94
cobra('parte de R$ 588,94', (await deveria()) === 'R$ 588,94', await deveria());
const card = () => pg.locator('[data-conferir-saldo]').innerText().then(limpa).catch(() => '');
let t = await card();
// k2 e k3 fora das receitas, a venda em dobro e o par de despesas
cobra('achou as 4 coisas', /Achei 4 coisas/.test(t), t.slice(0, 200).replace(/\n/g, ' '));
cobra('diz qual mesa fechou duas vezes, e as horas', /Mesa 1 fechada duas vezes/.test(t) && /23:15/.test(t) && /23:16/.test(t));
const sabe = limpa(await pg.locator('[data-so-tu-sabe]').innerText());
cobra('pergunta dos 10% (R$ 50,00) e da gaveta (R$ 300,00)', /10% dos garçons/.test(sabe) && /R\$ 50,00/.test(sabe) && /R\$ 300,00/.test(sabe), sabe.replace(/\n/g, ' '));
await foto('saldo-antes');

console.log('\n### LIGAR A TAXA');
await pg.locator('[data-taxa-maquininha] button:has-text("Descontar sozinho")').click(); await pg.waitForTimeout(1200);
let p = await painel();
cobra('nasce a taxa do caixa já lançado: R$ 11,78', taxas(p).length === 1 && taxas(p)[0].valor === 11.78 && taxas(p)[0].refCaixa === 'k1', JSON.stringify(taxas(p)));
cobra('o número desce pra R$ 577,16', (await deveria()) === 'R$ 577,16', await deveria());

console.log('\n### RESOLVER NUM TOQUE');
await pg.locator('[data-caixa-fora="k3"] button').click(); await pg.waitForTimeout(1200);
p = await painel();
cobra('o caixa vai pra Receitas JÁ com a taxa dele (100 no crédito = 3,15)', p.receitas.some((r) => r.refCaixa === 'k3' && r.valor === 100) && taxas(p).some((d) => d.refCaixa === 'k3' && d.valor === 3.15), JSON.stringify(taxas(p).map((d) => [d.refCaixa, d.valor])));
await pg.locator('[data-caixa-fora="k2"] button').click(); await pg.waitForTimeout(1200);
p = await painel();
cobra('o caixa só de dinheiro vai sem taxa nenhuma', p.receitas.some((r) => r.refCaixa === 'k2' && r.valor === 168.6) && !taxas(p).some((d) => d.refCaixa === 'k2'));
await pg.locator('[data-venda-dobro="vb"] button').click(); await pg.waitForTimeout(3000);
p = await painel();
const ids = (await vendas()).map((v) => v.id);
cobra('a venda repetida sai, a primeira fica', ids.includes('va') && !ids.includes('vb'), ids.join());
cobra('a receita daquele caixa desce os 89,10', p.receitas.find((r) => r.refCaixa === 'k1').valor === 699.99, p.receitas.find((r) => r.refCaixa === 'k1').valor);
cobra('o caixa daquele dia foi refeito', (await linha('caixa:k1')).recebido === 699.99);
await pg.locator('[data-despesas-iguais] button:has-text("Apagar esta")').first().click(); await pg.waitForTimeout(1200);
p = await painel();
cobra('a despesa repetida sai e a outra fica', p.despesas.filter((d) => d.descricao === 'Brasil Atacadista').length === 1);
// −92,15 + 699,99 + 100 + 168,60 − 54 − 11,78 − 3,15 = 807,51
cobra('o número final bate com a conta na mão: R$ 807,51', (await deveria()) === 'R$ 807,51', await deveria());
cobra('não sobra nada pra conferir', !/Achei/.test(await card()), (await card()).replace(/\n/g, ' '));
await foto('saldo-depois');

console.log('\n### O QUE SÓ ELA SABE');
await clica('Lançar o que repassei', 600);
cobra('abre o formulário já escrito "10% dos garçons"', (await pg.locator('[data-lancar-esquecido] input[placeholder]').last().inputValue()) === '10% dos garçons');
await clica('Fechar', 300);
await clica('Tá guardado', 800);
cobra('"Tá guardado" tira a pergunta da gaveta e o número não muda', (await pg.locator('[data-gaveta]').count()) === 0 && (await deveria()) === 'R$ 807,51');
await clica('Os 10% ficam pro bar', 800);
cobra('"ficam pro bar" tira a pergunta dos 10%', (await pg.locator('[data-so-tu-sabe]').count()) === 0);

console.log('\n### A TAXA QUE ELA APAGA NÃO VOLTA');
await clica('Despesas', 800);
// A tela abre no mês de hoje. Nos primeiros dias do mês, o caixa de 6 dias atrás é do mês passado.
await pg.locator('select').filter({ has: pg.locator(`option[value="${dia(6).slice(0, 7)}"]`) }).first().selectOption(dia(6).slice(0, 7)); await pg.waitForTimeout(400);
await pg.locator('.nao-partir').filter({ hasText: 'Taxa da maquininha' }).filter({ hasText: '11,78' }).last().locator('button', { hasText: '×' }).click();
await pg.waitForTimeout(1200);
cobra('apagou a de R$ 11,78', taxas(await painel()).map((d) => d.refCaixa).join() === 'k3', taxas(await painel()).map((d) => d.refCaixa).join());
await abrir(); await clica('Finanças'); await clica('Quanto eu tenho', 1500);
cobra('abriu o app de novo: continua apagada', taxas(await painel()).length === 1);

console.log('\n### ABRIR O APP DESCONTA A QUE FALTA');
p = await painel();
await por('painel', { ...p, despesas: p.despesas.filter((d) => d.refCaixa !== 'k3') }); // outro aparelho gravou uma cópia velha por cima
await abrir(); await pg.waitForTimeout(800);
cobra('a taxa que sumiu numa cópia velha volta sozinha', taxas(await painel()).map((d) => [d.refCaixa, d.valor]).join() === 'k3,3.15', JSON.stringify(taxas(await painel()).map((d) => d.refCaixa)));

console.log('\n### MUDAR A TAXA');
await clica('Finanças'); await clica('Quanto eu tenho', 1500);
await clica('Mudar a taxa', 400);
const campos = pg.locator('[data-taxa-maquininha] input');
await campos.nth(1).fill('2,89'); await campos.nth(2).fill(dia(20));
await clica('Salvar a taxa', 1200);
p = await painel();
cobra('guarda 2,89% e refaz a já lançada (2,89)', p.saldoCfg.taxa.credito === 2.89 && taxas(p)[0].valor === 2.89, JSON.stringify([p.saldoCfg.taxa, taxas(p)[0].valor]));

console.log('\n### CONTAR: GAVETA + MAQUININHA + BANCO');
await clica('Conferir agora', 500);
const m = pg.locator('[data-modal-conferir] input[inputmode="decimal"]');
await m.nth(0).fill('-50'); await clica('Salvar a conferência', 400);
cobra('negativo não passa', /não fica negativo/.test(limpa(await pg.locator('[data-erro-conferir]').innerText().catch(() => ''))));
await m.nth(0).fill('55'); await m.nth(1).fill('1.200,50'); await m.nth(2).fill('300,25');
cobra('soma os três: R$ 1.555,75', limpa(await pg.locator('[data-total-contado]').innerText()) === 'R$ 1.555,75', await pg.locator('[data-total-contado]').innerText());
await foto('saldo-contar');
await clica('Salvar a conferência', 1200);
p = await painel();
const conf = p.conferenciasCaixa[0];
cobra('guarda o total e os pedaços', conf.valor === 1555.75 && conf.partes.gaveta === 55 && conf.partes.maquininha === 1200.5 && conf.partes.banco === 300.25, JSON.stringify(conf));
cobra('o número passa a ser o contado', (await deveria()) === 'R$ 1.555,75', await deveria());

console.log('\n### A MESMA COMANDA NÃO VIRA DUAS VENDAS');
const api = (corpo) => pg.evaluate(async (c) => { const r = await fetch('/api/comandas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { s: r.status, j: await r.json() }; }, corpo);
await por('comanda:z1', { id: 'z1', mesa: '3', status: 'aberta', pessoas: 2, abertaEm: new Date(agora - 3600e3).toISOString(), itens });
await fetch(`${LAB}/__lab/falhar`, { method: 'POST', body: JSON.stringify({ metodo: 'DELETE', trecho: 'comanda:z1', vezes: 2 }) });
const fecha = { acao: 'fechar', comandaId: 'z1', pessoas: 2, pagamentos: [{ forma: 'Pix', valor: 89.1 }] };
const f1 = await api(fecha);
cobra('o banco falhou ao apagar a mesa, mas a conta fechou sem dizer erro', f1.j.ok && !!(await linha('comanda:z1')), JSON.stringify([f1.s, f1.j.erro]));
const f2 = await api({ ...fecha, confirmarRepetida: true });
const dela = (await vendas()).filter((v) => v.mesa === '3');
cobra('fechar de novo (até dizendo "é outra"): continua UMA venda, a mesma', f2.j.ok && dela.length === 1 && f2.j.venda.id === dela[0].id, `${dela.length} vendas`);
cobra('e a mesa some', !(await linha('comanda:z1')));
const f3 = await api({ acao: 'add', comandaId: 'z1', cardapioId: 'rl', qtd: 1 });
cobra('mexer nela depois de fechada não traz ela de volta', f3.s === 404 && !(await linha('comanda:z1')), f3.s);
await por('comanda:z2', { id: 'z2', mesa: '3', status: 'aberta', pessoas: 2, abertaEm: new Date(agora - 60e3).toISOString(), itens });
const g1 = await api({ ...fecha, comandaId: 'z2' });
cobra('outra comanda igual na mesma mesa ainda pergunta', g1.s === 409);
const g2 = await api({ ...fecha, comandaId: 'z2', confirmarRepetida: true });
cobra('e, confirmada, fecha: agora são duas vendas de verdade', g2.j.ok && (await vendas()).filter((v) => v.mesa === '3').length === 2);
const add = await api({ acao: 'abrir', mesa: '4', pessoas: 1 });
const add2 = await api({ acao: 'add', comandaId: add.j.comanda.id, cardapioId: 'rl', qtd: 1 });
cobra('mesa aberta continua aceitando pedido', add2.j.ok && (await linha(`comanda:${add.j.comanda.id}`)).itens.length === 1, JSON.stringify(add2).slice(0, 120));

console.log('\n### NA TELA DO CAIXA');
await por('caixa:k4', caixa('k4', 1, { entradas: { Dinheiro: 0, Pix: 0, 'Crédito': 0, 'Débito': 1000, Fiado: 0 }, recebido: 1000 }));
await abrir(); await clica('Central de Operações', 1500); await clica('Caixa', 1500);
await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find((x) => /Caixas fechados/.test(x.innerText)); if (e) e.click(); });
await pg.waitForTimeout(600);
await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find((x) => /Recebido R\$.1\.000,00/.test(x.innerText)); if (e) e.click(); });
await pg.waitForTimeout(600);
const tc = await texto();
cobra('avisa que a taxa (R$ 13,70) sai junto', /A taxa da maquininha \(R\$ 13,70\) sai junto/.test(tc), tc.slice(-500).replace(/\n/g, ' '));
await pg.locator('button:has-text("em Receitas")').first().click().catch(() => {}); await pg.waitForTimeout(1200);
p = await painel();
cobra('lançar o caixa lança a taxa no mesmo toque', p.receitas.some((r) => r.refCaixa === 'k4') && taxas(p).some((d) => d.refCaixa === 'k4' && d.valor === 13.7), JSON.stringify(taxas(p).map((d) => [d.refCaixa, d.valor])));

console.log('\n### O ATENDIMENTO NÃO VÊ');
const ctx2 = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
const g = await ctx2.newPage();
await g.goto(BASE, { waitUntil: 'domcontentloaded' }); await g.waitForTimeout(1200);
await g.locator('select[data-quem]').selectOption({ label: 'Atendimento' });
await g.locator('input[type="password"]').first().fill('1234');
await g.locator('button:has-text("Entrar")').first().click(); await g.waitForTimeout(2500);
const st = await g.evaluate(async () => (await fetch('/api/caixa?saldo=2026-01-01')).status);
cobra('/api/caixa?saldo responde 403 pra quem não é a dona', st === 403, st);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
