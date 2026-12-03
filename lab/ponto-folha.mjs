// "PRECISO QUE A FOLHA DELA FECHE DO DIA 10 AO 10 DO MÊS SEGUINTE." (e, ao
//  arrumar o ponto da Sarah, ela achou um turno de quase 3 dias: a "Saída" de
//  terça fechou o turno de domingo que ficou aberto.)
//
// O que este teste guarda:
//   A FOLHA — com o fechamento no dia 10 a folha de dezembro vai de 10/11 a 09/12
//     (o dia 10 abre a folha nova: nenhum dia conta duas vezes), em TODAS as
//     contas: horas, saldo, banco de horas, valor da hora e quanto pagar. Com 1
//     (ou sem configurar) é o mês do calendário, igual a sempre foi. Só a dona muda.
//   O TURNO ESQUECIDO — turno aberto há mais de 16h não vale como "em trabalho":
//     a Saída não fecha um turno de outro dia, a Entrada de hoje abre o turno novo
//     e deixa o velho marcado pra dona corrigir, e a tela diz isso.
import { execFileSync } from 'node:child_process';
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
const SENHA_G = 'Sarah@2026';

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

// ---- a conta, sem tela (o mesmo código que o app usa) --------------------------
const node = (codigo) => execFileSync('node', ['--no-warnings', '--input-type=module', '-e', `const L = await import('./lib/ponto.js'); ${codigo}`], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname }).trim();
console.log('\n### A FOLHA, EM CONTA');
const j = (codigo) => JSON.parse(node(`console.log(JSON.stringify(${codigo}))`));
const dias = j(`['2026-11-09','2026-11-10','2026-12-09','2026-12-10','2026-12-31','2027-01-09','2027-01-10'].map((d) => L.periodoDaData(d, 10))`);
cobra('o dia 9 ainda é da folha do mês; o dia 10 já abre a folha seguinte', JSON.stringify(dias) === JSON.stringify(['2026-11', '2026-12', '2026-12', '2027-01', '2027-01', '2027-01', '2027-02']), JSON.stringify(dias));
const lim = j(`[L.limitesDoPeriodo('2026-12', 10), L.limitesDoPeriodo('2027-01', 10)]`);
cobra('a folha de dezembro vai de 10/11 a 09/12 (e a de janeiro atravessa o ano: 10/12 a 09/01)', lim[0].ini === '2026-11-10' && lim[0].fim === '2026-12-09' && lim[1].ini === '2026-12-10' && lim[1].fim === '2027-01-09', JSON.stringify(lim));
const dd = j(`L.diasDoPeriodo('2026-12', 10)`);
cobra('são 30 dias seguidos, de 10/11 a 09/12, sem repetir nenhum', dd.length === 30 && dd[0] === '2026-11-10' && dd[29] === '2026-12-09' && new Set(dd).size === 30, `${dd.length} ${dd[0]}..${dd[dd.length - 1]}`);
const cal = j(`[L.periodoDaData('2026-11-30', 1), L.periodoDaData('2026-11-30'), L.periodoDaData('2026-11-30', 'abc'), L.periodoDaData('2026-11-30', 99), L.limitesDoPeriodo('2026-11')]`);
cobra('sem fechamento (1, nada, lixo ou fora de 2 a 28) é o mês do calendário, como sempre foi', cal[0] === '2026-11' && cal[1] === '2026-11' && cal[2] === '2026-11' && cal[3] === '2026-11' && cal[4].ini === '2026-11-01' && cal[4].fim === '2026-11-30', JSON.stringify(cal));
// o valor da hora conta os dias de escala DA FOLHA (qua a sáb, 8h, R$ 3.200)
const escala = { dias: [3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 };
let esperadoDias = 0;
for (let d = new Date('2026-11-10T12:00:00Z'); d <= new Date('2026-12-09T12:00:00Z'); d = new Date(d.getTime() + 86400000)) if ([3, 4, 5, 6].includes(d.getUTCDay())) esperadoDias += 1;
const vh = j(`[L.diasDeEscalaDoMes(${JSON.stringify(escala)}, '2026-12', 10), L.valorHoraDoMes(${JSON.stringify(escala)}, '2026-12', 10), L.diasDeEscalaDoMes(${JSON.stringify(escala)}, '2026-12')]`);
cobra(`a escala da folha de 10/11 a 09/12 tem ${esperadoDias} dias (contados à mão)`, vh[0] === esperadoDias, `${vh[0]} x ${esperadoDias}`);
cobra('e a hora vale o salário dividido pelas horas DESSA folha (não do mês do calendário)', Math.abs(vh[1] - 3200 / (esperadoDias * 8)) < 1e-9 && vh[0] !== vh[2], `${vh[1]} (calendário: ${vh[2]} dias)`);
// o turno de 9/11 e o de 10/11 caem em folhas diferentes
const t = (data) => ({ id: data, data, entrada: `${data}T19:00:00.000Z`, saida: `${data}T23:00:00.000Z` });
const ac = j(`L.saldoAcumulado([${JSON.stringify(t('2026-11-09'))}, ${JSON.stringify(t('2026-11-10'))}], ${JSON.stringify(escala)}, '2026-12-20', 10).meses.map((m) => [m.mes, m.s.trabalhado])`);
cobra('o turno de 09/11 é da folha de novembro e o de 10/11 da de dezembro (4h cada)', JSON.stringify(ac) === JSON.stringify([['2026-11', 4], ['2026-12', 4]]), JSON.stringify(ac));
const pg = j(`[L.aPagarNoMes([${JSON.stringify(t('2026-11-09'))}, ${JSON.stringify(t('2026-11-10'))}, ${JSON.stringify(t('2026-12-09'))}, ${JSON.stringify(t('2026-12-10'))}], ${JSON.stringify(escala)}, '2026-12', 10).turnos, L.aPagarNoMes([${JSON.stringify(t('2026-11-09'))}, ${JSON.stringify(t('2026-11-10'))}], ${JSON.stringify(escala)}, '2026-11', 10).turnos]`);
cobra('"A pagar" da folha de dezembro conta só os turnos de 10/11 a 09/12 (2 de 4)', pg[0] === 2 && pg[1] === 1, JSON.stringify(pg));
const fa = j(`L.diasDeEscala(${JSON.stringify(escala)}, '2026-12', '2026-11-20', 10)`);
cobra('na folha em andamento só contam como falta os dias de escala que já passaram (até ontem)', fa.every((d) => d < '2026-11-20') && fa[0] === '2026-11-11' && !fa.includes('2026-11-20'), JSON.stringify(fa));
const esq = j(`[L.turnoEsquecido({ entrada: new Date(Date.now() - 72 * 3600e3).toISOString(), saida: null }), L.turnoEsquecido({ entrada: new Date(Date.now() - 3 * 3600e3).toISOString(), saida: null }), L.turnoEsquecido({ entrada: new Date(Date.now() - 72 * 3600e3).toISOString(), saida: new Date().toISOString() })]`);
cobra('turno aberto há 72h é esquecido; há 3h não; já com saída nunca', esq[0] === true && esq[1] === false && esq[2] === false, JSON.stringify(esq));

// ---- o banco de mentira ---------------------------------------------------------
const p0 = await linha('painel') || {};
await gravarLinha('painel', { ...p0, negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } }, estoque: [], cardapio: [], receitas: [], despesas: [], compras: [], diario: [], tarefasGerente: [] });
await gravarLinha('jornadas', { gerente: { nome: 'Sarah Lima', dias: [0, 1, 2, 3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 } });
await fetch(`${BANCO}?chave=eq.${MARCA}pontoConfig`, { method: 'DELETE' });
await fetch(`${BANCO}?chave=like.${MARCA}ponto:*`, { method: 'DELETE' });
// A "virada" mais recente: o dia 10 que já passou (ou é hoje).
const [aa, mm0, dd0] = HOJE.split('-').map(Number);
const viradaMes = dd0 >= 10 ? `${aa}-${String(mm0).padStart(2, '0')}` : maisDias(`${aa}-${String(mm0).padStart(2, '0')}-01`, -1).slice(0, 7);
const VIRADA = `${viradaMes}-10`;
const aviraMes = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const FIM = `${aviraMes(viradaMes)}-09`;
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ANTES = maisDias(VIRADA, -1);
const turno = (id, data) => ({ chave: `${MARCA}ponto:${id}`, valor: { id, nome: 'Sarah Lima', papel: 'gerente', data, entrada: `${data}T19:00:00.000Z`, saida: `${maisDias(data, 1)}T03:00:00.000Z` } });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([turno('t-antes', ANTES), turno('t-virada', VIRADA)]) });

