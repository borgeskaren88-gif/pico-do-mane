// LAB_ENV: ANTHROPIC_API_KEY=chave-de-mentira-do-laboratorio
//
// OS ERROS ACHADOS NA REVISÃO DE 22/12/2026, um por um.
//
//   1. DESCONTO "7,5" VIRAVA 75%. O campo virava número a cada tecla: "7," era
//      lido como 7, a vírgula sumia da tela, e o 5 seguinte colava: 75.
//   2. DARCI NÃO DEIXAVA CONFIRMAR "1.234,56". Conta de mais de mil, escrita do
//      jeito certo, deixava a tela presa em "falta completar aí em cima".
//   3. INGREDIENTE APAGADO DO ESTOQUE CONTINUAVA NA FICHA, calado: a venda não
//      baixava nada e o custo do prato saía menor. No bar eram 10 produtos.
import { chromium } from 'playwright';

await import('./sem-extensao.mjs');
const { ingredientesApagados, tirarDasFichas, pratosQueUsam } = await import('../lib/estoque.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const por = (chave, valor) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor }]) });
const limpa = (s) => String(s || '').replace(/\u00a0/g, ' ');

const estoque = [
  { id: 'geloNovo', nome: 'Gelo', unidade: 'pct', conteudo: 3000, conteudoUnid: 'g', saldo: 10, custo: 6.2, categoria: 'Bar', movimentos: [] },
  { id: 'gin', nome: 'Gin', unidade: 'grf', saldo: 5, custo: 100, categoria: 'Bar', movimentos: [] },
  { id: 'copo', nome: 'Copo', unidade: 'un', saldo: 50, custo: 0.5, categoria: 'Bar', movimentos: [] },
];
const cardapio = [
  { id: 'c1', nome: 'Chopp Pilsen', categoria: 'Chopp / Cerveja', preco: '100,00', ativo: true },
  { id: 'gl', nome: 'Gin Lovers', categoria: 'Drinks', preco: '200,00', ativo: true },
  { id: 'bh', nome: 'Balde', categoria: 'Chopp / Cerveja', preco: '80,00', ativo: true },
];
const fichas = [
  { cardapioId: 'gl', itens: [{ estoqueId: 'gin', qtd: '1', unidade: 'grf' }, { estoqueId: 'geloVelho', qtd: '3', unidade: 'kg' }] },
  { cardapioId: 'bh', itens: [{ estoqueId: 'geloVelho', qtd: '1000', unidade: 'g' }], preparo: 'Encher de gelo.' },
  { cardapioId: 'saiuDoCardapio', itens: [{ estoqueId: 'geloVelho', qtd: '1', unidade: 'kg' }] },
];

console.log('\nA REGRA DO INGREDIENTE APAGADO');
const g = ingredientesApagados(fichas, cardapio, estoque);
cobra('um grupo, com os dois produtos que existem no cardápio', g.length === 1 && g[0].estoqueId === 'geloVelho' && g[0].usos.map((u) => u.cardapioId).join() === 'gl,bh', JSON.stringify(g));
cobra('ficha em ordem não acusa nada', ingredientesApagados([fichas[0]].map((f) => ({ ...f, itens: [f.itens[0]] })), cardapio, estoque).length === 0);
const t = tirarDasFichas(fichas, 'geloVelho');
cobra('tirar das fichas: some o ingrediente e fica o resto (e o modo de preparo)', t.length === 2 && t[0].itens.length === 1 && t[1].preparo === 'Encher de gelo.' && t[1].itens.length === 0, JSON.stringify(t));
cobra('quem usa o gin', pratosQueUsam(fichas, cardapio, 'gin').join() === 'Gin Lovers');

const p0 = await painel();
await por('painel', { ...p0,
  negocio: { nome: 'Bar', cidade: 'Floripa', dona: 'Karen', papeis: { dona: 'Karen' } },
  estoque, cardapio, fichas, compras: [], receitas: [], despesas: [], diario: [], clientes: [] });
await por('caixa:cx1', { id: 'cx1', aberto: true, abertoEm: new Date(Date.now() - 3600e3).toISOString(), abertoPor: 'dona', troco: 100, movimentos: [] });
await por('comanda:m4', { id: 'm4', mesa: '4', status: 'aberta', pessoas: 2, servico: false, abertaEm: new Date().toISOString(), itens: [{ id: 'i1', cardapioId: 'c1', nome: 'Chopp Pilsen', preco: 100, qtd: 1 }] });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 200)); ruim++; });
let pergunta = '';
let aceitar = true;
pg.on('dialog', (d) => { pergunta = d.message(); return aceitar ? d.accept() : d.dismiss(); });
await pg.route('**/api/darci/ordem', (r) => (r.request().method() === 'POST' && /"texto"/.test(r.request().postData() || '')
  ? r.fulfill({ json: { ok: true, pedido: { tipo: 'despesa', titulo: 'Lançar despesa', resumo: 'x', dados: { valor: 45.9, descricao: 'Conta de luz', categoria: 'Energia elétrica' } } } })
  : r.continue()));

