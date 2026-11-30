// "QUERO DEIXAR MEU CALENDÁRIO ASSIM" (a foto: semana começando na segunda,
// bolinhas embaixo de cada dia, o período circulado, e a lista agrupada
// "Seg–Qua (2–4)" com um ícone em cada compromisso; "Qui (4)" com a viagem).
//
// Ela pediu os quatro: compromisso de VÁRIOS DIAS, lista agrupada, ÍCONE em
// cada um e a faixa da semana com bolinhas. Os dados são de mentira, em cima
// da semana de hoje (segunda a domingo).
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ');

const hojeBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mais = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const SEG = mais(hojeBR, -((dow(hojeBR) + 6) % 7)); // a segunda desta semana
const TER = mais(SEG, 1); const QUA = mais(SEG, 2); const QUI = mais(SEG, 3); const SEX = mais(SEG, 4);
const n = (iso) => Number(iso.slice(8));

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1100, height: 1500 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const api = (corpo) => pg.evaluate(async (c) => { const r = await fetch('/api/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { status: r.status, j: await r.json() }; }, corpo);
const lista = () => pg.evaluate(async () => (await (await fetch('/api/agenda', { cache: 'no-store' })).json()).compromissos || []);

console.log('\n### o servidor aceita o período e recusa o que não faz sentido');
const ruimDatas = await api({ titulo: 'Errado', data: QUA, ate: SEG });
cobra('"até" antes do começo é recusado', ruimDatas.status === 400, JSON.stringify(ruimDatas.j).slice(0, 90));
const lixo = await api({ titulo: 'Errado', data: QUA, ate: 'amanha' });
cobra('"até" que não é data é recusado', lixo.status === 400);
for (const t of ["Imersão D'PLAN (execução)", 'Reuniões estratégicas', 'Implementação do dashboard de gestão', 'Organização de novo produto']) {
  await api({ titulo: t, data: SEG, ate: QUA, hora: '10:00' });
}
await api({ titulo: 'Viagem internacional', data: QUI });
const todos = await lista();
const um = todos.find((c) => /Reuniões/.test(c.titulo));
cobra('o período ficou gravado (dia todo, sem hora)', um && um.ate === QUA && um.diaTodo === true && um.hora === '', JSON.stringify(um));
const viagem = todos.find((c) => /Viagem/.test(c.titulo));
cobra('compromisso de um dia não ganha "até"', viagem && viagem.ate === undefined, JSON.stringify(viagem));

console.log('\n### a faixa da semana (no Brain)');
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3800);
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Brain'); if (x) x.click(); });
await pg.waitForTimeout(2200);
await pg.evaluate((d) => { const x = document.querySelector(`[data-dia="${d}"]`); if (x) x.click(); }, SEG);
await pg.waitForTimeout(800);
// (a página tem outro calendário, o das tarefas, com o mesmo atributo: pego só os 7 primeiros)
const dias = (await pg.$$eval('[data-dia]', (els) => els.map((e) => e.getAttribute('data-dia')))).slice(0, 7);
cobra('a semana começa na segunda e vai até domingo', dias[0] === SEG && dias[6] === mais(SEG, 6), dias.join(','));
const bol = (d) => pg.$eval(`[data-dia="${d}"] [data-bolinhas]`, (e) => e.getAttribute('data-bolinhas'));
cobra('segunda: 4 compromissos = 3 bolinhas (o máximo)', await bol(SEG) === '3', await bol(SEG));
cobra('quinta: 1 bolinha', await bol(QUI) === '1', await bol(QUI));
cobra('sexta: nenhuma', await bol(SEX) === '0', await bol(SEX));
const faixa = (d) => pg.$eval(`[data-dia="${d}"]`, (e) => (e.querySelector('[data-faixa]') || { getAttribute: () => '' }).getAttribute('data-faixa') || '');
cobra('faixa do período: seg começa, ter segue, qua termina', await faixa(SEG) === 'ini' && await faixa(TER) === 'meio' && await faixa(QUA) === 'fim', `${await faixa(SEG)}/${await faixa(TER)}/${await faixa(QUA)}`);
cobra('quinta (um dia só) não ganha faixa', await faixa(QUI) === '');

console.log('\n### a lista agrupada da semana');
const grupos = await pg.$$eval('[data-grupo]', (els) => els.map((g) => ({ rot: (g.querySelector('[data-grupo-rotulo]') || {}).innerText, txt: g.innerText.replace(/\s+/g, ' '), itens: g.querySelectorAll('[data-item-grupo]').length, icones: [...g.querySelectorAll('[data-item-grupo]')].map((i) => `${i.innerText.trim().split('\n')[0]}=${i.querySelector('[data-icone]').getAttribute('data-icone')}`) })));
cobra('dois grupos: o período e a quinta', grupos.length === 2, JSON.stringify(grupos.map((g) => g.rot)));
cobra(`primeiro grupo "Seg–Qua (${n(SEG)}–${n(QUA)})" com 4 itens`, grupos[0] && grupos[0].rot === 'Seg–Qua' && grupos[0].txt.includes(`(${n(SEG)}–${n(QUA)})`) && grupos[0].itens === 4, grupos[0] && grupos[0].txt.slice(0, 90));
cobra(`segundo grupo "Qui (${n(QUI)})" com a viagem`, grupos[1] && grupos[1].rot === 'Qui' && grupos[1].txt.includes(`(${n(QUI)})`) && grupos[1].itens === 1, grupos[1] && grupos[1].txt.slice(0, 90));
const ic = Object.fromEntries((grupos[0] ? grupos[0].icones : []).concat(grupos[1] ? grupos[1].icones : []).map((x) => x.split('=')));
cobra('ícone de imersão = notebook', ic["Imersão D'PLAN (execução)"] === 'notebook', JSON.stringify(ic));
cobra('ícone de reunião = pessoas', ic['Reuniões estratégicas'] === 'pessoas');
cobra('ícone de dashboard = gráfico', ic['Implementação do dashboard de gestão'] === 'grafico');
cobra('ícone de novo produto = camadas', ic['Organização de novo produto'] === 'camadas');
cobra('ícone de viagem = avião', ic['Viagem internacional'] === 'aviao');

console.log('\n### o dia no meio do período diz "dia 2 de 3"');
await pg.evaluate((d) => { const x = document.querySelector(`[data-dia="${d}"]`); if (x) x.click(); }, TER);
await pg.waitForTimeout(700);
const corpo = limpa(await pg.locator('.agenda-dia-lista').innerText());
cobra('aparece "dia 2 de 3"', /dia 2 de 3/i.test(corpo), corpo.slice(0, 120).replace(/\n/g, ' · '));
// (cada cartão diz "dia 2 de 3" duas vezes: no alto e na etiqueta)
cobra('os 4 compromissos estão na terça também', (corpo.match(/dia 2 de 3/gi) || []).length / 2 === 4 && (corpo.match(/editar/g) || []).length === 4, String((corpo.match(/dia 2 de 3/gi) || []).length));

console.log('\n### o formulário cria e edita período');
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /Novo compromisso/.test(e.innerText || '')); if (x) x.click(); });
await pg.waitForTimeout(500);
const ate = pg.locator('[data-campo-ate]');
cobra('o formulário tem o campo "até"', await ate.count() === 1);
await pg.evaluate(({ sex, dom }) => {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const tit = document.querySelector('input[placeholder^="Ex.: Reserva"]');
  set.call(tit, 'Feira de fornecedores'); tit.dispatchEvent(new Event('input', { bubbles: true }));
  const ds = [...document.querySelectorAll('input[type="date"]')];
  const dataIn = ds.find((i) => !i.hasAttribute('data-campo-ate'));
  set.call(dataIn, sex); dataIn.dispatchEvent(new Event('input', { bubbles: true }));
  const ateIn = document.querySelector('[data-campo-ate]');
  set.call(ateIn, dom); ateIn.dispatchEvent(new Event('input', { bubbles: true }));
}, { sex: SEX, dom: mais(SEG, 6) });
await pg.waitForTimeout(400);
cobra('com período, a hora some (vira dia todo)', await pg.locator('input[type="time"]').count() === 0);
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Adicionar'); if (x) x.click(); });
await pg.waitForTimeout(1800);
const feira = (await lista()).find((c) => /Feira/.test(c.titulo));
cobra('a feira foi de sexta a domingo', feira && feira.data === SEX && feira.ate === mais(SEG, 6), JSON.stringify(feira));
const g2 = await pg.$$eval('[data-grupo]', (els) => els.map((g) => (g.querySelector('[data-grupo-rotulo]') || {}).innerText));
cobra('apareceu o grupo "Sex–Dom"', g2.includes('Sex–Dom'), JSON.stringify(g2));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
