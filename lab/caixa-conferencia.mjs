// "TEM SIDO BEM DIFÍCIL ACHAR OS FUROS NA HORA DE FECHAR O CAIXA, TEM SEMPRE
// FECHADO COM MAIS E EU ACABO NÃO ACHANDO AONDE ESTÁ O ERRO."
//
// O QUE ESTE TESTE GUARDA (inspirado no que Toast, Square e os sistemas
// brasileiros de caixa fazem):
//
//   - CONFERÊNCIA FORMA POR FORMA: dinheiro, Pix, crédito, débito — sistema ×
//     maquininha/banco. Antes só a gaveta era conferida, e o bar é quase todo
//     Pix e cartão.
//   - O DETETIVE: sobra no Pix + falta igual no Débito = forma trocada, com a
//     conta suspeita; sobra do tamanho de um fiado em aberto; dos 10% de uma
//     conta sem serviço; falta do tamanho do fundo de troco; conta aberta que
//     já recebeu parcial.
//   - SANGRIA E SUPRIMENTO entram na conta da gaveta, com motivo, e só a dona
//     apaga.
//   - O EXTRATO linha por linha, com filtro por forma e a soma.
//   - CONTAR POR NOTA soma sozinho.
//   - CONFERIR DEPOIS: a dona digita a maquininha no caixa já fechado.
//   - O PADRÃO das noites: em que forma a diferença mora.
//   - E O ATENDIMENTO não vê as pistas (citam cliente de fiado) nem apaga nada.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarLinhas = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: `${MARCA}${k}`, valor: v }))) });
const caixas = async () => (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}caixa:*`)).json()).map((x) => x.valor);

// ---------------------------------------------------------------------------
console.log('\n### AS REGRAS DO DETETIVE (sem tela)');
const L = await import('../lib/caixaConferencia.js');
const esp = L.esperadoPorForma({ saldoInicial: 100, movimentos: [{ tipo: 'sangria', valor: 30 }, { tipo: 'suprimento', valor: 20 }] }, { Dinheiro: 50, Pix: 10, 'Crédito': 5, 'Débito': 0 }, { Dinheiro: 0, Pix: 7 });
cobra('gaveta = fundo + dinheiro + troco posto − sangria (100+50+20−30 = 140)', esp.Dinheiro === 140 && esp.Pix === 17, JSON.stringify(esp));
const lc = L.limparConferido({ Dinheiro: '1.234,50', Pix: '', 'Crédito': '0', 'Débito': null });
cobra('em branco não é zero; "1.234,50" vira 1234.5; "0" é zero', lc.Dinheiro === 1234.5 && !('Pix' in lc) && lc['Crédito'] === 0 && !('Débito' in lc), JSON.stringify(lc));
// O teclado do iPhone só tem ponto: "981.18" é 981,18 — não 98.118.
const lpIphone = L.limparConferido({ Dinheiro: '250', Pix: '978.97', 'Crédito': '3968.42', 'Débito': '3.968,42' });
cobra('com ponto do teclado do iPhone: "978.97" = 978,97 e "3968.42" = 3.968,42 (não 97.897 nem 396.842)', lpIphone.Pix === 978.97 && lpIphone["Crédito"] === 3968.42 && lpIphone["Débito"] === 3968.42 && lpIphone.Dinheiro === 250, JSON.stringify(lpIphone));
const vendasT = [
  { id: 'a', mesa: '5', fechadaEm: '2026-12-17T23:10:00Z', total: 47, subtotal: 42.73, servico: 4.27, pagamentos: [{ forma: 'Débito', valor: 47 }] },
  { id: 'b', mesa: 'Balcão', balcao: true, fechadaEm: '2026-12-17T23:20:00Z', total: 84, subtotal: 84, servico: 0, pagamentos: [{ forma: 'Crédito', valor: 84 }] },
  { id: 'c', mesa: '7', nome: 'Igor', fechadaEm: '2026-12-17T23:30:00Z', total: 60, subtotal: 54.55, servico: 5.45, fiado: 60, pagamentos: [{ forma: 'Fiado', valor: 60 }] },
];
const linhasDe = (conf, esperado = { Dinheiro: 130, Pix: 120, 'Crédito': 84, 'Débito': 47 }) => L.compararFormas(esperado, conf).linhas;
const tipos = (ps) => ps.map((x) => x.tipo);
let ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 167, 'Débito': 0 }), vendas: vendasT });
cobra('Pix +47 e Débito −47 → "forma trocada", apontando a mesa 5', ps[0]?.tipo === 'forma-trocada' && ps[0].itens.some((i) => i.rotulo === 'Mesa 5' && i.valor === 47) && ps.length === 1, JSON.stringify(ps.map((x) => [x.tipo, x.itens.map((i) => i.rotulo)])));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 155 }), vendas: vendasT, fiadosAbertos: [{ nome: 'Bruna', aberto: 35, desde: '2026-12-01' }, { nome: 'Igor', aberto: 60 }] });
cobra('Pix +35 → "Bruna devia exatamente R$ 35,00" (e não o Igor)', ps.some((x) => x.tipo === 'fiado-em-aberto' && /Bruna devia/.test(x.titulo) && x.itens.length === 1), JSON.stringify(ps.map((x) => x.titulo)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ 'Crédito': 92.4 }), vendas: vendasT });
cobra('Crédito +8,40 → os 10% do balcão que fechou sem serviço', ps.some((x) => x.tipo === 'servico' && x.itens[0]?.rotulo === 'Balcão'), JSON.stringify(ps.map((x) => x.tipo)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Dinheiro: 190 }), vendas: vendasT, saldoInicial: 100 });
cobra('Dinheiro +60 → a conta do Igor foi pro fiado e pode ter sido paga na hora', ps.some((x) => x.tipo === 'fiado-pago-na-hora' && x.itens[0]?.rotulo === 'Mesa 7 · Igor'), JSON.stringify(ps.map((x) => x.tipo)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Dinheiro: 30 }), vendas: vendasT, saldoInicial: 100 });
cobra('Dinheiro −100 com fundo de R$ 100 → "faltou exatamente o fundo de troco" em primeiro', ps[0]?.tipo === 'fundo-de-troco' && ps[0].forte, JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ 'Crédito': 168 }), vendas: vendasT });
cobra('Crédito +84 → pode ter passado duas vezes na maquininha', ps.some((x) => x.tipo === 'cobrou-duas-vezes'), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 145 }), vendas: vendasT, comandasComParcial: [{ rotulo: 'Mesa 9', valor: 25, formas: ['Pix'] }] });
cobra('Pix +25 com a mesa 9 aberta e R$ 25 já pagos → avisa da conta aberta', ps.some((x) => x.tipo === 'parcial-em-aberto' && x.itens[0]?.rotulo === 'Mesa 9'), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 123.5 }), vendas: vendasT });
cobra('sobra sem nada que case → só as pistas gerais (e nenhuma "forte")', ps.length > 0 && ps.every((x) => !x.forte) && ps.some((x) => x.tipo === 'venda-sem-comanda'), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Dinheiro: 130, Pix: 120 }), vendas: vendasT });
cobra('tudo batendo → nenhuma pista', ps.length === 0, JSON.stringify(tipos(ps)));
// A noite de 19/12: R$ 121,39 sobrando, e um pedaço estava no próprio caixa —
// "Tirar dinheiro" de R$ 20, motivo "Trocado por pix".
const troca1912 = [{ id: 'm1', tipo: 'sangria', valor: 20, motivo: 'Trocado por pix', em: '2026-12-20T01:29:00Z' }];
const esp1912 = { Dinheiro: 228.79, Pix: 944.52, 'Crédito': 3902.7, 'Débito': 981.17 };
ps = L.pistasDoCaixa({ linhas: linhasDe({ Dinheiro: 250, Pix: 978.97, 'Crédito': 3968.42, 'Débito': 981.18 }, esp1912), vendas: vendasT, saldoInicial: 20, movimentos: troca1912 });
const pTroca = ps.find((x) => x.tipo === 'troca-por-dinheiro');
cobra('19/12: "R$ 20,00 da sobra no Pix é a troca por dinheiro" vem em primeiro, com o resto (R$ 14,45)', ps[0] === pTroca && pTroca?.forte && /R\$ 20,00 da sobra no Pix/.test(limpa(pTroca.titulo)) && /sobra R\$ 14,45 no Pix/.test(limpa(pTroca.detalhe)) && pTroca.itens[0]?.hora === '22:29', JSON.stringify(ps.map((x) => [x.tipo, limpa(x.titulo)])));
const pFicou = ps.find((x) => x.tipo === 'retirada-nao-saiu');
cobra('19/12: gaveta +21,21 → "se os R$ 20 não saíram, sobra só R$ 1,21"', !!pFicou && /sobra só R\$ 1,21/.test(limpa(pFicou.detalhe)), JSON.stringify(ps.map((x) => [x.tipo, limpa(x.detalhe)])));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 140 }), vendas: vendasT, movimentos: troca1912 });
cobra('Pix +20 com a troca de R$ 20 → "o Pix bate" e nenhuma outra pista no Pix', ps.length === 1 && ps[0].tipo === 'troca-por-dinheiro' && /o Pix bate/.test(ps[0].detalhe), JSON.stringify(ps.map((x) => [x.tipo, x.detalhe])));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 130 }), vendas: vendasT, movimentos: troca1912 });
cobra('Pix +10 com troca de R$ 20 → não culpa a troca (é maior que a sobra)', !ps.some((x) => x.tipo === 'troca-por-dinheiro'), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 140 }), vendas: vendasT, movimentos: [{ tipo: 'sangria', valor: 20, motivo: 'Gelo' }] });
cobra('retirada pro gelo não é troca', !ps.some((x) => x.tipo === 'troca-por-dinheiro'), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ 'Débito': 97 }), vendas: vendasT, movimentos: [{ tipo: 'sangria', valor: 50, motivo: 'troca no cartão' }] });
cobra('"troca no cartão" com Débito +50 → troca no Débito', ps[0]?.tipo === 'troca-por-dinheiro' && /Débito bate/.test(ps[0].detalhe), JSON.stringify(ps.map((x) => [x.tipo, x.titulo])));
// O BOTÃO DE TROCA: registrada como troca, ela sai da gaveta e entra no Pix.
const trocaPix = { id: 't1', tipo: 'troca', forma: 'Pix', valor: 20, motivo: '', em: '2026-12-20T01:29:00Z' };
const espT = L.esperadoPorForma({ saldoInicial: 100, movimentos: [trocaPix] }, { Dinheiro: 50, Pix: 10, 'Crédito': 0, 'Débito': 0 }, {});
cobra('troca de R$ 20 por Pix: a gaveta espera 130 (100+50−20) e o Pix 30 (10+20)', espT.Dinheiro === 130 && espT.Pix === 30 && espT['Crédito'] === 0, JSON.stringify(espT));
const extT = L.extratoDoCaixa({ id: 'x', saldoInicial: 100, abertoEm: '2026-12-19T22:00:00Z', movimentos: [trocaPix] }, [], []);
const linT = extT.find((l) => l.tipo === 'troca');
cobra('no extrato a troca é uma linha só: −R$ 20 no Dinheiro e +R$ 20 no Pix', linT?.rotulo === 'Troca: dinheiro por Pix' && JSON.stringify(linT.formas) === JSON.stringify([{ forma: 'Dinheiro', valor: -20 }, { forma: 'Pix', valor: 20 }]), JSON.stringify(linT));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 120 }, { Dinheiro: 130, Pix: 140, 'Crédito': 84, 'Débito': 47 }), vendas: vendasT, movimentos: [trocaPix] });
cobra('Pix −20 com troca de R$ 20 registrada → "confere se o Pix da troca caiu"', ps[0]?.tipo === 'troca-nao-caiu' && /Pix da troca caiu/.test(ps[0].detalhe), JSON.stringify(tipos(ps)));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Dinheiro: 150 }), vendas: vendasT, movimentos: [trocaPix] });
cobra('gaveta +20 com a troca registrada → "pode não ter saído", citando a troca', ps.some((x) => x.tipo === 'retirada-nao-saiu' && x.itens[0]?.rotulo === 'Troca: dinheiro por Pix'), JSON.stringify(ps.map((x) => [x.tipo, x.itens.map((i) => i.rotulo)])));
ps = L.pistasDoCaixa({ linhas: linhasDe({ Pix: 140 }), vendas: vendasT, movimentos: [trocaPix] });
cobra('a troca registrada não vira pista de "troca por dinheiro" (já está na conta)', !ps.some((x) => x.tipo === 'troca-por-dinheiro'), JSON.stringify(tipos(ps)));
cobra('qual forma é a troca: PIX, Crédito, maquininha, gelo', L.formaDaTroca('PIX do cliente') === 'Pix' && L.formaDaTroca('passou no crédito') === 'Crédito' && L.formaDaTroca('maquininha') === 'cartão' && L.formaDaTroca('Gelo') === '' && L.formaDaTroca('pixar') === '', '');
const pad = L.padraoDasDiferencas([
  { conferenciaFormas: [{ forma: 'Pix', dif: 20 }, { forma: 'Dinheiro', dif: 0 }] },
  { conferenciaFormas: [{ forma: 'Pix', dif: 35 }] },
  { conferenciaFormas: [{ forma: 'Dinheiro', dif: -5 }] },
  { conferenciaFormas: [{ forma: 'Pix', dif: null }] },
]);
cobra('o padrão: 3 noites conferidas, sobrou em 2, faltou em 1, e o Pix é onde mais aparece', pad.noites === 3 && pad.sobras === 2 && pad.faltas === 1 && pad.principal?.forma === 'Pix' && pad.somaSobra === 55, JSON.stringify(pad));

// ---------------------------------------------------------------------------
console.log('\n### O TURNO DE TESTE');
const p0 = await painel();
await gravarLinhas([['painel', { ...p0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  estoque: [], cardapio: [], fichas: [], receitas: [], despesas: [], compras: [], diario: [], clientes: [{ id: 'cb', nome: 'Bruna' }, { id: 'ci', nome: 'Igor' }],
}]]);
for (const pre of ['caixa:', 'venda:', 'comanda:']) await fetch(`${BANCO}?chave=like.${MARCA}${pre}*`, { method: 'DELETE' });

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
const entrar = async (pg, quem, senha) => {
  await pg.locator('select[data-quem]').selectOption({ label: quem });
  await pg.locator('input[type="password"]').first().fill(senha);
  await pg.locator('button:has-text("Entrar")').first().click();
  await pg.waitForTimeout(3800);
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, j };
}, { url, corpo });
const tocar = (pg, rot) => pg.evaluate((r) => {
  const lim = (t) => String(t || '').replace(/[  ]/g, ' ').trim().toLowerCase();
  const x = [...document.querySelectorAll('button')].find((e) => lim(e.innerText) === r.toLowerCase());
  if (x) { x.click(); return true; }
  return false;
}, rot);
const digitar = (pg, sel, v) => pg.evaluate((x) => {
  const campo = document.querySelector(x.sel);
  if (!campo) return false;
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(campo, x.v);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, { sel, v });

const dona = await novo();
await entrar(dona, 'Karen', 'Teste@123');
const ab = await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '100' });
cobra('abriu o caixa com R$ 100 de fundo', ab.status === 200 && ab.j?.ok, JSON.stringify(ab.j).slice(0, 80));
const CXID = ab.j?.caixa?.id;
const DIA = (await caixas())[0]?.abertoEm ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()) : '';
const haMin = (m) => new Date(Date.now() - m * 60000).toISOString();
const venda = (id, extra) => [`venda:${id}`, { id, data: DIA, caixaId: CXID, pessoas: 2, itens: [], ...extra }];
await gravarLinhas([
  venda('v1', { mesa: '5', fechadaEm: haMin(90), total: 47, subtotal: 42.73, servico: 4.27, pagamento: 'Débito', pagamentos: [{ forma: 'Débito', valor: 47 }] }),
  venda('v2', { mesa: '2', fechadaEm: haMin(80), total: 120, subtotal: 109.09, servico: 10.91, pagamento: 'Pix', pagamentos: [{ forma: 'Pix', valor: 120 }] }),
  venda('v3', { mesa: '3', fechadaEm: haMin(70), total: 30, subtotal: 27.27, servico: 2.73, pagamento: 'Dinheiro', pagamentos: [{ forma: 'Dinheiro', valor: 30 }] }),
  venda('v4', { mesa: 'Balcão', balcao: true, fechadaEm: haMin(60), total: 84, subtotal: 84, servico: 0, pagamento: 'Crédito', pagamentos: [{ forma: 'Crédito', valor: 84 }] }),
  venda('v5', { mesa: '7', nome: 'Igor', fechadaEm: haMin(50), total: 60, subtotal: 54.55, servico: 5.45, fiado: 60, pago: false, pagamento: 'Fiado', pagamentos: [{ forma: 'Fiado', valor: 60 }] }),
  // Um fiado antigo, de outro caixa, que ainda está em aberto.
  ['venda:o1', { id: 'o1', data: '2026-11-20', caixaId: 'velho', mesa: '4', nome: 'Bruna', total: 35, subtotal: 35, servico: 0, fiado: 35, pago: false, pagamento: 'Fiado', pagamentos: [{ forma: 'Fiado', valor: 35 }], fechadaEm: '2026-11-20T23:00:00Z', itens: [] }],
  // Uma conta ainda aberta que já recebeu R$ 25 no Pix.
  ['comanda:c9', { id: 'c9', mesa: '9', status: 'aberta', pessoas: 2, abertaEm: haMin(40), itens: [{ nome: 'Chopp', qtd: 2, preco: 15 }], parciais: [{ id: 'p1', forma: 'Pix', valor: 25, em: haMin(20), por: 'garcom' }] }],
  // Duas noites antigas já conferidas: o Pix sobrou nas duas.
  ['caixa:h1', { id: 'h1', aberto: false, saldoInicial: 0, abertoEm: '2026-12-10T22:00:00Z', fechadoEm: '2026-12-11T05:00:00Z', recebido: 500, dinheiroFinal: 50, entradas: { Dinheiro: 50, Pix: 300, 'Crédito': 100, 'Débito': 50 }, conferenciaFormas: [{ forma: 'Dinheiro', sistema: 50, conferido: 50, dif: 0 }, { forma: 'Pix', sistema: 300, conferido: 320, dif: 20 }, { forma: 'Crédito', sistema: 100, conferido: null, dif: null }, { forma: 'Débito', sistema: 50, conferido: null, dif: null }], pistasCaixa: [{ id: 'x', tipo: 'fiado-em-aberto', titulo: 'Fulano devia', detalhe: '', itens: [] }] }],
  ['caixa:h2', { id: 'h2', aberto: false, saldoInicial: 0, abertoEm: '2026-12-11T22:00:00Z', fechadoEm: '2026-12-12T05:00:00Z', recebido: 400, dinheiroFinal: 0, entradas: { Dinheiro: 0, Pix: 400, 'Crédito': 0, 'Débito': 0 }, conferenciaFormas: [{ forma: 'Pix', sistema: 400, conferido: 435, dif: 35 }] }],
]);

console.log('\n### O SERVIDOR: CADA FORMA E A GAVETA');
let g = await pedir(dona, '/api/caixa');
cobra('o sistema espera: gaveta 130, Pix 120, Crédito 84, Débito 47', JSON.stringify(g.j?.esperado) === JSON.stringify({ Dinheiro: 130, Pix: 120, 'Crédito': 84, 'Débito': 47 }), JSON.stringify(g.j?.esperado));
let r = await pedir(dona, '/api/caixa', { acao: 'movimento', tipo: 'sangria', valor: '20', motivo: '' });
cobra('tirar dinheiro sem dizer pra quê é recusado', r.status === 400, JSON.stringify(r.j));
r = await pedir(dona, '/api/caixa', { acao: 'movimento', tipo: 'sangria', valor: '20', motivo: 'gelo' });
cobra('tirou R$ 20 pro gelo', r.status === 200 && r.j?.movimento?.valor === 20);
r = await pedir(dona, '/api/caixa', { acao: 'movimento', tipo: 'suprimento', valor: '10', motivo: 'troco do cofre' });
cobra('pôs R$ 10 de troco', r.status === 200);
g = await pedir(dona, '/api/caixa');
cobra('a gaveta agora é 130 − 20 + 10 = 120', g.j?.dinheiroFinal === 120 && g.j?.esperado?.Dinheiro === 120 && g.j?.sangria === 20 && g.j?.suprimento === 10, `${g.j?.dinheiroFinal} ${g.j?.sangria} ${g.j?.suprimento}`);
const ext = g.j?.extrato || [];
cobra('o extrato tem a abertura, as 5 contas e os 2 movimentos, na ordem', ext.length === 8 && ext[0].tipo === 'abertura' && ext[1].rotulo === 'Mesa 5' && ext[4].rotulo === 'Balcão' && ext.slice(-2).map((x) => x.tipo).join(',') === 'sangria,suprimento', JSON.stringify(ext.map((x) => x.rotulo)));

r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Dinheiro: '120', Pix: '167', 'Débito': '0', 'Crédito': '84' } });
const lp = Object.fromEntries((r.j?.linhas || []).map((l) => [l.forma, l.dif]));
cobra('prévia: gaveta e crédito batem, Pix +47, Débito −47', lp.Dinheiro === 0 && lp['Crédito'] === 0 && lp.Pix === 47 && lp['Débito'] === -47, JSON.stringify(lp));
cobra('… e a primeira pista é a forma trocada, com a mesa 5', r.j?.pistas?.[0]?.tipo === 'forma-trocada' && r.j.pistas[0].itens.some((i) => i.rotulo === 'Mesa 5'), JSON.stringify((r.j?.pistas || []).map((x) => x.tipo)));
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Pix: '155' } });
cobra('Pix +35 → a Bruna, que devia R$ 35 desde novembro', (r.j?.pistas || []).some((x) => x.tipo === 'fiado-em-aberto' && /Bruna/.test(x.titulo)), JSON.stringify((r.j?.pistas || []).map((x) => x.titulo)));
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Pix: '145' } });
cobra('Pix +25 → a mesa 9 ainda aberta, que já pagou R$ 25', (r.j?.pistas || []).some((x) => x.tipo === 'parcial-em-aberto' && x.itens[0]?.rotulo === 'Mesa 9'), JSON.stringify((r.j?.pistas || []).map((x) => x.tipo)));
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Dinheiro: '20' } });
cobra('gaveta −100 → faltou exatamente o fundo de troco', r.j?.pistas?.[0]?.tipo === 'fundo-de-troco', JSON.stringify((r.j?.pistas || []).map((x) => x.tipo)));
// "No conferir na maquininha tens que acrescentar a vírgula" — o iPhone só tem ponto.
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Dinheiro: '120.00', Pix: '167.00', 'Débito': '0', 'Crédito': '84.00' } });
const lpPonto = Object.fromEntries((r.j?.linhas || []).map((l) => [l.forma, l.dif]));
cobra('valor com ponto ("167.00") é lido como 167 — Pix +47, não +16.580', lpPonto.Dinheiro === 0 && lpPonto['Crédito'] === 0 && lpPonto.Pix === 47 && lpPonto['Débito'] === -47, JSON.stringify(lpPonto));
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Dinheiro: '140' } });
cobra('gaveta +20 com a retirada de R$ 20 pro gelo → "pode não ter saído da gaveta"', (r.j?.pistas || []).some((x) => x.tipo === 'retirada-nao-saiu' && x.itens.some((i) => /gelo/.test(i.rotulo))), JSON.stringify((r.j?.pistas || []).map((x) => x.tipo)));
const antes =JSON.stringify((await caixas()).find((c) => c.id === CXID));
cobra('a prévia não grava nada no caixa', !/conferenciaFormas/.test(antes));

console.log('\n### A EQUIPE FECHA ÀS CEGAS (o que o servidor manda)');
const gar = await novo();
await entrar(gar, 'Atendimento', '1234');
r = await pedir(gar, '/api/caixa', { acao: 'previa', conferido: { Pix: '167', 'Débito': '0' } });
cobra('a prévia (que mostra o esperado) é recusada pra equipe', r.status === 403, JSON.stringify(r.j).slice(0, 120));
const gg = await pedir(gar, '/api/caixa');
const SEGREDO = ['entradas', 'esperado', 'dinheiroFinal', 'recebido', 'fiadoRecebido', 'servico', 'extrato', 'sangria', 'suprimento', 'fiado'];
cobra('o caixa do atendimento vem às cegas: sem entradas, gaveta, esperado nem extrato', gg.status === 200 && gg.j?.cego === true && !!gg.j?.aberto && SEGREDO.every((k) => gg.j?.[k] == null), JSON.stringify(Object.keys(gg.j || {})));
cobra('… e sem o histórico com as diferenças', Array.isArray(gg.j?.historico) && gg.j.historico.length === 0, String(gg.j?.historico?.length));
cobra('… mas com a lista do estoque pra contar e as sangrias que registrou', Array.isArray(gg.j?.paraContar) && (gg.j?.aberto?.movimentos || []).length === 2);
const o1 = (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}venda:o1`)).json())[0]?.valor;
await gravarLinhas([['venda:o1', { ...o1, recebimentos: [{ data: DIA, em: new Date().toISOString(), valor: 5, forma: 'Pix', caixaId: CXID }] }]]);
const dx = await pedir(dona, '/api/caixa');
const fd = (dx.j?.extrato || []).find((l) => l.tipo === 'fiado');
cobra('no extrato da dona o fiado recebido aparece com o nome', !!fd && /Bruna/.test(fd.rotulo) && dx.j?.cego !== true, JSON.stringify(fd?.rotulo));
await gravarLinhas([['venda:o1', o1]]);
r = await pedir(gar, '/api/caixa?extrato=h1');
cobra('o extrato de caixa fechado é só da dona', r.status === 403);
const SENHA_G = 'Sarah@2026';
r = await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_G });
cobra('a dona dá a senha da Gerente', r.status === 200, JSON.stringify(r.j).slice(0, 80));
const ger = await novo();
await entrar(ger, 'Gerente', SENHA_G);
const gq = await pedir(ger, '/api/caixa');
cobra('a Gerente também fecha às cegas', gq.status === 200 && gq.j?.cego === true && SEGREDO.every((k) => gq.j?.[k] == null) && (gq.j?.historico || []).length === 0, JSON.stringify(Object.keys(gq.j || {})));
cobra('… sem prévia', (await pedir(ger, '/api/caixa', { acao: 'previa', conferido: { Pix: '1' } })).status === 403);
cobra('… e sem extrato de caixa fechado', (await pedir(ger, '/api/caixa?extrato=h1')).status === 403);
cobra('… nem confere um caixa fechado', (await pedir(ger, '/api/caixa', { acao: 'conferirDepois', id: 'h2', conferido: { Pix: '400' } })).status === 403);

