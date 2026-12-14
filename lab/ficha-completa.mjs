// "Quero a ficha técnica completa com os valores de quanto eu gasto e com o
// preço dela — confere nas planilhas de ficha técnica pra montar algo eficiente."
//
// A ficha só dizia o que vai no prato. Agora, como nas planilhas de ficha
// técnica (Sebrae e afins): custo da unidade (R$/kg), custo de cada linha, %
// no prato, custo total, preço, CMV contra a meta, lucro, preço pela meta,
// a conta de verdade (imposto, cartão, fixos) e o modo de preparo. E tudo
// numa planilha de Excel.
import ExcelJS from 'exceljs';
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarPainel = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const perto = (a, b, tol = 0.006) => a != null && b != null && Math.abs(Number(a) - Number(b)) < tol;

const ESTOQUE = [
  { id: 'carne', nome: 'Carne em tiras', categoria: 'Cozinha', unidade: 'kg', saldo: 10, custo: 48, lotes: [], movimentos: [] },
  { id: 'batata', nome: 'Batata frita', categoria: 'Cozinha', unidade: 'kg', saldo: 20, custo: 10, lotes: [], movimentos: [] },
  { id: 'mai', nome: 'Maionese', categoria: 'Cozinha', unidade: 'pct', saldo: 5, custo: 9.9, conteudo: 200, conteudoUnid: 'g', lotes: [], movimentos: [] },
  { id: 'maiErrada', nome: 'Maionese da casa', categoria: 'Cozinha', unidade: 'pct', saldo: 5, custo: 11445, conteudo: 200, conteudoUnid: 'g', lotes: [], movimentos: [] },
  { id: 'sal', nome: 'Sal', categoria: 'Cozinha', unidade: 'kg', saldo: 1, custo: 0, lotes: [], movimentos: [] },
  { id: 'pao', nome: 'Pão de alho', categoria: 'Cozinha', unidade: 'un', saldo: 30, custo: 1.5, lotes: [], movimentos: [] },
  { id: 'cachaca', nome: 'Cachaça', categoria: 'Bar', unidade: 'un', saldo: 3, custo: 20, conteudo: 1000, conteudoUnid: 'ml', lotes: [], movimentos: [] },
  { id: 'limao', nome: 'Limão', categoria: 'Bar', unidade: 'un', saldo: 50, custo: 0.5, lotes: [], movimentos: [] },
  { id: 'morango', nome: 'Morango', categoria: 'Bar', unidade: 'kg', saldo: 2, custo: 30, lotes: [], movimentos: [] },
];
const CARDAPIO = [
  { id: 'fav', nome: 'A Favorita', categoria: 'Porções', preco: '89,90' },
  { id: 'bg', nome: 'Batata Grande', categoria: 'Porções', preco: '12,00' },
  { id: 'bs', nome: 'Batata Salgada', categoria: 'Porções', preco: '30,00' },
  { id: 'mb', nome: 'Batata com Maionese', categoria: 'Porções', preco: '25,00' },
  { id: 'pa', nome: 'Pão de Alho', categoria: 'Porções', preco: '15,00' },
  { id: 'cai', nome: 'Caipirinha', categoria: 'Drinks / Doses', preco: '20,00', saboresTotal: 1, sabores: [
    { nome: 'Limão', estoqueId: 'limao', qtd: '1', unidade: 'un' },
    { nome: 'Morango', estoqueId: 'morango', qtd: '100', unidade: 'g' },
  ] },
  { id: 'agua', nome: 'Água', categoria: 'Não alcoólicos', preco: '5,00' },
];
const FICHAS = [
  { cardapioId: 'fav', itens: [{ estoqueId: 'carne', qtd: '300', unidade: 'g' }, { estoqueId: 'batata', qtd: '200', unidade: 'g' }, { estoqueId: 'mai', qtd: '40', unidade: 'g' }], preparo: 'Fritar a carne e a batata. Servir com a maionese.' },
  { cardapioId: 'bg', itens: [{ estoqueId: 'batata', qtd: '500', unidade: 'g' }, { estoqueId: 'carne', qtd: '100', unidade: 'g' }] },
  { cardapioId: 'bs', itens: [{ estoqueId: 'batata', qtd: '300', unidade: 'g' }, { estoqueId: 'sal', qtd: '5', unidade: 'g' }] },
  { cardapioId: 'mb', itens: [{ estoqueId: 'batata', qtd: '300', unidade: 'g' }, { estoqueId: 'maiErrada', qtd: '30', unidade: 'g' }] },
  { cardapioId: 'pa', itens: [{ estoqueId: 'pao', qtd: '50', unidade: 'g' }] },
  { cardapioId: 'cai', itens: [{ estoqueId: 'cachaca', qtd: '60', unidade: 'ml' }] },
];

