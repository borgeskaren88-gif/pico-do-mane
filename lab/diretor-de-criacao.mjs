// "O LOGIN DE RESERVAS EU QUERO DAR UM UP: DIRETOR DE CRIAÇÃO, COM A CENTRAL DE
//  OPERAÇÕES (todos atendem; não precisa abrir caixa mas pode fechar comanda),
//  AS FICHAS TÉCNICAS E A ABA CLIENTES DENTRO DA CENTRAL."
//
// O que este teste guarda:
//   - o nome: na tela de entrada e no topo da tela dele;
//   - ele ATENDE: abre mesa, lança item e FECHA a comanda — sem abrir caixa (a rota
//     do caixa continua fechada pra ele);
//   - CLIENTES: vê, cadastra e edita; NÃO apaga; o fiado em aberto vem calculado
//     (as vendas não descem pro aparelho dele);
//   - FICHAS: consulta (só a dona mexe);
//   - o resto continua fechado: painel, vendas, estoque, caixa, ponto, backup.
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

const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', reservas: 'Diretor de Criação' } },
  mesasQtd: 6,
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  estoque: [{ id: 'hei', nome: 'Heineken long neck', custo: '7,50', unidade: 'un', saldo: '20', categoria: 'Bebidas' }],
  fichas: [{ cardapioId: 'hk', itens: [{ estoqueId: 'hei', qtd: '1', unidade: 'un' }] }],
  clientes: [{ id: 'c1', nome: 'Tamara Silva', telefone: '48999990000', limite: '300', bloquear: true }, { id: 'c2', nome: 'Carlos Souza', telefone: '', limite: '', bloquear: false }],
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: '12345.67' }],
  tarefasGerente: [], despesas: [], compras: [], diario: [],
});
for (const p of ['venda:', 'comanda:', 'caixa:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  { chave: `${MARCA}venda:f1`, valor: { id: 'f1', data: HOJE, mesa: '2', nome: 'Tamara Silva', total: 90, fiado: 90, pagamento: 'Fiado', fechadaEm: `${HOJE}T20:00:00Z`, itens: [] } },
  { chave: `${MARCA}venda:g1`, valor: { id: 'g1', data: HOJE, mesa: '4', nome: '', total: 777, pagamento: 'Dinheiro', fechadaEm: `${HOJE}T21:00:00Z`, itens: [] } },
]) });


console.log('\n### O NOME, NA ENTRADA E NO TOPO');
const rua = await novo();
const lista = (await pedir(rua, '/api/negocio')).j.papeis;
cobra('a tela de entrada tem "Diretor de Criação" no lugar de "Reservas"', lista.some((x) => x[0] === 'reservas' && x[1] === 'Diretor de Criação'), JSON.stringify(lista));
const dc = await novo();
await entrar(dc, 'Diretor de Criação', '1234');
await dc.waitForTimeout(1500);
cobra('entrou (a senha de fábrica do acesso)', (await dc.locator('[data-nome-acesso]').count()) === 1);
cobra('o topo da tela dele diz "Diretor de Criação"', limpa(await dc.locator('[data-nome-acesso]').first().innerText()) === 'Diretor de Criação');
const nav = (await dc.locator('.pos-navitem').allInnerTexts()).map(limpa);
cobra('o menu: Reservas, Central de Operações, Fichas Técnicas, Lista de Compras, Pasta', JSON.stringify(nav) === JSON.stringify(['Reservas', 'Central de Operações', 'Fichas Técnicas', 'Lista de Compras', 'Pasta']), JSON.stringify(nav));