console.log('\n### O DIRETOR OPERACIONAL CONFERE (como o CEO)');
const SENHA_D = 'Socio@2026';
r = await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'diretor', nova: SENHA_D });
cobra('a dona dá a senha do Diretor Operacional', r.status === 200, JSON.stringify(r.j).slice(0, 80));
const dir = await novo();
await entrar(dir, 'Diretor Operacional', SENHA_D);
const dq = await pedir(dir, '/api/caixa');
cobra('o Diretor vê o caixa inteiro: o esperado de cada forma e o extrato', dq.status === 200 && dq.j?.confere === true && !dq.j?.cego && JSON.stringify(dq.j?.esperado) === JSON.stringify({ Dinheiro: 120, Pix: 120, 'Crédito': 84, 'Débito': 47 }) && (dq.j?.extrato || []).length === 8, JSON.stringify(dq.j?.esperado));
r = await pedir(dir, '/api/caixa', { acao: 'previa', conferido: { Pix: '167', 'Débito': '0' } });
cobra('… a prévia com as pistas (forma trocada, mesa 5)', r.status === 200 && (r.j?.pistas || []).some((x) => x.tipo === 'forma-trocada' && x.itens?.[0]?.rotulo === 'Mesa 5'), JSON.stringify((r.j?.pistas || []).map((x) => x.tipo)));
cobra('… o histórico com as diferenças e o extrato de um caixa fechado', (dq.j?.historico || []).length >= 2 && (await pedir(dir, '/api/caixa?extrato=h1')).status === 200);
const movId = (gg.j?.aberto?.movimentos || [])[0]?.id;
r = await pedir(gar, '/api/caixa', { acao: 'apagarMovimento', movId });
cobra('o atendimento não apaga a sangria', r.status === 403 && (await caixas()).find((c) => c.id === CXID)?.movimentos?.length === 2);
r = await pedir(gar, '/api/caixa', { acao: 'conferirDepois', id: 'h2', conferido: { Pix: '400' } });
cobra('nem confere um caixa já fechado', r.status === 403);
r = await pedir(gar, '/api/caixa', { acao: 'movimento', tipo: 'sangria', valor: '5', motivo: 'vale' });
cobra('mas registra quando tira dinheiro', r.status === 200);
r = await pedir(dona, '/api/caixa', { acao: 'apagarMovimento', movId: r.j?.movimento?.id });
cobra('e a dona apaga um registro errado', r.status === 200 && (await caixas()).find((c) => c.id === CXID)?.movimentos?.length === 2);

