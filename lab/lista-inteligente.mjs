// "DEIXE A LISTA DE COMPRAS MAIS INTELIGENTE."
//
// O que os dados dela mostraram: 51 de 52 itens só MARCADOS como comprados
// (quase nunca lançados), só 8 de 52 com quantidade, 40 nomes diferentes em 52
// itens (ela repõe sempre as mesmas coisas) — e o app já sabia o que acabou no
// estoque e quem vende mais barato, mas a lista não usava nada disso.
//
// O QUE ESTE TESTE GUARDA:
//   - A FRASE: "2 fardos de heineken, limão e 3 sacos de gelo" vira três itens
//     com quantidade, e o que já está na lista não repete (só ganha a
//     quantidade nova).
//   - O QUE ESTÁ FALTANDO: acabou no estoque, está acabando, e o que ela
//     compra sempre e já passou da hora — sem repetir o que já está na lista
//     dela nem na da cozinha, sem sugerir o que o estoque diz que tem, e sem
//     insistir no que ela parou de comprar. "Agora não" esconde por 7 dias.
//   - QUANTO: pelo consumo do estoque, pelo mínimo, ou o mesmo da última compra.
//   - CADA ITEM DIZ O QUE SE SABE: acabou/dura quanto, onde sai mais barato.
//   - ONDE COMPRAR: separado por fornecedor, com a mensagem do WhatsApp e a
//     soma só do que está na mesma unidade do preço.
//   - UM TOQUE MARCA COMPRADO (com desfazer); lançar a compra é opcional.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dias = (n) => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const saida = (qtd, n) => ({ id: `m${Math.random().toString(36).slice(2, 8)}`, tipo: 'saida', qtd, motivo: 'Consumo', data: dias(n), ts: Date.now() - n * 864e5, saldoDepois: 0 });
const item = (id, nome, unidade, saldo, extra = {}) => ({ id, nome, unidade, saldo: String(saldo), minimo: '0', custo: '5', categoria: 'Cozinha', movimentos: [], ...extra });
const compra = (id, n, produto, fornecedor, quantidade, valorUnit, extra = {}) => ({ id, data: dias(n), produto, fornecedor, quantidade, valorUnit, pago: 'Sim', categoria: 'Cozinha', ...extra });

// ---------------------------------------------------------------- sem tela
console.log('\n### A FRASE (sem tela)');
await import('./sem-extensao.mjs');
const L = await import('../lib/listaInteligente.js');
const conhecidos = L.nomesConhecidos({ estoque: [{ id: 'hei', nome: 'Heineken long neck', categoria: 'Bebidas' }, { id: 'lim', nome: 'Limão' }, { id: 'pa', nome: 'Pão de alho e ervas' }] });
const ent = (t) => JSON.stringify(L.entenderItens(t, conhecidos).map((x) => [x.nome, x.quantidade]));
cobra('"2 fardos de heineken, limão e gelo" -> três, com a quantidade na frente', ent('2 fardos de heineken, limão e gelo') === JSON.stringify([['Heineken', '2 fardos'], ['Limão', ''], ['Gelo', '']]), ent('2 fardos de heineken, limão e gelo'));
cobra('"comprar 3kg de carne e uma caixa de limões": tira o "comprar", lê "3kg" e "uma", e limões é o Limão', ent('comprar 3kg de carne e uma caixa de limões') === JSON.stringify([['Carne', '3 kg'], ['Limão', '1 caixa']]), ent('comprar 3kg de carne e uma caixa de limões'));
cobra('o "e" de um nome que já existe não corta ("Pão de alho e ervas")', ent('pão de alho e ervas') === JSON.stringify([['Pão de alho e ervas', '']]), ent('pão de alho e ervas'));
cobra('embalagem no fim vale ("heineken 2 fardos"); medida no fim é o produto ("Coca 2L")', ent('heineken 2 fardos') === JSON.stringify([['Heineken', '2 fardos']]) && ent('Coca 2L') === JSON.stringify([['Coca 2L', '']]), `${ent('heineken 2 fardos')} ${ent('Coca 2L')}`);
cobra('"falta o carvão" e "meio kg de queijo"', ent('falta o carvão') === JSON.stringify([['Carvão', '']]) && ent('meio kg de queijo') === JSON.stringify([['Queijo', 'meio kg']]), `${ent('falta o carvão')} ${ent('meio kg de queijo')}`);
const junta = L.juntarNaLista([{ id: 'a', nome: 'Heineken long neck', quantidade: '', comprado: false }, { id: 'b', nome: 'Gelo', comprado: true }], [{ nome: 'heineken', quantidade: '2 fardos' }, { nome: 'Gelo', quantidade: '' }, { nome: 'Gelo', quantidade: '3 sacos' }], { estoque: [{ id: 'hei', nome: 'Heineken long neck', unidade: 'un' }] });
cobra('"heineken" é a Heineken long neck que já está aberta: não repete, ganha a quantidade', junta.itens.filter((i) => /heineken/i.test(i.nome)).length === 1 && junta.itens.find((i) => i.id === 'a').quantidade === '2 fardos', JSON.stringify(junta.itens));
cobra('o Gelo comprado não conta (entra de novo) — e o segundo Gelo da mesma frase não duplica', junta.adicionados.join() === 'Gelo' && junta.itens.filter((i) => i.nome === 'Gelo' && !i.comprado).length === 1 && junta.itens.find((i) => i.nome === 'Gelo' && !i.comprado).quantidade === '3 sacos', JSON.stringify(junta));
const rit = L.ritmoDeCompra([dias(30), dias(20), dias(10)], HOJE);
cobra('ritmo: comprou há 30, 20 e 10 dias -> a cada 10, a última há 10', rit && rit.intervalo === 10 && rit.desde === 10 && rit.vezes === 3, JSON.stringify(rit));
cobra('ritmo: duas compras só não é ritmo', L.ritmoDeCompra([dias(20), dias(10)], HOJE) === null);

