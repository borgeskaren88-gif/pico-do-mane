// "BORA MELHORAR O PREVISÃO" — e ela disse sim pro tempo.
//
// O que este teste guarda:
//   A CONTA — os códigos do CPTEC viram "seco / pode chover / chuva /
//     tempestade"; a resposta da NASA vira mm por dia (sem o -999); e o efeito
//     da chuva no movimento sai do histórico dela, dia a dia contra o normal.
//   A TELA — o tempo em cada dia; no dia de chuva, quanto a chuva forte já
//     tirou do movimento e um "Usar isso" que vira o faro dela; o rodapé diz
//     de onde vem.
//   A ROTA — só a dona; guarda o que buscou (não busca de novo a cada vez que
//     ela abre); se a fonte cair, vale o guardado e espera meia hora pra tentar
//     de novo; sem cidade, nada; o que sai pra fora é só a cidade e um ponto
//     arredondado a 0,1°.
//
// O CPTEC e a NASA daqui são de mentira (um servidor neste arquivo, na porta
// 54399): teste não depende de internet, nem do tempo que fizer.
// LAB_ENV: CLIMA_CPTEC_URL=http://127.0.0.1:54399/cptec CLIMA_NASA_URL=http://127.0.0.1:54399/nasa
import http from 'node:http';
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const gravarVarios = (pares) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pares.map(([c, v]) => ({ chave: `${MARCA}${c}`, valor: v }))) });
const apagar = (chave) => fetch(`${BANCO}?chave=eq.${encodeURIComponent(MARCA + chave)}`, { method: 'DELETE' });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const somaDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const ds = (s) => new Date(s + 'T12:00:00').getDay();
const reais = (v) => 'R$ ' + (Math.round((Number(v) || 0) / 10) * 10).toLocaleString('pt-BR');
const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
// O dia do calendário em Floripa — o mesmo que o servidor usa pra cortar a previsão.
const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

await import('./sem-extensao.mjs');
const P = await import('../lib/previsaoDemanda.js');
const K = await import('../lib/clima.js');

// ---------- a conta ----------
console.log('\n### A CONTA (lib/clima.js)');
cobra('códigos do CPTEC: cl/ps/pn seco, ci/pp possibilidade, c/pc chuva, t tempestade', [K.nivelDaCondicao('cl'), K.nivelDaCondicao('pn'), K.nivelDaCondicao('ci'), K.nivelDaCondicao('pp'), K.nivelDaCondicao('c'), K.nivelDaCondicao('PC'), K.nivelDaCondicao('t')].join('') === '0011223');
cobra('código desconhecido: lê a descrição', K.nivelDaCondicao('zz', 'Temporal com raios') === 3 && K.nivelDaCondicao('zz', 'Possibilidade de chuva') === 1 && K.nivelDaCondicao('zz', 'Pancadas fortes') === 2 && K.nivelDaCondicao('zz', 'Ensolarado') === 0);
const pv = K.lerPrevisaoCPTEC({ cidade: 'Florianópolis', estado: 'SC', atualizado_em: '2026-12-15', clima: [
  { data: '2026-12-17', condicao: 'c', condicao_desc: 'Chuva', min: 20, max: 25 },
  { data: '2026-12-16', condicao: 'ps', condicao_desc: 'Predomínio de Sol', min: '19', max: 28 },
  { data: 'amanhã', condicao: 'c' }, null,
  { data: '2026-12-18', condicao: 'zz', condicao_desc: 'Chuvas isoladas', min: 99, max: null },
] });
cobra('a previsão do CPTEC: ordena, ignora data torta, temperatura absurda vira vazio', pv && pv.dias.length === 3 && pv.dias[0].data === '2026-12-16' && pv.dias[0].min === 19 && pv.dias[1].desc === 'Chuva' && pv.dias[1].nivel === 2 && pv.dias[2].min === null && pv.dias[2].nivel === 1 && pv.dias[2].desc === 'Chuvas isoladas', JSON.stringify(pv));
cobra('resposta torta do CPTEC: null (a tela segue sem o tempo)', K.lerPrevisaoCPTEC(null) === null && K.lerPrevisaoCPTEC({ clima: 'x' }) === null && K.lerPrevisaoCPTEC({ clima: [] }) === null);
const nasa = K.lerChuvaNasa({ properties: { parameter: { PRECTOTCORR: { 20261201: 12.345, 20261202: -999, 20261203: 0, x: 3, 20261204: 'abc' } } } });
cobra('a NASA: mm por dia, sem o -999 (dia ainda sem dado) nem lixo', JSON.stringify(nasa) === JSON.stringify({ '2026-12-01': 12.3, '2026-12-03': 0 }), JSON.stringify(nasa));
cobra('escolhe a cidade certa (sem acento, do estado certo)', K.escolherCidade([{ nome: 'Floriano', estado: 'PI', id: 1 }, { nome: 'Florianópolis', estado: 'XX', id: 2 }, { nome: 'Florianópolis', estado: 'SC', id: 228 }], 'florianopolis', 'SC').id === 228 && K.escolherCidade([{ nome: 'Floriano', id: 1 }], 'Florianópolis') === null);
cobra('capital conhecida tem onde medir a chuva ("Florianópolis - SC" também)', K.capitalDe('Florianópolis').uf === 'SC' && K.capitalDe('FLORIANOPOLIS - SC').lat === -27.6 && K.capitalDe('Garopaba') === null);
cobra('o ponto que sai pra NASA é arredondado a 0,1° (uns 10 km)', JSON.stringify(K.pontoDaCidade(-27.6134, -48.4871)) === JSON.stringify({ lat: -27.6, lng: -48.5 }));
cobra('faixas: <1 seco, 1–5 fraca, 5–15 moderada, 15+ forte', ['seco', 'fraca', 'moderada', 'forte', 'forte'].join() === [0.4, 3, 9.9, 15, 80].map(K.faixaDaChuva).join());