console.log('\n### a conta de cada prato (lib/fichaCompleta)');
await import('./sem-extensao.mjs');
const { fichaCompleta, fichasCompletas, mesclarFichas, limparPreparo } = await import('../lib/fichaCompleta.js');
const { linhasDePrecificacao, PARAMS_PADRAO } = await import('../lib/precificacao.js');
const { montarPlanilhaFichas } = await import('../lib/fichasPlanilha.js');
const HOJE = '2026-12-14';
const todas = fichasCompletas({ cardapio: CARDAPIO, fichas: FICHAS, estoque: ESTOQUE, compras: [], params: PARAMS_PADRAO, hoje: HOJE });
const de = (id) => todas.find((f) => f.id === id);
const fav = de('fav');
cobra('A Favorita: custo 14,40 + 2,00 + 1,98 = R$ 18,38', perto(fav.custo, 18.38), String(fav.custo));
cobra('linha a linha, do que mais pesa pro que menos', fav.linhas.map((l) => l.nome).join('|') === 'Carne em tiras|Batata frita|Maionese', fav.linhas.map((l) => `${l.nome}=${l.custo}`).join(' '));
const carne = fav.linhas[0];
cobra('carne: R$ 48,00/kg, 300 g = R$ 14,40, 78% do prato', perto(carne.custoUnit, 48) && carne.porUnid === 'kg' && perto(carne.custo, 14.4) && perto(carne.pct, 14.4 / 18.38, 0.0005), `${carne.custoUnit}/${carne.porUnid} ${carne.custo} ${carne.pct}`);
const mai = fav.linhas[2];
cobra('maionese de pacote 200 g a R$ 9,90 vira R$ 49,50/kg; 40 g = R$ 1,98', perto(mai.custoUnit, 49.5) && mai.porUnid === 'kg' && perto(mai.custo, 1.98), `${mai.custoUnit}/${mai.porUnid} ${mai.custo}`);
cobra('as % somam 100%', perto(fav.linhas.reduce((s, l) => s + l.pct, 0), 1, 0.0001));
cobra('CMV 20,4% (18,38 ÷ 89,90), dentro da meta de Porções (32%)', perto(fav.cmvPct, 18.38 / 89.9, 0.0001) && perto(fav.metaCmv, 0.32) && fav.cmvSituacao === 'ok', `${fav.cmvPct} ${fav.cmvSituacao}`);
cobra('lucro bruto R$ 71,52', perto(fav.lucroBruto, 71.52));
const rateio = (3659 + 4000) / 20000;
const sobra = 89.9 - 18.38 - 89.9 * (0.07 + 0.0315 + rateio);
cobra('conta de verdade: imposto, cartão, fixos → sobra e situação Ideal', fav.conta && perto(fav.conta.impostos, 89.9 * 0.07) && perto(fav.conta.cartao, 89.9 * 0.0315) && perto(fav.conta.rateio, 89.9 * rateio) && perto(fav.conta.lucroUn, sobra) && fav.conta.situacao === 'Ideal', fav.conta && `${fav.conta.lucroUn} ${fav.conta.situacao}`);
cobra('o modo de preparo vem junto', fav.preparo === 'Fritar a carne e a batata. Servir com a maionese.');
cobra('sem aviso nenhum num prato certinho', fav.alertas.length === 0, JSON.stringify(fav.alertas));

