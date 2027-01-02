// "ANALISA ISSO POIS ESTÁ ERRADO" — foto do Dashboard com R$ 11.188,82 em aberto.
//
// A soma batia centavo por centavo. Errado estava o que tinha por trás:
//   1. três boletos atrasados pagos no mesmo dia, e no campo "Juros e multa" ela
//      pôs o TOTAL que saiu da conta — cada boleto entrou em dobro no mês;
//   2. uma nota de três itens em que só o primeiro ganhou vencimento: virou
//      duas contas, pagar o boleto quitou uma e deixou a outra "em aberto";
//   3. o cartão somava salário, aluguel e pró-labore do mês com fornecedor;
//   4. margem "0,0%" em verde ao lado de um prejuízo, num mês sem venda.
import { chromium } from 'playwright';
await import('./sem-extensao.mjs');
const { separarJuros, agruparContasAbertas } = await import('../lib/util.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const limpa = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

console.log('\n### a conta dos juros');
cobra('o total pago vira só os juros', separarJuros('482,20', 478.37) === 3.83 && separarJuros('579,00', '574,90') === 4.1 && separarJuros('415,20', 415.07) === 0.13);
cobra('quem digita só os juros também é entendido', separarJuros('22,00', 938.58) === 22);
cobra('pagou o valor do boleto, ou deixou em branco: sem juros', separarJuros('478,37', 478.37) === 0 && separarJuros('', 478.37) === 0);

console.log('\n### a nota com item sem data');
const n = (id, venc, x = {}) => ({ id, nota: '047114', fornecedor: 'Fornitores', vencimento: venc, quantidade: '1', valorUnit: '10', ...x });
let g = agruparContasAbertas([n('a', '2026-12-21'), n('b', ''), n('c', '')]);
cobra('os três itens são uma conta só, com a data da nota', g.length === 1 && g[0].itens.length === 3 && g[0].vencimento === '2026-12-21');
g = agruparContasAbertas([n('a', '2026-12-21'), n('b', '2027-01-21'), n('c', '')]);
cobra('nota parcelada: cada data é uma conta, e o sem data não entra em nenhuma', g.length === 3, g.map((x) => x.vencimento || 'sem data').join());
g = agruparContasAbertas([n('a', '2026-12-21'), n('b', '', { fornecedor: 'Copal' }), n('c', '', { nota: '' })]);
cobra('outro fornecedor ou sem nota: não mistura', g.length === 3);

// 02/01/2027, 12:06 em Florianópolis.
const HOJE = new Date('2027-01-02T15:06:00Z');
const conta = (id, fornecedor, valorUnit, vencimento, x = {}) => ({ id, data: '2026-12-21', produto: 'Boleto', fornecedor, categoria: 'Outros', quantidade: '1', valorUnit, formaPagto: 'Prazo', vencimento, pago: 'Não', tipoConta: 'Fornecedores de insumo', ...x });
const fixa = (fixaId, fornecedor, valorUnit, tipoConta) => conta(`fixa-${fixaId}-2027-01`, fornecedor, valorUnit, '2027-01-10', { data: '2027-01-01', fixaId, fixaMes: '2027-01', tipoConta });
const p0 = await painel();
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: { ...p0,
  compras: [
    conta('p', 'Prime Bebidas', '478,37', '2026-12-29'),
    conta('f1', 'Fornitores', '38,837', '2026-12-21', { nota: '047114', produto: 'Frutas vermelhas', quantidade: '2' }),
    conta('f2', 'Fornitores', '24,106', '', { nota: '047114', produto: 'Morango Fruta', quantidade: '3' }),
    conta('f3', 'Fornitores', '32,457', '', { nota: '047114', produto: 'Leite em Pó' }),
    conta('l', 'Atacado Litoral', '291,08', '2027-01-11'),
    fixa('pl', 'Pró-labore', '3000,00', 'Pró-labore (sócios)'), fixa('al', 'Aluguel', '1000,00', 'Aluguel'),
  ],
  contasFixas: { lista: [{ id: 'pl', nome: 'Pró-labore', valor: 3000, dia: 10, desde: '2027-01', categoria: 'Pró-labore (sócios)' }, { id: 'al', nome: 'Aluguel', valor: 1000, dia: 10, desde: '2027-01', categoria: 'Aluguel' }], puladas: [], ignoradas: [] },
  despesas: [{ id: 'd1', data: '2027-01-02', valor: '496,89', categoria: 'Fornecedores de insumo', descricao: 'Mercado' }],
  receitas: [], estoque: [], negocio: { nome: 'Pico do Mané', dona: 'Karen', papeis: { dona: 'Karen' } } } }]) });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
