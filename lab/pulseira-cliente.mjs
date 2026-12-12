// "Quando fechar a comanda, vai pro Clientes o nome e telefone cadastrado."
//
// Quem manda é o TELEFONE. E o cliente que nasce da pulseira nasce SEM FIADO:
// a regra da casa é que só a dona cadastra cliente de fiado.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarPainel = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const clientes = async () => (await painel()).clientes || [];

const p0 = await painel();
await gravarPainel({ ...p0, mesasQtd: 8, modoComanda: 'pulseira',
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  clientes: [
    { id: 'a1', nome: 'Ana Lima', telefone: '', limite: '100', bloquear: true },
    { id: 'z9', nome: 'Zeca Antigo', telefone: '(48) 97777-1234', limite: '', bloquear: false },
  ],
  estoque: [], fichas: [], receitas: [], despesas: [], compras: [], diario: [] });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const entrar = async (ctxOpts, papel, senha) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...ctxOpts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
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
const tocar = (pg, rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').replace(/ /g, ' ').trim().toLowerCase() === r.toLowerCase()); if (x) { x.click(); return true; } return false; }, rot);

const dona = await entrar({ viewport: { width: 1280, height: 900 } }, 'dona', 'Teste@123');
const garcom = await entrar({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'garcom', '1234');
await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });

// Abre uma pulseira, lança uma cerveja e fecha. `pagamentos` padrão: dinheiro.
let n = 40;
const comanda = async (pg, nome, telefone, pagamentos) => {
  n += 1;
  const ab = await pedir(pg, '/api/comandas', { acao: 'abrir', mesa: String(n), pessoas: 1, nome, telefone });
  const id = ab.j?.comanda?.id;
  await pedir(pg, '/api/comandas', { acao: 'add', comandaId: id, cardapioId: 'hk' });
  return pedir(pg, '/api/comandas', { acao: 'fechar', comandaId: id, nome, pessoas: 1, pagamentos: pagamentos || [{ forma: 'Dinheiro', valor: 15.4 }] });
};

console.log('\n### a comanda fechada vira cliente');
let fe = await comanda(garcom, 'João da Silva', '(48) 99999-1111');
cobra('fechou', fe.status === 200, JSON.stringify(fe.j).slice(0, 100));
let cs = await clientes();
let joao = cs.find((c) => c.nome === 'João da Silva');
cobra('o João entrou em Clientes, com o telefone formatado', !!joao && joao.telefone === '(48) 99999-1111', JSON.stringify(joao));
cobra('nasce SEM fiado, marcado como da pulseira', joao?.semFiado === true && joao?.origem === 'pulseira' && joao?.limite === '' && joao?.bloquear === false);
cobra('e os cadastrados antes continuam lá', cs.some((c) => c.id === 'a1') && cs.some((c) => c.id === 'z9'), `n=${cs.length}`);

console.log('\n### mesmo telefone = mesma pessoa');
fe = await comanda(garcom, 'Joãozinho', '48 99999 1111');
cs = await clientes();
cobra('mesmo telefone, outro jeito de escrever o nome: não cria outro', cs.length === 3 && !cs.some((c) => c.nome === 'Joãozinho'), `n=${cs.length}`);
cobra('o cadastro que já existia não é sobrescrito', cs.find((c) => c.nome === 'João da Silva')?.telefone === '(48) 99999-1111');
fe = await comanda(garcom, 'Quem Já Tinha', '(48) 97777-1234');
cs = await clientes();
cobra('telefone de um cliente cadastrado antes: não duplica', cs.length === 3 && !cs.some((c) => c.nome === 'Quem Já Tinha'));

console.log('\n### mesmo nome sem telefone: ganha o telefone');
fe = await comanda(garcom, 'ana  LIMA', '(48) 98888-2222');
cs = await clientes();
const ana = cs.find((c) => c.id === 'a1');
cobra('a Ana cadastrada só com o nome ganhou o telefone', ana?.telefone === '(48) 98888-2222', JSON.stringify(ana));
cobra('e continua com o limite que a dona deu, sem virar "sem fiado"', ana?.limite === '100' && ana?.bloquear === true && !ana?.semFiado);
cobra('não criou outra Ana', cs.filter((c) => /ana/i.test(c.nome)).length === 1, `n=${cs.length}`);