console.log('\n### A TELA DA DONA');
await tocar(dona, 'Central de Operações');
await dona.waitForTimeout(1500);
await tocar(dona, 'Caixa');
await dona.waitForTimeout(2000);
let t = limpa(await dona.locator('body').innerText());
cobra('a sangria e o troco aparecem no movimento do caixa', (await dona.locator('[data-mov="sangria"]').count()) === 1 && (await dona.locator('[data-mov="suprimento"]').count()) === 1 && /Tirou da gaveta · gelo/.test(t), '');
await dona.locator('[data-mov-botao="sangria"] button').click();
await dona.waitForTimeout(300);
await digitar(dona, '[data-mov-form="sangria"] input[inputmode="decimal"]', '15');
await dona.locator('[data-mov-motivo]').fill('motoboy');
await tocar(dona, 'Registrar');
await dona.waitForTimeout(1500);
t = limpa(await dona.locator('body').innerText());
cobra('registrou "motoboy" pela tela e a gaveta caiu pra R$ 105,00', (await dona.locator('[data-mov="sangria"]').count()) === 2 && /Dinheiro na gaveta \(saldo final\) R\$ 105,00/.test(t), (t.match(/saldo final\) [^ ]+ [^ ]+/) || [''])[0]);

await dona.locator('[data-ver-extrato]').click();
await dona.waitForTimeout(400);
cobra('o extrato abre com tudo', (await dona.locator('[data-extrato-linha]').count()) === 9, String(await dona.locator('[data-extrato-linha]').count()));
await dona.locator('[data-extrato-filtro="Débito"]').click();
await dona.waitForTimeout(200);
cobra('filtrando Débito: só a mesa 5, somando R$ 47,00', (await dona.locator('[data-extrato-linha]').count()) === 1 && /Soma no Débito R\$ 47,00/.test(limpa(await dona.locator('[data-extrato-soma]').innerText())), limpa(await dona.locator('[data-extrato]').innerText()).slice(0, 120));