// ---------------------------------------------------------------- a tela
const p0 = await painel();
await gravar({ ...p0,
  estoque: [
    item('hei', 'Heineken long neck', 'un', 0, { minimo: '24', categoria: 'Bebidas', movimentos: [saida(12, 3), saida(12, 10), saida(12, 20)] }),
    item('lim', 'Limão', 'kg', 1, { movimentos: [saida(1, 1), saida(1, 2), saida(1, 4), saida(1, 6)] }),
    item('gelo', 'Gelo', 'saco', 40, { categoria: 'Outros', movimentos: [saida(2, 2)] }),
    item('carne', 'Carne', 'kg', 0),
    item('oleo', 'Óleo', 'L', 0, { minimo: '2' }),
    item('cebola', 'Cebola', 'kg', 3, { movimentos: [saida(9, 9)] }),
    item('vela', 'Vela', 'un', 0, { categoria: 'Outros' }),
    item('arroz', 'Arroz', 'kg', 50),
  ],
  cardapio: [{ id: 'c1', nome: 'A Favorita', categoria: 'Porções', preco: '79,99', ativo: true }],
  fichas: [{ cardapioId: 'c1', itens: [{ estoqueId: 'carne', qtd: '300', unidade: 'g' }] }],
  compras: [
    compra('h1', 9, 'Heineken long neck', 'Ambev', '2', '84', { estoqueId: 'hei', conteudo: '12', conteudoUnid: 'un', categoria: 'Bebidas' }),
    compra('h2', 40, 'Heineken long neck', 'Komprão', '24', '6', { estoqueId: 'hei', categoria: 'Bebidas' }),
    compra('g1', 30, 'Guardanapo', 'Atacadão', '5', '4', { categoria: 'Descartáveis/Apoio' }),
    compra('g2', 20, 'Guardanapo', 'Atacadão', '5', '4', { categoria: 'Descartáveis/Apoio' }),
    compra('g3', 10, 'Guardanapo', 'Atacadão', '5', '4', { categoria: 'Descartáveis/Apoio' }),
    compra('v1', 22, 'Vela', 'Mercado', '10', '2', { estoqueId: 'vela', categoria: 'Outros' }),
    compra('v2', 15, 'Vela', 'Mercado', '10', '2', { estoqueId: 'vela', categoria: 'Outros' }),
    compra('v3', 8, 'Vela', 'Mercado', '10', '2', { estoqueId: 'vela', categoria: 'Outros' }),
    // Arroz: compra sempre e está na hora, mas o estoque diz que tem 50 kg.
    compra('a1', 30, 'Arroz', 'Atacadão', '5', '6', { estoqueId: 'arroz' }),
    compra('a2', 20, 'Arroz', 'Atacadão', '5', '6', { estoqueId: 'arroz' }),
    compra('a3', 10, 'Arroz', 'Atacadão', '5', '6', { estoqueId: 'arroz' }),
    // Carvão: comprava a cada 4 dias e parou há 41 — não insiste.
    compra('k1', 50, 'Carvão', 'Posto', '2', '20'),
    compra('k2', 45, 'Carvão', 'Posto', '2', '20'),
    compra('k3', 41, 'Carvão', 'Posto', '2', '20'),
  ],
  cotacoes: [],
  listaCompras: [
    { id: 'l1', nome: 'Heineken', quantidade: '24', categoria: 'Bebidas', comprado: false, criadoEm: Date.now() - 3600e3 },
    { id: 'l2', nome: 'Limão', quantidade: '', categoria: '', comprado: false, criadoEm: Date.now() - 3600e3 },
    { id: 'l3', nome: 'Azeite', quantidade: '1', categoria: 'Cozinha', comprado: false, criadoEm: Date.now() - 3600e3 },
    { id: 'l4', nome: 'Gelo', quantidade: '', categoria: '', comprado: true, compradoEm: Date.now() - 864e5, criadoEm: Date.now() - 2 * 864e5 },
  ],
  // A cozinha já pediu Carne: não aparece de novo como sugestão.
  listaCozinha: [{ id: 'z1', nome: 'Carne', quantidade: '', categoria: '', comprado: false, criadoEm: Date.now() }],
  listasModelo: [], receitas: [], despesas: [], diario: [],
});

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 420, height: 2400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
pg.on('dialog', (d) => d.accept());
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
const abrirLista = async () => { await clicar('Abastecimento'); await pg.waitForTimeout(2200); await clicar('Lista de Compras'); await pg.waitForTimeout(1200); };
await abrirLista();
const txt = async (sel) => limpa(await pg.locator(sel).first().innerText().catch(() => ''));
const sugs = () => pg.$$eval('[data-sugestao]', (els) => els.map((e) => e.getAttribute('data-sugestao')));
const lista = async () => ((await painel()).listaCompras || []);
const aberto = async (nome) => (await lista()).find((i) => i.nome === nome && !i.comprado);