const prec = linhasDePrecificacao({ cardapio: CARDAPIO, fichas: FICHAS, estoque: ESTOQUE, compras: [], vendas: [], params: PARAMS_PADRAO, hoje: HOJE }).linhas;
const mesmo = todas.every((f) => { const l = prec.find((x) => x.id === f.id); return l && (l.custo == null ? f.custo == null : perto(l.custo, f.custo)); });
cobra('o custo de cada prato é o MESMO da Precificação', mesmo, todas.map((f) => `${f.nome}=${f.custo}/${prec.find((x) => x.id === f.id)?.custo}`).join(' '));

const bg = de('bg');
cobra('Batata Grande: R$ 9,80 num preço de R$ 12 → CMV 82%, acima da meta', perto(bg.custo, 9.8) && bg.cmvSituacao === 'alto', `${bg.custo} ${bg.cmvPct} ${bg.cmvSituacao}`);
cobra('e diz o preço que fecha a meta de CMV: 9,80 ÷ 32% = R$ 30,63', perto(bg.precoCmv, 30.63), String(bg.precoCmv));
cobra('e o preço sugerido pela conta de verdade, terminado em ,90', bg.conta && bg.conta.situacao === 'Abaixo' && bg.conta.precoSugerido > 12 && Math.abs((bg.conta.precoSugerido % 1) - 0.9) < 0.001, bg.conta && String(bg.conta.precoSugerido));

const bs = de('bs');
cobra('Batata Salgada: Sal sem custo → custo incompleto (não vira custo baixo)', bs.custo == null && bs.completo === false && perto(bs.custoParcial, 3) && bs.cmvPct == null && !bs.conta, `${bs.custo} ${bs.custoParcial}`);
cobra('e o aviso diz QUEM está sem custo', bs.alertas.some((a) => a.tipo === 'semCusto' && /Sal/.test(a.texto)), JSON.stringify(bs.alertas));

const mb = de('mb');
const linhaErrada = mb.linhas.find((l) => l.nome === 'Maionese da casa');
cobra('maionese a R$ 11.445: 30 g = R$ 1.716,75, marcada como absurda', linhaErrada && perto(linhaErrada.custo, 1716.75) && linhaErrada.absurdo, linhaErrada && String(linhaErrada.custo));
cobra('e o aviso manda conferir o custo no estoque', mb.alertas.some((a) => a.tipo === 'absurdo' && /Maionese da casa/.test(a.texto) && /R\$ 1\.716,75/.test(a.texto)), JSON.stringify(mb.alertas.map((a) => a.texto)));

const pa = de('pa');
cobra('Pão de alho em gramas sem dizer quanto pesa a unidade → aviso de chute', pa.alertas.some((a) => a.tipo === 'chute' && /Pão de alho/.test(a.texto)) && pa.linhas[0].chute, JSON.stringify(pa.alertas));

const cai = de('cai');
cobra('Caipirinha: cachaça 60 ml de garrafa de 1 L a R$ 20 = R$ 1,20, a R$ 20,00/L', perto(cai.linhas[0].custo, 1.2) && perto(cai.linhas[0].custoUnit, 20) && cai.linhas[0].porUnid === 'L', `${cai.linhas[0].custo} ${cai.linhas[0].custoUnit}/${cai.linhas[0].porUnid}`);
cobra('o sabor entra pela média (limão 0,50, morango 3,00 → 1,75)', cai.sabores && perto(cai.sabores.medio, 1.75) && perto(cai.custo, 2.95), cai.sabores && `${cai.sabores.medio} ${cai.custo}`);
cobra('meta de Drinks (25%)', perto(cai.metaCmv, 0.25));
cobra('item sem ficha não entra', !de('agua'));
cobra('sem parâmetros: custo, CMV e lucro bruto, sem a conta de verdade', (() => { const f = fichaCompleta({ item: CARDAPIO[0], ficha: FICHAS[0], estoque: ESTOQUE, params: null }); return perto(f.custo, 18.38) && f.conta == null && f.metaCmv == null && perto(f.lucroBruto, 71.52); })());

