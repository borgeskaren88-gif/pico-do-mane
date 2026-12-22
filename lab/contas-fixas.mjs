// "CRIAR CONTAS FIXAS, MAIS ATUALIZA O PRÓ-LABORE MEU E DO TIAGO PRA 3 MIL."
//
// Todo mês o sistema cria sozinho as contas que voltam (internet, aluguel,
// salário, pró-labore) em Contas a Pagar. O que este teste guarda:
//
//   1. NÃO DUPLICA. O despertador da manhã e a tela dela criam a mesma conta; se
//      cada um criasse a sua, o aluguel apareceria duas vezes.
//   2. NÃO VIRA DESPESA SOZINHA. Dinheiro só sai quando ela marca como paga.
//   3. O QUE ELA EXCLUI NÃO VOLTA no mesmo mês.
//   4. NÃO CONTA DUAS VEZES o que ela já lançou na mão.
//   5. SALÁRIO NÃO É COMPRA: não aparece em Compras nem em Fornecedores, e mexer
//      em Compras não apaga as contas fixas.
//   6. A PREVISÃO não soma a conta fixa E a média dela.
import { chromium } from 'playwright';

await import('./sem-extensao.mjs');
const F = await import('../lib/contasFixas.js');
const { previsao30 } = await import('../lib/previsao.js');
const { todayISO, ymOf, addDays } = await import('../lib/util.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
const FOTOS = process.env.LAB_FOTOS || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${String(e).slice(0, 400)}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const por = (chave, valor) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor }]) });
const limpa = (s) => String(s || '').replace(/\u00a0/g, ' ');

const PL = 'Pró-labore (sócios)';
console.log('\n### A REGRA: NASCE NO MÊS CERTO, UMA VEZ SÓ');
const socios = { lista: [
  { id: 'ka', nome: 'Pró-labore Karen', categoria: PL, valor: 3000, dia: 14, desde: '2027-01' },
  { id: 'ti', nome: 'Pró-labore Tiago', categoria: PL, valor: 3000, dia: 10, desde: '2027-01' },
] };
cobra('em dezembro não cria nada (o de dezembro já foi pago)', F.contasQueFaltam(socios, [], '2026-12-22').length === 0);
const jan = F.contasQueFaltam(socios, [], '2027-01-01');
cobra('no dia 1º de janeiro cria os dois, em aberto', jan.length === 2 && jan.every((c) => c.pago === 'Não' && c.valorUnit === '3000,00'), JSON.stringify(jan.map((c) => [c.fornecedor, c.valorUnit])));
cobra('com o vencimento de cada um', jan.map((c) => c.vencimento).join() === '2027-01-14,2027-01-10', jan.map((c) => c.vencimento).join());
cobra('chamar de novo não cria outra vez', F.contasQueFaltam(socios, jan, '2027-01-20').length === 0);
cobra('nem depois de paga', F.contasQueFaltam(socios, jan.map((c) => ({ ...c, pago: 'Sim' })), '2027-01-20').length === 0);
cobra('em fevereiro nascem as de fevereiro', F.contasQueFaltam(socios, jan, '2027-02-01').map((c) => c.fixaMes).join() === '2027-02,2027-02');
cobra('dia 31 em fevereiro vence dia 28', F.vencimentoNoMes(31, '2027-02') === '2027-02-28');
const semTiago = F.anotarPuladas(socios, jan, jan.slice(0, 1));
cobra('a que ela excluiu fica anotada e não volta', F.contasQueFaltam(semTiago, jan.slice(0, 1), '2027-01-20').length === 0);
cobra('mas no mês seguinte volta', F.contasQueFaltam(semTiago, jan.slice(0, 1), '2027-02-01').length === 2);
cobra('sem exclusão, a configuração é a mesma (não regrava à toa)', F.anotarPuladas(socios, jan, jan) === socios);

