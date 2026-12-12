// "EU QUERO QUE NOSSO SISTEMA FUNCIONE IGUAL ESSA PLANILHA, MUITO MAIS AUTOMATIZADO
//  E FÁCIL DE ACESSAR." (Precificação Pico do Mané, com o Matheus do Sebrae)
//
// A CONTA é conferida contra a planilha em lab/precificacao-planilha.mjs. Aqui se
// guarda a TELA e o que ela mexe:
//   - o Painel (os seis números, "onde mexer primeiro" e o resultado por categoria);
//   - os Itens (filtro por situação, categoria e busca) e o botão "Aplicar" no preço
//     sugerido, que muda o preço de verdade no cardápio sem estragar o resto;
//   - os Parâmetros (editar e salvar, com o rateio de fixos recalculando);
//   - os Insumos sem custo: preencher o custo destrava o prato;
//   - só a dona vê e muda.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const gravarLinha = (chave, v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

// O "hoje" do bar: de madrugada (antes das 6h) ainda é o dia de ontem.
const horaBR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HOJE = horaBR < 6 ? maisDias(calBR, -1) : calBR;
const ONTEM = maisDias(HOJE, -1);
const MES = HOJE.slice(0, 7);


const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('dialog', (d) => d.accept());
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1800);
  return pg;
};
const entrar = async (pg, botao, senha) => {
  await pg.locator('select[data-quem]').selectOption({ label: `${botao}` });
  await pg.locator('input[type="password"]').first().fill(senha);
  await pg.locator('button:has-text("Entrar")').first().click();
  await pg.waitForTimeout(4000);
};
const tentar = (pg, papel, senha) => pg.evaluate(async (x) => (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: x.papel, senha: x.senha, lembrar: true }) })).status, { papel, senha });
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; let t = '';
  try { t = await r.text(); j = JSON.parse(t); } catch { /* sem json */ }
  return { status: r.status, j, t };
}, { url, corpo });
const texto = async (pg) => limpa(await pg.locator('body').innerText());

// Parâmetros simples (sem custos fixos), pra conta caber na mão:
//   impostos 6% + cartão 3,5% = 9,5% de taxas; metas por categoria abaixo.
const PARAMS = { faturamento: 20000, fixas: 0, proLabore: 0, cartao: 0.035, impostos: 0.06, janelaDias: 90, categorias: [
  { nome: 'Porções', cmv: 0.3, ideal: 0.25, minima: 0.10, porque: '' },
  { nome: 'Chopp / Cerveja', cmv: 0.4, ideal: 0.12, minima: 0.06, porque: '' },
  { nome: 'Não alcoólicos', cmv: 0.45, ideal: 0.10, minima: 0.05, porque: '' },
  { nome: 'Outros', cmv: 0.4, ideal: 0.10, minima: 0.05, porque: '' },
] };
const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } },
  cardapio: [
    { id: 'c1', nome: 'Porção de batata', categoria: 'Porções', preco: '10,00', ativo: true },
    { id: 'c2', nome: 'Calabresa', categoria: 'Porções', preco: '30,00', ativo: true },
    { id: 'c3', nome: 'Heineken', categoria: 'Chopp / Cerveja', preco: '14,00', ativo: true },
    { id: 'c4', nome: 'Suco', categoria: 'Não alcoólicos', preco: '6,00', ativo: true },
    { id: 'c5', nome: 'Prato antigo', categoria: 'Outros', preco: '25,00', ativo: false, obs: 'tirado do cardápio' },
  ],
  estoque: [
    { id: 'bat', nome: 'Batata congelada', custo: '20', unidade: 'kg', saldo: '30', categoria: 'Cozinha' },
    { id: 'cal', nome: 'Calabresa 300', custo: '', unidade: 'saco', saldo: '3', categoria: 'Cozinha' },
    { id: 'hei', nome: 'Heineken long neck', custo: '7,50', unidade: 'un', saldo: '50', categoria: 'Bebidas' },
    { id: 'pol', nome: 'Polpa de fruta', custo: '11', unidade: 'kg', saldo: '10', categoria: 'Bebidas' },
  ],
  fichas: [
    { cardapioId: 'c1', itens: [{ estoqueId: 'bat', qtd: '0,4', unidade: 'kg' }] },
    { cardapioId: 'c2', itens: [{ estoqueId: 'cal', qtd: '1', unidade: 'saco' }] },
    { cardapioId: 'c3', itens: [{ estoqueId: 'hei', qtd: '1', unidade: 'un' }] },
    { cardapioId: 'c4', itens: [{ estoqueId: 'pol', qtd: '0,5', unidade: 'kg' }] },
  ],
  compras: [], receitas: [], despesas: [], diario: [], clientes: [], tarefasGerente: [],
});
await gravarLinha('precificacao', PARAMS);
await fetch(`${BANCO}?chave=like.${MARCA}venda:*`, { method: 'DELETE' });
const it = (cardapioId, nome, qtd) => ({ cardapioId, nome, qtd, preco: 0 });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  { chave: `${MARCA}venda:v1`, valor: { id: 'v1', data: HOJE, total: 0, itens: [it('c1', 'Porção de batata', 8), it('c2', 'Calabresa', 4), it('c3', 'Heineken', 100), it('c4', 'Suco', 20)] } },
  // fora da janela de 90 dias: não conta
  { chave: `${MARCA}venda:v0`, valor: { id: 'v0', data: maisDias(HOJE, -200), total: 0, itens: [it('c1', 'Porção de batata', 1000)] } },
]) });