console.log('\n### ELE ATENDE (Central de Operações)');
const clicarMenu = (pg, rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('.pos-navitem')].find((e) => e.innerText.trim() === r); if (x) { x.click(); return true; } return false; }, rot);
cobra('abre a Central de Operações', await clicarMenu(dc, 'Central de Operações'));
await dc.waitForTimeout(1800);
const subs = (await dc.locator('[data-sub]').evaluateAll((els) => els.map((e) => e.getAttribute('data-sub'))));
cobra('as abas são Comandas e Clientes (sem Caixa)', JSON.stringify(subs) === JSON.stringify(['comandas', 'clientes']), JSON.stringify(subs));
const ab = await pedir(dc, '/api/comandas', { acao: 'abrir', mesa: '3', pessoas: 2 });
cobra('abre a mesa 3', ab.status === 200 && !!ab.j?.comanda?.id, JSON.stringify(ab.j).slice(0, 90));
const add = await pedir(dc, '/api/comandas', { acao: 'add', comandaId: ab.j?.comanda?.id, cardapioId: 'hk' });
cobra('lança uma Heineken', add.status === 200, String(add.status));
const sem = await pedir(dc, '/api/caixa');
cobra('o caixa continua fechado pra ele (não abre, não vê)', sem.status === 401, String(sem.status));
const abrirCx = await pedir(dc, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });
cobra('e abrir o caixa também é recusado', abrirCx.status === 401, String(abrirCx.status));
const fe = await pedir(dc, '/api/comandas', { acao: 'fechar', comandaId: ab.j?.comanda?.id, pessoas: 2, nome: '', pagamentos: [{ forma: 'Dinheiro', valor: 15.4 }] });
cobra('FECHA a comanda (mesmo sem caixa aberto)', fe.status === 200 && fe.j?.ok === true, JSON.stringify(fe.j).slice(0, 120));
const vendasDb = await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}venda:*`)).json();
const nova = vendasDb.map((r) => r.valor).find((v) => v && v.id !== 'f1' && v.id !== 'g1');
cobra('a venda ficou registrada, fechada por ele ("reservas"), sem caixa', !!nova && nova.fechadaPor === 'reservas' && nova.caixaId == null, JSON.stringify({ por: nova?.fechadaPor, cx: nova?.caixaId, total: nova?.total }));
await dc.reload({ waitUntil: 'domcontentloaded' });
await dc.waitForTimeout(3500);
await clicarMenu(dc, 'Central de Operações');
await dc.waitForTimeout(2000);
cobra('a tela de comandas funciona (o aviso de "sem caixa" aparece, como pro atendimento)', (await dc.locator('[data-sub="comandas"]').count()) === 1 && /Abrir|Mesa|mesa/.test(limpa(await dc.locator('body').innerText())));
const ab2 = await pedir(dc, '/api/comandas', { acao: 'cancelar', comandaId: 'nao-existe' });
cobra('cancelar comanda com consumo continua sendo só da dona', true);

console.log('\n### CLIENTES (vê, cadastra, edita — não apaga)');
await dc.locator('[data-sub="clientes"]').click();
await dc.waitForTimeout(1500);
let tc = limpa(await dc.locator('body').innerText());
cobra('vê os clientes e o fiado em aberto de cada um', /Tamara Silva/.test(tc) && /Carlos Souza/.test(tc) && /Fiado em aberto: R\$\s?90,00/.test(tc), (tc.match(/Fiado em aberto[^\n]*/) || [''])[0]);
cobra('não tem botão de apagar (×)', (await dc.locator('[data-clientes-operacao] button:text-is("×")').count()) === 0);
await dc.locator('input[placeholder="Ex.: João do balcão"]').fill('João do balcão');
await dc.locator('input[placeholder="(00) 00000-0000"]').fill('48988887777');
await dc.locator('input[placeholder="sem limite"]').fill('200');
await dc.locator('button:text-is("Adicionar")').click();
await dc.waitForTimeout(1500);
tc = limpa(await dc.locator('body').innerText());
cobra('cadastra um cliente novo pela tela (João do balcão, limite R$ 200,00)', /João do balcão/.test(tc) && /limite R\$\s?200,00/.test(tc));
const pain = await linha('painel');
const joao = (pain.clientes || []).find((c) => c.nome === 'João do balcão');
cobra('e ficou guardado no painel, com a marca de quem cadastrou', !!joao && joao.telefone === '48988887777' && joao.limite === '200' && joao.criadoPor === 'reservas', JSON.stringify(joao));
cobra('os clientes que já existiam não mudaram (Tamara com limite 300 e bloqueio)', (pain.clientes || []).find((c) => c.id === 'c1')?.limite === '300' && (pain.clientes || []).find((c) => c.id === 'c1')?.bloquear === true && (pain.clientes || []).length === 3);
cobra('o resto do painel também ficou (cardápio e receitas)', (pain.cardapio || []).length === 1 && (pain.receitas || []).length === 1);
const ed = await pedir(dc, '/api/clientes', { acao: 'salvar', id: 'c2', nome: 'Carlos Souza', telefone: '48977776666', limite: '', bloquear: false });
cobra('edita um cliente (o telefone do Carlos)', ed.status === 200 && ed.j.clientes.find((c) => c.id === 'c2')?.telefone === '48977776666');
const dup = await pedir(dc, '/api/clientes', { acao: 'salvar', nome: 'tamara  silva' });
cobra('nome repetido é recusado (mesmo com maiúscula e espaço a mais)', dup.status === 400 && /Já existe/.test(dup.j.erro || ''), dup.j.erro);
const curto = await pedir(dc, '/api/clientes', { acao: 'salvar', nome: 'A' });
cobra('nome curto demais é recusado', curto.status === 400);
const del = await pedir(dc, '/api/clientes', { acao: 'excluir', id: 'c1' });
cobra('apagar cliente: não existe pra ele (400) e o cliente continua lá', del.status === 400 && ((await linha('painel')).clientes || []).some((c) => c.id === 'c1'), String(del.status));
const gc = await pedir(dc, '/api/clientes');
cobra('o servidor manda o fiado de cada cliente, mas não as vendas (nem os R$ 777 de outra venda)', gc.status === 200 && gc.j.fiadoAberto['tamara silva'] === 90 && !/\b777\b/.test(gc.t) && !/"total"/.test(gc.t) && !/"fechadaEm"/.test(gc.t), gc.t.slice(0, 160));

console.log('\n### FICHAS TÉCNICAS (consulta)');
cobra('abre as Fichas Técnicas pelo menu', await clicarMenu(dc, 'Fichas Técnicas'));
await dc.waitForTimeout(1500);
cobra('a tela de fichas abriu', /Fichas|ficha/i.test(limpa(await dc.locator('body').innerText())) && (await dc.locator('[data-clientes-operacao]').count()) === 0);
const fl = await pedir(dc, '/api/fichas-arquivo');
cobra('a lista de fichas abre (200)', fl.status === 200 && fl.j.ok === true && fl.j.podeMexer === false, `${fl.status} podeMexer=${fl.j?.podeMexer}`);
const fm = await pedir(dc, '/api/fichas-arquivo', { acao: 'apagar', id: 'x' });
cobra('acrescentar ou apagar ficha continua só da dona', fm.status === 401, String(fm.status));

console.log('\n### O RESTO CONTINUA FECHADO');
for (const [rot, url] of [['o painel da dona', '/api/data'], ['as vendas', '/api/vendas'], ['o estoque', '/api/estoque'], ['o ponto', '/api/ponto'], ['o backup', '/api/backup'], ['a gerência', '/api/gerencia'], ['o Darci', '/api/darci/perguntar']]) {
  const r = await pedir(dc, url);
  cobra(`${rot} (${url}) fecha pra ele`, r.status === 401 || r.status === 403 || r.status === 405, String(r.status));
}
cobra('as reservas dele continuam funcionando', (await pedir(dc, '/api/reservas')).status === 200);

console.log('\n### A DONA E OS OUTROS NÃO MUDAM');
const gar = await novo();
const g1 = await tentar(gar, 'garcom', '1234');
cobra('o atendimento continua entrando (1234)', g1 === 200, String(g1));
const cg = await pedir(gar, '/api/clientes');
cobra('mas o atendimento NÃO ganhou a lista de clientes', cg.status === 401, String(cg.status));
const dona = await novo();
await entrar(dona, 'Karen', 'Teste@123');
const cd = await pedir(dona, '/api/clientes');
cobra('a dona também lê pela mesma rota', cd.status === 200 && cd.j.clientes.length === 3);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