console.log('\n### AS SUGESTÕES, COM OS NOMES ESCRITOS DE TODO JEITO');
const hist = [
  { id: 'a1', data: '2026-10-10', valor: '1000,00', categoria: 'Aluguel', descricao: 'Vó' },
  { id: 'a2', data: '2026-11-10', valor: '1.000,00', categoria: 'Aluguel', descricao: 'Casa Vó' },
  { id: 'a3', data: '2026-12-10', valor: '1000.00', categoria: 'Aluguel', descricao: '' },
  { id: 'i1', data: '2026-11-10', valor: '149,90', categoria: 'Internet/Wifi', descricao: 'Spotnet' },
  { id: 'i2', data: '2026-12-10', valor: '89,90', categoria: 'Internet/Wifi', descricao: 'spotnet ' },
  { id: 't1', data: '2026-11-11', valor: '199,00', categoria: 'Internet/Wifi', descricao: 'TV Claro' },
  { id: 't2', data: '2026-12-14', valor: '393,94', categoria: 'Assinaturas', descricao: 'Claro TV' },
  { id: 'c1', data: '2026-10-30', valor: '129,90', categoria: 'Assinaturas', descricao: 'Editor' },
  { id: 'c2', data: '2026-11-30', valor: '129,90', categoria: 'Assinaturas', descricao: 'Editor' },
  { id: 's1', data: '2026-11-10', valor: '1500,00', categoria: 'Salários', descricao: 'Fulana' },
  { id: 's2', data: '2026-12-02', valor: '200,00', categoria: 'Salários', descricao: 'Fulana' },
  { id: 's3', data: '2026-12-10', valor: '1500,00', categoria: 'Salários', descricao: 'Fulana' },
  { id: 'v1', data: '2026-07-20', valor: '70,00', categoria: 'Assinaturas', descricao: 'Antiga' },
  { id: 'v2', data: '2026-08-20', valor: '70,00', categoria: 'Assinaturas', descricao: 'Antiga' },
  { id: 'u1', data: '2026-12-01', valor: '300,00', categoria: 'Assinaturas', descricao: 'Uma vez so' },
  { id: 'm1', data: '2026-11-10', valor: '80,00', categoria: 'Fornecedores de insumo', descricao: 'Mercado' },
  { id: 'm2', data: '2026-12-10', valor: '80,00', categoria: 'Fornecedores de insumo', descricao: 'Mercado' },
];
const sug = F.sugerirContasFixas(hist, null, '2026-12-22');
const de = (n) => sug.find((x) => x.nome.toLowerCase().includes(n));
cobra('acha as cinco que se repetem, e só elas', sug.length === 5, sug.map((x) => x.nome).join(' | '));
cobra('o aluguel é um só, com nome, valor e dia', de('aluguel')?.valor === 1000 && de('aluguel').dia === 10 && de('aluguel').nome === 'Aluguel Casa Vó', JSON.stringify(de('aluguel')));
cobra('a internet vem com o valor de agora (89,90), não com o antigo', de('spotnet')?.valor === 89.9);
cobra('"TV Claro" e "Claro TV" são a mesma conta', sug.filter((x) => /claro/i.test(x.nome)).length === 1);
cobra('salário pega o do mês, não o vale de 200', de('fulana')?.valor === 1500 && de('fulana').nome === 'Salário Fulana', JSON.stringify(de('fulana')));
cobra('a que já saiu em dezembro começa em janeiro; a que não saiu, agora', de('spotnet').desde === '2027-01' && de('editor').desde === '2026-12');
cobra('a que ela disse que não é fixa não volta a ser sugerida', !F.sugerirContasFixas(hist, { ignoradas: [de('editor').chave] }, '2026-12-22').some((x) => /Editor/.test(x.nome)));
cobra('a que já está na lista também não', !F.sugerirContasFixas(hist, { lista: [{ id: 'x', nome: 'Aluguel', categoria: 'Aluguel', valor: 1000, dia: 10 }] }, '2026-12-22').some((x) => x.categoria === 'Aluguel'));