await tocar(dona, 'Fechar caixa');
await dona.waitForTimeout(700);
cobra('o fechamento tem o passo da maquininha e do Pix', (await dona.locator('[data-passo-formas]').count()) === 1 && /2\. Confere a maquininha e o Pix/.test(limpa(await dona.locator('body').innerText())));
cobra('… e a contagem do estoque virou o passo 3', /3\. Nada pra contar hoje|3\. Conta só/.test(limpa(await dona.locator('body').innerText())));
await dona.locator('[data-contar-notas]').click();
await dona.waitForTimeout(300);
await dona.locator('[data-nota="100"]').fill('1');
await dona.locator('[data-nota="5"]').fill('1');
await dona.waitForTimeout(400);
const gav = await dona.evaluate(() => { const x = document.querySelector('[data-gaveta]'); return x ? x.getAttribute('data-gaveta') : ''; });
cobra('contando por nota (1×100 + 1×5) a soma vai pro campo e a gaveta bate', /R\$ 105,00/.test(limpa(await dona.locator('[data-cedulas-total]').innerText())) && gav === 'bateu', gav);
await digitar(dona, '[data-conf-forma="Pix"] input', '167');
await digitar(dona, '[data-conf-forma="Débito"] input', '0');
await digitar(dona, '[data-conf-forma="Crédito"] input', '84');
await dona.waitForTimeout(1600);
const est = await dona.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-conf-forma]')].map((e) => [e.getAttribute('data-conf-forma'), e.getAttribute('data-estado') || ''])));
cobra('na hora: Pix sobra, Débito falta, Crédito bate', est.Pix === 'sobra' && est['Débito'] === 'falta' && est['Crédito'] === 'bateu', JSON.stringify(est));
cobra('e já aponta: forma trocada, mesa 5', (await dona.locator('[data-previa]').isVisible()) && (await dona.locator('[data-previa] [data-pista="forma-trocada"]').isVisible()) && /Mesa 5/.test(limpa(await dona.locator('[data-previa]').innerText())), limpa(await dona.locator('[data-previa]').innerText().catch(() => '')).slice(0, 160));
let largura = await dona.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular nada vaza pro lado', largura[0] <= largura[1], largura.join(' > '));
await tocar(dona, 'Fechar o caixa');
await dona.waitForTimeout(3000);
const fechado = (await caixas()).find((c) => c.id === CXID);
cobra('fechou e guardou a conferência por forma', fechado && fechado.aberto === false && (fechado.conferenciaFormas || []).find((l) => l.forma === 'Pix')?.dif === 47 && fechado.contado === 105 && fechado.diferenca === 0, JSON.stringify(fechado && fechado.conferenciaFormas));
cobra('… as pistas, as notas contadas, a sangria e o troco', fechado?.pistasCaixa?.[0]?.tipo === 'forma-trocada' && fechado?.cedulas?.['100'] === 1 && fechado?.sangria === 35 && fechado?.suprimento === 10, JSON.stringify({ c: fechado?.cedulas, s: fechado?.sangria }));
cobra('o resultado aparece logo depois de fechar', (await dona.locator('[data-resultado-caixa] [data-tabela-conf]').count()) === 1 && (await dona.locator('[data-resultado-caixa] [data-pista="forma-trocada"]').count()) === 1);