const rua = await novo();
const dona = await novo();
await dona.setViewportSize({ width: 1100, height: 900 });
await entrar(dona, 'Karen', 'Teste@123');
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_G });

console.log('\n### SÓ A DONA MUDA O FECHAMENTO');
const sarah = await novo();
await entrar(sarah, 'Gerente', SENHA_G);
await sarah.waitForTimeout(1200);
const naoDona = await pedir(sarah, '/api/ponto', { acao: 'config', fechamentoDia: 10 });
cobra('a gerente não consegue mudar (403)', naoDona.status === 403, String(naoDona.status));
cobra('sem configurar, o ponto devolve o mês do calendário (fechamentoDia 1)', (await pedir(sarah, '/api/ponto')).j.config?.fechamentoDia === 1);
for (const [rot, valor, esperado] of [['0', 0, 1], ['99', 99, 1], ['lixo', 'abc', 1], ['dia 10', 10, 10]]) {
  const r = await pedir(dona, '/api/ponto', { acao: 'config', fechamentoDia: valor });
  cobra(`a dona manda ${rot}: fica ${esperado}`, r.status === 200 && r.j.config?.fechamentoDia === esperado, JSON.stringify(r.j.config));
}
cobra('e a gerente já enxerga o dia 10 (todo mundo precisa saber de que folha está olhando)', (await pedir(sarah, '/api/ponto')).j.config?.fechamentoDia === 10);