console.log('\n### "JÁ LANCEI ESSA NA MÃO"');
const cAl = F.linhaDaConta({ id: 'al', nome: 'Aluguel', categoria: 'Aluguel', valor: 1000, dia: 10 }, '2026-12');
const cKa = F.linhaDaConta({ id: 'ka', nome: 'Pró-labore Karen', categoria: PL, valor: 3000, dia: 14 }, '2026-12');
cobra('reconhece o aluguel sem descrição', F.despesaParecida(cAl, hist, [cAl])?.id === 'a3');
cobra('o pró-labore do Tiago não paga o da Karen', !F.despesaParecida(cKa, [{ id: 'z', data: '2026-12-10', valor: '3000', categoria: PL, descricao: 'Tiago' }], [cKa]));
cobra('o vale dela sim', F.despesaParecida(cKa, [{ id: 'z', data: '2026-12-10', valor: '1800', categoria: PL, descricao: 'Karen' }], [cKa])?.id === 'z');
cobra('despesa que já paga outra conta não serve', !F.despesaParecida(cAl, hist, [cAl, { id: 'q', despesaId: 'a3' }]));
cobra('a de outro mês não serve', !F.despesaParecida({ ...cAl, fixaMes: '2026-09' }, hist, []));
cobra('e a que ela disse "não é" não pergunta de novo', !F.despesaParecida({ ...cAl, naoSao: ['a3'] }, hist, []));
cobra('mercado de mesmo valor não vira conta de internet', !F.despesaParecida(F.linhaDaConta({ id: 'n', nome: 'Spotnet', categoria: 'Internet/Wifi', valor: 80, dia: 10 }, '2026-12'), hist.filter((d) => d.id === 'm2'), []));

console.log('\n### A PREVISÃO DE 30 DIAS NÃO CONTA DUAS VEZES');
const desp = ['2026-09', '2026-10', '2026-11'].flatMap((m) => [
  { id: `${m}a`, data: `${m}-10`, valor: '1000,00', categoria: 'Aluguel' },
  { id: `${m}s`, data: `${m}-10`, valor: '2000,00', categoria: 'Salários' },
]);
const semFixa = previsao30({ despesas: desp, compras: [] }, [], '2026-12-22');
const comFixa = previsao30({ despesas: desp, compras: [], contasFixas: { lista: [{ id: 'al', nome: 'Aluguel', categoria: 'Aluguel', valor: 1000, dia: 10, desde: '2027-01' }] } }, [], '2026-12-22');
cobra('sem contas fixas segue a média: 3.000', Math.abs(semFixa.sai - 3000) < 1, semFixa.sai);
cobra('com o aluguel cadastrado continua 3.000, e não 4.000', Math.abs(comFixa.sai - 3000) < 1, comFixa.sai);
cobra('e o aluguel de janeiro aparece no dia dele, antes de nascer', comFixa.linhas.find((l) => l.data === '2027-01-10')?.contas.some((c) => c.nome === 'Aluguel' && c.valor === 1000), JSON.stringify(comFixa.linhas.find((l) => l.data === '2027-01-10')));

console.log('\n### O PACOTE DO ANALISTA USA O PRÓ-LABORE DE AGORA');
const { montarPacote } = await import('../lib/pacoteAnalista.js');
const abaPL = (cf) => { const r = montarPacote({ dados: { receitas: [{ id: 'r', data: '2026-12-01', valor: '100,00', categoria: 'Vendas' }], despesas: [], compras: [], contasFixas: cf }, vendas: [], hoje: '2026-12-22' }); return (r.abas || r).find((a) => /simula/.test(a.nome)).parametros.map((x) => x.valor).join(); };
cobra('dois sócios de 3.000', abaPL(socios) === '2,3000', abaPL(socios));
cobra('sem contas fixas, segue 2 × 2.000', abaPL(null) === '2,2000', abaPL(null));