console.log('\n### O QUE ESTÁ FALTANDO');
cobra('o quadro aparece na "Minha lista"', (await pg.locator('[data-sugestoes]').count()) === 1);
cobra('na ordem: acabou (Óleo), acabando (Cebola), passou da hora (Vela, depois Guardanapo)', JSON.stringify(await sugs()) === JSON.stringify(['i:oleo', 'i:cebola', 'i:vela', 'p:guardanapo']), JSON.stringify(await sugs()));
cobra('fora: o que já está na lista (Heineken, Limão), o que a cozinha pediu (Carne), o que o estoque diz que tem (Arroz) e o que ela parou de comprar (Carvão)', !(await sugs()).some((k) => ['i:hei', 'i:lim', 'i:carne', 'i:arroz', 'p:carvao'].includes(k)));
cobra('Óleo: "Acabou no estoque" e 2 L pra chegar no mínimo', /Acabou no estoque/.test(await txt('[data-sugestao="i:oleo"]')) && /Óleo · 2 L/.test(await txt('[data-sugestao="i:oleo"]')) && /pra chegar no mínimo/.test(await txt('[data-sugestao="i:oleo"]')), await txt('[data-sugestao="i:oleo"]'));
cobra('Cebola: dura uns 3 dias; 4 kg dá pra uns 7 dias', /Dura só uns 3 dia/.test(await txt('[data-sugestao="i:cebola"]')) && /4 kg: dá pra uns 7 dias/.test(await txt('[data-sugestao="i:cebola"]')), await txt('[data-sugestao="i:cebola"]'));
cobra('Vela: "a cada uns 7 dias; a última foi há 8 dias", 10 un como na última compra', /a cada uns 7 dias; a última foi há 8 dias/.test(await txt('[data-sugestao="i:vela"]')) && /10 un: o mesmo da última compra/.test(await txt('[data-sugestao="i:vela"]')), await txt('[data-sugestao="i:vela"]'));
cobra('Guardanapo: a cada 10 dias, e onde sai (R$ 4,00 no Atacadão)', /a cada uns 10 dias/.test(await txt('[data-sugestao="p:guardanapo"]')) && /R\$ 4,00 no Atacadão/.test(await txt('[data-sugestao="p:guardanapo"]')), await txt('[data-sugestao="p:guardanapo"]'));
cobra('as cores dizem a urgência: vermelho, amarelo, azul', JSON.stringify(await pg.$$eval('[data-sugestao]', (els) => els.map((e) => e.getAttribute('data-sug-tipo')))) === JSON.stringify(['acabou', 'acabando', 'ritmo', 'ritmo']));