console.log('\n### A TELA DO PONTO DA DONA');
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3800);
await dona.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => /^ponto$/i.test(String(e.innerText || '').trim()) || e.getAttribute('data-nav') === 'ponto'); if (x) x.click(); });
await dona.waitForTimeout(2500);
let tp = limpa(await dona.locator('body').innerText());
const rotAtual = `${ddmm(VIRADA)} a ${ddmm(FIM)}`;
const rotAnt = `${ddmm(maisDias(`${viradaMes}-01`, -1).slice(0, 7) + '-10')} a ${ddmm(maisDias(VIRADA, -1))}`;
cobra(`a tela mostra a folha em andamento (${rotAtual})`, tp.includes(rotAtual), (tp.match(/\d\d\/\d\d a \d\d\/\d\d/g) || []).join(' | '));
cobra(`e a folha anterior (${rotAnt}) no seletor`, tp.includes(rotAnt));
const horasKpi = (txt) => (txt.match(/HORAS NA FOLHA\s+(\d+h(?: \d+min)?)/i) || [])[1];
cobra('as horas da folha em andamento: só o turno da virada (8h), não o do dia anterior (16h)', horasKpi(tp) === '8h', horasKpi(tp));
await dona.evaluate((rot) => { const x = [...document.querySelectorAll('button')].find((e) => e.innerText.includes(rot)); if (x) x.click(); }, rotAnt);
await dona.waitForTimeout(800);
tp = limpa(await dona.locator('body').innerText());
cobra('na folha anterior: o turno do dia anterior à virada (8h), e o título diz "folha"', horasKpi(tp) === '8h' && /Sarah Lima/.test(tp), horasKpi(tp));

console.log('\n### O CONTROLE NA TELA');
const abrirCfg = await dona.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /Configurar jornada/i.test(e.innerText)); if (x) { x.click(); return true; } return false; });
await dona.waitForTimeout(600);
cobra('a configuração tem "Quando a folha fecha"', abrirCfg && (await dona.locator('[data-fechamento]').count()) === 1);
cobra('mostrando o dia 10 escolhido', (await dona.locator('select[data-fechamento-dia]').inputValue()) === '10');
await dona.locator('select[data-fechamento-dia]').selectOption('1');
await dona.waitForTimeout(1500);
cobra('a dona volta pro mês do calendário pela tela', (await pedir(dona, '/api/ponto')).j.config?.fechamentoDia === 1 && /salvo/.test(limpa(await dona.locator('[data-msg-fechamento]').innerText())));
await dona.locator('select[data-fechamento-dia]').selectOption('10');
await dona.waitForTimeout(1500);
cobra('e escolhe o dia 10 de novo', (await pedir(dona, '/api/ponto')).j.config?.fechamentoDia === 10);

