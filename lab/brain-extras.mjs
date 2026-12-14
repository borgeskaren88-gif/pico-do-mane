// "Faz as quatro": as melhorias que vieram depois do Brain novo.
//
// O que este teste guarda:
//   - O MICROFONE na linha de anotar: o ditado só ESCREVE no campo — ela vê o
//     que o app entendeu e só grava quando toca em Anotar. Sem ditado no
//     navegador, o botão some e a linha explica o caminho do teclado; com o
//     microfone bloqueado, diz o que fazer (e não fica muda).
//   - O jeito FALADO: "às 10 horas", "10 e meia", "às duas da tarde", "ideia …"
//     sem dois-pontos, "pede pra gerente …" — e, na dúvida, continua não
//     inventando ("reunião de 2 horas", "as duas caixas", "nota fiscal").
//   - As CONTAS A PAGAR no Hoje: vencida, de hoje e da semana, por boleto (a
//     nota com dois itens é uma linha só), sem a paga e sem a do mês que vem;
//     o botão leva pra tela de Contas a Pagar.
//   - O RESUMO DA MANHÃ traz o dia do Brain na primeira linha (agenda, mesas,
//     contas, o que ficou pra trás, a fazer), e o garçom não pede o da dona.
//     O link do aviso abre o Brain na aba Hoje.
//   - As IDEIAS ESQUECIDAS: o que está parado há mais de um mês aparece num
//     cantinho fechado; "ainda quero", "já fiz" e "pôr na agenda" tiram da
//     lista e gravam; o texto de dentro não aparece ali.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: `${MARCA}${k}`, valor: v }))) });
const comps = async () => (await (await fetch(`${BANCO}?select=valor&chave=like.${MARCA}compromisso:*`)).json()).map((r) => r.valor);
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/[ \t]+/g, ' ').trim();

const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mais = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const AMANHA = mais(HOJE, 1);
const DIA = 864e5;

// ---------------------------------------------------------------- o jeito falado
console.log('\n### O JEITO FALADO (O QUE O MICROFONE ESCREVE)');
const { entender } = await import('../lib/entendeData.js');
const SEG = '2026-12-14';
const e = (t) => entender(t, { hoje: SEG, agora: '10:00' });
let r = e('reunião amanhã às 10 horas');
cobra('"às 10 horas" é 10:00', r.titulo === 'Reunião' && r.data === '2026-12-15' && r.hora === '10:00', JSON.stringify(r));
r = e('ligar pro banco às 11 horas');
cobra('"às 11 horas" sem dia é hoje, 11:00', r.titulo === 'Ligar pro banco' && r.hora === '11:00' && r.data === SEG, JSON.stringify(r));
r = e('ensaio às 9 horas e 30 da noite');
cobra('"às 9 horas e 30 da noite" é 21:30', r.titulo === 'Ensaio' && r.hora === '21:30', JSON.stringify(r));
r = e('treinar a equipe amanhã 10 e meia');
cobra('"10 e meia" é 10:30', r.titulo === 'Treinar a equipe' && r.hora === '10:30', JSON.stringify(r));
r = e('Ligar pro banco às duas da tarde');
cobra('"às duas da tarde" é 14:00', r.titulo === 'Ligar pro banco' && r.hora === '14:00', JSON.stringify(r));
r = e('reunião amanhã ao meio-dia e meia');
cobra('"meio-dia e meia" é 12:30', r.hora === '12:30' && r.titulo === 'Reunião', JSON.stringify(r));
r = e('comprar gelo hoje às 18 horas.');
cobra('o ponto final do ditado não fica no título', r.titulo === 'Comprar gelo' && r.hora === '18:00', JSON.stringify(r));
r = e('reunião de 2 horas amanhã');
cobra('"de 2 horas" é duração, não hora', !r.hora && r.titulo === 'Reunião de 2 horas', JSON.stringify(r));
r = e('comprar as duas caixas amanhã');
cobra('"as duas caixas" continua duas caixas', !r.hora && r.titulo === 'Comprar as duas caixas', JSON.stringify(r));
r = e('ideia fazer noite de samba na quinta');
cobra('"ideia …" sem dois-pontos vai pro caderno, com a frase inteira', r.destino === 'caderno' && r.titulo === 'Fazer noite de samba na quinta' && !r.data, JSON.stringify(r));
r = e('nota fiscal do fornecedor amanhã');
cobra('"nota fiscal" NÃO vira caderno', r.destino === '' && r.data === '2026-12-15', JSON.stringify(r));
r = e('pede pra gerente comprar gelo amanhã');
cobra('"pede pra gerente …" vai pra gerente', r.destino === 'gerente' && r.titulo === 'Comprar gelo' && r.data === '2026-12-15', JSON.stringify(r));
r = e('comprar 10 caixas de cerveja');
cobra('e número solto continua sem data nem hora', !r.data && !r.hora, JSON.stringify(r));

