// "EU LANÇO DESPESA E O VALOR QUE EU TENHO NÃO MUDA, NÃO DIMINUI. CONFIRA OS
//  NÚMEROS PARA MIM E ACHE O ERRO."
//
// O que os números dela mostraram: a conferência de 07/11 ficou em −R$ 92,15,
// e hoje (01/12) ela lançou três despesas COM DATA de 04/11 e 07/11. A conta
// "Quanto eu deveria ter" só soma o que tem data DEPOIS da conferência (a
// contagem já inclui o que veio até o dia dela) — então as três sumiam, em
// silêncio, e o número não mexia.
//
// O QUE ESTE TESTE GUARDA:
//   - A CONTA NÃO MUDOU: o que é anterior à conferência continua fora.
//   - O MESMO DIA DA CONTAGEM: despesa digitada DEPOIS de contar entra (antes,
//     quem conferia de manhã via o número parado o dia inteiro).
//   - MAS A TELA DIZ O QUE FICOU DE FORA: quais lançamentos, de que dia, e
//     quanto — e só os digitados DEPOIS de contar (o que já existia antes da
//     conferência é história, não novidade).
//   - CONTAGEM NEGATIVA É AVISADA: gaveta não fica negativa.
//   - CONTAR DE NOVO LIMPA OS AVISOS e a conta parte do número de verdade.
//   - A DATA DO FORMULÁRIO NÃO FICA VELHA: o app fica aberto dias no celular.
//   - TODO LANÇAMENTO NOVO ENTRA COM O CARIMBO DE QUANDO FOI DIGITADO.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ');

// O relógio: 01/12/2026, 15:00 em Floripa.
const HOJE = new Date('2026-12-01T18:00:00Z');
// Um id do jeito que o app gera (hora em base 36 + sorteio) pra um momento.
const idDe = (iso, resto = 'abcde') => `${Date.parse(iso).toString(36)}${resto}`;