console.log('\n### O DIA SEGUINTE: HISTÓRICO, EXTRATO E CONFERIR DEPOIS');
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3500);
await tocar(dona, 'Central de Operações');
await dona.waitForTimeout(1200);
await tocar(dona, 'Caixa');
await dona.waitForTimeout(2000);
t = limpa(await dona.locator('body').innerText());
cobra('o padrão das noites: a diferença mora no Pix', (await dona.locator('[data-padrao-caixa]').count()) === 1 && /Onde a diferença mais aparece: Pix — sobrou em 3 das 3 noites, mesmo quando o total bateu/.test(limpa(await dona.locator('[data-padrao-caixa]').innerText())), limpa(await dona.locator('[data-padrao-caixa]').innerText().catch(() => '')));
await dona.evaluate(() => [...document.querySelectorAll('button')].find((e) => /Caixas fechados/.test(e.innerText))?.click());
await dona.waitForTimeout(500);
const difs = await dona.locator('[data-hist-dif]').evaluateAll((els) => els.map((e) => e.innerText.replace(/[\u00a0\u202f]/g, ' ')));
cobra('a lista mostra a diferença por forma: Pix +R$ 47,00 e Débito −R$ 47,00', difs.includes('Pix +R$ 47,00') && difs.includes('Débito −R$ 47,00'), difs.join(' | '));
await dona.evaluate(() => [...document.querySelectorAll('button')].find((e) => /^▸ /.test(e.innerText.trim()))?.click());
await dona.waitForTimeout(500);
cobra('abrindo: a tabela e as pistas daquela noite', (await dona.locator('[data-tabela-conf]').count()) >= 1 && (await dona.locator('[data-pista="forma-trocada"]').count()) >= 1);
await dona.locator('[data-hist-extrato] button').first().click();
await dona.waitForTimeout(1200);
cobra('"Ver o extrato" traz as linhas daquele caixa', (await dona.locator('[data-extrato-linha]').count()) === 9, String(await dona.locator('[data-extrato-linha]').count()));
await dona.locator('[data-hist-conferir] button').first().click();
await dona.waitForTimeout(400);
await digitar(dona, '[data-conferir-depois] [data-conf-forma="Pix"] input', '120');
await digitar(dona, '[data-conferir-depois] [data-conf-forma="Débito"] input', '47');
await dona.waitForTimeout(200);
await tocar(dona, 'Salvar a conferência');
await dona.waitForTimeout(2000);
const depois = (await caixas()).find((c) => c.id === CXID);
cobra('conferiu depois: agora tudo bate e as pistas somem', (depois?.conferenciaFormas || []).every((l) => l.dif == null || Math.abs(l.dif) < 0.005) && (depois?.pistasCaixa || []).length === 0 && depois?.contado === 105, JSON.stringify(depois?.conferenciaFormas));
largura = await dona.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('nada vaza pro lado no histórico', largura[0] <= largura[1], largura.join(' > '));