console.log('\n### mesmo nome, outro telefone: outra pessoa');
fe = await comanda(garcom, 'João da Silva', '(48) 96666-0000');
cs = await clientes();
const joao2 = cs.find((c) => c.nome === 'João da Silva (final 0000)');
cobra('entra separado, com o final do telefone no nome', !!joao2 && joao2.telefone === '(48) 96666-0000', cs.map((c) => c.nome).join(' | '));
cobra('o primeiro João não foi mexido', cs.find((c) => c.nome === 'João da Silva')?.telefone === '(48) 99999-1111');

console.log('\n### o fiado continua sendo coisa da dona');
const antes = (await clientes()).length;
fe = await comanda(garcom, 'João da Silva', '(48) 99999-1111', [{ forma: 'Fiado', valor: 15.4 }]);
cobra('atendimento NÃO consegue fiar no nome de quem veio da pulseira', fe.status === 400 && /lista de clientes/i.test(fe.j?.erro || ''), JSON.stringify(fe.j).slice(0, 120));
let lista = await pedir(garcom, '/api/comandas');
cobra('e o nome não aparece na lista de fiado do atendimento', !(lista.j?.clientes || []).includes('João da Silva'), JSON.stringify(lista.j?.clientes));
cobra('mas o cliente com limite que a dona cadastrou aparece', (lista.j?.clientes || []).includes('Ana Lima'));
lista = await pedir(dona, '/api/comandas');
cobra('a dona vê todos', (lista.j?.clientes || []).includes('João da Silva'));
cobra('uma conta recusada não cria cliente nem some com os outros', (await clientes()).length === antes);

console.log('\n### a dona libera pela tela Clientes');
await dona.evaluate(() => localStorage.setItem('picoos-tab', 'salao'));
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(3500);
await tocar(dona, 'Clientes'); await dona.waitForTimeout(1500);
const sem = dona.locator('[data-sem-fiado]');
cobra('a tela mostra "Fiado não liberado" nos que vieram da pulseira', (await sem.count()) >= 2, `n=${await sem.count()}`);
const tx = (await dona.locator('body').innerText());
cobra('e mostra o telefone deles', /\(48\) 99999-1111/.test(tx));
await sem.first().locator('button:has-text("Liberar fiado")').click(); await dona.waitForTimeout(1500);
const liberados = (await clientes()).filter((c) => c.origem === 'pulseira' && !c.semFiado);
cobra('liberou um, e só um', liberados.length === 1 && (await sem.count()) >= 1, `liberados=${liberados.length}`);
const nomeLib = liberados[0]?.nome;
fe = await comanda(garcom, nomeLib.replace(/ \(final \d+\)$/, ''), nomeLib.includes('final') ? '(48) 96666-0000' : '(48) 99999-1111', [{ forma: 'Fiado', valor: 15.4 }]);
cobra(`com "${nomeLib}" liberado, o atendimento consegue fiar`, fe.status === 200, JSON.stringify(fe.j).slice(0, 100));

console.log('\n### corrigir o telefone na tela não libera o fiado');
const resto = (await clientes()).find((c) => c.semFiado);
const ed = await pedir(dona, '/api/clientes', { acao: 'salvar', id: resto.id, nome: resto.nome, telefone: resto.telefone, limite: '', bloquear: false });
cobra('salvar sem pedir libera: continua sem fiado', ed.status === 200 && (await clientes()).find((c) => c.id === resto.id)?.semFiado === true);
const tent = await pedir(garcom, '/api/clientes', { acao: 'salvar', id: resto.id, nome: resto.nome, telefone: resto.telefone, limite: '', bloquear: false, liberarFiado: true });
cobra('atendimento pedindo pra liberar não consegue', (await clientes()).find((c) => c.id === resto.id)?.semFiado === true, `status=${tent.status}`);