// ---------------------------------------------------------------------------
// NO SISTEMA DE VERDADE. A data é a de hoje (o servidor também usa); as contas
// vencem no último dia do mês, que nunca está vencido, seja qual for o dia.
// ---------------------------------------------------------------------------
const hoje = todayISO();
const ym = ymOf(hoje);
const m1 = ymOf(addDays(`${ym}-01`, -1));
const m2 = ymOf(addDays(`${m1}-01`, -1));
const p0 = await painel();
await por('painel', { ...p0,
  negocio: { nome: 'Bar', cidade: 'Floripa', dona: 'Karen', papeis: { dona: 'Karen' } },
  contasFixas: { lista: [
    { id: 'ka', nome: 'Pró-labore Karen', categoria: PL, valor: 3000, dia: 31, desde: ym },
    { id: 'net', nome: 'Internet Spotnet', categoria: 'Internet/Wifi', valor: 149.9, dia: 31, desde: ym },
    { id: 'lixo', nome: 'Lixo', categoria: 'Taxa de lixo', valor: 50, dia: 31, desde: ym },
  ] },
  compras: [{ id: 'cz', data: hoje, produto: 'Batata', fornecedor: 'Mercado Bom', categoria: 'Cozinha', quantidade: '1', valorUnit: '40,00', formaPagto: 'Prazo', vencimento: addDays(hoje, 40), pago: 'Não', estoqueEm: hoje }],
  despesas: [
    { id: 'h1', data: `${m2}-20`, valor: '1000,00', categoria: 'Aluguel', descricao: 'Casa Vó' },
    { id: 'h2', data: `${m1}-20`, valor: '1000,00', categoria: 'Aluguel', descricao: 'Casa Vó' },
    { id: 'h3', data: `${m2}-20`, valor: '9,90', categoria: 'Assinaturas', descricao: 'Fotos' },
    { id: 'h4', data: `${m1}-20`, valor: '9,90', categoria: 'Assinaturas', descricao: 'Fotos' },
    { id: 'lx', data: hoje, valor: '55,00', categoria: 'Taxa de lixo', descricao: '' },
  ],
  receitas: [], diario: [], clientes: [] });

const fixasDo = async () => ((await painel()).compras || []).filter((c) => c.fixaId);

console.log('\n### SÓ A DONA PODE MANDAR CRIAR');
const semLogin = await fetch(`${BASE}/api/contas-fixas`, { method: 'POST', redirect: 'manual' });
cobra('sem entrar, não passa', semLogin.status !== 200, semLogin.status);
const lg = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'garcom', senha: '1234' }) });
const ck = (lg.headers.get('set-cookie') || '').split(';')[0];
const rg = await fetch(`${BASE}/api/contas-fixas`, { method: 'POST', headers: { cookie: ck } });
const tg = await rg.text();
cobra('o atendimento não cria nem vê os salários', lg.status === 200 && rg.status === 401 && !/labore/i.test(tg), `${lg.status} ${rg.status} ${tg}`);
cobra('e nada nasceu', (await fixasDo()).length === 0);

console.log('\n### O DESPERTADOR DA MANHÃ CRIA, E SÓ UMA VEZ');
await fetch(`${BASE}/api/push/cron`);
let fx = await fixasDo();
cobra('criou as três', fx.length === 3, fx.map((c) => `${c.fornecedor} ${c.vencimento}`).join(' | '));
await fetch(`${BASE}/api/push/cron`);
cobra('batendo de novo continuam três', (await fixasDo()).length === 3);
cobra('nenhuma virou despesa', (await painel()).despesas.length === 5);

// Apaga as linhas (como uma aba velha faria ao salvar por cima): ao abrir, volta.
const pv = await painel();
await por('painel', { ...pv, compras: pv.compras.filter((c) => !c.fixaId) });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 200)); ruim++; });
let pergunta = '';
pg.on('dialog', (d) => { pergunta = d.message(); return d.accept(); });
const texto = async (sel = 'body') => limpa(await pg.locator(sel).first().innerText());
const foto = async (n) => { if (FOTOS) await pg.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true }); };
const clicar = async (rot) => {
  const ok = await pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) x.click(); return !!x; }, rot);
  await pg.waitForTimeout(1200);
  if (!ok) cobra(`achou o botão "${rot}"`, false);
};
const abrirContas = async () => { await clicar('Finanças'); await clicar('Contas a Pagar'); };
const entrar = async () => {
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1600);
  if (await pg.locator('select[data-quem]').count()) {
    await pg.locator('select[data-quem]').selectOption({ label: 'Karen' });
    await pg.locator('input[type="password"]').first().fill('Teste@123');
    await pg.locator('button:has-text("Entrar")').first().click();
  }
  await pg.waitForTimeout(3500);
};
const conta = (n) => pg.locator(`[data-conta*="${n}"]`).first();

