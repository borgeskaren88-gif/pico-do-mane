// "Quero que pesquises apps que sejam parecidos com a minha área de Brain e
// melhore ela… gostaria de usar mais ele mas não tem sido muito funcional."
//
// O que este teste guarda:
//   - A LINHA DE ANOTAR entende português de bar ("amanhã 10h", "toda terça",
//     "todo dia 10", "ideia:", "gerente:") e grava no lugar certo — e, na
//     dúvida, não inventa data ("comprar 10 caixas" continua sem dia);
//   - o que REPETE pula pra próxima vez quando ela risca (no servidor, não só
//     na tela), e uma tela antiga que salva sem o campo não apaga a repetição;
//   - o que FICOU PRA TRÁS (até 7 dias, sem riscar) aparece na aba Hoje, com
//     "pra hoje" — antes sumia;
//   - a aba Hoje junta compromisso, mesa reservada, o que não tem dia e o que
//     está com a gerente;
//   - o CADERNO acha pela busca (até pelo texto de dentro, sem mostrar o texto
//     de dentro), fixa no topo, muda o estado direto e vira compromisso;
//   - nada vaza pro lado no celular, e no computador a aba Hoje tem 2 colunas.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: `${MARCA}${k}`, valor: v }))) });
const comps = async () => (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}compromisso:*`)).json()).map((r) => r.valor);
const comp = async (id) => (await comps()).find((c) => c.id === id);
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mais = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const AMANHA = mais(HOJE, 1);
const dow = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();

// ---------------------------------------------------------------- o "entendedor"
console.log('\n### A FRASE VIRA DIA, HORA E REPETIÇÃO');
const { entender, avancar, proximaVez } = await import('../lib/entendeData.js');
const SEG = '2026-12-14'; // uma segunda-feira
const e = (t, agora = '10:00') => entender(t, { hoje: SEG, agora });
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let r = e('ligar pro contador amanhã 10h');
cobra('"ligar pro contador amanhã 10h"', r.titulo === 'Ligar pro contador' && r.data === '2026-12-15' && r.hora === '10:00' && !r.repete, JSON.stringify(r));
r = e('Reunião com a cervejaria sexta às 15h30');
cobra('"sexta às 15h30" é a próxima sexta', r.titulo === 'Reunião com a cervejaria' && r.data === '2026-12-18' && r.hora === '15:30', JSON.stringify(r));
r = e('pagar aluguel todo dia 10');
cobra('"todo dia 10" é todo mês, e a primeira vez é o próximo dia 10', igual(r.repete, { tipo: 'mensal', dia: 10 }) && r.data === '2027-01-10' && r.titulo === 'Pagar aluguel', JSON.stringify(r));
r = e('pedido de chopp toda terça');
cobra('"toda terça" repete toda semana, a partir de amanhã', igual(r.repete, { tipo: 'semanal', dia: 2 }) && r.data === '2026-12-15' && r.titulo === 'Pedido de chopp', JSON.stringify(r));
r = e('fechar caixa todos os dias 23h');
cobra('"todos os dias 23h"', igual(r.repete, { tipo: 'diario' }) && r.data === SEG && r.hora === '23:00', JSON.stringify(r));
r = e('comprar 10 caixas de cerveja');
cobra('número solto NÃO vira data nem hora', !r.data && !r.hora && r.titulo === 'Comprar 10 caixas de cerveja', JSON.stringify(r));
r = e('ideia: noite de samba na quinta');
cobra('"ideia:" vai pro caderno com a frase inteira (a quinta fica no texto)', r.destino === 'caderno' && r.titulo === 'Noite de samba na quinta' && !r.data, JSON.stringify(r));
r = e('gerente: conferir o gelo amanhã');
cobra('"gerente:" vai pra gerente, com o dia', r.destino === 'gerente' && r.data === '2026-12-15' && r.titulo === 'Conferir o gelo', JSON.stringify(r));
r = e('ligar fornecedor 9h', '21:30');
cobra('só a hora, já passada faz tempo → amanhã', r.data === '2026-12-15' && r.hora === '09:00', JSON.stringify(r));
r = e('ligar fornecedor 18h', '17:00');
cobra('só a hora, ainda por vir → hoje', r.data === SEG && r.hora === '18:00', JSON.stringify(r));
r = e('encontro às 8 da noite', '10:00');
cobra('"8 da noite" é 20:00', r.hora === '20:00' && r.data === SEG, JSON.stringify(r));
r = e('dentista 18/12 14:00');
cobra('"18/12 14:00"', r.data === '2026-12-18' && r.hora === '14:00' && r.titulo === 'Dentista', JSON.stringify(r));
r = e('aniversário dia 5 de janeiro');
cobra('"dia 5 de janeiro" já passou este ano → o do ano que vem', r.data === '2027-01-05', JSON.stringify(r));
cobra('riscou a de terça na quinta → próxima terça', avancar({ tipo: 'semanal', dia: 2 }, '2026-12-15', '2026-12-17') === '2026-12-22');
cobra('todo dia 31 em fevereiro cai no dia 28', avancar({ tipo: 'mensal', dia: 31 }, '2027-01-31', '2027-01-31') === '2027-02-28');
cobra('todo dia riscado atrasado vai pra amanhã', avancar({ tipo: 'diario' }, '2026-12-10', SEG) === '2026-12-15');
cobra('a primeira vez conta o próprio dia', proximaVez({ tipo: 'semanal', dia: 1 }, SEG) === SEG);

// ---------------------------------------------------------------- semente
const p0 = await painel();
await gravar([['painel', { ...p0, negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } } }]]);
for (const p of ['compromisso:', 'reserva:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const C = (id, titulo, data, hora = '', extra = {}) => [`compromisso:${id}`, { id, titulo, data, hora, diaTodo: !hora, concluida: false, criadoEm: new Date().toISOString(), ...extra }];
await gravar([
  C('atr2', 'Pagar fornecedor de carne', mais(HOJE, -2), '11:00'),
  C('atr10', 'Coisa velha de 10 dias', mais(HOJE, -10), '11:00'),
  C('feitoOntem', 'Conferir caixa de ontem', mais(HOJE, -1), '23:00', { concluida: true }),
  C('periodo', 'Feira gastronômica', mais(HOJE, -1), '', { ate: mais(HOJE, 1) }),
  C('hdia', 'Dia de faxina', HOJE),
  C('h10', 'Ligar pro banco', HOJE, '10:00'),
  C('rep', 'Pedido de chopp', HOJE, '14:00', { repete: { tipo: 'semanal', dia: dow(HOJE) } }),
  C('prox', 'Dentista', mais(HOJE, 3), '09:00'),
  ['reserva:rv1', { id: 'rv1', nome: 'Carlos Mendes', pessoas: 6, data: HOJE, hora: '20:00', mesa: '4' }],
]);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async (opts) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...opts });
  const pg = await ctx.newPage();
  pg.on('pageerror', (x) => { console.log('[pageerror]', x.message.slice(0, 160)); ruim++; });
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
  const res = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await res.json(); } catch { /* sem json */ } return { status: res.status, j };
}, { url, corpo });
const vaza = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const CEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const dona = await novo(CEL);
await entrar(dona, 'dona', 'Teste@123');
// O login da dona reescreve o painel: as anotações entram depois.
const SEGREDO = 'SEGREDO-DO-BRAIN-4410';
const p1 = await painel();
await gravar([['painel', { ...p1,
  ideias: [
    { id: 'n1', texto: 'Noite de samba', nota: `Couvert de 15. ${SEGREDO}`, status: 'ideia', criadoEm: Date.now() - 864e5 },
    { id: 'n2', texto: 'Trocar fornecedor de gelo', nota: '', status: 'executando', criadoEm: Date.now() - 2 * 864e5 },
  ],
  tarefas: [{ id: 't1', texto: 'Renovar alvará', data: '', feito: false, criadoEm: Date.now() - 5 * 864e5 }],
  tarefasGerente: [{ id: 'g1', texto: 'Conferir estoque de bebidas', data: HOJE, feito: false, criadoEm: Date.now() }],
}]]);
await dona.evaluate(() => localStorage.setItem('picoos-tab', 'brain'));
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4500);

// ---------------------------------------------------------------- API
console.log('\n### O SERVIDOR: REPETIR E PULAR PRA PRÓXIMA');
let x = await pedir(dona, '/api/agenda', { titulo: 'Pagar aluguel', data: mais(HOJE, 2), repete: { tipo: 'mensal', dia: Number(mais(HOJE, 2).slice(8)) } });
const idAluguel = x.j?.compromisso?.id;
cobra('salva com repetição', x.status === 200 && x.j.compromisso.repete?.tipo === 'mensal', JSON.stringify(x.j?.compromisso));
x = await pedir(dona, '/api/agenda', { id: idAluguel, titulo: 'Pagar aluguel do salão', data: mais(HOJE, 2), hora: '10:00' });
cobra('tela antiga salvando sem o campo não apaga a repetição', (await comp(idAluguel))?.repete?.tipo === 'mensal' && (await comp(idAluguel))?.titulo === 'Pagar aluguel do salão');
x = await pedir(dona, '/api/agenda', { titulo: 'Repete e dura dias', data: HOJE, ate: mais(HOJE, 3), repete: { tipo: 'diario' } });
cobra('o que repete não vira período de vários dias', x.status === 200 && !x.j.compromisso.ate, JSON.stringify(x.j?.compromisso));
x = await pedir(dona, '/api/agenda', { titulo: 'Repetição errada', data: HOJE, repete: { tipo: 'semanal', dia: 9 } });
cobra('repetição inválida é ignorada', x.status === 200 && !x.j.compromisso.repete, JSON.stringify(x.j?.compromisso));
x = await pedir(dona, '/api/agenda', { acao: 'concluir', id: 'h10', concluida: true });
cobra('riscar o que não repete só risca', (await comp('h10'))?.concluida === true && (await comp('h10'))?.data === HOJE);
await pedir(dona, '/api/agenda', { acao: 'concluir', id: 'h10', concluida: false });

// ---------------------------------------------------------------- a aba Hoje
console.log('\n### A ABA HOJE (CELULAR)');
cobra('o Brain abre na aba Hoje', (await dona.locator('[data-aba-item="hoje"]').getAttribute('aria-pressed')) === 'true');
const atr = limpa(await dona.locator('[data-atrasados]').innerText().catch(() => ''));
cobra('"Ficou pra trás" mostra o de anteontem que não foi riscado', /Pagar fornecedor de carne/.test(atr) && /Anteontem/.test(atr), atr);
cobra('mas não o de 10 dias atrás, nem o já riscado, nem o período que ainda está rolando', !/Coisa velha/.test(atr) && !/Conferir caixa de ontem/.test(atr) && !/Feira/.test(atr), atr);
const itensHoje = await dona.$$eval('[data-hoje] [data-item-hoje]', (els) => els.map((el) => ({ tipo: el.getAttribute('data-item-hoje'), t: (el.innerText || '').replace(/\s+/g, ' ').trim() })));
const ordem = itensHoje.map((i) => i.t);
const pos = (re) => ordem.findIndex((t) => re.test(t));
cobra('Hoje tem o dia todo, as horas, a mesa reservada e o período', pos(/Dia de faxina/) >= 0 && pos(/Ligar pro banco/) >= 0 && pos(/Carlos Mendes · 6 pessoas · mesa 4/) >= 0 && pos(/Feira gastronômica/) >= 0, JSON.stringify(ordem));
cobra('na ordem: dia todo, 10:00, 14:00, 20:00', pos(/Dia de faxina/) < pos(/Ligar pro banco/) && pos(/Ligar pro banco/) < pos(/Pedido de chopp/) && pos(/Pedido de chopp/) < pos(/Carlos Mendes/), JSON.stringify(ordem));
cobra('o que repete mostra "toda …"', /toda|todo/.test(ordem[pos(/Pedido de chopp/)] || ''), ordem[pos(/Pedido de chopp/)]);
const meio = limpa(await dona.locator('body').innerText());
cobra('A fazer mostra o que não tem dia', /A fazer/.test(meio) && /Renovar alvará/.test(meio));
cobra('Próximos 7 dias mostra o dentista', (await dona.locator(`[data-proximo-dia="${mais(HOJE, 3)}"]`).innerText().catch(() => '')).includes('Dentista'));
cobra('Com a gerente mostra a tarefa de hoje', /Conferir estoque de bebidas/.test(await dona.locator('[data-gerente-hoje]').innerText().catch(() => '')));
cobra('nenhum texto de dentro do caderno aparece na aba Hoje', !(await dona.content()).includes(SEGREDO));
cobra('a aba Hoje não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

await dona.locator('[data-atrasado]:has-text("Pagar fornecedor de carne") [data-pra-hoje]').click(); await dona.waitForTimeout(1500);
cobra('"Pra hoje" muda o dia no banco', (await comp('atr2'))?.data === HOJE, (await comp('atr2'))?.data);
cobra('e ele sai de "Ficou pra trás" e entra em Hoje', !(await dona.locator('[data-atrasados]').innerText().catch(() => '')).includes('Pagar fornecedor') && (await dona.locator('[data-hoje]').innerText()).includes('Pagar fornecedor de carne'));

await dona.locator('[data-item-hoje="comp"]:has-text("Ligar pro banco") [data-feito-btn]').click(); await dona.waitForTimeout(1500);
cobra('o círculo risca e grava', (await comp('h10'))?.concluida === true);
cobra('e o riscado desce pro fim da lista', (await dona.$$eval('[data-hoje] [data-item-hoje]', (els) => (els[els.length - 1].innerText || ''))).includes('Ligar pro banco'));

const repAntes = (await comp('rep'))?.data;
await dona.locator('[data-item-hoje="comp"]:has-text("Pedido de chopp") [data-feito-btn]').click(); await dona.waitForTimeout(1500);
const repDepois = await comp('rep');
cobra('riscar o que repete pula pra semana que vem (e continua sem risco)', repDepois?.data === mais(repAntes, 7) && repDepois?.concluida === false && repDepois?.ultimaVez === HOJE, JSON.stringify(repDepois));
cobra('e avisa quando volta', /Volta/.test(await dona.locator('[data-brain-aviso]').innerText().catch(() => '')));

// ---------------------------------------------------------------- a linha de anotar
console.log('\n### A LINHA DE ANOTAR');
const anotar = async (t) => { await dona.locator('[data-captura-texto]').fill(t); await dona.waitForTimeout(250); };
await anotar('Ligar pro contador amanhã 10h');
const prev = limpa(await dona.locator('[data-captura-previa]').innerText());
cobra('antes de salvar, mostra o que entendeu (Agenda, Amanhã, 10:00)', (await dona.locator('[data-destino="agenda"]').getAttribute('aria-pressed')) === 'true' && /Amanhã/.test(prev) && /10:00/.test(prev) && /Ligar pro contador/.test(prev), prev);
await dona.locator('[data-captura-texto]').press('Enter'); await dona.waitForTimeout(1800);
let novoC = (await comps()).find((c) => c.titulo === 'Ligar pro contador');
cobra('Enter grava na agenda: amanhã, 10:00', novoC && novoC.data === AMANHA && novoC.hora === '10:00', JSON.stringify(novoC));
cobra('a linha fica limpa e avisa onde foi', (await dona.locator('[data-captura-texto]').inputValue()) === '' && /Na agenda/.test(await dona.locator('[data-captura-aviso]').innerText().catch(() => '')));
cobra('e aparece em Próximos 7 dias', (await dona.locator(`[data-proximo-dia="${AMANHA}"]`).innerText().catch(() => '')).includes('Ligar pro contador'));

await anotar('pagar luz todo dia 28');
await dona.locator('[data-captura-salvar]').click(); await dona.waitForTimeout(1800);
novoC = (await comps()).find((c) => c.titulo === 'Pagar luz');
cobra('"todo dia 28" grava repetindo todo mês', novoC && novoC.repete?.tipo === 'mensal' && novoC.repete?.dia === 28 && novoC.data.endsWith('-28'), JSON.stringify(novoC));

await anotar('ideia: noite de samba na quinta');
cobra('"ideia:" escolhe o Caderno sozinho', (await dona.locator('[data-destino="caderno"]').getAttribute('aria-pressed')) === 'true');
await dona.locator('[data-captura-salvar]').click(); await dona.waitForTimeout(2500);
let pp = await painel();
cobra('e vai pro caderno, com a frase inteira, sem virar compromisso', (pp.ideias || []).some((i) => i.texto === 'Noite de samba na quinta' && i.status === 'ideia') && !(await comps()).some((c) => /samba/i.test(c.titulo)));

await anotar('comprar lâmpadas do deck');
await dona.locator('[data-destino="afazer"]').click();
await dona.locator('[data-captura-salvar]').click(); await dona.waitForTimeout(2500);
pp = await painel();
cobra('sem dia, escolhendo "A fazer", vai pro A fazer', (pp.tarefas || []).some((t) => t.texto === 'Comprar lâmpadas do deck' && !t.data && !t.feito), JSON.stringify(pp.tarefas));
await anotar('trocar a cortina');
cobra('e o aparelho lembra: a próxima sem dia já vem em "A fazer"', (await dona.locator('[data-destino="afazer"]').getAttribute('aria-pressed')) === 'true');
await dona.locator('[data-captura-texto]').fill('');

await anotar('gerente: conferir o gelo amanhã');
await dona.locator('[data-captura-salvar]').click(); await dona.waitForTimeout(2500);
pp = await painel();
cobra('"gerente:" passa a tarefa pra gerente, no dia certo', (pp.tarefasGerente || []).some((t) => t.texto === 'Conferir o gelo' && t.data === AMANHA), JSON.stringify(pp.tarefasGerente));

await dona.locator('[data-tarefa]:has-text("Renovar alvará") button').nth(1).click(); await dona.waitForTimeout(300);
await dona.locator('[data-tarefa]:has-text("Renovar alvará") button:has-text("Pôr na agenda de hoje")').click(); await dona.waitForTimeout(2800);
pp = await painel();
cobra('tarefa sem dia → agenda de hoje (e sai do A fazer)', (await comps()).some((c) => c.titulo === 'Renovar alvará' && c.data === HOJE) && !(pp.tarefas || []).some((t) => t.texto === 'Renovar alvará'));

// ---------------------------------------------------------------- o caderno
console.log('\n### O CADERNO');
await dona.locator('[data-aba-item="caderno"]').click(); await dona.waitForTimeout(900);
cobra('o texto de dentro continua escondido', !(await dona.content()).includes(SEGREDO));
await dona.locator('[data-busca-caderno]').fill('segredo-do-brain'); await dona.waitForTimeout(300);
const achados = await dona.$$eval('[data-nota]', (els) => els.map((el) => el.getAttribute('data-nota')));
cobra('a busca acha pelo texto de dentro…', igual(achados, ['n1']), JSON.stringify(achados));
cobra('…sem mostrar o texto de dentro', !(await dona.content()).includes(SEGREDO));
await dona.locator('[data-busca-caderno]').fill('gelo'); await dona.waitForTimeout(300);
cobra('e pelo título', igual(await dona.$$eval('[data-nota]', (els) => els.map((el) => el.getAttribute('data-nota'))), ['n2']));
await dona.locator('[data-busca-caderno]').fill(''); await dona.waitForTimeout(300);

const abrir = async (id) => { await dona.locator(`[data-nota="${id}"] button`).nth(1).click(); await dona.waitForTimeout(400); };
await abrir('n2');
await dona.locator('[data-nota="n2"] [data-fixar]').click(); await dona.waitForTimeout(2500);
pp = await painel();
cobra('fixar grava', (pp.ideias || []).find((i) => i.id === 'n2')?.fixada === true);
cobra('e a fixada vai pra seção "Fixadas", em cima', (await dona.locator('[data-fixadas] [data-nota="n2"]').count()) === 1);
await dona.locator('[data-nota="n2"] [data-estado="feito"]').click(); await dona.waitForTimeout(2500);
cobra('escolher o estado direto grava ("Feito")', (await painel()).ideias.find((i) => i.id === 'n2')?.status === 'feito');
await abrir('n1');
cobra('tocando no título, o texto de dentro aparece', (await dona.locator('body').innerText()).includes(SEGREDO));
await dona.locator('[data-nota="n1"] [data-agendar]').click(); await dona.waitForTimeout(300);
await dona.locator('[data-nota="n1"] [data-agendar-form] input[type="date"]').fill(AMANHA);
await dona.locator('[data-nota="n1"] [data-agendar-form] input[type="time"]').fill('16:00');
await dona.locator('[data-nota="n1"] [data-agendar-form] button:has-text("Marcar")').click(); await dona.waitForTimeout(2800);
cobra('"pôr na agenda" cria o compromisso com dia e hora', (await comps()).some((c) => c.titulo === 'Noite de samba' && c.data === AMANHA && c.hora === '16:00'));
cobra('e a ideia passa pra "Fazendo"', (await painel()).ideias.find((i) => i.id === 'n1')?.status === 'executando');
cobra('o caderno não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4500);
cobra('o aparelho lembra a aba (volta no Caderno)', (await dona.locator('[data-aba-item="caderno"]').getAttribute('aria-pressed')) === 'true');
await dona.locator('[data-aba-item="agenda"]').click(); await dona.waitForTimeout(1800);
cobra('a aba Agenda tem o calendário e o da gerente', (await dona.locator('[data-dia]').count()) >= 7 && (await dona.locator('[data-calendario="dona"]').count()) === 1);
cobra('o formulário da agenda tem "Repete?"', await (async () => { await dona.locator('button:has-text("+ Novo compromisso")').click(); await dona.waitForTimeout(400); return (await dona.locator('[data-campo-repete]').count()) === 1; })());
cobra('a Agenda não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

// ---------------------------------------------------------------- computador e garçom
console.log('\n### NO COMPUTADOR, E O GARÇOM');
const pc = await novo({ viewport: { width: 1366, height: 900 } });
await entrar(pc, 'dona', 'Teste@123');
await pc.evaluate(() => { localStorage.setItem('picoos-tab', 'brain'); localStorage.setItem('picoos-brain-aba', 'hoje'); });
await pc.reload({ waitUntil: 'domcontentloaded' }); await pc.waitForTimeout(4500);
const colunas = await pc.evaluate(() => { const g = document.querySelector('.brain-hoje'); return g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 0; });
cobra('no computador a aba Hoje tem 2 colunas', colunas === 2, `${colunas}`);
const garcom = await novo(CEL);
await entrar(garcom, 'garcom', '1234');
cobra('o garçom não lê a agenda da dona', (await pedir(garcom, '/api/agenda')).status === 401);
cobra('nem escreve nela', (await pedir(garcom, '/api/agenda', { titulo: 'x', data: HOJE })).status === 401);

await b.close();
console.log(`\n${ruim === 0 ? 'TUDO OK' : `${ruim} PROBLEMA(S)`}`);
process.exit(ruim ? 1 : 0);