console.log('\n### o modo de preparo não se perde quando outra tela salva as fichas');
const atuais = [{ cardapioId: 'fav', itens: [], preparo: 'Receita guardada' }, { cardapioId: 'bg', itens: [] }];
const m1 = mesclarFichas([{ cardapioId: 'fav', itens: [{ estoqueId: 'carne', qtd: 300, unidade: 'g' }] }], atuais);
cobra('ficha que chega sem o campo mantém o preparo guardado', m1[0].preparo === 'Receita guardada' && m1[0].itens[0].qtd === '300');
const m2 = mesclarFichas([{ cardapioId: 'fav', itens: [], preparo: '' }], atuais);
cobra('preparo vazio de propósito apaga', !('preparo' in m2[0]));
const m3 = mesclarFichas([{ cardapioId: 'bg', itens: [], preparo: '  1. Fritar  \r\n\r\n\r\n\r\n2. Servir ' }], atuais);
cobra('o texto é limpo (linhas em branco a mais, espaços)', m3[0].preparo === '1. Fritar\n\n2. Servir', JSON.stringify(m3[0].preparo));
cobra('e tem limite de tamanho', limparPreparo('x'.repeat(5000)).length === 3000);
cobra('ficha sem cardapioId é descartada', mesclarFichas([{ itens: [] }, null], atuais).length === 0);

console.log('\n### a planilha (pura)');
const pac = montarPlanilhaFichas({ dados: { cardapio: CARDAPIO, fichas: FICHAS, estoque: ESTOQUE, compras: [] }, params: PARAMS_PADRAO, hoje: HOJE, nomeNegocio: 'Pico do Mané' });
cobra('três abas: Fichas, Ingredientes, Modo de preparo', pac.abas.map((a) => a.nome).join('|') === 'Fichas|Ingredientes|Modo de preparo');
const lfav = pac.abas[0].linhas.find((l) => l[0] === 'A Favorita');
cobra('a Favorita no resumo: custo, preço e CMV em fórmula', lfav && perto(lfav[2], 18.38) && perto(lfav[3], 89.9) && lfav[4] && /C\{r\}\/D\{r\}/.test(lfav[4].f) && perto(lfav[4].v, 18.38 / 89.9, 0.0001), JSON.stringify(lfav));
const lbs = pac.abas[0].linhas.find((l) => l[0] === 'Batata Salgada');
cobra('prato incompleto: custo em branco e diz o que falta', lbs && lbs[2] === '' && /Incompleta — falta Sal/.test(lbs[12]), JSON.stringify(lbs));
cobra('ingredientes: uma linha por ingrediente + a média do sabor', pac.abas[1].linhas.filter((l) => l[0] === 'A Favorita').length === 3 && pac.abas[1].linhas.some((l) => l[0] === 'Caipirinha' && /^Sabor/.test(l[1])));

// ------------------------------------------------------------------ servidor
console.log('\n### o servidor guarda o modo de preparo');
const p0 = await painel();
await gravarPainel({ ...p0, estoque: ESTOQUE, cardapio: CARDAPIO, fichas: FICHAS, compras: [] });
const entrar = async (papel, senha) => {
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel, senha, lembrar: true }) });
  return (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]).join('; ');
};
const dona = await entrar('dona', 'Teste@123');
const post = (corpo, c = dona) => fetch(`${BASE}/api/estoque`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c }, body: JSON.stringify(corpo) }).then((r) => r.json());
// Tela antiga (ou ajudante da fritadeira) manda as fichas SEM o preparo.
const semPreparo = FICHAS.map(({ preparo, ...f }) => f);
semPreparo[0] = { ...semPreparo[0], itens: [...semPreparo[0].itens, { estoqueId: 'sal', qtd: '2', unidade: 'g' }] };
let j = await post({ acao: 'fichas', fichas: semPreparo });
let fFav = ((await painel()).fichas || []).find((f) => f.cardapioId === 'fav');
cobra('salvar fichas sem o campo não apaga o modo de preparo', j.ok && fFav && fFav.preparo === 'Fritar a carne e a batata. Servir com a maionese.' && fFav.itens.length === 4, JSON.stringify(fFav));
j = await post({ acao: 'importarModelo', ingredientes: [], fichas: [{ prato: 'A Favorita', itens: [{ ingrediente: 'Carne em tiras', qtd: 300, unidade: 'g' }] }] });
fFav = ((await painel()).fichas || []).find((f) => f.cardapioId === 'fav');
cobra('importar o modelo troca os ingredientes mas guarda o preparo', j.ok && fFav && fFav.itens.length === 1 && fFav.preparo === 'Fritar a carne e a batata. Servir com a maionese.', JSON.stringify(fFav));
await gravarPainel({ ...(await painel()), fichas: FICHAS });

