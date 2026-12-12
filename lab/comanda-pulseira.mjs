// "Eu vou mudar a forma de abrir comanda: agora será entregue uma pulseira e
// pegar os dados — nome e telefone da pessoa que vai abrir a comanda.
// Número da pulseira, nome, telefone, quantidade de pessoas."
//
// O que este teste guarda:
//   - na PULSEIRA os quatro dados são obrigatórios (no servidor, não só na tela);
//   - pulseira aberta não abre de novo (senão a conta de um vai pro outro);
//   - nome, telefone e a marca de pulseira chegam na VENDA;
//   - o modo "mesa" continua igual ao de sempre;
//   - só a dona troca o modo.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarPainel = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const lerChave = async (k) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${k}`)).json())[0]?.valor ?? null;
const abertas = async () => (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}comanda:*`)).json()).map((r) => r.valor).filter((c) => c && c.status === 'aberta');

const p0 = await painel();
await gravarPainel({ ...p0, mesasQtd: 8, modoComanda: 'pulseira',
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  clientes: [], estoque: [], fichas: [], receitas: [], despesas: [], compras: [], diario: [] });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const entrar = async (ctxOpts, papel, senha) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...ctxOpts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/status of 40/.test(x)) { console.log('[console]', x.slice(0, 160)); ruim++; } });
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
const corpoTxt = async (pg) => (await pg.locator('body').innerText()).replace(/ /g, ' ');

const dona = await entrar({ viewport: { width: 1280, height: 900 } }, 'dona', 'Teste@123');
const garcom = await entrar({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'garcom', '1234');
await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });

console.log('\n### o servidor exige os quatro dados na pulseira');
const ab = (corpo) => pedir(garcom, '/api/comandas', { acao: 'abrir', ...corpo });
let r = await ab({ mesa: '27', pessoas: 2, telefone: '(48) 99999-0000' });
cobra('sem nome: recusa', r.status === 400 && r.j?.faltaNome, JSON.stringify(r.j).slice(0, 100));
r = await ab({ mesa: '27', pessoas: 2, nome: 'João' });
cobra('sem telefone: recusa', r.status === 400 && r.j?.faltaTelefone, JSON.stringify(r.j).slice(0, 100));
r = await ab({ mesa: '27', pessoas: 2, nome: 'João', telefone: '12345' });
cobra('telefone curto demais: recusa', r.status === 400 && r.j?.faltaTelefone);
r = await ab({ mesa: '27', nome: 'João', telefone: '48999990000' });
cobra('sem quantidade de pessoas: recusa', r.status === 400 && r.j?.faltaPessoas, JSON.stringify(r.j).slice(0, 100));
r = await ab({ pessoas: 2, nome: 'João', telefone: '48999990000' });
cobra('sem número da pulseira: recusa, e fala em pulseira', r.status === 400 && /pulseira/i.test(r.j?.erro || ''));
r = await ab({ mesa: '27', pessoas: 2, nome: 'J', telefone: '48999990000' });
cobra('nome de uma letra só: recusa', r.status === 400 && r.j?.faltaNome);
cobra('nada foi aberto nas recusas', (await abertas()).length === 0, `abertas=${(await abertas()).length}`);

console.log('\n### aberta direito');
r = await ab({ mesa: '27', pessoas: 3, nome: 'João da Silva', telefone: '+55 (48) 99999-0000' });
const c27 = r.j?.comanda;
cobra('abriu', r.status === 200 && !!c27);
cobra('guardou pulseira, nome, pessoas', c27?.pulseira === true && c27?.mesa === '27' && c27?.nome === 'João da Silva' && c27?.pessoas === 3, JSON.stringify(c27).slice(0, 140));
cobra('telefone só com os números, sem o 55', c27?.telefone === '48999990000', c27?.telefone);

console.log('\n### pulseira aberta não abre de novo');
r = await ab({ mesa: '27', pessoas: 1, nome: 'Outra Pessoa', telefone: '48988887777' });
cobra('recusa com 409 e diz quem está com ela', r.status === 409 && r.j?.pulseiraEmUso && /João da Silva/.test(r.j?.erro || ''), JSON.stringify(r.j).slice(0, 140));
const as = await abertas();
cobra('continua uma comanda só, do João', as.length === 1 && as[0].nome === 'João da Silva');

console.log('\n### editar o telefone depois');
r = await pedir(garcom, '/api/comandas', { acao: 'infos', comandaId: c27.id, telefone: '(48) 98888-7777' });
cobra('telefone novo salvo (só números)', (await lerChave(`comanda:${c27.id}`))?.telefone === '48988887777');
r = await pedir(garcom, '/api/comandas', { acao: 'infos', comandaId: c27.id, telefone: 'abc' });
cobra('telefone inválido é recusado e o anterior fica', r.status === 400 && (await lerChave(`comanda:${c27.id}`))?.telefone === '48988887777');

console.log('\n### a tela do atendimento');
await garcom.reload({ waitUntil: 'domcontentloaded' }); await garcom.waitForTimeout(3200);
await tocar(garcom, 'Comandas'); await garcom.waitForTimeout(1500);
let t = await corpoTxt(garcom);
cobra('título conta comandas abertas (não mesas ocupadas)', /1 comanda aberta/i.test(t) && !/mesas? ocupadas?/i.test(t), t.slice(0, 120));
cobra('não tem grid de mesas livres', !/toque p\/ abrir/i.test(t));
cobra('mostra a pulseira 27 com o nome', (await garcom.locator('[data-pulseira="27"]').count()) === 1 && /João da Silva/.test(t));
cobra('botão "Nova comanda" existe', (await garcom.locator('[data-nova-comanda]').count()) === 1);

await garcom.locator('[data-nova-comanda]').click(); await garcom.waitForTimeout(500);
const abrirBtn = garcom.locator('button:has-text("Abrir comanda")');
cobra('o formulário abre e o botão Abrir começa travado', (await garcom.locator('[data-form-pulseira]').count()) === 1 && await abrirBtn.isDisabled());
const campos = garcom.locator('[data-form-pulseira] input');
await campos.nth(0).fill('27');
cobra('avisa o que falta', /nome/i.test(await garcom.locator('[data-falta-pulseira]').innerText()));
await campos.nth(1).fill('Maria Souza');
cobra('com nome mas sem telefone, ainda pede o telefone', /telefone/i.test(await garcom.locator('[data-falta-pulseira]').innerText()));
await campos.nth(2).fill('48 91234-5678');
cobra('ainda travado sem pessoas', await abrirBtn.isDisabled() && /pessoas/i.test(await garcom.locator('[data-falta-pulseira]').innerText()));
// o contador de pessoas: um botão "2"
await garcom.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === '2'); if (x) x.click(); });
await garcom.waitForTimeout(300);
cobra('com tudo preenchido o botão libera', !(await abrirBtn.isDisabled()));
await abrirBtn.click(); await garcom.waitForTimeout(1500);
t = await corpoTxt(garcom);
cobra('pulseira 27 já aberta: a tela mostra o erro e fica no formulário', /já está aberta/i.test(t) && (await garcom.locator('[data-form-pulseira]').count()) === 1, t.slice(0, 160));
cobra('e não abriu nada a mais', (await abertas()).length === 1);
await campos.nth(0).fill('31');
await abrirBtn.click(); await garcom.waitForTimeout(1800);
t = await corpoTxt(garcom);
cobra('com a pulseira 31 abriu e entrou na comanda "Pulseira 31"', /Pulseira 31/.test(t));
const c31 = (await abertas()).find((c) => c.mesa === '31');
cobra('gravou nome, telefone e pessoas digitados', c31?.nome === 'Maria Souza' && c31?.telefone === '48912345678' && c31?.pessoas === 2, JSON.stringify(c31).slice(0, 140));
cobra('a comanda mostra o telefone formatado', await garcom.locator('input[value="(48) 91234-5678"]').count() === 1);

console.log('\n### busca na lista');
await tocar(garcom, '‹ Comandas'); await garcom.waitForTimeout(1200);
await garcom.locator('input[placeholder*="Buscar"]').fill('maria'); await garcom.waitForTimeout(400);
cobra('buscando "maria" aparece só a pulseira 31', (await garcom.locator('[data-pulseira]').count()) === 1 && (await garcom.locator('[data-pulseira="31"]').count()) === 1);
await garcom.locator('input[placeholder*="Buscar"]').fill('27'); await garcom.waitForTimeout(400);
cobra('buscando "27" aparece só a pulseira 27', (await garcom.locator('[data-pulseira]').count()) === 1 && (await garcom.locator('[data-pulseira="27"]').count()) === 1);

console.log('\n### a venda leva os dados');
await pedir(garcom, '/api/comandas', { acao: 'add', comandaId: c27.id, cardapioId: 'hk' });
const fe = await pedir(garcom, '/api/comandas', { acao: 'fechar', comandaId: c27.id, pessoas: 3, pagamentos: [{ forma: 'Dinheiro', valor: 15.4 }] });
cobra('fechou', fe.status === 200, JSON.stringify(fe.j).slice(0, 120));
const v = fe.j?.venda;
cobra('venda guarda pulseira, nome e telefone', v?.pulseira === true && v?.mesa === '27' && v?.nome === 'João da Silva' && v?.telefone === '48988887777', JSON.stringify({ p: v?.pulseira, m: v?.mesa, n: v?.nome, t: v?.telefone }));

console.log('\n### "pedido pronto" fala em pulseira');
let g = await pedir(garcom, '/api/pronto');
cobra('a API diz que o bar está no modo pulseira', g.j?.modoComanda === 'pulseira', g.j?.modoComanda);
await garcom.reload({ waitUntil: 'domcontentloaded' }); await garcom.waitForTimeout(3200);
await garcom.locator('button:has-text("Pedido pronto")').first().click(); await garcom.waitForTimeout(600);
t = await corpoTxt(garcom);
cobra('pergunta "Qual pulseira saiu?"', /Qual pulseira saiu\?/.test(t), t.slice(0, 100));
const pr = await pedir(garcom, '/api/pronto', { mesa: '31', pulseira: true });
cobra('o aviso guarda que é pulseira', pr.j?.evento?.pulseira === true);

console.log('\n### só a dona troca o modo');
r = await pedir(garcom, '/api/comandas', { acao: 'config', modoComanda: 'mesa' });
cobra('atendimento não consegue', r.status === 403 && (await painel()).modoComanda === 'pulseira');
r = await pedir(dona, '/api/comandas', { acao: 'config', modoComanda: 'xis' });
cobra('modo inválido recusado', r.status === 400);
r = await pedir(dona, '/api/comandas', { acao: 'config', mesasQtd: 12 });
cobra('mudar só as mesas não zera o modo', r.status === 200 && (await painel()).modoComanda === 'pulseira' && (await painel()).mesasQtd === 12);
r = await pedir(dona, '/api/comandas', { acao: 'config', modoComanda: 'mesa' });
cobra('a dona troca pra mesa', r.status === 200 && (await painel()).modoComanda === 'mesa');
cobra('e o resto do painel continua lá (cardápio)', (await painel()).cardapio?.length === 1);

console.log('\n### no modo MESA tudo igual ao de sempre');
r = await pedir(garcom, '/api/comandas', { acao: 'abrir', mesa: '5', pessoas: 2 });
cobra('abre mesa sem nome nem telefone', r.status === 200 && !r.j?.comanda?.pulseira && !r.j?.comanda?.telefone);
r = await pedir(garcom, '/api/comandas', { acao: 'abrir', mesa: '5', pessoas: 2 });
cobra('mesa aberta devolve a mesma comanda (jaExistia)', r.status === 200 && r.j?.jaExistia === true);
await garcom.reload({ waitUntil: 'domcontentloaded' }); await garcom.waitForTimeout(3200);
await tocar(garcom, 'Comandas'); await garcom.waitForTimeout(1500);
t = await corpoTxt(garcom);
cobra('a tela volta a mostrar mesas', /mesas? ocupadas? de 12/i.test(t) && (await garcom.locator('[data-nova-comanda]').count()) === 0, t.slice(0, 120));

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} FALHA(S)`);
process.exit(ruim ? 1 : 0);