// ---------------------------------------------------------------- semente
const p0 = await painel();
await gravar([['painel', { ...p0, negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } } }]]);
for (const p of ['compromisso:', 'reserva:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const C = (id, titulo, data, hora = '', extra = {}) => [`compromisso:${id}`, { id, titulo, data, hora, diaTodo: !hora, concluida: false, criadoEm: new Date().toISOString(), ...extra }];
await gravar([
  C('h10', 'Ligar pro banco', HOJE, '10:00'),
  C('hdia', 'Dia de faxina', HOJE),
  C('hfeito', 'Já resolvido hoje', HOJE, '09:00', { concluida: true }),
  C('atr2', 'Pagar fornecedor de carne', mais(HOJE, -2), '11:00'),
  ['reserva:rv1', { id: 'rv1', nome: 'Carlos Mendes', pessoas: 6, data: HOJE, hora: '20:00', mesa: '4' }],
  ['reserva:rv2', { id: 'rv2', nome: 'Ana Lima', pessoas: 2, data: HOJE, hora: '21:00' }],
  ['reserva:rv3', { id: 'rv3', nome: 'Outro Dia', pessoas: 9, data: AMANHA, hora: '21:00' }],
]);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const CEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const vigiar = (pg) => {
  pg.on('pageerror', (x) => { console.log('[pageerror]', x.message.slice(0, 160)); ruim++; });
  pg.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/status of 40/.test(x)) { console.log('[console]', x.slice(0, 160)); ruim++; } });
  pg.on('dialog', (d) => d.accept());
};
const entrar = async (pg, papel, senha) => {
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
  await pg.locator('select[data-quem]').selectOption(papel);
  await pg.locator('input[type="password"]').fill(senha);
  await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(4000);
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const res = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await res.json(); } catch { /* sem json */ } return { status: res.status, j };
}, { url, corpo });
const vaza = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const abrirBrain = async (pg, aba = 'hoje', url = BASE) => {
  // Aba nova nasce em about:blank, que não tem o localStorage do app.
  if (!pg.url().startsWith(BASE)) { await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(800); }
  await pg.evaluate((a) => { localStorage.setItem('picoos-tab', 'brain'); localStorage.setItem('picoos-brain-aba', a); }, aba);
  await pg.goto(url, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(4500);
};

// Um ditado de mentira: o navegador "ouve" a frase e devolve como o Chrome
// devolve (resultado final), ou dá o erro pedido.
const falso = ({ frase = '', erro = '' }) => {
  class Falsa {
    start() {
      setTimeout(() => {
        if (erro) { if (this.onerror) this.onerror({ error: erro }); if (this.onend) this.onend(); return; }
        const res = [[{ transcript: frase }]]; res[0].isFinal = true;
        if (this.onresult) this.onresult({ resultIndex: 0, results: res });
        if (this.onend) this.onend();
      }, 1500);
    }
    stop() { if (this.onend) this.onend(); }
  }
  window.SpeechRecognition = Falsa; window.webkitSpeechRecognition = Falsa;
};
const semDitado = () => {
  try { delete window.SpeechRecognition; } catch { /* ignora */ }
  try { delete window.webkitSpeechRecognition; } catch { /* ignora */ }
  try { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; } catch { /* ignora */ }
};

const ctx = await b.newContext({ serviceWorkers: 'block', ...CEL });
const dona = await ctx.newPage(); vigiar(dona);
await dona.addInitScript(falso, { frase: 'Reunião com o contador amanhã às 10 horas' });
await entrar(dona, 'dona', 'Teste@123');

// O login da dona reescreve o painel: as contas, as ideias e as tarefas entram depois.
const SEGREDO = 'SEGREDO-ESQUECIDA-5521';
const agora = Date.now();
const p1 = await painel();
const conta = (id, fornecedor, valor, vencimento, extra = {}) => ({ id, data: mais(HOJE, -20), produto: 'Mercadoria', fornecedor, categoria: '', quantidade: '1', valorUnit: valor, formaPagto: 'Prazo', vencimento, pago: 'Não', ...extra });
await gravar([['painel', { ...p1,
  compras: [
    conta('cv', 'Distribuidora Sul', '300', mais(HOJE, -3)),
    conta('ch1', 'Cervejaria Ilha', '100', HOJE, { nota: '777' }),
    conta('ch2', 'Cervejaria Ilha', '50', HOJE, { nota: '777' }),
    conta('cs', 'Gás do Morro', '80', mais(HOJE, 5)),
    conta('cl', 'Aluguel do salão', '2000', mais(HOJE, 20)),
    conta('cp', 'Já pago', '999', mais(HOJE, -1), { pago: 'Sim' }),
  ],
  tarefas: [{ id: 't1', texto: 'Renovar alvará', data: '', feito: false, criadoEm: agora - 5 * DIA }],
  ideias: [
    { id: 'e1', texto: 'Cardápio de inverno', status: 'ideia', criadoEm: agora - 45 * DIA },
    { id: 'e2', texto: 'Noite de jazz', status: 'executando', criadoEm: agora - 90 * DIA },
    { id: 'e3', texto: 'Mexida esta semana', status: 'ideia', criadoEm: agora - 45 * DIA, mexidoEm: agora - 2 * DIA },
    { id: 'e4', texto: 'Velha mas feita', status: 'feito', criadoEm: agora - 100 * DIA },
    { id: 'e5', texto: 'Velha mas fixada', status: 'ideia', criadoEm: agora - 50 * DIA, fixada: true },
    { id: 'e6', texto: 'Passada pra alguém', status: 'delegado', criadoEm: agora - 60 * DIA },
    { id: 'e7', texto: 'Trocar o toldo', nota: `Orçamento ${SEGREDO}`, status: 'ideia', criadoEm: agora - 40 * DIA },
    { id: 'e8', texto: 'Ideia nova', status: 'ideia', criadoEm: agora - 3 * DIA },
  ],
}]]);
await abrirBrain(dona, 'hoje');

// ---------------------------------------------------------------- o microfone
console.log('\n### O MICROFONE NA LINHA DE ANOTAR');
cobra('o botão do microfone está na linha', (await dona.locator('[data-captura-mic] button').count()) === 1);
cobra('e a dica fala do microfone', /fala no microfone/.test(limpa(await dona.locator('[data-captura]').innerText())));
await dona.locator('[data-captura-mic] button').click(); await dona.waitForTimeout(500);
cobra('enquanto ouve, diz que está ouvindo', /Ouvindo/.test(await dona.locator('[data-captura-ouvindo]').innerText().catch(() => '')));
await dona.waitForTimeout(2200);
cobra('o que ela falou vai pro campo', (await dona.locator('[data-captura-texto]').inputValue()).trim() === 'Reunião com o contador amanhã às 10 horas', await dona.locator('[data-captura-texto]').inputValue());
const prev = limpa(await dona.locator('[data-captura-previa]').innerText().catch(() => ''));
cobra('e mostra o que entendeu: Agenda, Amanhã, 10:00', (await dona.locator('[data-destino="agenda"]').getAttribute('aria-pressed')) === 'true' && /Amanhã/.test(prev) && /10:00/.test(prev) && /Reunião com o contador/.test(prev), prev);
cobra('mas NÃO grava sozinho', !(await comps()).some((c) => c.titulo === 'Reunião com o contador'));
await dona.locator('[data-captura-salvar]').click(); await dona.waitForTimeout(1800);
const reu = (await comps()).find((c) => c.titulo === 'Reunião com o contador');
cobra('grava quando ela toca em Anotar: amanhã, 10:00', !!reu && reu.data === AMANHA && reu.hora === '10:00', JSON.stringify(reu));
cobra('a linha com o microfone não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

const semMic = await ctx.newPage(); vigiar(semMic);
await semMic.addInitScript(semDitado);
await abrirBrain(semMic, 'hoje');
cobra('sem ditado no navegador, o botão some', (await semMic.locator('[data-captura-mic]').count()) === 0);
cobra('e a linha ensina o microfone do teclado', /microfone do teclado/.test(await semMic.locator('[data-captura-sem-ditado]').innerText().catch(() => '')));
await semMic.close();

const bloq = await ctx.newPage(); vigiar(bloq);
await bloq.addInitScript(falso, { erro: 'not-allowed' });
await abrirBrain(bloq, 'hoje');
await bloq.locator('[data-captura-mic] button').click(); await bloq.waitForTimeout(2300);
cobra('microfone bloqueado: diz o que fazer, embaixo da linha', /bloqueou o microfone/.test(await bloq.locator('[data-captura-ouvindo]').innerText().catch(() => '')));
cobra('e o recado não espreme o campo', (await vaza(bloq)) <= 0 && (await bloq.locator('[data-captura-texto]').evaluate((el) => el.getBoundingClientRect().width)) > 120);
await bloq.close();

// ---------------------------------------------------------------- as contas no Hoje
console.log('\n### AS CONTAS A PAGAR NO HOJE');
const quadro = limpa(await dona.locator('[data-contas-hoje]').innerText().catch(() => ''));
const linhasContas = await dona.$$eval('[data-contas-hoje] [data-conta]', (els) => els.map((el) => ({ q: el.getAttribute('data-conta-quando'), t: (el.innerText || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim() })));
cobra('o quadro aparece com a vencida, a de hoje e a da semana', linhasContas.length === 3 && linhasContas.map((x) => x.q).join(',') === 'vencida,hoje,semana', JSON.stringify(linhasContas));
cobra('a vencida diz há quanto tempo', /Distribuidora Sul/.test(linhasContas[0]?.t) && /venceu há 3 dias/.test(linhasContas[0]?.t) && /R\$ 300,00/.test(linhasContas[0]?.t), linhasContas[0]?.t);
cobra('a nota com dois itens é um boleto só, somado', /Cervejaria Ilha/.test(linhasContas[1]?.t) && /vence hoje/.test(linhasContas[1]?.t) && /2 itens/.test(linhasContas[1]?.t) && /R\$ 150,00/.test(linhasContas[1]?.t), linhasContas[1]?.t);
cobra('o topo soma o que é pra pagar já (vencida + hoje)', /R\$ 450,00 pra pagar/.test(quadro), quadro.slice(0, 120));
cobra('sem a paga e sem a de daqui a 20 dias', !/Já pago/.test(quadro) && !/Aluguel do salão/.test(quadro), quadro);
cobra('o quadro das contas não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);
await dona.locator('[data-ir-contas]').click(); await dona.waitForTimeout(1500);
cobra('"Pagar em Contas a Pagar" leva pra tela das contas', (await dona.locator('[data-aba-item="pagar"]').getAttribute('aria-pressed').catch(() => null)) === 'true' && /Contas a Pagar/.test(await dona.locator('body').innerText()));

// ---------------------------------------------------------------- o resumo da manhã
console.log('\n### O RESUMO DA MANHÃ');
const dig = await pedir(dona, '/api/push', { acao: 'digest' });
const corpo = limpa(dig.j?.resumo?.corpo || '');
const [l1 = '', l2 = ''] = corpo.split('\n').map(limpa);
cobra('o resumo volta pra tela', dig.status === 200 && !!corpo, JSON.stringify(dig.j));
cobra('a primeira linha é o dia: agenda, mesas e pessoas', /^Hoje: /.test(l1) && /2 na agenda/.test(l1) && /2 mesas \(8 pessoas\)/.test(l1), l1);
cobra('com as contas (por boleto) e o que ficou pra trás', /1 conta vencida \(R\$ 300,00\)/.test(l1) && /1 conta vence \(R\$ 150,00\)/.test(l1) && /1 ficou pra trás/.test(l1) && /1 a fazer/.test(l1), l1);
cobra('a segunda linha é a agenda, na ordem, sem o já riscado', /^Agenda: /.test(l2) && l2.indexOf('Dia de faxina') >= 0 && l2.indexOf('Dia de faxina') < l2.indexOf('10:00 Ligar pro banco') && !/Já resolvido/.test(l2), l2);
cobra('e sem o de amanhã nem o atrasado (esse vai no "ficou pra trás")', !/Reunião com o contador/.test(l2) && !/Pagar fornecedor/.test(l2), l2);
cobra('a reserva de amanhã não entra no resumo de hoje', !/9 pessoas|10 pessoas|3 mesas/.test(l1), l1);
const garcom = await (await b.newContext({ serviceWorkers: 'block', ...CEL })).newPage(); vigiar(garcom);
await entrar(garcom, 'garcom', '1234');
const digG = await pedir(garcom, '/api/push', { acao: 'digest' });
cobra('o garçom não pede o resumo da dona', digG.status === 403 && !digG.j?.resumo, JSON.stringify(digG));
// O toque no aviso abre o Brain na aba Hoje, mesmo que ela tenha deixado outra aba aberta.
await dona.evaluate(() => { localStorage.setItem('picoos-tab', 'financas'); localStorage.setItem('picoos-brain-aba', 'caderno'); });
await dona.goto(`${BASE}/?tela=brain`, { waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4500);
cobra('o link do resumo abre o Brain na aba Hoje', (await dona.locator('[data-aba-item="hoje"]').getAttribute('aria-pressed').catch(() => null)) === 'true' && (await dona.locator('[data-hoje]').count()) === 1);
cobra('e limpa o endereço', !(await dona.evaluate(() => window.location.search)).includes('tela'));

// ---------------------------------------------------------------- as ideias esquecidas
console.log('\n### AS IDEIAS ESQUECIDAS');
await dona.locator('[data-aba-item="caderno"]').click(); await dona.waitForTimeout(1500);
const cab = limpa(await dona.locator('[data-esquecidas]').innerText().catch(() => ''));
cobra('o cantinho aparece com as 3 paradas há mais de um mês', /3 ideias paradas há mais de um mês/.test(cab), cab);
cobra('e vem fechado', (await dona.locator('[data-esquecida]').count()) === 0);
await dona.locator('[data-esquecidas-abrir]').click(); await dona.waitForTimeout(600);
const esq = await dona.$$eval('[data-esquecida]', (els) => els.map((el) => ({ id: el.getAttribute('data-esquecida'), t: (el.innerText || '').replace(/\s+/g, ' ').trim() })));
cobra('são a de 90, a de 45 e a de 40 dias, da mais velha pra mais nova', esq.map((x) => x.id).join(',') === 'e2,e1,e7', JSON.stringify(esq));
cobra('nem a mexida esta semana, nem a feita, a fixada, a passada adiante ou a nova', !esq.some((x) => ['e3', 'e4', 'e5', 'e6', 'e8'].includes(x.id)));
cobra('diz há quanto tempo está parada', /parada há 3 meses/.test(esq[0]?.t) && /parada há 45 dias/.test(esq[1]?.t), JSON.stringify(esq.map((x) => x.t)));
cobra('o texto de dentro não aparece no cantinho', !(await dona.content()).includes(SEGREDO));

await dona.locator('[data-esquecida="e1"] [data-esq-quero]').click(); await dona.waitForTimeout(2500);
let pp = await painel();
let e1 = (pp.ideias || []).find((i) => i.id === 'e1');
cobra('"ainda quero" tira da lista e grava que ela olhou', (await dona.locator('[data-esquecida="e1"]').count()) === 0 && e1?.status === 'ideia' && Date.now() - (e1?.mexidoEm || 0) < 60e3, JSON.stringify(e1));
await dona.locator('[data-esquecida="e7"] [data-esq-feito]').click(); await dona.waitForTimeout(2500);
pp = await painel();
cobra('"já fiz" marca como feita', (pp.ideias || []).find((i) => i.id === 'e7')?.status === 'feito' && (await dona.locator('[data-esquecida="e7"]').count()) === 0);
await dona.locator('[data-esquecida="e2"] [data-esq-agendar]').click(); await dona.waitForTimeout(400);
await dona.locator('[data-esquecida="e2"] [data-agendar-form] input[type="date"]').fill(AMANHA);
await dona.locator('[data-esquecida="e2"] [data-agendar-form] input[type="time"]').fill('15:00');
await dona.locator('[data-esquecida="e2"] [data-agendar-form] button:has-text("Marcar")').click(); await dona.waitForTimeout(2800);
cobra('"pôr na agenda" cria o compromisso', (await comps()).some((c) => c.titulo === 'Noite de jazz' && c.data === AMANHA && c.hora === '15:00'));
pp = await painel();
const e2 = (pp.ideias || []).find((i) => i.id === 'e2');
cobra('e a ideia sai da lista (segue "Fazendo")', e2?.status === 'executando' && Date.now() - (e2?.mexidoEm || 0) < 60e3, JSON.stringify(e2));
cobra('decididas as três, o cantinho some', (await dona.locator('[data-esquecidas]').count()) === 0);
cobra('o caderno não vaza pro lado', (await vaza(dona)) <= 0, `${await vaza(dona)}px`);

// Mexer no cartão também conta: a velha fixada, desafixada, não volta pra lista
// na hora, porque desafixar é ela olhando pra ela.
await gravar([['painel', { ...(await painel()), ideias: [{ id: 'x1', texto: 'Velha de novo', status: 'ideia', criadoEm: Date.now() - 50 * DIA }] }]]);
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(4500);
cobra('com uma ideia velha, o cantinho volta', /1 ideia parada/.test(await dona.locator('[data-esquecidas]').innerText().catch(() => '')));
await dona.locator('[data-busca-caderno]').fill('velha'); await dona.waitForTimeout(400);
cobra('mas some enquanto ela procura', (await dona.locator('[data-esquecidas]').count()) === 0);
await dona.locator('[data-busca-caderno]').fill('');
await dona.locator('[data-nota="x1"] button').first().click(); await dona.waitForTimeout(2500);
cobra('tocar na etiqueta do cartão também conta como mexer', (await dona.locator('[data-esquecidas]').count()) === 0 && Date.now() - ((await painel()).ideias.find((i) => i.id === 'x1')?.mexidoEm || 0) < 60e3);

await b.close();
console.log(`\n${ruim === 0 ? 'TUDO OK' : `${ruim} PROBLEMA(S)`}`);
process.exit(ruim ? 1 : 0);