console.log('\n### ABRIR O APP TAMBÉM CRIA (se o despertador falhou)');
await entrar();
fx = await fixasDo();
cobra('as três voltaram, sem repetir', fx.length === 3 && new Set(fx.map((c) => c.id)).size === 3, fx.length);
await pg.locator('button:has-text("Finanças")').first().waitFor({ state: 'attached' });
await abrirContas();
let t = await texto();
cobra('aparecem em Contas a Pagar', /Pró-labore Karen/.test(t) && /Internet Spotnet/.test(t) && /Conta fixa/.test(t));

console.log('\n### AS SUGESTÕES NA TELA: CONFERIR E CRIAR');
const sg = pg.locator('[data-sugestoes-fixas]');
cobra('mostra as duas que se repetem', (await sg.count()) === 1 && (await pg.locator('[data-sugestao]').count()) === 2, await pg.locator('[data-sugestao]').evaluateAll((l) => l.map((x) => x.dataset.sugestao).join(' | ')));
await foto('1-sugestoes');
const al = pg.locator('[data-sugestao*="Aluguel"]');
await al.locator('input[inputmode]').nth(0).fill('1100,00');
await al.locator('input[inputmode]').nth(1).fill('31');
await pg.locator('[data-sugestao*="Fotos"] button', { hasText: 'Não é fixa' }).click();
await pg.waitForTimeout(700);
await clicar('Criar esta conta fixa');
await pg.waitForTimeout(1500);
let p = await painel();
const fAl = p.contasFixas.lista.find((f) => /Aluguel/.test(f.nome));
cobra('guardou com o valor e o dia que ela corrigiu', fAl && fAl.valor === 1100 && fAl.dia === 31, JSON.stringify(fAl));
cobra('a que não é fixa ficou anotada', p.contasFixas.ignoradas.length === 1);
cobra('e o aluguel deste mês já nasceu, em aberto', p.compras.some((c) => c.fixaId === fAl.id && c.pago === 'Não' && c.valorUnit === '1100,00'));
cobra('as sugestões somem', (await sg.count()) === 0);

console.log('\n### PAGAR: O VALOR QUE SAIU DE VERDADE');
await conta('Internet Spotnet').locator('button', { hasText: 'Marcar pago' }).click();
await pg.waitForTimeout(400);
cobra('pergunta quanto foi, já com o previsto', (await conta('Internet Spotnet').locator('[data-quanto-pagou] input').first().inputValue()) === '149,90');
await conta('Internet Spotnet').locator('[data-quanto-pagou] input').first().fill('89,90');
await pg.waitForTimeout(300);
t = limpa(await conta('Internet Spotnet').innerText());
cobra('internet mais barata não deixa resto, a não ser que ela marque', /Sai do caixa: R\$ 89,90/.test(t) && !(await conta('Internet Spotnet').locator('input[type=checkbox]').isChecked()), t);
await conta('Internet Spotnet').locator('button', { hasText: 'Confirmar pagamento' }).click();
await pg.waitForTimeout(1600);
p = await painel();
const dNet = p.despesas.find((d) => /Spotnet/.test(d.descricao));
cobra('entrou em Despesas na categoria certa, com 89,90', dNet && dNet.categoria === 'Internet/Wifi' && dNet.valor === '89,90', JSON.stringify(dNet));
cobra('e a conta ficou paga por 89,90', p.compras.find((c) => c.fixaId === 'net').pago === 'Sim' && p.compras.find((c) => c.fixaId === 'net').valorUnit === '89,90');