await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1800);
await pg.locator('select[data-quem]').selectOption({ label: 'Karen' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4000);
const tocar = async (rot, espera = 900) => {
  const ok = await pg.evaluate((r) => { const lim = (x) => String(x || '').replace(/\u00a0/g, ' ').trim().toLowerCase(); const x = [...document.querySelectorAll('button')].find((e) => lim(e.innerText) === r.toLowerCase()); if (x) { x.click(); return true; } return false; }, rot);
  await pg.waitForTimeout(espera);
  return ok;
};
const texto = async () => limpa(await pg.locator('body').innerText());

console.log('\n1. DESCONTO DE 7,5%');
cobra('abre a Central', await tocar('Central de Operações'));
await tocar('Comandas', 1500);
await pg.locator('[data-mesa="4"]').click().catch(() => {});
await pg.waitForTimeout(1200);
const abriuFechar = await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /fechar conta|fechar a conta/i.test(e.innerText || '')); if (x) { x.click(); return true; } return false; });
await pg.waitForTimeout(900);
cobra('abre o fechar conta', abriuFechar);
const campo = pg.locator('[data-desconto-outro] input');
await campo.click();
await campo.pressSequentially('7,5', { delay: 60 });
cobra('o campo mostra 7,5', (await campo.inputValue()) === '7,5', await campo.inputValue());
let tela = await texto();
cobra('o desconto é R$ 7,50, não R$ 75,00', /− R\$ 7,50 · Total com desconto: R\$ 92,50/.test(tela), (tela.match(/−[^\n]*Total com desconto[^\n]*/) || ['?'])[0]);
await campo.fill('');
await campo.pressSequentially('7.5', { delay: 60 });
tela = await texto();
cobra('com o ponto do teclado do iPhone dá o mesmo', /Total com desconto: R\$ 92,50/.test(tela), (tela.match(/−[^\n]*Total com desconto[^\n]*/) || ['?'])[0]);
await tocar('10%');
tela = await texto();
cobra('os botões prontos continuam valendo', /Total com desconto: R\$ 90,00/.test(tela) && (await campo.inputValue()) === '10', await campo.inputValue());

console.log('\n2. DARCI E A CONTA DE MAIS DE MIL');
await tocar("Darci", 1500);
const perg = pg.locator('input[placeholder^="Pergunta ou manda anotar"]').first();
await perg.fill('lança uma conta aí pra mim'); await perg.press('Enter'); await pg.waitForTimeout(1500);
const valor = pg.locator('input[placeholder="Valor"]').first();
if (await valor.count()) {
  cobra('o valor aparece com vírgula', (await valor.inputValue()) === '45,9', await valor.inputValue());
  await valor.fill(''); await valor.pressSequentially('1.234,56', { delay: 40 });
  cobra('o campo guarda 1.234,56 como foi escrito', (await valor.inputValue()) === '1.234,56', await valor.inputValue());
  cobra('e não reclama que falta completar', !/Falta completar aí em cima/.test(await texto()));
  await tocar('Confirmar', 2500);
  const d = ((await painel()).despesas || []).find((x) => x.descricao === 'Conta de luz');
  cobra('grava a despesa de R$ 1.234,56', !!d && Math.abs(Number(d.valor) - 1234.56) < 0.001, d ? d.valor : 'não gravou');
} else cobra('o cartão do Darci apareceu', false);