await pg.locator('[data-sugestao="i:oleo"] [data-sug-por]').click();
await pg.waitForTimeout(900);
const oleo = await aberto('Óleo');
cobra('"+ Lista" põe o Óleo com a quantidade sugerida', oleo && oleo.quantidade === '2 L', JSON.stringify(oleo));
cobra('e ele sai das sugestões', !(await sugs()).includes('i:oleo'), JSON.stringify(await sugs()));
await pg.locator('[data-sugestao="p:guardanapo"] [data-sug-adiar]').click();
await pg.waitForTimeout(500);
cobra('"agora não" tira o Guardanapo sem pôr na lista', !(await sugs()).includes('p:guardanapo') && !(await aberto('Guardanapo')), JSON.stringify(await sugs()));
const adiados = await pg.evaluate(() => JSON.parse(localStorage.getItem('picoos-lista-adiados') || '{}'));
cobra('e lembra por 7 dias (até daqui a 6)', adiados['p:guardanapo'] === (() => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 6); return d.toISOString().slice(0, 10); })(), JSON.stringify(adiados));
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3800);
await abrirLista();
cobra('depois de recarregar, o Guardanapo continua escondido', JSON.stringify(await sugs()) === JSON.stringify(['i:cebola', 'i:vela']), JSON.stringify(await sugs()));
await pg.locator('[data-sug-todas]').click();
await pg.waitForTimeout(900);
cobra('"Pôr todas" põe Cebola (4 kg) e Vela (10 un), e o quadro some', (await aberto('Cebola'))?.quantidade === '4 kg' && (await aberto('Vela'))?.quantidade === '10 un' && (await pg.locator('[data-sugestoes]').count()) === 0, JSON.stringify((await lista()).map((i) => [i.nome, i.quantidade])));

console.log('\n### COMPRAS DE SEMPRE (um toque)');
const chips = await pg.$$eval('[data-sempre-item]', (els) => els.map((e) => e.getAttribute('data-sempre-item')));
// O Guardanapo do "agora não" sai do quadro, mas continua a um toque aqui.
cobra('Arroz, Carvão e Guardanapo (os que ela compra e não estão na lista)', JSON.stringify(chips) === JSON.stringify(['i:arroz', 'p:carvao', 'p:guardanapo']), JSON.stringify(chips));
await pg.locator('[data-sempre-item="p:carvao"]').click();
await pg.waitForTimeout(800);
cobra('tocar põe o Carvão na lista', !!(await aberto('Carvão')) && !(await pg.$$eval('[data-sempre-item]', (els) => els.map((e) => e.getAttribute('data-sempre-item')))).includes('p:carvao'));