const dinheiro = (txt) => { const m = String(txt || '').match(/(-?\d[\d.]*,\d\d)/); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : NaN; };
const painelDb = async () => (await linha('painel')) || {};

const dona = await novo();
await dona.setViewportSize({ width: 1100, height: 1100 });
await entrar(dona, 'Karen', 'Teste@123');
const abrirTela = async () => {
  await dona.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => String(e.innerText || '').trim() === 'Precificação'); if (x) x.click(); });
  await dona.waitForTimeout(2500);
};
const aba = async (v) => { await dona.locator(`[data-aba="${v}"]`).click(); await dona.waitForTimeout(500); };
const txt = async (sel) => limpa(await dona.locator(sel).innerText());
await abrirTela();

console.log('\n### A TELA NO MENU');
cobra('"Precificação" está no menu (grupo Gestão) e abre a tela', (await dona.locator('[data-precificacao]').count()) === 1);
const abas = (await dona.locator('[data-aba]').allInnerTexts()).map(limpa);
cobra('quatro abas, como a planilha: Painel, Itens, Parâmetros, Insumos sem custo', abas.length === 4 && /^Painel$/.test(abas[0]) && /^Itens \(4\)$/.test(abas[1]) && /^Parâmetros$/.test(abas[2]) && /^Insumos sem custo \(1\)$/.test(abas[3]), JSON.stringify(abas));