// ---------- o histórico de mentira ----------
// 20 semanas; segunda fechada. Em 12 dias choveu forte (22 mm) e entrou a
// METADE; em uns 20, chuva fraca (3 mm) e entrou o normal.
const BASE_DIA = [1600, 0, 500, 450, 800, 1200, 2500];
const ruido = (i) => 1 + 0.1 * Math.sin(i * 12.9898);
const receitas = [];
const mmDe = new Map();
for (let i = 140; i >= 1; i--) {
  const d = somaDias(HOJE, -i);
  const base = BASE_DIA[ds(d)];
  if (!base) continue;
  let mm = 0, efeito = 1;
  if (i <= 105 && i % 9 === 4) { mm = 22; efeito = 0.5; } else if (i <= 105 && i % 5 === 1) mm = 3;
  if (mm) mmDe.set(d, mm);
  const valor = Math.round(base * ruido(i) * efeito * 100) / 100;
  receitas.push({ id: `r${i}`, data: d, categoria: 'Caixa', descricao: 'Caixa', valor: valor.toFixed(2).replace('.', ',') });
}
// Os dias da previsão: um de chuva (aberto e sem feriado), um de "pode chover".
const futuros = [1, 2, 3, 4, 5].map((k) => somaDias(HOJE, k)).filter((d) => ds(d) !== 1 && !P.feriadoDe(d));
const CHUVA = futuros[0], TALVEZ = futuros[1];
// O CPTEC às vezes ainda traz ONTEM no começo da lista: tem que sumir.
const previsaoFake = () => ({ cidade: 'Florianópolis', estado: 'SC', atualizado_em: HOJE, clima: [-1, 0, 1, 2, 3, 4, 5].map((k) => {
  const d = somaDias(HOJE, k);
  return d === CHUVA ? { data: d, condicao: 'c', condicao_desc: 'Chuva', min: 20, max: 25, indice_uv: 0 }
    : d === TALVEZ ? { data: d, condicao: 'ci', condicao_desc: 'Chuvas Isoladas', min: 21, max: 27, indice_uv: 5 }
    : { data: d, condicao: k === 0 ? 'ps' : 'pn', condicao_desc: k === 0 ? 'Predomínio de Sol' : 'Parcialmente Nublado', min: 22, max: 28, indice_uv: 9 };
}) });