console.log('\n### PRÓ-LABORE EM PEDAÇOS');
await conta('Pró-labore Karen').locator('button', { hasText: 'Marcar pago' }).click();
await pg.waitForTimeout(400);
await conta('Pró-labore Karen').locator('[data-quanto-pagou] input').first().fill('1.800,00');
await pg.waitForTimeout(300);
t = limpa(await conta('Pró-labore Karen').innerText());
cobra('avisa que faltam 1.200 e já vem marcado pra deixar em aberto', /Ainda faltam R\$ 1\.200,00/.test(t) && (await conta('Pró-labore Karen').locator('input[type=checkbox]').isChecked()), t);
await foto('2-pagando');
await conta('Pró-labore Karen').locator('button', { hasText: 'Confirmar pagamento' }).click();
await pg.waitForTimeout(1600);
p = await painel();
let ka = p.compras.filter((c) => c.fixaId === 'ka');
cobra('1.800 pagos + 1.200 em aberto', ka.length === 2 && ka.some((c) => c.pago === 'Sim' && c.valorUnit === '1800,00') && ka.some((c) => c.pago !== 'Sim' && c.valorUnit === '1200,00'), JSON.stringify(ka.map((c) => [c.pago, c.valorUnit])));
cobra('despesa de pró-labore de 1.800', p.despesas.some((d) => d.categoria === PL && d.valor === '1.800,00'));

console.log('\n### DESFAZER JUNTA DE NOVO');
await pg.evaluate(() => { const d = [...document.querySelectorAll('summary')].find((x) => /contas pagas/i.test(x.innerText || '')); if (d) d.click(); });
await pg.waitForTimeout(700);
await pg.evaluate(() => {
  const bt = [...document.querySelectorAll('button')].filter((x) => (x.innerText || '').trim() === 'Desfazer');
  const alvo = bt.find((x) => { let n = x.parentElement; for (let i = 0; i < 4 && n; i++, n = n.parentElement) { const s = n.innerText || ''; if (s.includes('Pró-labore Karen') && !s.includes('Spotnet')) return true; } return false; });
  if (alvo) alvo.click();
});
await pg.waitForTimeout(1600);
p = await painel();
ka = p.compras.filter((c) => c.fixaId === 'ka');
cobra('volta uma conta só, de 3.000, em aberto', ka.length === 1 && ka[0].pago === 'Não' && ka[0].valorUnit === '3000,00', JSON.stringify(ka.map((c) => [c.pago, c.valorUnit])));
cobra('e a despesa dos 1.800 saiu', !p.despesas.some((d) => d.categoria === PL));

console.log('\n### O QUE ELA JÁ LANÇOU NA MÃO NÃO ENTRA DUAS VEZES');
const nd = p.despesas.length;
t = limpa(await conta('Lixo').innerText());
cobra('a tela pergunta se é essa', /Em Despesas já tem/.test(t) && /R\$ 55,00/.test(t), t);
await foto('3-ja-lancada');
await conta('Lixo').locator('button', { hasText: 'Sim, é essa' }).click();
await pg.waitForTimeout(1600);
p = await painel();
const lixo = p.compras.find((c) => c.fixaId === 'lixo');
cobra('a conta ficou paga, ligada na despesa dela', lixo.pago === 'Sim' && lixo.despesaId === 'lx' && lixo.valorUnit === '55,00', JSON.stringify([lixo.pago, lixo.despesaId, lixo.valorUnit]));
cobra('nenhuma despesa nova', p.despesas.length === nd);
await pg.evaluate(() => { const d = [...document.querySelectorAll('details')].find((x) => /contas pagas/i.test(x.innerText || '')); if (d) d.open = true; });
await pg.waitForTimeout(500);
await pg.evaluate(() => {
  const bt = [...document.querySelectorAll('button')].filter((x) => (x.innerText || '').trim() === 'Desfazer');
  const alvo = bt.find((x) => { let n = x.parentElement; for (let i = 0; i < 4 && n; i++, n = n.parentElement) { const s = n.innerText || ''; if (s.includes('Lixo') && !s.includes('Spotnet')) return true; } return false; });
  if (alvo) alvo.click();
});
await pg.waitForTimeout(1600);
p = await painel();
cobra('desfazer solta a ligação e NÃO apaga a despesa que ela escreveu', p.despesas.some((d) => d.id === 'lx') && p.compras.find((c) => c.fixaId === 'lixo').pago === 'Não' && p.compras.find((c) => c.fixaId === 'lixo').valorUnit === '50,00', JSON.stringify(p.compras.find((c) => c.fixaId === 'lixo')));

