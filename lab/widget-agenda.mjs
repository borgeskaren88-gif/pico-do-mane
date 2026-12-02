// "QUERO ADICIONAR UM WIDGET COM A MINHA AGENDA DO PICOOS."
//
// O widget do iPhone (Scriptable) lê um endereço só com o token dela. Aqui se
// confere o que vai nele: os próximos 7 dias, na ordem, sem o que já foi
// riscado, sem o que já passou e sem o que está longe. E a tela que entrega o
// script pra ela colar — o script é lido e EXECUTADO aqui, com um Scriptable de
// mentira, pra pegar erro de código que só apareceria no celular dela.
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
const d = (n) => maisDias(HOJE, n);

const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } },
  estoque: [], receitas: [], despesas: [], diario: [],
  tarefas: [
    { id: 't1', texto: 'Ligar pro fornecedor', data: d(1), feito: false },
    { id: 't2', texto: 'Tarefa já feita', data: d(1), feito: true },
  ],
  compras: [
    { id: 'cp1', produto: 'Arroz', fornecedor: 'Brasil Atacadista', quantidade: '1', valorUnit: '540', vencimento: d(3), pago: 'Não' },
    { id: 'cp2', produto: 'Gelo', fornecedor: 'Boleto Vencido Ltda', quantidade: '1', valorUnit: '90', vencimento: d(-2), pago: 'Não' },
    { id: 'cp3', produto: 'Carvão', fornecedor: 'Já Pago Ltda', quantidade: '1', valorUnit: '70', vencimento: d(2), pago: 'Sim' },
  ],
});
await fetch(`${BANCO}?chave=like.${MARCA}compromisso:*`, { method: 'DELETE' });
await fetch(`${BANCO}?chave=like.${MARCA}reserva:*`, { method: 'DELETE' });
const comp = (id, extra) => ({ chave: `${MARCA}compromisso:${id}`, valor: { id, concluida: false, hora: '', diaTodo: false, ...extra } });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  comp('c1', { titulo: 'Reunião com o contador', data: HOJE, hora: '19:00' }),
  comp('c2', { titulo: 'Viagem pra Porto Alegre', data: d(1), ate: d(3), diaTodo: true }),
  comp('c3', { titulo: 'Compromisso já riscado', data: HOJE, hora: '10:00', concluida: true }),
  comp('c4', { titulo: 'Compromisso longe demais', data: d(9), hora: '10:00' }),
  comp('c5', { titulo: 'Obra no telhado', data: d(-1), ate: d(1), diaTodo: true }),
  comp('c6', { titulo: 'Compromisso de ontem', data: d(-1), hora: '15:00' }),
  { chave: `${MARCA}reserva:r1`, valor: { id: 'r1', nome: 'Ana Paula', pessoas: 8, ocasiao: 'Aniversário', data: d(2), hora: '20:00' } },
]) });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
pg.on('dialog', (x) => x.accept());
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1800);
await pg.locator('select[data-quem]').selectOption({ label: 'Karen' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4000);

console.log('\n### O ENDEREÇO DO WIDGET TRAZ A AGENDA');
const link = await pg.evaluate(async () => (await (await fetch('/api/widget/link', { cache: 'no-store' })).json()));
cobra('a dona tem o link do widget', !!link.ok && /\/api\/widget\?t=/.test(link.url || ''), link.url);
const doLink = new URL(link.url);
const alvo = `${BASE}/api/widget${doLink.search}`;
const j = await (await fetch(alvo)).json();
cobra('o widget responde, e o caixa e o estoque continuam lá', j.ok === true && !!j.ontem && !!j.estoqueBaixo);
const ag = j.agenda || {};
const titulos = (ag.eventos || []).map((e) => e.titulo);
cobra('a agenda diz que "hoje" é o dia do bar e vai até daqui a 6 dias', ag.hoje === HOJE && ag.ate === d(6), `${ag.hoje} → ${ag.ate}`);
cobra('6 compromissos nos próximos 7 dias', titulos.length === 6 && ag.total === 6, String(titulos.length));
cobra('na ordem: hoje 19:00, a obra (dia todo), a tarefa, a viagem, a reserva, o boleto',
  /^Reunião com o contador$/.test(titulos[0] || '') && /^Obra no telhado$/.test(titulos[1] || '') && /^Tarefa: Ligar pro fornecedor$/.test(titulos[2] || '')
  && /^Viagem pra Porto Alegre$/.test(titulos[3] || '') && /^🎂 Reserva: Ana Paula · 8 pessoas$/.test(titulos[4] || '') && /^Boleto: Brasil Atacadista — R\$\s?540,00$/.test(titulos[5] || ''), JSON.stringify(titulos));
const tipos = (ag.eventos || []).map((e) => e.tipo).join(',');
cobra('cada um com o seu tipo (pra cor)', tipos === 'compromisso,compromisso,tarefa,compromisso,reserva,boleto', tipos);
const obra = (ag.eventos || []).find((e) => e.titulo === 'Obra no telhado') || {};
cobra('o que começou ontem aparece HOJE, e diz até quando vai', obra.data === HOJE && obra.ate === d(1), JSON.stringify(obra));
const viagem = (ag.eventos || []).find((e) => /^Viagem/.test(e.titulo)) || {};
cobra('a viagem de vários dias mostra o último dia', viagem.data === d(1) && viagem.ate === d(3), JSON.stringify(viagem));
const todos = titulos.join(' | ');
cobra('o riscado, o longe demais e o de ontem NÃO entram', !/riscado|longe demais|de ontem/.test(todos));
cobra('tarefa já feita, boleto vencido e boleto pago também não', !/já feita|Vencido|Já Pago/.test(todos));
const sem = await fetch(`${BASE}/api/widget`);
cobra('sem o token, a agenda não abre', sem.status === 401, String(sem.status));
const errado = await fetch(`${BASE}/api/widget?t=errado`);
cobra('com token errado também não', errado.status === 401, String(errado.status));

console.log('\n### A TELA ENTREGA O SCRIPT');
await pg.locator('button[aria-label="Configurações"]').first().click();
await pg.waitForTimeout(800);
const irPara = await pg.evaluate(() => {
  const x = [...document.querySelectorAll('button')].find((e) => /^widget\b/i.test(String(e.innerText || '').trim()));
  if (x) { x.click(); return true; }
  return false;
});
cobra('abriu a tela do Widget', irPara);
await pg.waitForTimeout(2500);
cobra('tem o cartão "Widget da agenda"', (await pg.locator('[data-widget-agenda]').count()) === 1);
const previa = limpa(await pg.locator('[data-previa-agenda]').innerText().catch(() => ''));
cobra('a prévia mostra a agenda de agora', /Reunião com o contador/.test(previa) && /Hoje 19:00/.test(previa) && /Amanhã/.test(previa), previa.slice(0, 160));
cobra('a prévia mostra até 5 e avisa que tem mais 1', (await pg.locator('[data-previa-evento]').count()) === 5 && /\+ 1 nos próximos dias/.test(previa));
cobra('tem o botão pra copiar o script da agenda', (await pg.locator('button:has-text("Copiar o script da agenda")').count()) === 1);
const script = await pg.locator('[data-script-agenda]').inputValue();
cobra('o script carrega o link só dela', script.includes(doLink.search) && script.includes('/api/widget?t='), script.slice(0, 80));

console.log('\n### E O SCRIPT RODA (num Scriptable de mentira)');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
let sintaxe = true;
try { new AsyncFunction('config', 'Request', 'ListWidget', 'Color', 'Font', 'Script', script); } catch (e) { sintaxe = false; console.log(String(e).slice(0, 160)); }
cobra('o script não tem erro de sintaxe', sintaxe);
const rodar = async (familia, json) => {
  const textos = [];
  const fake = () => ({ font: null, textColor: null, lineLimit: 0 });
  const pilha = () => ({ centerAlignContent() {}, addSpacer() {}, addText: (t) => { textos.push(t); return fake(); } });
  class ListWidget { addText(t) { textos.push(t); return fake(); } addSpacer() {} addStack() { return pilha(); } setPadding() {} presentMedium() { textos.push('<<presentMedium>>'); } }
  class Color { constructor(h) { this.h = h; } static white() { return new Color('#fff'); } }
  class Request { constructor(u) { this.url = u; this.headers = {}; } async loadJSON() { if (json === 'erro') throw new Error('sem rede'); return JSON.parse(JSON.stringify(json)); } }
  const Font = { mediumSystemFont: () => 0, systemFont: () => 0, boldSystemFont: () => 0 };
  const Script = { setWidget() {}, complete() {} };
  await new AsyncFunction('config', 'Request', 'ListWidget', 'Color', 'Font', 'Script', script)({ widgetFamily: familia, runsInWidget: true }, Request, ListWidget, Color, Font, Script);
  return textos;
};
let medio = [];
try { medio = await rodar('medium', j); } catch (e) { console.log(String(e).slice(0, 200)); }
cobra('widget médio: mostra 5 compromissos e avisa do que sobra', medio.some((t) => /Reunião com o contador/.test(t)) && medio.filter((t) => /Hoje|Amanhã|Sáb|Dom|Seg|Ter|Qua|Qui|Sex/.test(t) && t.length < 14).length >= 5 && medio.some((t) => /\+ 1 nos próximos dias/.test(t)), medio.join(' ¦ ').slice(0, 260));
cobra('com "Hoje 19:00" e "Amanhã" escritos como gente', medio.includes('Hoje 19:00') && medio.includes('Amanhã'), medio.slice(0, 8).join(' ¦ '));
cobra('o período de vários dias diz até quando (até Amanhã)', medio.some((t) => /Obra no telhado \(até Amanhã\)/.test(t)));
let pequeno = [];
try { pequeno = await rodar('small', j); } catch (e) { console.log(String(e).slice(0, 200)); }
cobra('widget pequeno: só 3 e avisa que tem mais 3', pequeno.some((t) => /\+ 3 nos próximos dias/.test(t)), pequeno.join(' ¦ ').slice(0, 200));
let vazio = [];
try { vazio = await rodar('medium', { ok: true, agenda: { hoje: HOJE, ate: d(6), total: 0, eventos: [] } }); } catch (e) { console.log(String(e).slice(0, 200)); }
cobra('agenda vazia: diz "Nada marcado nos próximos dias ✓"', vazio.some((t) => /Nada marcado/.test(t)), vazio.join(' ¦ '));
let semRede = [];
try { semRede = await rodar('medium', 'erro'); } catch (e) { console.log(String(e).slice(0, 200)); }
cobra('sem rede: diz "Sem dados agora" e não quebra', semRede.some((t) => /Sem dados agora/.test(t)), semRede.join(' ¦ '));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
