// "Agora quero que olhes todo o nosso layout, avalie outros sistemas e veja o
// que podemos melhorar visualmente." — "Faz tudo".
//
// O que este teste guarda das 12 melhorias:
//   - letra BRANCA no botão azul do tema claro (e escura no escuro), e o cinza
//     fraco com contraste de leitura (4,5:1) nos dois temas;
//   - o aviso da senha 1234 é UMA linha fina, com "Trocar agora" e um ×;
//   - no celular o "Pedido pronto" mora na barra de cima, e não ocupa mais uma
//     faixa no meio da tela; no computador continua o botão de sempre;
//   - o Dashboard em camadas: Hoje (vendido hoje, mesas, caixa) e o Mês, lado a
//     lado no PC e um embaixo do outro no celular; gráfico e ranking
//     recolhidos, e ela abrir fica lembrado;
//   - porcentagem com vírgula; bloco sem nada pra dizer não aparece;
//   - o mapa de mesas mostra quanto tempo a mesa está sem pedir (30 min
//     amarela, 1 hora vermelha) e a mesa guardada pra reserva de hoje;
//   - a hora do último pedido é gravada pelo servidor (pedir mais = conta,
//     tirar = não conta);
//   - garçom e cozinha têm o menu embaixo no celular, e tudo cabe;
//   - as abas do Abastecimento quebram linha em vez de sumir pro lado;
//   - nada de emoji de aviso no lugar de ícone, e nenhuma tela vaza pro lado.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: `${MARCA}${k}`, valor: v }))) });
const lerChave = async (k) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${k}`)).json())[0]?.valor ?? null;
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const horaBR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HOJE = horaBR < 6 ? maisDias(calBR, -1) : calBR;
const ONTEM = maisDias(HOJE, -1);
const MES = HOJE.slice(0, 7);
const agora = Date.now();
const atras = (min) => new Date(agora - min * 60000).toISOString();

// Contraste WCAG entre duas cores #RRGGBB.
const lum = (hex) => {
  const h = hex.replace('#', '').trim();
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// ---------------------------------------------------------------- semente
const p0 = await painel();
await gravar([['painel', { ...p0, mesasQtd: 10, modoComanda: 'mesa',
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento', cozinha: 'Cozinha' } },
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: '1000' }],
  despesas: [{ id: 'd1', data: `${MES}-01`, categoria: 'Fornecedor', descricao: 'Bebida', valor: '396' }],
  clientes: [], estoque: [], fichas: [], compras: [], diario: [], emprestimos: [], aportes: [] }]]);
for (const p of ['venda:', 'comanda:', 'reserva:', 'caixa:', 'cortesia:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const venda = (id, data, total) => [`venda:${id}`, { id, data, mesa: '1', total, pessoas: 2, pessoasContadas: true, fechadaEm: `${data}T23:00:00Z`, itens: [{ nome: 'Heineken', qtd: 1, preco: total }] }];
const comanda = (mesa, extra) => [`comanda:m${mesa}`, { id: `m${mesa}`, mesa: String(mesa), pessoas: 2, status: 'aberta', abertaEm: atras(150), itens: [{ id: `i${mesa}`, cardapioId: 'hk', nome: 'Heineken', qtd: 2, preco: 14 }], ...extra }];
await gravar([
  venda('v1', HOJE, 100), venda('v2', HOJE, 50.5), venda('v3', ONTEM, 999),
  comanda(2, { pedidoEm: atras(70) }), // vermelha: 1h10 sem pedir
  comanda(3, { pedidoEm: atras(35) }), // amarela
  comanda(5, { pedidoEm: atras(5) }), // acabou de pedir
  comanda(6, {}), // de antes do app saber a hora do pedido: não pinta
  comanda(8, { abertaEm: atras(45), itens: [] }), // sentou há 45 min e não pediu nada: amarela
  comanda(9, { pedidoEm: atras(90) }), // pro teste do servidor
  ['reserva:rsv1', { id: 'rsv1', nome: 'Carlos Mendes', pessoas: 2, data: HOJE, hora: '19:30', mesa: '4' }],
  ['reserva:rsv2', { id: 'rsv2', nome: 'Amanhã', pessoas: 4, data: maisDias(HOJE, 1), hora: '20:00', mesa: '7' }],
]);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async (opts) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...opts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/status of 40/.test(x)) { console.log('[console]', x.slice(0, 160)); ruim++; } });
  pg.on('dialog', (d) => d.accept());
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
  return pg;
};
const entrar = async (pg, papel, senha) => {
  await pg.locator('select[data-quem]').selectOption(papel);
  await pg.locator('input[type="password"]').fill(senha);
  await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(4000);
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* sem json */ } return { status: r.status, j };
}, { url, corpo });
const vaza = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const EMOJI_AVISO = /⚠️|⚠|🍽|📡|📲|🔔/;
const CEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

// ---------------------------------------------------------------- cores
console.log('\n### AS CORES');
const rua = await novo(CEL);
const cores = await rua.evaluate(() => {
  const h = document.documentElement;
  const ler = () => {
    const cs = getComputedStyle(h);
    const v = (n) => cs.getPropertyValue(n).trim();
    const bt = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entrar');
    return { faint: v('--c-faint'), muted: v('--c-muted'), panel: v('--c-panel'), onAccent: v('--c-on-accent'), botao: bt ? getComputedStyle(bt).color : '' };
  };
  const antes = h.getAttribute('data-theme');
  h.setAttribute('data-theme', 'escuro'); const escuro = ler();
  h.setAttribute('data-theme', 'claro'); const claro = ler();
  const porCor = {};
  for (const c of ['verde', 'laranja', 'turquesa', 'roxo', 'rosa']) {
    h.setAttribute('data-cor', c);
    porCor[c] = getComputedStyle(h).getPropertyValue('--c-accent').trim();
  }
  h.removeAttribute('data-cor');
  if (antes == null) h.removeAttribute('data-theme'); else h.setAttribute('data-theme', antes);
  return { escuro, claro, porCor };
});
cobra('no tema claro a letra do botão principal é branca', cores.claro.botao === 'rgb(255, 255, 255)', cores.claro.botao);
cobra('no tema escuro a letra do botão principal é escura', cores.escuro.botao === 'rgb(6, 16, 31)', cores.escuro.botao);
const cFracoClaro = contraste(cores.claro.faint, '#FFFFFF');
const cFracoEscuro = contraste(cores.escuro.faint, cores.escuro.panel);
cobra('cinza fraco do claro dá pra ler no branco (≥ 4,5)', cFracoClaro >= 4.5, `${cores.claro.faint} ${cFracoClaro.toFixed(2)}`);
cobra('cinza fraco do escuro dá pra ler no cartão (≥ 4,5)', cFracoEscuro >= 4.5, `${cores.escuro.faint} ${cFracoEscuro.toFixed(2)}`);
const fracas = Object.entries(cores.porCor).filter(([, hex]) => /^#/.test(hex) && contraste(hex, '#FFFFFF') < 4.5);
cobra('toda cor de destaque do claro aguenta letra branca (≥ 4,5)', Object.keys(cores.porCor).length === 5 && fracas.length === 0, JSON.stringify(cores.porCor));

// ---------------------------------------------------------------- dona no celular
console.log('\n### A DONA NO CELULAR');
const dona = await novo(CEL);
await entrar(dona, 'dona', 'Teste@123');
await dona.waitForTimeout(1500);
const aviso = dona.locator('[data-aviso-senha]');
const caixaAviso = await aviso.boundingBox().catch(() => null);
const textoAviso = limpa(await aviso.innerText().catch(() => ''));
cobra('o aviso da senha aparece', !!caixaAviso, textoAviso);
cobra('o aviso da senha é uma linha fina (≤ 48px)', !!caixaAviso && caixaAviso.height <= 48, caixaAviso ? `${Math.round(caixaAviso.height)}px` : '');
cobra('o aviso diz "senha 1234" e tem "Trocar agora"', /senha 1234/.test(textoAviso) && /Trocar agora/.test(textoAviso), textoAviso);
await aviso.locator('button[aria-label="Depois"]').click(); await dona.waitForTimeout(400);
cobra('o × esconde o aviso', (await dona.locator('[data-aviso-senha]').count()) === 0);

const topo = await dona.locator('[data-pronto-topo]').boundingBox().catch(() => null);
cobra('o Pedido pronto está na barra de cima', !!topo && topo.y < 70 && topo.width > 0, topo ? `y=${Math.round(topo.y)}` : 'não achou');
const faixa = await dona.evaluate(() => [...document.querySelectorAll('button')].filter((x) => !x.hasAttribute('data-pronto-topo') && /Pedido pronto/.test(x.innerText || '') && x.getBoundingClientRect().width > 0).length);
cobra('e não tem mais a faixa "Pedido pronto" no meio da tela', faixa === 0, `${faixa}`);
await dona.locator('[data-pronto-topo]').click(); await dona.waitForTimeout(500);
cobra('tocar no botão de cima abre "Qual mesa saiu?"', /Qual mesa saiu\?/.test(await dona.locator('body').innerText()));
await dona.locator('[data-pronto-topo]').click(); await dona.waitForTimeout(400);

const camadas = await dona.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top + scrollY, bottom: b.bottom + scrollY, left: b.left, right: b.right }; };
  return { hoje: r('[data-camada="hoje"]'), mes: r('[data-camada="mes"]') };
});
cobra('as camadas Hoje e Mês existem', !!camadas.hoje && !!camadas.mes);
cobra('no celular o Mês vem embaixo do Hoje', !!camadas.hoje && !!camadas.mes && camadas.mes.top >= camadas.hoje.bottom - 1, JSON.stringify(camadas));
const vendido = limpa(await dona.locator('[data-tile="vendido"]').innerText().catch(() => ''));
cobra('"Vendido hoje" é a soma só das vendas de hoje (R$ 150,50)', /150,50/.test(vendido) && !/999/.test(vendido), vendido);
const mesas = limpa(await dona.locator('[data-tile="mesas"]').innerText().catch(() => ''));
cobra('"Mesas abertas" conta as 6 mesas', /\b6\b/.test(mesas), mesas);
const tiles = await dona.evaluate(() => [...document.querySelectorAll('[data-tile]')].map((e) => ({ t: e.getAttribute('data-tile'), corta: e.scrollWidth > e.clientWidth + 1 })));
cobra('nenhum quadrinho do Hoje corta o texto', tiles.length === 3 && tiles.every((x) => !x.corta), JSON.stringify(tiles));
const mes = limpa(await dona.locator('[data-camada="mes"]').innerText());
cobra('a margem sai com vírgula (60,4%)', /60,4\s?%/.test(mes), (mes.match(/Margem.{0,20}/i) || [''])[0]);
cobra('sem empréstimo/aporte, não aparece "Saldo Final"', !/Saldo Final/i.test(mes));
cobra('sem nada saindo sem vender, o bloco não aparece', (await dona.locator('[data-balde]').count()) === 0);
cobra('gráfico e ranking começam recolhidos', (await dona.locator('[data-mais-vendidos]').count()) === 0 && !(await dona.locator('[data-detalhes-mes]').evaluate((e) => e.open)));
await dona.locator('[data-detalhes-mes] > summary').click(); await dona.waitForTimeout(600);
cobra('abrindo, aparece "Mais vendidos"', (await dona.locator('[data-mais-vendidos]').count()) === 1);
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4000);
cobra('e continua aberto depois de recarregar', (await dona.locator('[data-mais-vendidos]').count()) === 1 && await dona.locator('[data-detalhes-mes]').evaluate((e) => e.open).catch(() => false));
cobra('o Dashboard não vaza pro lado no celular', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);
cobra('sem emoji de aviso no Dashboard', !EMOJI_AVISO.test(await dona.locator('body').innerText()));

// Abastecimento: as abas quebram linha, nenhuma fica escondida pro lado.
await dona.evaluate(() => localStorage.setItem('picoos-tab', 'abastecimento'));
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4500);
const abas = await dona.evaluate(() => [...document.querySelectorAll('[data-abas]')].map((e) => {
  const caixa = e.getBoundingClientRect();
  const fora = [...e.querySelectorAll('button')].filter((x) => { const r = x.getBoundingClientRect(); return r.left < caixa.left - 1 || r.right > caixa.right + 1 || r.right > window.innerWidth; }).map((x) => x.innerText);
  return { nivel: e.getAttribute('data-abas'), botoes: e.querySelectorAll('button').length, sobra: e.scrollWidth - e.clientWidth, fora };
}));
cobra('o Abastecimento tem as abas de cima e as de dentro', abas.some((a) => a.nivel === '1') && abas.some((a) => a.nivel === '2'), JSON.stringify(abas.map((a) => a.nivel)));
cobra('nenhuma aba some pro lado no celular', abas.length > 0 && abas.every((a) => a.sobra <= 1 && a.fora.length === 0), JSON.stringify(abas));
const linhas1 = await dona.evaluate(() => { const e = document.querySelector('[data-abas="1"]'); return e ? new Set([...e.querySelectorAll('button')].map((x) => Math.round(x.getBoundingClientRect().top))).size : 0; });
cobra('as abas de cima cabem em no máximo 2 linhas', linhas1 >= 1 && linhas1 <= 2, `${linhas1} linha(s)`);
cobra('o Abastecimento não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

// ---------------------------------------------------------------- dona no computador
console.log('\n### A DONA NO COMPUTADOR');
const pc = await novo({ viewport: { width: 1366, height: 900 } });
await entrar(pc, 'dona', 'Teste@123');
await pc.waitForTimeout(1500);
const lado = await pc.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, left: b.left, right: b.right, w: b.width }; };
  return { hoje: r('[data-camada="hoje"]'), mes: r('[data-camada="mes"]') };
});
cobra('no computador Hoje e Mês ficam lado a lado', !!lado.hoje && !!lado.mes && Math.abs(lado.hoje.top - lado.mes.top) < 4 && lado.hoje.right <= lado.mes.left + 1 && lado.hoje.w > 300, JSON.stringify(lado));
cobra('no computador o botão "Pedido pronto" continua à vista', (await pc.locator('button:has-text("Pedido pronto"):visible').count()) >= 1);

// ---------------------------------------------------------------- garçom
console.log('\n### O GARÇOM NO CELULAR');
const g = await novo(CEL);
await entrar(g, 'garcom', '1234');
const nav = await g.evaluate(() => {
  const n = document.querySelector('nav[data-abas-equipe]');
  if (!n) return null;
  const r = n.getBoundingClientRect();
  const bts = [...n.querySelectorAll('[data-aba-equipe]')].map((x) => { const b = x.getBoundingClientRect(); return { v: x.getAttribute('data-aba-equipe'), l: b.left, r: b.right, vis: b.width > 0 }; });
  return { pos: getComputedStyle(n).position, bottom: r.bottom, alto: window.innerHeight, bts, sobra: n.scrollWidth - n.clientWidth };
});
cobra('o garçom tem o menu embaixo', !!nav && nav.pos === 'fixed' && Math.abs(nav.bottom - nav.alto) <= 1, JSON.stringify(nav && { pos: nav.pos, bottom: nav.bottom, alto: nav.alto }));
cobra('as 6 telas do garçom cabem no menu', !!nav && nav.bts.length === 6 && nav.sobra <= 1 && nav.bts.every((x) => x.vis && x.l >= -1 && x.r <= 391), JSON.stringify(nav && nav.bts.map((x) => x.v)));
cobra('o garçom também tem o Pedido pronto lá em cima', !!(await g.locator('[data-pronto-topo]').boundingBox().catch(() => null)));
await g.locator('[data-aba-equipe="comandas"]').click(); await g.waitForTimeout(2500);
cobra('o menu de baixo leva pras Comandas', (await g.locator('[data-mapa-mesas]').count()) === 1);
const mapa = await g.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-mapa-mesas] [data-mesa]')].map((x) => [x.getAttribute('data-mesa'), {
  parado: x.getAttribute('data-parado') || '', reservada: x.getAttribute('data-reservada') || '', primeira: (x.innerText || '').split('\n')[0].trim().toLowerCase(), txt: (x.innerText || '').replace(/\s+/g, ' ').trim(),
}])));
cobra('mesa 2 (1h10 sem pedir) fica vermelha', mapa['2']?.parado === 'vermelho' && /1h10 sem pedir/.test(mapa['2']?.txt || ''), JSON.stringify(mapa['2']));
cobra('mesa 3 (35 min) fica amarela', mapa['3']?.parado === 'amarelo' && /3[5-6] min sem pedir/.test(mapa['3']?.txt || ''), JSON.stringify(mapa['3']));
cobra('mesa 8 (sentou há 45 min e não pediu) fica amarela', mapa['8']?.parado === 'amarelo', JSON.stringify(mapa['8']));
cobra('mesa 5 (pediu agora) não pinta', mapa['5'] && !mapa['5'].parado, JSON.stringify(mapa['5']));
cobra('mesa 6 (comanda antiga, sem hora do pedido) não pinta', mapa['6'] && !mapa['6'].parado, JSON.stringify(mapa['6']));
cobra('as mesas ocupadas continuam começando por "ocupada"', ['2', '3', '5', '6', '8'].every((m) => mapa[m]?.primeira === 'ocupada'), JSON.stringify(['2', '3', '5', '6', '8'].map((m) => mapa[m]?.primeira)));
cobra('mesa 4 aparece guardada pra reserva das 19:30', mapa['4']?.reservada === '1' && mapa['4']?.primeira === 'reservada' && /19:30/.test(mapa['4']?.txt || '') && /Carlos/.test(mapa['4']?.txt || ''), JSON.stringify(mapa['4']));
cobra('reserva de amanhã não marca a mesa 7 hoje', mapa['7'] && !mapa['7'].reservada && mapa['7'].primeira === 'livre', JSON.stringify(mapa['7']));
cobra('a legenda das cores aparece', /30 min sem pedir/.test(await g.locator('[data-legenda-mesas]').innerText().catch(() => '')));
cobra('as Comandas não vazam pro lado', (await vaza(g)) <= 0, `${await vaza(g)}px`);
cobra('sem emoji de aviso na tela do garçom', !EMOJI_AVISO.test(await g.locator('body').innerText()));

console.log('\n### O SERVIDOR GUARDA A HORA DO ÚLTIMO PEDIDO');
const recente = (iso) => !!iso && Date.now() - Date.parse(iso) < 60000;
const VELHO = atras(90);
await pedir(g, '/api/comandas', { acao: 'setQtd', comandaId: 'm9', itemId: 'i9', qtd: 1 });
let c9 = await lerChave('comanda:m9');
cobra('tirar um item não conta como pedido', c9?.itens?.[0]?.qtd === 1 && c9?.pedidoEm && !recente(c9.pedidoEm), c9?.pedidoEm);
await pedir(g, '/api/comandas', { acao: 'setQtd', comandaId: 'm9', itemId: 'i9', qtd: 3 });
c9 = await lerChave('comanda:m9');
cobra('"mais um" (aumentar a quantidade) conta como pedido', c9?.itens?.[0]?.qtd === 3 && recente(c9?.pedidoEm), c9?.pedidoEm);
await gravar([['comanda:m9', { ...c9, pedidoEm: VELHO }]]);
cobra('(a hora volta pra trás antes do próximo passo)', (await lerChave('comanda:m9'))?.pedidoEm === VELHO);
await pedir(g, '/api/comandas', { acao: 'add', comandaId: 'm9', cardapioId: 'hk' });
c9 = await lerChave('comanda:m9');
cobra('adicionar produto conta como pedido', recente(c9?.pedidoEm), c9?.pedidoEm);

console.log('\n### A MESA GUARDADA NA RESERVA');
const r1 = await pedir(dona, '/api/reservas', { nome: 'Teste da mesa', data: HOJE, hora: '21:00', pessoas: 3, mesa: ' 1 2;<b>' });
const salvas = (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}reserva:*`)).json()).map((r) => r.valor);
const nova = salvas.find((x) => x && x.nome === 'Teste da mesa');
cobra('a reserva guarda a mesa, só com letra e número', r1.status === 200 && nova?.mesa === '12b', JSON.stringify(nova?.mesa));
const r2 = await pedir(dona, '/api/reservas', { nome: 'Sem mesa', data: HOJE, hora: '21:00', pessoas: 2 });
const sem = (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}reserva:*`)).json()).map((r) => r.valor).find((x) => x && x.nome === 'Sem mesa');
cobra('mesa é opcional (reserva sem mesa salva igual)', r2.status === 200 && sem && sem.mesa === '', JSON.stringify(sem?.mesa));
const rg = await pedir(g, '/api/reservas', { nome: 'Garçom tentando', data: HOJE, mesa: '3' });
cobra('o garçom continua sem poder criar reserva', rg.status === 401);

console.log('\n### A COZINHA NO CELULAR, E O GARÇOM NO COMPUTADOR');
const coz = await novo(CEL);
await entrar(coz, 'cozinha', '1234');
const navC = await coz.evaluate(() => {
  const n = document.querySelector('nav[data-abas-equipe]');
  if (!n) return null;
  const bts = [...n.querySelectorAll('[data-aba-equipe]')].map((x) => { const b = x.getBoundingClientRect(); return { l: b.left, r: b.right }; });
  return { pos: getComputedStyle(n).position, n: bts.length, sobra: n.scrollWidth - n.clientWidth, cabe: bts.every((x) => x.l >= -1 && x.r <= window.innerWidth + 1) };
});
cobra('a cozinha tem o menu embaixo e tudo cabe', !!navC && navC.pos === 'fixed' && navC.n === 7 && navC.sobra <= 1 && navC.cabe, JSON.stringify(navC));
cobra('a tela da cozinha não vaza pro lado', (await vaza(coz)) <= 0, `${await vaza(coz)}px`);
const gpc = await novo({ viewport: { width: 1280, height: 860 } });
await entrar(gpc, 'garcom', '1234');
const posPC = await gpc.evaluate(() => { const n = document.querySelector('nav[data-abas-equipe]'); return n ? getComputedStyle(n).position : null; });
cobra('no computador o menu do garçom fica em cima, não preso embaixo', posPC && posPC !== 'fixed', posPC);

await b.close();
console.log(`\n${ruim === 0 ? 'TUDO OK' : `${ruim} PROBLEMA(S)`}`);
process.exit(ruim ? 1 : 0);