// ---------- o CPTEC e a NASA de mentira ----------
const pedidos = [];
let falhar = false;
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  pedidos.push(req.url);
  const manda = (st, corpo) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  if (falhar) return manda(503, { erro: 'fora do ar' });
  if (u.pathname === '/cptec/cidade/florianopolis') return manda(200, [{ nome: 'Floriano', estado: 'PI', regiao: 'Nordeste', id: 2003 }, { nome: 'Florianópolis', estado: 'SC', regiao: 'Sul', id: 228 }]);
  if (u.pathname === '/cptec/cidade/garopaba') return manda(200, [{ nome: 'Garopaba', estado: 'SC', regiao: 'Sul', id: 4321 }]);
  if (u.pathname === '/cptec/clima/previsao/228/6' || u.pathname === '/cptec/clima/previsao/4321/6') return manda(200, previsaoFake());
  if (u.pathname === '/nasa') {
    const ini = u.searchParams.get('start'), fim = u.searchParams.get('end');
    const out = {};
    for (let d = `${ini.slice(0, 4)}-${ini.slice(4, 6)}-${ini.slice(6)}`, f = `${fim.slice(0, 4)}-${fim.slice(4, 6)}-${fim.slice(6)}`; d <= f; d = somaDias(d, 1)) {
      // os 2 últimos dias a NASA ainda não tem
      out[d.replace(/-/g, '')] = d > somaDias(f, -2) ? -999 : (mmDe.get(d) || 0);
    }
    return manda(200, { type: 'Feature', properties: { parameter: { PRECTOTCORR: out } } });
  }
  return manda(404, { erro: 'não sei' });
});
await new Promise((ok) => fake.listen(54399, '127.0.0.1', ok));
const quantos = (re) => pedidos.filter((p) => re.test(p)).length;

// ---------- o banco ----------
await fetch(`${BANCO}?chave=like.${MARCA}venda:*`, { method: 'DELETE' });
await fetch(`${BANCO}?chave=like.${MARCA}reserva:*`, { method: 'DELETE' });
await apagar('clima'); await apagar('localBar');
const p0 = (await linha('painel')) || {};
const NOME_BAR = (p0.negocio && p0.negocio.nome) || '';
const painelCom = async (cidade) => { const p = (await linha('painel')) || {}; await gravarVarios([['painel', { ...p, negocio: { ...(p.negocio || {}), cidade } }]]); };
await gravarVarios([['painel', { ...p0, receitas, despesas: [], compras: [], diario: [], cotacoes: [], previsaoAjustes: {}, negocio: { ...(p0.negocio || {}), cidade: 'Florianópolis' } }]]);

// ---------- a tela ----------
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 2400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const pg = await ctx.newPage();
// A tarde de hoje (o "dia do bar" de antes das 6h seria ontem).
await pg.clock.setFixedTime(new Date(`${HOJE}T15:00:00-03:00`));
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
pg.on('dialog', (d) => d.accept());
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
const abrirPrevisao = async () => { await clicar('Previsão'); await pg.waitForTimeout(3500); };
const txt = async (sel) => limpa(await pg.locator(sel).first().innerText().catch(() => ''));
const pedir = (url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, j };
}, { url, corpo });
await abrirPrevisao();