console.log('\n### CADA ITEM DIZ O QUE SE SABE');
const heiTxt = await txt('[data-item="l1"]');
cobra('Heineken: "Acabou no estoque" (vermelho)', /Acabou no estoque/.test(heiTxt), heiTxt);
cobra('Heineken: mais barato no Komprão, 14% abaixo do que pagaste no Ambev (verde)', /Mais barato no Komprão: R\$ 6,00\/un/.test(heiTxt) && /14% abaixo do que pagaste no Ambev/.test(heiTxt), heiTxt);
cobra('Limão: "Dura só uns 1 dia" e "Quanto? 4 kg — dá pra uns 7 dias"', /Dura só uns 1 dia/.test(await txt('[data-item="l2"]')) && /Quanto\? 4 kg — dá pra uns 7 dias/.test(await txt('[data-item="l2"]')), await txt('[data-item="l2"]'));
await pg.locator('[data-item="l2"] [data-usar-qtd]').click();
await pg.waitForTimeout(700);
cobra('"usar" grava 4 kg no Limão', (await aberto('Limão'))?.quantidade === '4 kg' && (await pg.locator('[data-item="l2"] [data-item-qtd]').count()) === 0);
cobra('Azeite (nada conhecido): "Cozinha", sem inventar', /Cozinha/.test(await txt('[data-item="l3"]')) && (await pg.locator('[data-item="l3"] [data-item-preco]').count()) === 0);

console.log('\n### ONDE COMPRAR');
const grupos = await pg.$$eval('[data-grupo]', (els) => els.map((e) => e.getAttribute('data-grupo')));
cobra('a Heineken vai pro Komprão (o mais barato), Vela pro Mercado, Carvão pro Posto, o resto sem fornecedor no fim', grupos[grupos.length - 1] === 'A definir' && grupos.includes('Komprão') && grupos.includes('Mercado') && grupos.includes('Posto'), JSON.stringify(grupos));
cobra('Komprão: 24 un × R$ 6,00 = ~ R$ 144,00', /R\$ 144,00/.test(await txt('[data-grupo="Komprão"] [data-grupo-total]')), await txt('[data-grupo="Komprão"]'));
const zap = decodeURIComponent((await pg.locator('[data-grupo="Komprão"] [data-pedido-whats] a').getAttribute('href')) || '');
cobra('o pedido do WhatsApp: "• 24 Heineken"', zap.startsWith('https://wa.me/?text=') && /• 24 Heineken/.test(zap), zap);
cobra('"Sem fornecedor ainda" não tem WhatsApp (pra quem?)', (await pg.locator('[data-grupo="A definir"] [data-pedido-whats]').count()) === 0 && /Sem fornecedor ainda/.test(await txt('[data-grupo="A definir"]')));

console.log('\n### A FRASE NA TELA');
await pg.locator('[data-lista-entrada] input').fill('2 fardos de heineken, limão e 3 sacos de gelo');
await pg.locator('[data-lista-entrada] input').press('Enter');
await pg.waitForTimeout(1000);
const rec = await txt('[data-lista-recado]');
cobra('o recado diz o que entrou e o que já estava', /Pus na lista: Gelo\./.test(rec) && /Heineken já estava na lista — agora com 2 fardos\./.test(rec) && /Limão já estava na lista\./.test(rec), rec);
const l = await lista();
cobra('Gelo entrou com 3 sacos; a Heineken não duplicou e virou 2 fardos; o Limão ficou com os 4 kg', l.filter((i) => !i.comprado && /heineken/i.test(i.nome)).length === 1 && (await aberto('Heineken'))?.quantidade === '2 fardos' && (await aberto('Gelo'))?.quantidade === '3 sacos' && (await aberto('Limão'))?.quantidade === '4 kg', JSON.stringify(l.map((i) => [i.nome, i.quantidade, i.comprado])));
cobra('o Gelo novo pegou a categoria do estoque (Outros)', (await aberto('Gelo'))?.categoria === 'Outros', (await aberto('Gelo'))?.categoria);
cobra('"2 fardos" não é "un": a soma do Komprão some (não chuta)', (await pg.locator('[data-grupo="Komprão"] [data-grupo-total]').count()) === 0);
cobra('o campo esvazia pra próxima', (await pg.locator('[data-lista-entrada] input').inputValue()) === '');