console.log('\n### O PAINEL (a conta feita à mão)');
//  receita 80 + 120 + 1400 + 120 = 1.720 · lucro 8,40 + 517,00 − 1,40 = 524,00
//  margem = 524 ÷ 1.600 (só itens com custo) = 32,8% · CMV = 924 ÷ 1.600 = 57,8%
const kp = await txt('[data-painel-preco]');
cobra('receita no período: R$ 1.720,00 (a venda de 200 dias atrás não entra)', /R\$\s?1\.720,00/.test(kp), kp.slice(0, 120));
cobra('lucro estimado: R$ 524,00', /Lucro estimado\s+R\$\s?524,00/i.test(kp));
cobra('margem média 32,8% e CMV médio 57,8% (só os itens que têm custo)', /32,8%/.test(kp) && /57,8%/.test(kp));
cobra('1 item abaixo da mínima e 1 sem custo', /Abaixo da mínima\s+1/i.test(kp) && /Sem custo\s+1/i.test(kp));
const sim = await txt('[data-simulacao]');
cobra('"Onde mexer primeiro": 2 itens abaixo da meta; lucro de R$ 524,00 vai a R$ 561,29 (+R$ 37,29); margem a 34,2%', /2 itens estão/.test(sim) && /R\$\s?524,00/.test(sim) && /R\$\s?561,29/.test(sim) && /\+R\$\s?37,29/.test(sim) && /34,2%/.test(sim), sim.slice(0, 200));
const catP = await txt('[data-cat-linha="Porções"]');
cobra('Porções: 2 itens, R$ 200,00 de receita (12%), margem 10,5% (só o item com custo)', /^Porções\s+2 itens · R\$\s?200,00 \(12%\)\s+10,5%/.test(catP), catP);
cobra('Chopp / Cerveja: margem 36,9% e lucro R$ 517,00', /36,9%/.test(await txt('[data-cat-linha="Chopp / Cerveja"]')) && /R\$\s?517,00/.test(await txt('[data-cat-linha="Chopp / Cerveja"]')));
cobra('Não alcoólicos: margem −1,2% e lucro −R$ 1,40', /-1,2%|−1,2%/.test(await txt('[data-cat-linha="Não alcoólicos"]')));
const piores = await txt('[data-piores]');
cobra('as piores margens: o Suco primeiro (−1,2%), com o preço sugerido R$ 6,90', /1\.\s*Suco/.test(piores) && /6,90/.test(piores), piores.slice(0, 120));
cobra('os que mais dão lucro: a Heineken primeiro (R$ 517,00), e quem deu prejuízo (o Suco) não entra na lista', /1\.\s*Heineken/.test(await txt('[data-top-lucro]')) && !/Suco/.test(await txt('[data-top-lucro]')));

console.log('\n### OS ITENS');
await aba('itens');
let lista = (await dona.locator('[data-item-preco]').count());
cobra('4 itens, o pior primeiro (Suco "Abaixo", depois Porção "Atenção")', lista === 4 && (await dona.locator('[data-item-preco]').first().innerText()).includes('Suco'), String(lista));
const suco = await txt('[data-item-preco="c4"]');
cobra('o Suco mostra custo R$ 5,50, margem −1,2% (meta 10%) e sugerido R$ 6,90 (+15%)', /R\$\s?5,50/.test(suco) && /(-|−)1,2%/.test(suco) && /meta 10%/.test(suco) && /sugerido R\$\s?6,90 \(\+15%\)/.test(suco), suco.slice(0, 200));
const calab = await txt('[data-item-preco="c2"]');
cobra('a Calabresa diz "Incompleta — falta Calabresa 300" e leva pros insumos', /Incompleta — falta Calabresa 300/.test(calab) && (await dona.locator('[data-item-preco="c2"] button:has-text("Ver o que falta")').count()) === 1);
cobra('a Heineken está "Ideal" e diz que está no preço certo, sem botão de aplicar', /no preço certo/.test(await txt('[data-item-preco="c3"]')) && (await dona.locator('[data-item-preco="c3"] button:has-text("Aplicar")').count()) === 0);
await dona.locator('[data-filtro-sit="Abaixo"]').click();
await dona.waitForTimeout(300);
cobra('filtro "Abaixo": só o Suco', (await dona.locator('[data-item-preco]').count()) === 1);
await dona.locator('[data-filtro-sit="todos"]').click();
await dona.locator('[data-filtro-cat]').selectOption('Porções');
await dona.waitForTimeout(300);
cobra('filtro por categoria "Porções": 2 itens', (await dona.locator('[data-item-preco]').count()) === 2);
await dona.locator('[data-filtro-cat]').selectOption('');
await dona.locator('[data-busca-preco]').fill('heine');
await dona.waitForTimeout(300);
cobra('busca "heine": a Heineken', (await dona.locator('[data-item-preco]').count()) === 1 && (await txt('[data-item-preco]')).includes('Heineken'));
await dona.locator('[data-busca-preco]').fill('');