console.log('\n### a planilha pelo servidor');
const baixar = async (c) => { const r = await fetch(`${BASE}/api/fichas-planilha`, { headers: { cookie: c } }); return { r, buf: Buffer.from(await r.arrayBuffer()) }; };
const { r: res, buf } = await baixar(dona);
cobra('a dona baixa um .xlsx de verdade', res.status === 200 && buf.slice(0, 2).toString() === 'PK' && /fichas-tecnicas-\d{4}-\d{2}-\d{2}\.xlsx/.test(res.headers.get('content-disposition') || ''), `${res.status} ${res.headers.get('content-disposition')}`);
const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
cobra('com as três abas', wb.worksheets.map((w) => w.name).join('|') === 'Fichas|Ingredientes|Modo de preparo', wb.worksheets.map((w) => w.name).join('|'));
const val = (c) => (c && typeof c === 'object' && 'result' in c ? c.result : c);
let achouFav = null; let achouFormula = null;
wb.getWorksheet('Fichas').eachRow((row) => { if (val(row.getCell(1).value) === 'A Favorita') { achouFav = val(row.getCell(3).value); achouFormula = row.getCell(5).value; } });
cobra('A Favorita com custo R$ 18,38 e o CMV como fórmula', perto(achouFav, 18.38) && achouFormula && /C\d+\/D\d+/.test(achouFormula.formula || ''), `${achouFav} ${JSON.stringify(achouFormula)}`);
let prep = '';
wb.getWorksheet('Modo de preparo').eachRow((row) => { if (val(row.getCell(1).value) === 'A Favorita') prep = val(row.getCell(3).value); });
cobra('e o modo de preparo na aba dele', /Fritar a carne/.test(prep), prep);
const garcom = await entrar('garcom', '1234');
const bG = await baixar(garcom);
cobra('o garçom não baixa (custo e margem são da dona)', bG.r.status === 401, String(bG.r.status));
const bX = await baixar('');
cobra('sem login também não', bX.r.status === 401, String(bX.r.status));