console.log('\n### UM TOQUE MARCA COMPRADO');
await pg.locator('[data-item="l3"] [data-check]').click();
await pg.waitForTimeout(900);
const az = (await lista()).find((i) => i.id === 'l3');
cobra('o Azeite vai direto pros comprados (sem formulário no meio)', az && az.comprado === true && !az.lancado && Number(az.compradoEm) > Date.now() - 60e3 && (await pg.locator('[data-lancar-form]').count()) === 0, JSON.stringify(az));
cobra('a barra mostra "Azeite foi pros comprados" com Desfazer', /Azeite foi pros comprados/.test(await txt('[data-desfazer-barra]')));
cobra('e fica presa embaixo da tela (perto do dedo, não lá no topo da lista)', (await pg.$eval('[data-desfazer-barra]', (e) => getComputedStyle(e).position)) === 'fixed');
await pg.locator('[data-desfazer]').click();
await pg.waitForTimeout(900);
const az2 = (await lista()).find((i) => i.id === 'l3');
cobra('"Desfazer" devolve o Azeite pra lista', az2 && az2.comprado === false && !('compradoEm' in az2) && (await pg.locator('[data-item="l3"]').count()) === 1 && (await pg.locator('[data-desfazer-barra]').count()) === 0, JSON.stringify(az2));
await pg.locator('[data-item="l3"] [data-check]').click();
await pg.waitForTimeout(900);
await pg.locator('[data-lancar-agora]').click();
await pg.waitForTimeout(900);
cobra('"Lançar a compra" abre o formulário no Azeite, nos comprados', (await pg.locator('[data-comprado="l3"] [data-lancar-form]').count()) === 1);
const form = pg.locator('[data-comprado="l3"] [data-lancar-form]');
await form.locator('input').nth(1).fill('30');
await form.locator('input').nth(2).fill('Mercado');
await form.locator('button:has-text("Lançar")').click();
await pg.waitForTimeout(1800);
const p2 = await painel();
const cAz = (p2.compras || []).find((c) => c.produto === 'Azeite');
cobra('virou compra (Azeite, Mercado, R$ 30) e o item fica "lançado"', cAz && cAz.fornecedor === 'Mercado' && cAz.valorUnit === '30' && (p2.listaCompras || []).find((i) => i.id === 'l3')?.lancado === true, JSON.stringify(cAz));
cobra('no comprado aparece "lançado" e "comprado hoje"', /lançado/.test(await txt('[data-comprado="l3"]')) && /comprado hoje/.test(await txt('[data-comprado="l3"]')), await txt('[data-comprado="l3"]'));
cobra('o Gelo de ontem: "comprado ontem" e um "lançar" à mão', /comprado ontem/.test(await txt('[data-comprado="l4"]')) && (await pg.locator('[data-comprado="l4"] [data-lancar]').count()) === 1, await txt('[data-comprado="l4"]'));

console.log('\n### A LISTA DA COZINHA');
cobra('o botão mostra quantos a cozinha pediu ("Da cozinha · 1")', /Da cozinha · 1/.test(await txt('[data-qual-lista="cozinha"]')), await txt('[data-qual-lista="cozinha"]'));
await pg.locator('[data-qual-lista="cozinha"]').click();
await pg.waitForTimeout(900);
cobra('na da cozinha não tem quadro de sugestões (as sugestões são da lista dela)', (await pg.locator('[data-sugestoes]').count()) === 0);
cobra('mas a Carne dela também diz "Acabou no estoque"', /Carne/.test(await txt('[data-item="z1"]')) && /Acabou no estoque/.test(await txt('[data-item="z1"]')), await txt('[data-item="z1"]'));
await pg.locator('[data-lista-entrada] input').fill('cebola');
await pg.locator('[data-lista-entrada] input').press('Enter');
await pg.waitForTimeout(900);
const p3 = await painel();
cobra('o que se põe aqui vai pra lista da cozinha, não pra minha', (p3.listaCozinha || []).some((i) => i.nome === 'Cebola' && !i.comprado) && (p3.listaCompras || []).filter((i) => i.nome === 'Cebola').length === 1, JSON.stringify((p3.listaCozinha || []).map((i) => i.nome)));

await b.close();
console.log(ruim ? `\n${ruim} PROBLEMA(S)` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