console.log('\n### QUEM AINDA FECHA DO JEITO ANTIGO');
const ab2 = await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });
r = await pedir(dona, '/api/caixa', { acao: 'fechar', id: ab2.j?.caixa?.id, contado: 45 });
cobra('fechar só com o "contado" continua funcionando (gaveta −5)', r.status === 200 && r.j?.caixa?.diferenca === -5 && (r.j?.caixa?.conferenciaFormas || []).find((l) => l.forma === 'Dinheiro')?.dif === -5, JSON.stringify(r.j?.caixa?.conferenciaFormas));

console.log('\n### O ATENDIMENTO FECHA ÀS CEGAS (a tela)');
const ab3 = await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '50' });
const CX3 = ab3.j?.caixa?.id;
// Esperado: gaveta 50 + 40 = R$ 90,00; Pix R$ 30,00.
await gravarLinhas([
  venda('w1', { caixaId: CX3, mesa: '1', fechadaEm: haMin(30), total: 40, subtotal: 40, servico: 0, pagamento: 'Dinheiro', pagamentos: [{ forma: 'Dinheiro', valor: 40 }] }),
  venda('w2', { caixaId: CX3, mesa: '2', fechadaEm: haMin(20), total: 30, subtotal: 30, servico: 0, pagamento: 'Pix', pagamentos: [{ forma: 'Pix', valor: 30 }] }),
]);
r = await pedir(gar, '/api/caixa', { acao: 'fechar', id: CX3, conferido: { Pix: '30' } });
cobra('pela API, fechar sem contar a gaveta é recusado pra equipe', r.status === 400 && r.j?.faltaContar === true && (await caixas()).find((c) => c.id === CX3)?.aberto === true, JSON.stringify(r.j));
await gar.locator('[data-aba-equipe="caixa"]').click();
await gar.waitForTimeout(2200);
let tg = limpa(await gar.locator('body').innerText());
cobra('a tela avisa que é às cegas e não mostra entradas nem a gaveta esperada', (await gar.locator('[data-aviso-cego]').count()) === 1 && !/Dinheiro na gaveta|Total recebido|Entrada ·|R\$ 90,00|R\$ 70,00|Extrato do caixa/.test(tg), tg.slice(0, 220));
await tocar(gar, 'Fechar caixa');
await gar.waitForTimeout(600);
tg = limpa(await gar.locator('body').innerText());
cobra('no fechamento: sem "Era pra ter" e sem "no sistema"', (await gar.locator('[data-conta-cega]').count()) === 1 && (await gar.locator('[data-passo-formas]').count()) === 1 && !/Era pra ter|no sistema|R\$ 90,00|R\$ 30,00/.test(tg), tg.slice(0, 220));
await digitar(gar, '[data-conf-forma="Pix"] input', '45');
await gar.waitForTimeout(1600);
cobra('digitando o Pix, não diz se bateu nem mostra prévia', (await gar.locator('[data-conf-forma][data-estado]').count()) === 0 && (await gar.locator('[data-previa]').count()) === 0);
await tocar(gar, 'Fechar o caixa');
await gar.waitForTimeout(900);
cobra('tocou em fechar sem contar a gaveta: pede pra contar e não fecha', (await gar.locator('[data-falta-contar]').count()) === 1 && (await caixas()).find((c) => c.id === CX3)?.aberto === true);
await digitar(gar, 'input[placeholder="quanto tem"]', '85');
await gar.waitForTimeout(400);
cobra('contando, não acusa falta nem sobra na hora', (await gar.locator('[data-gaveta]').count()) === 0 && (await gar.locator('[data-falta-contar]').count()) === 0);
const respFechar = gar.waitForResponse((res) => res.url().includes('/api/caixa') && res.request().method() === 'POST' && /"fechar"/.test(res.request().postData() || ''), { timeout: 8000 }).catch(() => null);
await tocar(gar, 'Fechar o caixa');
const jf = await (await respFechar)?.json().catch(() => null);
await gar.waitForTimeout(2000);
cobra('a resposta do fechamento não traz o resultado pra quem fechou', !!jf?.ok && jf?.caixa?.aCegas === true && ['conferenciaFormas', 'diferenca', 'dinheiroFinal', 'entradas', 'pistasCaixa', 'recebido'].every((k) => jf?.caixa?.[k] == null), JSON.stringify(jf).slice(0, 160));
const cx3 = (await caixas()).find((c) => c.id === CX3);
cobra('fechou às cegas guardando o que contou (gaveta −5)', !!cx3 && cx3.aberto === false && cx3.aCegas === true && cx3.fechadoPor === 'garcom' && cx3.contado === 85 && cx3.diferenca === -5, JSON.stringify({ a: cx3?.aberto, c: cx3?.contado, d: cx3?.diferenca, p: cx3?.fechadoPor }));
cobra('… e a conferência por forma vai pra dona (Pix +15)', (cx3?.conferenciaFormas || []).find((l) => l.forma === 'Pix')?.dif === 15, JSON.stringify(cx3?.conferenciaFormas));
tg = limpa(await gar.locator('body').innerText());
cobra('pra quem fechou: "Caixa fechado", sem o resultado', (await gar.locator('[data-fechado-cego]').count()) === 1 && (await gar.locator('[data-tabela-conf]').count()) === 0 && !/faltou|sobrou|Faltam|Sobram|\+R\$|−R\$/.test(tg), tg.slice(0, 220));
const lg = await gar.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular nada vaza pro lado', lg[0] <= lg[1], lg.join(' > '));