// ------------------------------------------------------------------ tela
console.log('\n### a tela de Fichas técnicas');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
await pg.locator('select[data-quem]').selectOption('dona');
await pg.locator('input[type="password"]').fill('Teste@123');
await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(3800);
const irPara = async (rot) => {
  const achou = await pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
  await pg.waitForTimeout(1600);
  cobra(`achou o caminho "${rot}"`, achou);
};
const abrirTelaFichas = async () => {
  await irPara('Abastecimento'); await irPara('Estoque'); await irPara('Fichas técnicas');
  for (const cat of ['porções', 'drinks / doses']) {
    await pg.evaluate((c) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').toLowerCase().startsWith('▸') && (e.innerText || '').toLowerCase().includes(c)); if (x) x.click(); }, cat);
    await pg.waitForTimeout(400);
  }
};
await abrirTelaFichas();
const resumo = async (id) => pg.evaluate((i) => (document.querySelector(`[data-resumo-custo="${i}"]`) || {}).innerText || '', id);
let r = await resumo('fav');
cobra('o cartão do prato já mostra custo, preço e CMV', /Custo R\$\s?18,38/.test(r) && /Preço R\$\s?89,90/.test(r) && /CMV 20%/.test(r), r);
r = await resumo('bs');
cobra('prato com ingrediente sem custo diz "Custo incompleto"', /Custo incompleto/.test(r), r);
r = await resumo('mb');
cobra('prato com custo absurdo avisa já no cartão', /custo estranho/.test(r), r);

await pg.click('[data-ver-ficha-completa="fav"]'); await pg.waitForTimeout(700);
const painelFav = await pg.evaluate(() => {
  const el = document.querySelector('[data-ficha-completa="fav"]');
  if (!el) return null;
  return {
    txt: el.innerText,
    linhas: [...el.querySelectorAll('[data-linha-ficha]')].map((x) => x.getAttribute('data-linha-ficha')),
    custo: el.querySelector('[data-custo-prato]')?.getAttribute('data-custo-prato'),
    cmv: el.querySelector('[data-cmv-prato]')?.getAttribute('data-cmv-prato'),
    sobra: el.querySelector('[data-sobra]')?.getAttribute('data-sobra'),
  };
});
cobra('abre a ficha completa da Favorita', !!painelFav);
cobra('tabela com os 3 ingredientes, o mais caro primeiro', painelFav && painelFav.linhas.join('|') === 'Carne em tiras|Batata frita|Maionese', painelFav && painelFav.linhas.join('|'));
cobra('custo unitário em R$/kg e custo da linha', painelFav && /R\$\s?48,00\/kg/.test(painelFav.txt) && /R\$\s?14,40/.test(painelFav.txt) && /R\$\s?49,50\/kg/.test(painelFav.txt), painelFav && painelFav.txt.slice(0, 400));
cobra('custo do prato 18,38 e CMV dentro da meta', painelFav && painelFav.custo === '18.38' && painelFav.cmv === 'ok', painelFav && `${painelFav.custo} ${painelFav.cmv}`);
cobra('a conta de verdade (parâmetros da Precificação) aparece: Ideal', painelFav && painelFav.sobra === 'Ideal' && /Taxa do cartão/.test(painelFav.txt) && /custos fixos/.test(painelFav.txt), painelFav && painelFav.sobra);
cobra('o modo de preparo guardado aparece no campo', await pg.evaluate(() => document.querySelector('[data-ficha-completa="fav"] textarea[data-preparo]')?.value) === 'Fritar a carne e a batata. Servir com a maionese.');

await pg.click('[data-ver-ficha-completa="bg"]'); await pg.waitForTimeout(700);
const painelBg = await pg.evaluate(() => { const el = document.querySelector('[data-ficha-completa="bg"]'); return el && { cmv: el.querySelector('[data-cmv-prato]')?.getAttribute('data-cmv-prato'), meta: el.querySelector('[data-preco-meta]')?.getAttribute('data-preco-meta'), sug: !!el.querySelector('[data-preco-sugerido]'), txt: el.innerText }; });
cobra('abrir outra ficha fecha a anterior', !(await pg.$('[data-ficha-completa="fav"]')));
cobra('Batata Grande: CMV alto, preço pra fechar a meta R$ 30,63 e preço sugerido', painelBg && painelBg.cmv === 'alto' && painelBg.meta === '30.63' && painelBg.sug, painelBg && `${painelBg.cmv} ${painelBg.meta} ${painelBg.sug}`);

await pg.click('[data-ver-ficha-completa="mb"]'); await pg.waitForTimeout(700);
const alertaMb = await pg.evaluate(() => [...document.querySelectorAll('[data-ficha-completa="mb"] [data-alerta]')].map((x) => `${x.getAttribute('data-alerta')}: ${x.innerText}`));
cobra('maionese errada: aviso vermelho dizendo pra conferir o estoque', alertaMb.some((a) => /^absurdo: .*Maionese da casa.*mais que o preço do prato/.test(a)), JSON.stringify(alertaMb));

console.log('\n### escrever o modo de preparo');
await pg.click('[data-ver-ficha-completa="bg"]'); await pg.waitForTimeout(700);
await pg.fill('[data-ficha-completa="bg"] textarea[data-preparo]', '1. Fritar a batata a 180 °C por 6 min.\n2. Por a carne por cima.');
await pg.click('[data-ficha-completa="bg"] [data-salvar-preparo]'); await pg.waitForTimeout(1800);
let fBg = ((await painel()).fichas || []).find((f) => f.cardapioId === 'bg');
cobra('salvou no banco, com os ingredientes intactos', fBg && fBg.preparo === '1. Fritar a batata a 180 °C por 6 min.\n2. Por a carne por cima.' && fBg.itens.length === 2, JSON.stringify(fBg));
cobra('mostra "Salvo"', /✓ Salvo/.test(await pg.evaluate(() => document.querySelector('[data-ficha-completa="bg"]')?.innerText || '')));
const outras = ((await painel()).fichas || []).filter((f) => f.cardapioId !== 'bg');
cobra('as outras fichas não mudaram (e a Favorita segue com o preparo dela)', outras.length === FICHAS.length - 1 && outras.find((f) => f.cardapioId === 'fav')?.preparo === FICHAS[0].preparo);

// Mexer nos ingredientes pela tela não pode apagar o preparo.
await pg.evaluate(() => { const card = document.querySelector('[data-resumo-custo="bg"]')?.closest('div[style]')?.parentElement?.parentElement; const x = card && [...card.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Editar'); if (x) x.click(); });
await pg.waitForTimeout(700);
const removeu = await pg.evaluate(() => { const x = [...document.querySelectorAll('button[title="Remover"]')][1]; if (x) { x.click(); return true; } return false; });
await pg.waitForTimeout(1800);
fBg = ((await painel()).fichas || []).find((f) => f.cardapioId === 'bg');
cobra('tirar um ingrediente pela tela mantém o modo de preparo', removeu && fBg && fBg.itens.length === 1 && /Fritar a batata/.test(fBg.preparo || ''), JSON.stringify(fBg));

console.log('\n### baixar todas em Excel');
const [down] = await Promise.all([pg.waitForEvent('download', { timeout: 15000 }).catch(() => null), pg.click('[data-baixar-fichas]')]);
cobra('o botão baixa fichas-tecnicas-AAAA-MM-DD.xlsx', down && /^fichas-tecnicas-\d{4}-\d{2}-\d{2}\.xlsx$/.test(down.suggestedFilename()), down && down.suggestedFilename());

console.log('\n### no celular');
const cel = await b.newContext({ viewport: { width: 375, height: 760 }, serviceWorkers: 'block', isMobile: true, hasTouch: true });
const pc = await cel.newPage();
pc.on('pageerror', (e) => { console.log('[pageerror cel]', e.message.slice(0, 160)); ruim++; });
await pc.goto(BASE, { waitUntil: 'domcontentloaded' }); await pc.waitForTimeout(1800);
await pc.locator('select[data-quem]').selectOption('dona');
await pc.locator('input[type="password"]').fill('Teste@123');
await pc.locator('button:has-text("Entrar")').click(); await pc.waitForTimeout(3800);
for (const rot of ['Abastecimento', 'Estoque', 'Fichas técnicas']) {
  await pc.evaluate((x) => { const e = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === x); if (e) e.click(); }, rot);
  await pc.waitForTimeout(1500);
}
await pc.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').toLowerCase().startsWith('▸') && (e.innerText || '').toLowerCase().includes('porções')); if (x) x.click(); });
await pc.waitForTimeout(500);
await pc.evaluate(() => document.querySelector('[data-ver-ficha-completa="fav"]')?.click());
await pc.waitForTimeout(800);
const larg = await pc.evaluate(() => ({ doc: document.documentElement.scrollWidth, tela: window.innerWidth, abriu: !!document.querySelector('[data-ficha-completa="fav"]') }));
cobra('a ficha completa abre no celular sem empurrar a página pro lado', larg.abriu && larg.doc <= larg.tela + 1, JSON.stringify(larg));
await pc.screenshot({ path: process.env.LAB_SHOT || '/tmp/ficha-completa-cel.png', fullPage: false });

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} FALHA(S)`);
process.exit(ruim ? 1 : 0);