console.log('\n### quem já é cliente não digita o telefone de novo');
const busca = (q) => pedir(garcom, `/api/comandas?clienteBusca=${encodeURIComponent(q)}`);
let bq = await busca('joao');
cobra('buscar "joao" acha "João da Silva" (sem acento)', (bq.j?.achados || []).some((x) => x.nome === 'João da Silva' && x.telefone === '(48) 99999-1111'), JSON.stringify(bq.j));
bq = await busca('a');
cobra('uma letra só não devolve nada (não vira lista de clientes)', (bq.j?.achados || []).length === 0);
bq = await busca('7777');
cobra('buscar pelo fim do telefone acha o Zeca', (bq.j?.achados || []).length === 1 && bq.j.achados[0].nome === 'Zeca Antigo', JSON.stringify(bq.j));
bq = await busca('xyzxyz');
cobra('quem não existe não acha ninguém', (bq.j?.achados || []).length === 0);
bq = await busca('  ');
cobra('busca vazia não quebra', bq.status === 200 && (bq.j?.achados || []).length === 0);

await garcom.reload({ waitUntil: 'domcontentloaded' }); await garcom.waitForTimeout(3200);
await tocar(garcom, 'Comandas'); await garcom.waitForTimeout(1500);
await garcom.locator('[data-nova-comanda]').click(); await garcom.waitForTimeout(500);
const campos = garcom.locator('[data-form-pulseira] input');
await campos.nth(1).fill('zec'); await garcom.waitForTimeout(900);
cobra('escrevendo "zec" aparece o Zeca com o telefone dele', (await garcom.locator('[data-sugestao]').count()) === 1 && /\(48\) 97777-1234/.test(await garcom.locator('[data-sugestoes]').innerText()));
await garcom.locator('[data-sugestao]').first().click(); await garcom.waitForTimeout(400);
cobra('tocar preenche nome e telefone', (await campos.nth(1).inputValue()) === 'Zeca Antigo' && (await campos.nth(2).inputValue()) === '(48) 97777-1234');
cobra('e a lista de sugestões some', (await garcom.locator('[data-sugestoes]').count()) === 0);
await campos.nth(0).fill('55');
await garcom.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === '1'); if (x) x.click(); });
await garcom.waitForTimeout(300);
await garcom.locator('button:has-text("Abrir comanda")').click(); await garcom.waitForTimeout(1800);
const zeca = (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}comanda:*`)).json()).map((r) => r.valor).find((c) => c.mesa === '55');
cobra('abriu a pulseira 55 já com o Zeca', zeca?.nome === 'Zeca Antigo' && zeca?.telefone === '48977771234', JSON.stringify(zeca).slice(0, 140));
cobra('sem criar cliente repetido', (await clientes()).filter((c) => /zeca/i.test(c.nome)).length === 1);

// Pelo telefone: escreve o fim do número e escolhe.
await tocar(garcom, '‹ Comandas'); await garcom.waitForTimeout(1000);
await garcom.locator('[data-nova-comanda]').click(); await garcom.waitForTimeout(500);
await campos.nth(2).fill('98888'); await garcom.waitForTimeout(900);
cobra('escrevendo parte do telefone aparece a Ana', /Ana Lima/.test(await garcom.locator('[data-sugestoes]').innerText().catch(() => '')));
await garcom.locator('button:has-text("Cancelar")').first().click(); await garcom.waitForTimeout(400);

console.log('\n### no modo MESA nada disso acontece');
await pedir(dona, '/api/comandas', { acao: 'config', modoComanda: 'mesa' });
const nAntes = (await clientes()).length;
const ab = await pedir(garcom, '/api/comandas', { acao: 'abrir', mesa: '3', pessoas: 2 });
await pedir(garcom, '/api/comandas', { acao: 'add', comandaId: ab.j.comanda.id, cardapioId: 'hk' });
await pedir(garcom, '/api/comandas', { acao: 'infos', comandaId: ab.j.comanda.id, nome: 'Fulano de Mesa' });
fe = await pedir(garcom, '/api/comandas', { acao: 'fechar', comandaId: ab.j.comanda.id, nome: 'Fulano de Mesa', pessoas: 2, pagamentos: [{ forma: 'Dinheiro', valor: 15.4 }] });
cobra('mesa fechada não cria cliente', fe.status === 200 && (await clientes()).length === nAntes);

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} FALHA(S)`);
process.exit(ruim ? 1 : 0);