cobra('a mensagem diz que foi pro superior conferir', /A contagem foi para o superior conferir/.test(tg), tg.slice(-120));

// O Diretor confere o que o atendimento fechou às cegas.
await dir.evaluate(() => document.querySelector('[data-nav="salao"]')?.click());
await dir.waitForTimeout(1200);
await dir.evaluate(() => document.querySelector('[data-sub="caixa"]')?.click());
await dir.waitForTimeout(2200);
await dir.evaluate(() => [...document.querySelectorAll('button')].find((e) => /Caixas fechados/.test(e.innerText))?.click());
await dir.waitForTimeout(500);
const tdir = limpa(await dir.locator('body').innerText());
const difsDir = await dir.locator('[data-hist-dif]').evaluateAll((els) => els.map((e) => e.innerText.replace(/[\u00a0\u202f]/g, ' ')));
cobra('na tela do Diretor: o caixa fechado às cegas, com gaveta −5 e Pix +15', /fechou às cegas: Atendimento/.test(tdir) && difsDir.includes('Dinheiro −R$ 5,00') && difsDir.includes('Pix +R$ 15,00'), JSON.stringify(difsDir.slice(0, 3)));
await dir.evaluate(() => [...document.querySelectorAll('button')].find((e) => /^▸ /.test(e.innerText.trim()))?.click());
await dir.waitForTimeout(500);
cobra('… e os botões de conferir (extrato e maquininha/Pix)', (await dir.locator('[data-hist-extrato]').count()) >= 1 && (await dir.locator('[data-hist-conferir]').count()) >= 1);
await dir.locator('[data-hist-conferir] button').first().click();
await dir.waitForTimeout(400);
await digitar(dir, '[data-conferir-depois] [data-conf-forma="Débito"] input', '0');
await dir.waitForTimeout(200);
await tocar(dir, 'Salvar a conferência');
await dir.waitForTimeout(2000);
const cx3b = (await caixas()).find((c) => c.id === CX3);
cobra('o Diretor conferiu depois o Débito (bateu) e o resto ficou', (cx3b?.conferenciaFormas || []).find((l) => l.forma === 'Débito')?.dif === 0 && (cx3b?.conferenciaFormas || []).find((l) => l.forma === 'Pix')?.dif === 15 && cx3b?.contado === 85, JSON.stringify(cx3b?.conferenciaFormas));
const lgd = await dir.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular do Diretor nada vaza pro lado', lgd[0] <= lgd[1], lgd.join(' > '));
r = await pedir(dir, '/api/caixa', { acao: 'apagarMovimento', movId: 'x' });
cobra('apagar sangria continua só com o CEO', r.status === 403);