console.log('\n3. INGREDIENTE QUE SAIU DO ESTOQUE');
await tocar('Abastecimento'); await tocar('Estoque'); await tocar('Fichas técnicas', 1500);
const cartao = pg.locator('[data-ingredientes-apagados]');
cobra('a tela de fichas avisa', (await cartao.count()) === 1);
let tc = limpa(await cartao.innerText().catch(() => ''));
cobra('diz quantas e quais', /2 fichas pedem/.test(tc) && /Gin Lovers/.test(tc) && /Balde/.test(tc), tc.slice(0, 160).replace(/\n/g, ' '));
await cartao.locator('select').selectOption('copo'); await pg.waitForTimeout(300);
cobra('item com unidade que não conversa não deixa trocar', await cartao.locator('button', { hasText: 'Usar esse' }).isDisabled());
await cartao.locator('select').selectOption('geloNovo'); await pg.waitForTimeout(300);
tc = limpa(await cartao.innerText());
cobra('mostra quanto vai custar em cada um antes de trocar', /3 kg = R\$ 6,20/.test(tc) && /1000 g = R\$ 2,07/.test(tc), tc.slice(0, 400).replace(/\n/g, ' '));
if (process.env.LAB_FOTO) await cartao.screenshot({ path: process.env.LAB_FOTO });
await cartao.locator('button', { hasText: 'Usar esse' }).click(); await pg.waitForTimeout(2000);
const f2 = (await painel()).fichas || [];
cobra('trocou nas duas fichas, com a mesma quantidade', f2.filter((f) => ['gl', 'bh'].includes(f.cardapioId)).every((f) => f.itens.some((i) => i.estoqueId === 'geloNovo') && !f.itens.some((i) => i.estoqueId === 'geloVelho')) && f2.find((f) => f.cardapioId === 'gl').itens.find((i) => i.estoqueId === 'geloNovo').qtd === '3', JSON.stringify(f2.slice(0, 2)));
cobra('o modo de preparo ficou', f2.find((f) => f.cardapioId === 'bh').preparo === 'Encher de gelo.');
cobra('e o aviso some', (await cartao.count()) === 0);

console.log('\nAPAGAR DO ESTOQUE AVISA ANTES');
const apagar = await pg.evaluate(async () => (await (await fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'trocarIngrediente', de: 'gin', para: 'copo' }) })).json()));
cobra('o servidor não troca ingrediente que ainda existe', apagar.ok === false, apagar.erro || '');
// "Estoque" é o nome da aba de cima e da de baixo; quem mostra os itens é a de baixo.
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].filter((e) => (e.innerText || '').trim() === 'Estoque'); if (x.length) x[x.length - 1].click(); });
await pg.waitForTimeout(1200);
await pg.locator('[data-visao-estoque="lista"]').click().catch(() => {});
await pg.waitForTimeout(600);
await pg.evaluate(() => { for (const x of [...document.querySelectorAll('button')].filter((e) => /^▸/.test((e.innerText || '').trim()))) x.click(); });
await pg.waitForTimeout(600);
aceitar = false;
const xs = await pg.evaluate(() => { const x = [...document.querySelectorAll('button[title="Excluir"]')]; return x.length; });
for (let i = 0; i < xs && !/Gelo/.test(pergunta); i++) { await pg.evaluate((n) => document.querySelectorAll('button[title="Excluir"]')[n].click(), i); await pg.waitForTimeout(250); }
cobra('a pergunta diz em quais produtos ele está', /Gelo está na ficha de 2 produtos/.test(pergunta) && /Gin Lovers/.test(pergunta), pergunta.slice(0, 120).replace(/\n/g, ' ') || `nenhum botão (${xs})`);
cobra('e cancelar não apaga', ((await painel()).estoque || []).some((x) => x.id === 'geloNovo'));

const garcom = await b.newContext(); const pg2 = await garcom.newPage();
await pg2.goto(BASE, { waitUntil: 'domcontentloaded' });
const st = await pg2.evaluate(async () => { await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'cozinha', senha: '1234' }) }); return (await fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'trocarIngrediente', de: 'geloVelho', para: '' }) })).status; });
cobra('a cozinha não mexe nas fichas por aqui', st === 403 || st === 401, st);
const ck = await pg2.evaluate(async () => {
  const g = await (await fetch('/api/estoque')).json();
  const m = await (await fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'mov', id: 'copo', tipo: 'saida', qtd: '1' }) })).json();
  return { ler: g.itens || [], mexer: m.itens || [] };
});
cobra('a cozinha vê o estoque, sem o custo de nada', ck.ler.length === 3 && ck.ler.every((x) => !('custo' in x) && x.nome), ck.ler.length);
cobra('nem na resposta de quem deu baixa', ck.mexer.length === 3 && ck.mexer.every((x) => !('custo' in x)), ck.mexer.length);
cobra('e o custo continua guardado', ((await painel()).estoque || []).find((x) => x.id === 'copo')?.custo === 0.5);
const ed = await pg.evaluate(async () => (await (await fetch('/api/estoque')).json()).itens);
cobra('a dona continua vendo o custo', ed.find((x) => x.id === 'geloNovo')?.custo === 6.2);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