const pg = await ctx.newPage();
await pg.clock.setFixedTime(HOJE);
pg.on('pageerror', (e) => { ruim++; console.log('[pageerror]', e.message.slice(0, 200)); });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('select[data-quem]');
await pg.waitForTimeout(800);
await pg.locator('select[data-quem]').selectOption('dona'); await pg.locator('input[type=password]').first().fill('Teste@123'); await pg.locator('button:has-text("Entrar")').first().click();

console.log('\n### o Dashboard');
const mes = pg.locator('[data-camada="mes"]');
await mes.waitFor(); await pg.waitForSelector('[data-pagar-partes]');
const t = limpa(await mes.innerText());
// 478,37 + 77,67 + 72,32 + 32,46 + 291,08 = 951,90 de fornecedor; 4.000 de fixas.
cobra('o total não mudou', /R\$ 4\.951,90/.test(t), t.slice(0, 330));
cobra('e diz quanto é conta fixa e quanto é fornecedor', limpa(await pg.locator('[data-pagar-partes]').innerText()) === 'Contas fixas do mês: R$ 4.000,00 Fornecedores: R$ 951,90', limpa(await pg.locator('[data-pagar-partes]').innerText()));
cobra('a nota de três itens conta como uma', /5 conta\(s\) · 2 vencida\(s\)/.test(t), (t.match(/\d+ conta\(s\)[^C]*/) || [''])[0]);
cobra('sem venda no mês, a margem é um traço', /MARGEM —/i.test(t) && !/0,0%/.test(t));
await mes.screenshot({ path: 'lab/tela-contas-partes.png' });

console.log('\n### pagar');
await pg.locator('.pos-navitem', { hasText: 'Finanças' }).click(); await pg.waitForTimeout(700);
await pg.locator('button', { hasText: /^Contas a Pagar$/ }).first().click(); await pg.waitForTimeout(700);
const cartao = (nome) => pg.locator(`[data-conta="${nome}"]`);
await cartao('Prime Bebidas').locator('button:has-text("Marcar pago")').click();
await cartao('Prime Bebidas').locator('input').fill('482,20');
const c1 = limpa(await cartao('Prime Bebidas').innerText());
cobra('pôs o total: a tela separa os juros antes de confirmar', /Sai do caixa: R\$ 482,20/.test(c1) && /boleto R\$ 478,37 \+ juros R\$ 3,83/.test(c1), c1);
await cartao('Prime Bebidas').screenshot({ path: 'lab/tela-juros-total.png' });
await cartao('Prime Bebidas').locator('button:has-text("Confirmar pagamento")').click();
await pg.waitForTimeout(2200);
let d = (await painel()).despesas.filter((x) => /Prime/.test(x.descricao));
cobra('gravou o boleto e R$ 3,83 de juros', d.length === 2 && d.map((x) => x.valor).sort().join(' ') === '3,83 478,37', JSON.stringify(d.map((x) => [x.descricao, x.valor])));

await cartao('Fornitores').locator('button:has-text("Editar")').click(); await pg.waitForTimeout(300);
const ed = pg.locator('text=Editar conta').locator('xpath=..');
cobra('editar a nota pede uma data só, e fala em item, não em parcela', await ed.locator('input[type=date]').count() === 1 && /Item 3/.test(await ed.innerText()) && !/parcela/.test(await ed.innerText()));
await ed.locator('input[type=date]').fill('2026-12-22'); await ed.locator('button:has-text("Salvar")').click(); await pg.waitForTimeout(1800);
cobra('e a data vai pros três itens', (await painel()).compras.filter((x) => x.nota === '047114').every((x) => x.vencimento === '2026-12-22'));
await cartao('Fornitores').locator('button:has-text("Marcar pago")').click(); await cartao('Fornitores').locator('button:has-text("Confirmar pagamento")').click(); await pg.waitForTimeout(2200);
const p1 = await painel();
d = p1.despesas.filter((x) => /Fornitores/.test(x.descricao));
cobra('pagar quita a nota inteira, pelo valor inteiro', p1.compras.filter((x) => x.nota === '047114').every((x) => x.pago === 'Sim') && d.length === 1 && d[0].valor === '182,45', JSON.stringify(d.map((x) => x.valor)));
cobra('as outras contas continuam em aberto', p1.compras.filter((x) => x.pago !== 'Sim').length === 3);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