await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3500);
await tocar(dona, 'Central de Operações');
await dona.waitForTimeout(1200);
await tocar(dona, 'Caixa');
await dona.waitForTimeout(2000);
await dona.evaluate(() => [...document.querySelectorAll('button')].find((e) => /Caixas fechados/.test(e.innerText))?.click());
await dona.waitForTimeout(500);
const td = limpa(await dona.locator('body').innerText());
const difs3 = await dona.locator('[data-hist-dif]').evaluateAll((els) => els.map((e) => e.innerText.replace(/[\u00a0\u202f]/g, ' ')));
cobra('a dona vê no histórico: fechou às cegas o Atendimento, gaveta −5 e Pix +15', /fechou às cegas: Atendimento/.test(td) && difs3.includes('Dinheiro −R$ 5,00') && difs3.includes('Pix +R$ 15,00'), JSON.stringify(difs3.slice(0, 4)));

console.log('\n### O BOTÃO DE TROCA (dinheiro por Pix/cartão)');
// "Cria o botão de troca": o cliente manda Pix e leva em dinheiro.
const ab4 = await pedir(dona, '/api/caixa', { acao: 'abrir', saldoInicial: '100' });
const CX4 = ab4.j?.caixa?.id;
await gravarLinhas([venda('y1', { caixaId: CX4, mesa: '3', fechadaEm: haMin(15), total: 50, subtotal: 50, servico: 0, pagamento: 'Dinheiro', pagamentos: [{ forma: 'Dinheiro', valor: 50 }] })]);
r = await pedir(dona, '/api/caixa', { acao: 'movimento', tipo: 'troca', valor: '20' });
cobra('troca sem dizer Pix/crédito/débito é recusada', r.status === 400 && /Pix, crédito ou débito/.test(r.j?.erro || ''), JSON.stringify(r.j));
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3500);
await tocar(dona, 'Central de Operações');
await dona.waitForTimeout(1200);
await tocar(dona, 'Caixa');
await dona.waitForTimeout(2000);
cobra('tem o botão "⇄ Troca por Pix/cartão" do lado de tirar e pôr', (await dona.locator('[data-mov-botao="troca"]').count()) === 1 && (await dona.locator('[data-mov-botao="sangria"]').count()) === 1);
largura = await dona.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('os três botões cabem no celular', largura[0] <= largura[1], largura.join(' > '));
await dona.locator('[data-mov-botao="troca"] button').click();
await dona.waitForTimeout(300);
cobra('o formulário explica a troca e já vem com Pix marcado', /O cliente paga no Pix/.test(limpa(await dona.locator('[data-mov-form="troca"]').innerText())) && (await dona.locator('[data-troca-opcao="Pix"][aria-pressed="true"]').count()) === 1);
await digitar(dona, '[data-mov-form="troca"] input[inputmode="decimal"]', '20.00');
await tocar(dona, 'Registrar');
await dona.waitForTimeout(1800);
let g4 = await pedir(dona, '/api/caixa');
cobra('registrou sem motivo (é opcional): a gaveta espera 130 (100+50−20) e o Pix 20', g4.j?.esperado?.Dinheiro === 130 && g4.j?.esperado?.Pix === 20 && g4.j?.dinheiroFinal === 130, JSON.stringify(g4.j?.esperado));
cobra('… e o recebido não muda (troca não é venda)', g4.j?.recebido === 50, String(g4.j?.recebido));
t = limpa(await dona.locator('body').innerText());
cobra('na tela: "Troca: dinheiro por Pix", R$ 20,00, "gaveta → Pix"', (await dona.locator('[data-mov="troca"]').count()) === 1 && /Troca: dinheiro por Pix/.test(t) && /gaveta → Pix/.test(limpa(await dona.locator('[data-mov="troca"]').innerText())), limpa(await dona.locator('[data-mov="troca"]').innerText().catch(() => '')));
cobra('… e a gaveta caiu pra R$ 130,00', /Dinheiro na gaveta \(saldo final\) R\$ 130,00/.test(t), (t.match(/saldo final\) [^ ]+ [^ ]+/) || [''])[0]);
const ex4 = (g4.j?.extrato || []).find((l) => l.tipo === 'troca');
cobra('no extrato: −R$ 20 no Dinheiro e +R$ 20 no Pix', ex4 && ex4.formas.length === 2 && ex4.formas[0].valor === -20 && ex4.formas[1].forma === 'Pix' && ex4.formas[1].valor === 20, JSON.stringify(ex4));
r = await pedir(dona, '/api/caixa', { acao: 'previa', conferido: { Dinheiro: '130', Pix: '20' } });
cobra('conferindo: gaveta 130 e Pix 20 batem, sem pista nenhuma', (r.j?.linhas || []).filter((l) => l.dif != null).every((l) => l.dif === 0) && (r.j?.pistas || []).length === 0, JSON.stringify(r.j?.linhas));
r = await pedir(gar, '/api/caixa', { acao: 'movimento', tipo: 'troca', forma: 'Débito', valor: '10', motivo: 'mesa 4' });
cobra('o atendimento também registra troca (no débito)', r.status === 200 && r.j?.movimento?.forma === 'Débito');
g4 = await pedir(gar, '/api/caixa');
cobra('… e às cegas continua sem ver o esperado', g4.j?.cego === true && g4.j?.esperado == null && g4.j?.dinheiroFinal == null && (g4.j?.aberto?.movimentos || []).length === 2, JSON.stringify(Object.keys(g4.j || {})));
r = await pedir(gar, '/api/caixa', { acao: 'apagarMovimento', movId: r.j?.movimento?.id });
cobra('… mas não apaga a troca', r.status === 403);
r = await pedir(dona, '/api/caixa', { acao: 'fechar', id: CX4, conferido: { Dinheiro: '120', Pix: '20', 'Débito': '10' } });
cobra('fechou: gaveta 120 (130−10), Pix 20 e Débito 10 batem', r.status === 200 && (r.j?.caixa?.conferenciaFormas || []).filter((l) => l.dif != null).every((l) => l.dif === 0) && r.j?.caixa?.trocaTotal === 30, JSON.stringify(r.j?.caixa?.conferenciaFormas));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