console.log('\n### OS PARÂMETROS');
await aba('parametros');
cobra('mostra os números da casa: impostos 6, cartão 3,5, janela', (await dona.locator('[data-param="impostos"]').inputValue()) === '6' && (await dona.locator('[data-param="cartao"]').inputValue()) === '3,5');
await dona.locator('[data-param="fixas"]').fill('4000');
await dona.locator('[data-param="proLabore"]').fill('3000');
await dona.waitForTimeout(200);
cobra('o rateio de fixos + pró-labore recalcula na hora: (4.000 + 3.000) ÷ 20.000 = 35,0%', /35,0%/.test(await txt('[data-rateio]')), await txt('[data-rateio]'));
await dona.locator('[data-param="fixas"]').fill('0');
await dona.locator('[data-param="proLabore"]').fill('0');
await dona.locator('[data-param="impostos"]').fill('10');
await dona.locator('button:has-text("Salvar parâmetros")').click();
await dona.waitForTimeout(1500);
let pr = await linha('precificacao');
cobra('salvou no banco (impostos 10%), e as metas das categorias continuam', pr?.impostos === 0.1 && pr?.cartao === 0.035 && (pr?.categorias || []).length === 4 && pr.categorias[0].nome === 'Porções', JSON.stringify(pr).slice(0, 140));
await aba('itens');
// Porção: custo 8, taxas 13,5%, ideal 25%: 8 ÷ (1 − 0,385) = 13,008 → R$ 13,90
cobra('os itens se recalculam com os parâmetros novos (Porção: sugerido R$ 13,90)', /sugerido R\$\s?13,90/.test(await txt('[data-item-preco="c1"]')), (await txt('[data-item-preco="c1"]')).slice(0, 200));
await aba('parametros');
await dona.locator('[data-param="impostos"]').fill('6');
await dona.locator('button:has-text("Salvar parâmetros")').click();
await dona.waitForTimeout(1500);
pr = await linha('precificacao');
cobra('volta pra 6% (e o sugerido da Porção volta pra R$ 12,90)', pr?.impostos === 0.06, String(pr?.impostos));
await aba('itens');
cobra('R$ 12,90 de novo', /sugerido R\$\s?12,90/.test(await txt('[data-item-preco="c1"]')));

console.log('\n### APLICAR O PREÇO SUGERIDO');
const antes = await painelDb();
await dona.locator('[data-item-preco="c1"] button:has-text("Aplicar")').click();
await dona.waitForTimeout(2500);
const depois = await painelDb();
const c1 = (depois.cardapio || []).find((c) => c.id === 'c1');
cobra('o preço da Porção no cardápio virou 12,90 (guardado como o cardápio guarda)', c1?.preco === '12,90', String(c1?.preco));
cobra('só o preço mudou: nome, categoria, outros itens, estoque e fichas continuam iguais', c1?.nome === 'Porção de batata' && c1?.categoria === 'Porções' && JSON.stringify((depois.cardapio || []).filter((c) => c.id !== 'c1')) === JSON.stringify((antes.cardapio || []).filter((c) => c.id !== 'c1')) && JSON.stringify(depois.estoque) === JSON.stringify(antes.estoque) && JSON.stringify(depois.fichas) === JSON.stringify(antes.fichas));
const c1t = await txt('[data-item-preco="c1"]');
cobra('na tela a Porção já é "Ideal" (margem 28,5%, preço R$ 12,90) e o botão some', /Ideal/i.test(c1t) && /28,5%/.test(c1t) && (await dona.locator('[data-item-preco="c1"] button:has-text("Aplicar")').count()) === 0, c1t.slice(0, 160));
await aba('painel');
cobra('o painel recalculou: agora só o Suco está abaixo, e "Onde mexer primeiro" fala de 1 item', /Abaixo da mínima\s+1/i.test(await txt('[data-painel-preco]')) && /1 item está/i.test(await txt('[data-simulacao]')));
await dona.locator('[data-simulacao] button:has-text("Aplicar nos")').click();
await dona.waitForTimeout(2500);
const fim = await painelDb();
cobra('"Aplicar nos 1" pede confirmação e põe o Suco em R$ 6,90', (fim.cardapio || []).find((c) => c.id === 'c4')?.preco === '6,90', String((fim.cardapio || []).find((c) => c.id === 'c4')?.preco));
cobra('o painel fica sem item abaixo e sem o cartão "Onde mexer primeiro"', /Abaixo da mínima\s+0/i.test(await txt('[data-painel-preco]')) && (await dona.locator('[data-simulacao]').count()) === 0);