console.log('\n### O TURNO ESQUECIDO');
const agora = Date.now();
const dBR = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  { chave: `${MARCA}ponto:t-velho`, valor: { id: 't-velho', nome: 'Sarah Lima', papel: 'gerente', data: dBR(agora - 72 * 3600e3), entrada: new Date(agora - 72 * 3600e3).toISOString(), saida: null } },
]) });
const sarah2 = await novo();
await entrar(sarah2, 'Gerente', SENHA_G);
await sarah2.waitForTimeout(1200);
const registro = async (id) => (await linha(`ponto:${id}`)) || null;
const s1 = await pedir(sarah2, '/api/ponto', { acao: 'saida', nome: 'Sarah Lima' });
cobra('a "Saída" NÃO fecha o turno aberto há 3 dias (409, e diz por quê)', s1.status === 409 && s1.j.esquecido === true && /sem saída/.test(s1.j.erro || ''), `${s1.status} ${s1.j?.erro || ''}`);
cobra('o turno antigo continua sem saída', (await registro('t-velho'))?.saida === null);
// a tela
await sarah2.evaluate(() => document.querySelector('[data-nav="ponto"]').click());
await sarah2.waitForTimeout(1500);
const bt = limpa(await sarah2.locator('body').innerText());
cobra('a tela dela avisa que o turno de 3 dias atrás ficou sem saída', (await sarah2.locator('[data-turno-esquecido]').count()) === 1 && /ficou sem saída/.test(bt));
cobra('e oferece "Registrar Entrada" (não "Registrar Saída")', (await sarah2.locator('button:has-text("Registrar Entrada")').count()) === 1 && (await sarah2.locator('button:has-text("Registrar Saída")').count()) === 0);
const e1 = await pedir(sarah2, '/api/ponto', { acao: 'entrada', nome: 'Sarah Lima' });
cobra('a Entrada de hoje abre o turno novo e avisa do esquecido', e1.status === 200 && !e1.j.jaAberto && e1.j.registro?.saida === null && e1.j.esqueceuAntes?.[0]?.id === 't-velho', JSON.stringify(e1.j).slice(0, 140));
cobra('o turno velho fica marcado como esquecido, ainda sem saída (horas: 0)', (await registro('t-velho'))?.esquecido === true && (await registro('t-velho'))?.saida === null);
const e2 = await pedir(sarah2, '/api/ponto', { acao: 'entrada', nome: 'Sarah Lima' });
cobra('bater a entrada de novo hoje não duplica (já está em trabalho)', e2.j.jaAberto === true && e2.j.registro?.id === e1.j.registro?.id);
const s2 = await pedir(sarah2, '/api/ponto', { acao: 'saida', nome: 'Sarah Lima' });
cobra('agora a Saída fecha o turno de HOJE, e só ele', s2.status === 200 && s2.j.registro?.id === e1.j.registro?.id && !!s2.j.registro?.saida, JSON.stringify(s2.j).slice(0, 100));
cobra('o turno velho segue sem saída (ninguém inventou hora pra ele)', (await registro('t-velho'))?.saida === null);
// a dona vê
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3800);
await dona.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => /^ponto$/i.test(String(e.innerText || '').trim()) || e.getAttribute('data-nav') === 'ponto'); if (x) x.click(); });
await dona.waitForTimeout(2500);
cobra('a dona vê o cartão "Turno sem saída" com o nome e o dia', (await dona.locator('[data-turnos-esquecidos]').count()) === 1 && /Sarah Lima/.test(limpa(await dona.locator('[data-turnos-esquecidos]').innerText())));
cobra('e ele não conta como "Trabalhando agora"', !/Trabalhando agora/.test(limpa(await dona.locator('body').innerText())));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