console.log('\n### A ROTA');
cobra('buscou a cidade, a previsão e a chuva — uma vez cada', quantos(/^\/cptec\/cidade\//) === 1 && quantos(/^\/cptec\/clima\/previsao\/228\/6$/) === 1 && quantos(/^\/nasa\?/) === 1, JSON.stringify(pedidos));
const urlNasa = pedidos.find((p) => p.startsWith('/nasa?')) || '';
const qn = new URL(urlNasa, 'http://x').searchParams;
cobra('pra NASA sai só a chuva e um ponto arredondado a 0,1° (o centro da capital)', qn.get('parameters') === 'PRECTOTCORR' && qn.get('latitude') === '-27.6' && /^-48\.\d$/.test(qn.get('longitude') || '') && qn.get('end') === somaDias(HOJE, -1).replace(/-/g, ''), urlNasa);
cobra('e o nome do bar não vai em pedido nenhum', !NOME_BAR || !pedidos.some((p) => decodeURIComponent(p).toLowerCase().includes(NOME_BAR.toLowerCase())));
const cl = await linha('clima');
cobra('ficou guardado: a previsão, o código da cidade e a chuva (sem os dias de -999)', cl && cl.previsao?.dias?.length === 7 && cl.cptec?.id === 228 && cl.chuva?.dias && !(somaDias(HOJE, -1) in cl.chuva.dias) && cl.chuva.dias[somaDias(HOJE, -3)] != null, JSON.stringify(cl).slice(0, 200));
const r1 = await pedir('/api/clima');
cobra('a rota devolve a previsão de HOJE em diante (ontem sai) e de onde mediu a chuva', r1.j?.ok && r1.j.cidade === 'Florianópolis' && r1.j.previsao.dias.length === 6 && r1.j.previsao.dias[0].data === HOJE && r1.j.ondeMede === 'cidade' && Object.keys(r1.j.chuva.dias).length > 300, JSON.stringify(r1.j).slice(0, 160));
cobra('abrir de novo NÃO busca de novo (vale o guardado)', pedidos.length === 3, String(pedidos.length));

console.log('\n### O QUE A CHUVA FEZ NO MOVIMENTO');
const serie = P.montarSerie({ receitas, vendas: [], cardapio: [] });
const ef = K.efeitoDaChuva({ serie, hoje: HOJE, chuva: cl.chuva.dias });
const forte = ef.faixas.forte, fraca = ef.faixas.fraca;
cobra(`chuva forte: ~metade do normal (${forte.n} dias, ${forte.mediana && forte.mediana.toFixed(2)})`, forte.n >= 5 && forte.mediana > 0.4 && forte.mediana < 0.6);
cobra(`chuva fraca: perto do normal (${fraca.n} dias, ${fraca.mediana && fraca.mediana.toFixed(2)})`, fraca.n >= 8 && Math.abs(fraca.mediana - 1) < 0.08);
cobra('feriado e dia fechado ficam de fora', ef.lista.every((x) => !P.feriadoDe(x.data) && x.valor > 0));
cobra('sem histórico ou sem chuva: nada (não quebra)', K.efeitoDaChuva({ serie: { primeiro: '', valor: new Map() }, hoje: HOJE, chuva: cl.chuva.dias }).dias === 0 && K.efeitoDaChuva({ serie, hoje: HOJE, chuva: null }).dias === 0);
// Três dias de chuva forte que contaram, escolhidos um por um. Antes eram "os dos
// últimos 40 dias", e em 02/01/2027 caíram quatro ali: o teste falhava pelo calendário.
const tresFortes = new Set(ef.lista.filter((x) => cl.chuva.dias[x.data] >= 15).slice(0, 3).map((x) => x.data));
const poucos = K.efeitoDaChuva({ serie, hoje: HOJE, chuva: Object.fromEntries(Object.entries(cl.chuva.dias).filter(([d, mm]) => mm < 15 || tresFortes.has(d))) });
cobra('com menos de 4 dias de chuva forte, não arrisca número', poucos.faixas.forte.n === 3 && poucos.faixas.forte.mediana === null, JSON.stringify(poucos.faixas.forte));

console.log('\n### A TELA');
cobra(`o dia de chuva (${CHUVA}) mostra "🌧️ chuva"`, (await txt(`[data-pv-dia="${CHUVA}"] [data-pv-tempo="c"]`)) === '🌧️ chuva', await txt(`[data-pv-dia="${CHUVA}"] [data-pv-tempo]`));
cobra('o de chuva isolada mostra "🌦️ pode chover"', (await txt(`[data-pv-dia="${TALVEZ}"] [data-pv-tempo]`)) === '🌦️ pode chover');
cobra('o de sol mostra a máxima: "☀️ 28°"', (await txt(`[data-pv-dia="${HOJE}"] [data-pv-tempo]`)) === '☀️ 28°', await txt(`[data-pv-dia="${HOJE}"] [data-pv-tempo]`));
cobra('o 7º dia (o CPTEC só dá 6) fica sem — e sem quebrar', (await pg.locator(`[data-pv-dia="${somaDias(HOJE, 6)}"] [data-pv-tempo]`).count()) === 0);
const rod = await txt('[data-pv-clima-rodape]');
cobra('o rodapé diz o efeito, de onde vem o tempo e onde foi medida a chuva', rod.includes(`☔ Nos teus dias de chuva forte (${forte.n}) entrou em geral ${pct(forte.mediana - 1)} a menos.`) && rod.includes('Tempo: CPTEC/INPE, Florianópolis') && rod.includes('NASA POWER (medida no centro da cidade'), rod);
await pg.locator(`[data-pv-dia="${CHUVA}"]`).click();
await pg.waitForTimeout(600);
cobra('no detalhe: "🌧️ Chuva · 20° a 25°"', (await txt('[data-pv-tempo-dia]')) === '🌧️ Chuva · 20° a 25°', await txt('[data-pv-tempo-dia]'));
const caixa = await txt('[data-pv-chuva]');
const conta = Number(String(await txt('[data-pv-esperado]')).replace(/[^\d]/g, ''));
cobra(`e o aviso: chuva forte (${forte.n} dias) = ${pct(forte.mediana - 1)} a menos; fraca quase não muda; a decisão é dela`, caixa.includes(`Previsão de chuva. Nos dias de chuva forte com o bar aberto (${forte.n}), entrou em geral ${pct(forte.mediana - 1)} a menos que num dia normal`) && caixa.includes('Chuva fraca quase não mudou o movimento.') && caixa.includes('A previsão não diz se vai ser forte — vai pelo teu faro.'), caixa);
cobra('com quanto daria se vier forte', caixa.includes(`se vier forte, ~${reais(conta * forte.mediana).replace(/\s/g, ' ')}`) || /se vier forte, ~R\$ [\d.]+/.test(caixa), caixa);
await pg.locator('[data-pv-usar-chuva]').click();
await pg.waitForTimeout(2500);
const aj = ((await linha('painel')) || {}).previsaoAjustes || {};
cobra('"Usar isso" vira o faro dela no dia: o fator da chuva forte, com a nota "chuva forte"', aj[CHUVA] && Math.abs(aj[CHUVA].fator - Math.round(forte.mediana * 100) / 100) < 1e-9 && aj[CHUVA].nota === 'chuva forte', JSON.stringify(aj[CHUVA]));
cobra('o dia ganha a etiqueta do faro e o "Usar isso" some', /teu faro −\d+%/.test(await txt(`[data-pv-dia="${CHUVA}"] [data-pv-faro-tag]`)) && (await pg.locator('[data-pv-usar-chuva]').count()) === 0);
await pg.locator(`[data-pv-dia="${TALVEZ}"]`).click();
await pg.waitForTimeout(600);
cobra('no dia de "pode chover": só o lembrete da chuva fraca, sem "Usar isso"', /^Chuvas isoladas\. Nos dias de chuva fraca \(\d+\), o movimento ficou perto do normal\.$/.test(await txt('[data-pv-chuva]')) && (await pg.locator('[data-pv-usar-chuva]').count()) === 0, await txt('[data-pv-chuva]'));
await pg.locator(`[data-pv-dia="${HOJE}"]`).click();
await pg.waitForTimeout(600);
cobra('no dia de sol: sem aviso de chuva', (await pg.locator('[data-pv-chuva]').count()) === 0 && (await txt('[data-pv-tempo-dia]')) === '☀️ Predomínio de sol · 22° a 28°', await txt('[data-pv-tempo-dia]'));
const larg = await pg.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular a página não vaza pro lado', larg[0] <= larg[1], JSON.stringify(larg));

console.log('\n### SEM NENHUM DIA DE CHUVA FRACA NO HISTÓRICO');
{
  const c = await linha('clima');
  const semFraca = Object.fromEntries(Object.entries(c.chuva.dias).map(([d, mm]) => [d, mm >= 1 && mm < 5 ? 0 : mm]));
  await gravarVarios([['clima', { ...c, chuva: { ...c.chuva, dias: semFraca } }]]);
  await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3800);
  await abrirPrevisao();
  await pg.locator(`[data-pv-dia="${TALVEZ}"]`).click();
  await pg.waitForTimeout(600);
  cobra('no dia de "pode chover", sem dado de chuva fraca: nenhum aviso (e a tela não quebra)', (await pg.locator('[data-pv-chuva]').count()) === 0 && (await txt('[data-pv-tempo-dia]')).startsWith('🌦️ Chuvas isoladas'));
  await pg.locator(`[data-pv-dia="${CHUVA}"]`).click();
  await pg.waitForTimeout(600);
  cobra('e no dia de chuva o aviso da chuva forte continua, sem a frase da chuva fraca', /chuva forte com o bar aberto/.test(await txt('[data-pv-chuva]')) && !/Chuva fraca/.test(await txt('[data-pv-chuva]')));
  await gravarVarios([['clima', c]]);
}

console.log('\n### QUANDO A FONTE CAI');
const velho = await linha('clima');
await gravarVarios([['clima', { ...velho, previsao: { ...velho.previsao, em: Date.now() - 4 * 3600e3 }, chuva: { ...velho.chuva, em: Date.now() - 13 * 3600e3 } }]]);
falhar = true;
const antes = pedidos.length;
const r2 = await pedir('/api/clima');
cobra('tenta buscar de novo (passou das 3h / 12h) e a fonte está fora...', pedidos.length === antes + 2, JSON.stringify(pedidos.slice(antes)));
cobra('...e vale o que estava guardado', r2.j?.ok && r2.j.previsao?.dias?.length === 6 && !!r2.j.chuva, JSON.stringify(r2.j).slice(0, 120));
const cl2 = await linha('clima');
cobra('o erro fica anotado', /503/.test(cl2.erroPrevisao || '') && /503/.test(cl2.erroChuva || ''), `${cl2.erroPrevisao} | ${cl2.erroChuva}`);
await pedir('/api/clima');
cobra('e na meia hora seguinte não tenta de novo (a tela não fica esperando à toa)', pedidos.length === antes + 2);
falhar = false;
await gravarVarios([['clima', { ...cl2, tentouPrevisao: { ...cl2.tentouPrevisao, em: Date.now() - 31 * 60e3 }, tentouChuva: { ...cl2.tentouChuva, em: Date.now() - 31 * 60e3 } }]]);
await pedir('/api/clima');
const cl3 = await linha('clima');
cobra('passada a meia hora, busca de novo e o erro sai', pedidos.length === antes + 4 && !cl3.erroPrevisao && !cl3.erroChuva && Date.now() - cl3.previsao.em < 60e3);

console.log('\n### O BAR MARCADO NO PONTO, OUTRA CIDADE, SEM CIDADE');
await gravarVarios([['localBar', { lat: -27.4312, lng: -48.3987, precisao: 10, raio: 150, em: new Date().toISOString() }]]);
const r3 = await pedir('/api/clima');
const urlNasa2 = pedidos.filter((p) => p.startsWith('/nasa?')).pop();
const qn2 = new URL(urlNasa2, 'http://x').searchParams;
cobra('com o bar marcado, a chuva passa a ser medida perto dele (ainda arredondado a 0,1°)', r3.j?.ondeMede === 'bar' && qn2.get('latitude') === '-27.4' && qn2.get('longitude') === '-48.4', urlNasa2);
await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3800);
await abrirPrevisao();
cobra('e o rodapé para de falar em "centro da cidade"', /NASA POWER\./.test(await txt('[data-pv-clima-rodape]')) && !/centro da cidade/.test(await txt('[data-pv-clima-rodape]')), await txt('[data-pv-clima-rodape]'));
await apagar('localBar');
await painelCom('Garopaba');
const r4 = await pedir('/api/clima');
cobra('cidade que não é capital e sem bar marcado: previsão sim, chuva passada não', r4.j?.ok && r4.j.cidade === 'Garopaba' && r4.j.previsao?.dias?.length === 6 && r4.j.chuva === null && r4.j.ondeMede === null, JSON.stringify(r4.j).slice(0, 160));
await painelCom('');
const r5 = await pedir('/api/clima');
cobra('sem cidade cadastrada: não busca nada', r5.j?.ok && r5.j.semCidade === true && !('previsao' in r5.j));
await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3800);
await abrirPrevisao();
cobra('e a Previsão aparece como antes, sem o tempo', (await pg.locator('[data-pv-dia]').count()) === 7 && (await pg.locator('[data-pv-tempo]').count()) === 0 && (await pg.locator('[data-pv-clima-rodape]').count()) === 0);
await painelCom('Florianópolis');

console.log('\n### SÓ A DONA');
const ctx2 = await b.newContext();
const pg2 = await ctx2.newPage();
await pg2.goto(BASE, { waitUntil: 'domcontentloaded' });
const semLogin = await pg2.evaluate(async () => { const r = await fetch('/api/clima'); let t = ''; try { t = await r.text(); } catch { /* */ } return { s: r.status, t }; });
cobra('sem login: não entra', semLogin.s === 401 && !/previsao|chuva/.test(semLogin.t), `${semLogin.s} ${semLogin.t.slice(0, 80)}`);
await pedir('/api/acessos', { acao: 'senha', papel: 'cozinha', nova: 'Cozinha@1' });
const login = await pg2.evaluate(async () => (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'cozinha', senha: 'Cozinha@1', lembrar: true }) })).status);
const daCozinha = await pg2.evaluate(async () => { const r = await fetch('/api/clima'); return { s: r.status, t: await r.text() }; });
cobra('a cozinha também não (a Previsão é da dona)', login === 200 && daCozinha.s === 401 && !/previsao|chuva/.test(daCozinha.t), `${login} ${daCozinha.s} ${daCozinha.t.slice(0, 80)}`);

await b.close();
fake.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