console.log('\n### INSUMOS SEM CUSTO');
await aba('insumos');
const ins = await txt('[data-insumo="cal"]');
cobra('a Calabresa 300 aparece, dizendo que trava o prato Calabresa', /Calabresa 300/.test(ins) && /Trava 1 prato: Calabresa/.test(ins), ins.slice(0, 140));
await dona.locator('[data-custo-insumo="cal"]').fill('6');
await dona.locator('[data-insumo="cal"] button:has-text("Guardar custo")').click();
await dona.waitForTimeout(2000);
const est = (await painelDb()).estoque || [];
cobra('guardou o custo no estoque (R$ 6 por saco) sem mexer nos outros itens', Number(String(est.find((e) => e.id === 'cal')?.custo).replace(',', '.')) === 6 && est.length === 4 && est.find((e) => e.id === 'bat')?.custo === '20');
cobra('a lista de insumos esvazia (o prato destravou)', (await dona.locator('[data-insumo]').count()) === 0 && /Todos os insumos/.test(await txt('[data-insumos-sem-custo]')));
await aba('itens');
const cal2 = await txt('[data-item-preco="c2"]');
cobra('a Calabresa ganhou custo (R$ 6,00) e margem de 70,5%: "Ideal"', /R\$\s?6,00/.test(cal2) && /70,5%/.test(cal2) && /Ideal/i.test(cal2), cal2.slice(0, 160));
cobra('o botão da aba mostra Insumos sem custo (0)', /Insumos sem custo \(0\)/.test(limpa(await dona.locator('[data-aba="insumos"]').innerText())));

console.log('\n### SÓ A DONA');
const rua = await novo();
const anon = await pedir(rua, '/api/precificacao');
cobra('sem entrar, os parâmetros não abrem (401)', anon.status === 401, String(anon.status));
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: 'Sarah@2026' });
const sarah = await novo();
await entrar(sarah, 'Gerente', 'Sarah@2026');
await sarah.waitForTimeout(1200);
cobra('a gerente também não lê (401)', (await pedir(sarah, '/api/precificacao')).status === 401);
const sp = await pedir(sarah, '/api/precificacao', { acao: 'salvar', params: { impostos: 0.2 } });
cobra('nem muda (401), e o parâmetro da casa continua em 6%', sp.status === 401 && (await linha('precificacao'))?.impostos === 0.06, String(sp.status));
const sujo = await pedir(dona, '/api/precificacao', { acao: 'salvar', params: { faturamento: -1, cartao: 9, impostos: 'abc', categorias: [{ nome: 'X', cmv: 5, ideal: 0.2, minima: 0.9 }] } });
cobra('a dona manda lixo: o servidor limpa (cartão no máximo 30%, mínima nunca acima da ideal)', sujo.status === 200 && sujo.j.params.cartao === 0.3 && sujo.j.params.faturamento === 1 && sujo.j.params.categorias[0].minima <= sujo.j.params.categorias[0].ideal && sujo.j.params.categorias[0].cmv === 0.99, JSON.stringify(sujo.j.params).slice(0, 160));
const pad = await pedir(dona, '/api/precificacao', { acao: 'padrao' });
cobra('"Voltar aos da planilha" apaga o salvo e devolve 20.000, 3.659, 4.000, 3,15% e 7%', pad.status === 200 && pad.j.params.faturamento === 20000 && pad.j.params.fixas === 3659 && pad.j.params.proLabore === 4000 && pad.j.params.cartao === 0.0315 && pad.j.params.impostos === 0.07 && (await linha('precificacao')) === undefined, JSON.stringify(pad.j.params).slice(0, 100));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