// A CONTA FEITA NA MÃO (só o que vale):
//   contagem de 07/11                          −   92,15
//   entrou depois (20/11)                      + 1.000,00
//   saiu depois (30/11)                        −   200,00
//   Zé Delivre: 07/11 (o MESMO dia da contagem), digitado hoje, depois dela
//                                              −   350,00
//   deveria ter                                   357,85
// Fica de fora e é avisado (digitado HOJE, com data de ANTES da contagem):
//   Brasil Atacadista 04/11 540,00
// E NÃO é "novidade": a despesa de 05/11 digitada em 06/11, ANTES da contagem.
const p0 = await painel();
await gravar({ ...p0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } },
  receitas: [{ id: 'r1', data: '2026-11-20', valor: '1000,00', categoria: 'Caixa', descricao: 'Sábado' }],
  despesas: [
    { id: 'd1', data: '2026-11-30', valor: '200,00', categoria: 'Fornecedores de insumo', descricao: 'Ambev' },
    { id: idDe('2026-12-01T15:21:40.000Z'), data: '2026-11-07', valor: '350,00', categoria: 'Supermercado', descricao: 'Zé Delivre' },
    { id: idDe('2026-12-01T15:21:20.000Z'), data: '2026-11-04', valor: '540,00', categoria: 'Compras Estratégicas (Supermercados)', descricao: 'Brasil Atacadista' },
    { id: idDe('2026-11-06T12:00:00.000Z'), data: '2026-11-05', valor: '100,00', categoria: 'Manutenções', descricao: 'Tintas antigas' },
  ],
  conferenciasCaixa: [{ id: 'c1', data: '2026-11-07', valor: -92.15, esperado: -92.15, criadoEm: '2026-11-07T23:53:05.453Z' }],
  cardapio: [], fichas: [], estoque: [], compras: [], diario: [],
});

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
// Celular de verdade (o app só sai sozinho por inatividade no computador — e o teste vira o relógio um dia inteiro).
const ctx = await b.newContext({ viewport: { width: 390, height: 1400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const pg = await ctx.newPage();
await pg.clock.setFixedTime(HOJE);
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1800);
await pg.locator('select[data-quem]').selectOption({ label: 'Karen' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(3800);
const texto = async () => limpa(await pg.locator('body').innerText());
const irPara = async (rot) => {
  const achou = await pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
  await pg.waitForTimeout(1500);
  cobra(`achou o caminho "${rot}"`, achou);
};

console.log('\n### a conta continua a mesma: o anterior à contagem não entra');
await irPara('Finanças');
await irPara('Quanto eu tenho');
let txt = await texto();
const deveriaTer = () => { const l = txt.split('\n'); const i = l.findIndex((x) => /^deveria ter hoje$/i.test(x.trim())); return i < 0 ? '(não achou)' : (l[i + 1] || '').trim(); };
cobra('deveria ter R$ 357,85 (o Zé Delivre do dia da contagem, digitado depois, entra)', deveriaTer() === 'R$ 357,85', deveriaTer());

console.log('\n### mas a tela AVISA o que ficou de fora');
const card = pg.locator('[data-fora-da-conta]');
cobra('aparece o aviso de lançamentos que não entraram', await card.count() === 1);
const t = limpa(await card.innerText());
cobra('diz "1 lançamento não entrou"', /1 lançamento não entrou/.test(t), t.slice(0, 80).replace(/\n/g, ' '));
cobra('NÃO lista o Zé Delivre (07/11, o dia da contagem: esse entra na conta)', !/Zé Delivre/.test(t));
cobra('lista o Brasil Atacadista de 04/11 com − R$ 540,00', /04\/11\/2026 · Brasil Atacadista/.test(t) && /− R\$ 540,00/.test(t));
cobra('NÃO lista a despesa digitada ANTES da contagem (Tintas antigas)', !/Tintas antigas/.test(t));
cobra('NÃO lista o que entrou normalmente (Ambev)', !/Ambev/.test(t));
cobra('explica o que fazer (contar no saldo ou contar o dinheiro de novo)', /contar no saldo/.test(t) && /conta o dinheiro de novo/.test(t));

console.log('\n### contagem negativa é avisada');
const neg = limpa(await pg.locator('[data-ancora-negativa]').innerText().catch(() => ''));
cobra('avisa que a última contagem foi negativa (−R$ 92,15)', /negativa/.test(neg) && /92,15/.test(neg), neg.slice(0, 90).replace(/\n/g, ' '));

console.log('\n### "Contar o dinheiro agora" abre uma JANELA no topo (campo e botão juntos, sem teclado por cima)');
// "Eu coloco pra contar e não vai": o formulário ficava no fim da página, e no
// celular o botão Salvar ficava atrás do teclado.
await pg.setViewportSize({ width: 390, height: 600 });
await pg.locator('button:has-text("Contar o dinheiro agora")').scrollIntoViewIfNeeded();
await pg.locator('button:has-text("Contar o dinheiro agora")').click();
await pg.waitForTimeout(500);
const jan = await pg.evaluate(() => {
  const m = document.querySelector('[data-modal-conferir]');
  if (!m) return null;
  const btn = [...m.querySelectorAll('button')].find((b) => /Salvar a conferência/.test(b.innerText));
  const r = btn.getBoundingClientRect();
  return { fixa: getComputedStyle(m).position, botaoTop: Math.round(r.top), botaoBottom: Math.round(r.bottom), alt: window.innerHeight, foco: document.activeElement && document.activeElement.tagName };
});
cobra('abre a janela de contagem', !!jan);
cobra('o botão Salvar fica na METADE DE CIMA da tela (o teclado cobre a de baixo)', jan && jan.fixa === 'fixed' && jan.botaoBottom < jan.alt * 0.6, JSON.stringify(jan));
cobra('o cursor já está no campo do valor', jan && jan.foco === 'INPUT');
// salvar vazio: diz o que falta, em vez de não fazer nada
await pg.locator('[data-modal-conferir] button:has-text("Salvar a conferência")').click();
await pg.waitForTimeout(300);
cobra('salvar sem digitar avisa "Digita quanto tu tem"', /Digita quanto tu tem/.test(limpa(await pg.locator('[data-erro-conferir]').innerText().catch(() => ''))));
await pg.locator('[data-modal-conferir] button:has-text("Cancelar")').click();
await pg.waitForTimeout(300);
cobra('cancelar fecha a janela e não grava nada', (await pg.locator('[data-modal-conferir]').count()) === 0 && ((await painel()).conferenciasCaixa || []).length === 1);
await pg.setViewportSize({ width: 390, height: 1400 });

console.log('\n### "contar no saldo": o dinheiro saiu DEPOIS de contar, e a data do lançamento NÃO muda');
await pg.locator('[data-contar-no-saldo]').first().click();
await pg.waitForTimeout(1500);
txt = await texto();
cobra('o saldo cai os R$ 540,00 (357,85 − 540,00)', deveriaTer() === '-R$ 182,15', deveriaTer());
cobra('some o aviso (não tem mais nada de fora)', await pg.locator('[data-fora-da-conta]').count() === 0);
const brasil = ((await painel()).despesas || []).find((d) => d.descricao === 'Brasil Atacadista');
cobra('a DATA do lançamento continua 04/11 (o relatório do mês não muda)', brasil && brasil.data === '2026-11-04', JSON.stringify(brasil));
cobra('e ele ganhou "caixaEm" = hoje', brasil && brasil.caixaEm === '2026-12-01', JSON.stringify(brasil));

console.log('\n### contar o dinheiro de novo: o "ok" do teclado salva, e os avisos somem');
await pg.locator('button:has-text("Conferir agora")').click();
await pg.waitForTimeout(400);
await pg.locator('[data-modal-conferir] input').first().fill('2000');
await pg.keyboard.press('Enter');
await pg.waitForTimeout(1500);
txt = await texto();
cobra('a janela fecha e a conferência é gravada', (await pg.locator('[data-modal-conferir]').count()) === 0 && ((await painel()).conferenciasCaixa || []).length === 2);
cobra('deveria ter R$ 2.000,00 (parte da contagem nova)', deveriaTer() === 'R$ 2.000,00', deveriaTer());
cobra('some o aviso de contagem negativa', await pg.locator('[data-ancora-negativa]').count() === 0);

console.log('\n### a despesa lançada DEPOIS de contar, com data de hoje, diminui o número');
// (a contagem foi às 15:00 de hoje; passam cinco minutos e ela lança a despesa de hoje)
await pg.clock.setFixedTime(new Date('2026-12-01T18:05:00Z'));
await irPara('Despesas');
const dataIn = pg.locator('input[type="date"]').first();
cobra('o formulário já vem com a data de hoje (01/12)', (await dataIn.inputValue()) === '2026-12-01', await dataIn.inputValue());
await pg.evaluate(() => {
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  const sel = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'Fornecedores de insumo'));
  if (sel) { set.call(sel, 'Fornecedores de insumo'); sel.dispatchEvent(new Event('change', { bubbles: true })); }
});
await pg.locator('input[inputmode="decimal"]').first().fill('150');
await pg.locator('input[placeholder="Fornecedor / item…"]').fill('Gelo teste');
// (a aba "Lançar" também começa com essa palavra: o botão do formulário é o ÚLTIMO)
await pg.locator('button', { hasText: /^Lançar/ }).last().click();
await pg.waitForTimeout(1800);
const pLanc = await painel();
const nova = (pLanc.despesas || []).find((d) => d.descricao === 'Gelo teste');
cobra('a despesa nova foi gravada com a data de hoje', nova && nova.data === '2026-12-01', JSON.stringify(nova));
cobra('e com o carimbo de quando foi digitada (criadoEm)', nova && /^2026-12-01T18:05:00/.test(nova.criadoEm || ''), nova && nova.criadoEm);
await irPara('Quanto eu tenho');
txt = await texto();
cobra('deveria ter agora R$ 1.850,00 (2.000 − 150)', deveriaTer() === 'R$ 1.850,00', deveriaTer());

console.log('\n### a data do formulário acompanha a virada do dia');
await irPara('Despesas');
await pg.clock.setFixedTime(new Date('2026-12-02T18:00:00Z'));
await pg.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
await pg.waitForTimeout(500);
cobra('ao voltar no dia seguinte, a data vira 02/12', (await pg.locator('input[type="date"]').first().inputValue()) === '2026-12-02', await pg.locator('input[type="date"]').first().inputValue());
// se ela escolheu a data de propósito, não mexe
await pg.locator('input[type="date"]').first().fill('2026-11-15');
await pg.waitForTimeout(500);
cobra('(a data digitada ficou)', (await pg.locator('input[type="date"]').first().inputValue()) === '2026-11-15');
await pg.clock.setFixedTime(new Date('2026-12-03T18:00:00Z'));
await pg.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
await pg.waitForTimeout(800);
const fim = await pg.locator('input[type="date"]').count();
cobra('data escolhida de propósito não é trocada', fim === 1 && (await pg.locator('input[type="date"]').first().inputValue()) === '2026-11-15', `inputs de data: ${fim}`);

console.log('\n### LANÇAR O QUE ESQUECI, direto na tela do saldo (antes de contar)');
// "Eu não quero contar antes de lançar o que não foi lançado, quero ter a opção
// de lançar algo que esqueci quando reviso minhas notas."
await irPara('Quanto eu tenho');
txt = await texto();
const antes = deveriaTer();
cobra(`o saldo parte de ${antes}`, antes === 'R$ 1.850,00', antes);
const box = pg.locator('[data-lancar-esquecido]');
cobra('a tela oferece "+ Lançar o que esqueci"', (await box.count()) === 1 && /Lançar o que esqueci/.test(limpa(await box.innerText())));
await box.locator('button:has-text("Lançar o que esqueci")').click();
await pg.waitForTimeout(300);
const escolher = (cat) => pg.evaluate((c) => {
  const sel = document.querySelector('[data-lancar-esquecido] select');
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  const o = [...sel.options].find((x) => x.value === c) || sel.options[1];
  set.call(sel, o.value); sel.dispatchEvent(new Event('change', { bubbles: true }));
}, cat);
const preencher = async (valor, desc) => {
  await box.locator('input[inputmode="decimal"]').fill(valor);
  await box.locator('input[placeholder]').last().fill(desc);
};
// validação: sem categoria, diz o que falta
await box.locator('input[inputmode="decimal"]').fill('80');
await box.locator('button:has-text("Lançar")').last().click();
await pg.waitForTimeout(300);
cobra('sem categoria, avisa o que falta', /Escolhe a categoria/.test(limpa(await box.locator('[data-erro-lancar]').innerText().catch(() => ''))));

await escolher('Fornecedores de insumo');
await preencher('80', 'Gás esquecido');
await box.locator('button[type="submit"]').click();
await pg.waitForTimeout(1200);
txt = await texto();
cobra('o saldo cai na hora: R$ 1.770,00 (1.850 − 80), sem contar nada', deveriaTer() === 'R$ 1.770,00', deveriaTer());
cobra('aparece em "Lançado agora"', /Gás esquecido/.test(limpa(await box.locator('[data-lancados]').innerText().catch(() => ''))));
cobra('o formulário continua aberto pro próximo', (await box.locator('button[type="submit"]').count()) === 1);
const gas = ((await painel()).despesas || []).find((d) => d.descricao === 'Gás esquecido');
cobra('gravado como despesa de hoje, com o carimbo de quando foi digitada', gas && gas.data === '2026-12-03' && /^2026-12-03T18:00/.test(gas.criadoEm || ''), JSON.stringify(gas));

// mesma conta de novo: avisa, e deixa lançar mesmo assim
await preencher('80', 'Gás esquecido');
await pg.waitForTimeout(300);
cobra('lançar a MESMA conta avisa "Já existe um igual"', (await box.locator('[data-parecido]').count()) === 1);
cobra('o botão vira "Lançar mesmo assim"', (await box.locator('button[type="submit"]').innerText()).includes('mesmo assim'));
await box.locator('button[type="submit"]').click();
await pg.waitForTimeout(1200);
txt = await texto();
cobra('lançando mesmo assim, cai de novo: R$ 1.690,00', deveriaTer() === 'R$ 1.690,00', deveriaTer());

// uma de data ANTIGA (das notas): não some em silêncio, vai pro aviso
await box.locator('input[type="date"]').fill('2026-11-20');
await preencher('100', 'Luz esquecida');
await box.locator('button[type="submit"]').click();
await pg.waitForTimeout(1200);
txt = await texto();
cobra('data antiga: o saldo não muda (R$ 1.690,00)…', deveriaTer() === 'R$ 1.690,00', deveriaTer());
cobra('…mas a Luz aparece no aviso "não entrou", com o botão de contar no saldo', /Luz esquecida/.test(limpa(await pg.locator('[data-fora-da-conta]').innerText().catch(() => ''))) && (await pg.locator('[data-fora-da-conta] [data-contar-no-saldo]').count()) >= 1);
await pg.locator('[data-fora-da-conta] [data-contar-no-saldo]').first().click();
await pg.waitForTimeout(1200);
txt = await texto();
cobra('contando no saldo: R$ 1.590,00', deveriaTer() === 'R$ 1.590,00', deveriaTer());

// entrada
await box.locator('[data-tipo="receita"]').click();
await escolher('Caixa');
await box.locator('input[type="date"]').fill('2026-12-03');
await preencher('50', 'Venda esquecida');
await box.locator('button[type="submit"]').click();
await pg.waitForTimeout(1200);
txt = await texto();
cobra('entrada esquecida SOBE o saldo: R$ 1.640,00', deveriaTer() === 'R$ 1.640,00', deveriaTer());
const rec = ((await painel()).receitas || []).find((d) => d.descricao === 'Venda esquecida');
cobra('gravada como receita', rec && rec.valor === '50' && rec.categoria === 'Caixa', JSON.stringify(rec));
cobra('nenhuma conferência foi gravada nesse caminho (só lançou)', ((await painel()).conferenciasCaixa || []).length === 2);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