console.log('\n### EXCLUIR A DESTE MÊS NÃO TRAZ ELA DE VOLTA');
await conta('Lixo').locator('button', { hasText: 'Excluir' }).click();
await pg.waitForTimeout(1600);
cobra('a pergunta explica que é só a deste mês', /só a conta deste mês/.test(pergunta), pergunta);
await fetch(`${BASE}/api/push/cron`);
await entrar();
p = await painel();
cobra('nem o despertador nem abrir o app recriam', !p.compras.some((c) => c.fixaId === 'lixo') && p.contasFixas.lista.some((f) => f.id === 'lixo'));

console.log('\n### MUDAR O VALOR DA CONTA FIXA');
await abrirContas();
const cab = pg.locator('[data-contas-fixas] > button').first();
if ((await cab.getAttribute('aria-expanded')) !== 'true') { await cab.click(); await pg.waitForTimeout(400); }
await pg.locator('[data-fixa="Pró-labore Karen"] button', { hasText: 'Mudar' }).click();
await pg.waitForTimeout(400);
await foto('4-mudar');
await pg.locator('[data-form-fixa] input[inputmode]').first().fill('3.500,00');
await pg.locator('[data-form-fixa] button', { hasText: 'Salvar' }).click();
await pg.waitForTimeout(1600);
p = await painel();
cobra('a deste mês, em aberto, acompanha', p.compras.find((c) => c.fixaId === 'ka').valorUnit === '3500,00' && p.contasFixas.lista.find((f) => f.id === 'ka').valor === 3500);
cobra('a internet já paga não muda', p.compras.find((c) => c.fixaId === 'net').valorUnit === '89,90');
await foto('5-lista');

console.log('\n### SALÁRIO NÃO É COMPRA');
await clicar('Abastecimento');
await clicar('Fornecedores');
t = await texto();
cobra('não aparece em Fornecedores', /Mercado Bom/.test(t) && !/Pró-labore Karen|Spotnet/.test(t));
await clicar('Compras');
await pg.waitForTimeout(800);
t = await texto();
cobra('nem em Compras', /Batata/.test(t) && !/Pró-labore Karen|Spotnet/.test(t));
const antes = (await fixasDo()).length;
// Excluir a compra da batata: a tela devolve a lista inteira ao salvar.
const excluiu = await pg.evaluate(() => {
  // O × da linha da compra é o que fica ao lado do "Editar" dela.
  const alvo = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === '×'
    && x.previousElementSibling && (x.previousElementSibling.innerText || '').trim() === 'Editar'
    && (x.parentElement.parentElement.parentElement.innerText || '').includes('Batata'));
  if (alvo) alvo.click();
  return !!alvo;
});
await pg.waitForTimeout(1600);
p = await painel();
cobra('mexer em Compras não apaga as contas fixas', excluiu && !p.compras.some((c) => c.id === 'cz') && p.compras.filter((c) => c.fixaId).length === antes && antes === 3, `${excluiu} ${antes} ${p.compras.length}`);

console.log('\n### A PRECIFICAÇÃO AVISA QUANDO O PRÓ-LABORE MUDOU');
await por('precificacao', { fixas: 3885, proLabore: 2000, faturamento: 20000 });
await entrar();
await clicar('Precificação');
await pg.waitForTimeout(1000);
await clicar('Parâmetros');
t = await texto();
cobra('diz quanto soma nas contas fixas', /Nas Contas fixas o pró-labore soma R\$ 3\.500,00/.test(t), (t.match(/[^\n]*pró-labore soma[^\n]*/) || ['(não achou)'])[0]);
if (await pg.locator('[data-prolabore-diferente] button').count()) {
  await pg.locator('[data-prolabore-diferente] button').click();
  await pg.waitForTimeout(300);
  cobra('e um toque usa o valor novo', (await pg.locator('[data-param="proLabore"]').inputValue()) === '3500' && (await pg.locator('[data-prolabore-diferente]').count()) === 0);
}

const larg = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
cobra('nada vaza pro lado no celular', larg <= 0, larg);

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} COISA(S) RUIM(NS)`);
process.exit(ruim === 0 ? 0 : 1);
