// "A RESERVA ESTÁ TENTANDO MANDAR A CONFIRMAÇÃO E AGORA ESTÁ DANDO ERRO."
//
// O telefone da reserva estava anotado como "048 9xxxx-xxxx", com o zero do
// interurbano. A conta antiga via doze dígitos, achava que já vinha com o país
// e mandava "048…" pro WhatsApp — que respondia "número inválido". A cobrança
// do fiado usava a mesma conta, com o mesmo furo.
//
// Este teste guarda os jeitos de anotar telefone que aparecem num bar de
// Floripa: com DDD, com zero, com +55, sem DDD — e o turista argentino.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const gravar = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([chave, valor]) => ({ chave: `${MARCA}${chave}`, valor }))) });

// A tela de reservas abre no dia do calendário (não no dia operacional).
const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const SENHA_R = 'Mari@2026';

const p0 = await linha('painel') || {};
await gravar([['painel', { ...p0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  clientes: [
    { id: 'c1', nome: 'Rita Souza', telefone: '048 98888-7777' },
    { id: 'c2', nome: 'Pablo Gómez', telefone: '+54 9 11 2222-3333' },
    { id: 'c3', nome: 'Tiago Lima', telefone: '98888-1111' },
  ],
  estoque: [], fichas: [], receitas: [], despesas: [], compras: [], diario: [], tarefasGerente: [],
}]]);
for (const p of ['reserva:', 'venda:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const reserva = (id, hora, nome, telefone) => [`reserva:${id}`, { id, nome, data: HOJE, hora, pessoas: 2, telefone, ocasiao: 'Normal', local: 'Tanto faz', criadoPor: 'reservas', criadoEm: new Date().toISOString() }];
await gravar([
  reserva('r1', '19:00', 'Ana Zero', '048 99999-1234'),       // o caso dela
  reserva('r2', '20:00', 'Bruno SemDDD', '99999-1234'),       // sem DDD
  reserva('r3', '21:00', 'Carlos Hermano', '+54 9 11 1234-5678'), // turista
  reserva('r4', '22:00', 'Dani Normal', '(48) 98877-6655'),   // o jeito de sempre
  reserva('r5', '23:00', 'Eva SemFone', ''),                  // sem telefone
  ['venda:f1', { id: 'f1', data: HOJE, nome: 'Rita Souza', total: 80, fiado: 80, pagamento: 'Fiado', itens: [] }],
  ['venda:f2', { id: 'f2', data: HOJE, nome: 'Pablo Gómez', total: 50, fiado: 50, pagamento: 'Fiado', itens: [] }],
  ['venda:f3', { id: 'f3', data: HOJE, nome: 'Tiago Lima', total: 30, fiado: 30, pagamento: 'Fiado', itens: [] }],
]);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const entrar = async (ctxOpts, papel, senha) => {
  const ctx = await b.newContext({ serviceWorkers: 'block', ...ctxOpts });
  // O WhatsApp não abre de verdade no laboratório: guarda o endereço que a
  // tela tentou abrir e o texto que tentou copiar.
  await ctx.addInitScript(() => {
    window.__abertos = [];
    window.open = (u) => { window.__abertos.push(String(u)); return null; };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copiado = String(t); } } }); } catch { /* ignora */ }
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
  await pg.locator('select[data-quem]').selectOption(papel);
  await pg.locator('input[type="password"]').first().fill(senha);
  await pg.locator('button:has-text("Entrar")').first().click(); await pg.waitForTimeout(4000);
  return pg;
};
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { /* sem json */ } return { status: r.status, j };
}, { url, corpo });

const dona = await entrar({ viewport: { width: 1280, height: 900 } }, 'dona', 'Teste@123');
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'reservas', nova: SENHA_R });

console.log('\n### A RESERVA MANDA A CONFIRMAÇÃO');
const mari = await entrar({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'reservas', SENHA_R);
const botoes = mari.locator('button:text-is("confirmar no WhatsApp")');
cobra('as cinco reservas de hoje aparecem, cada uma com o botão', (await botoes.count()) === 5, String(await botoes.count()));
const tocar = async (i) => {
  await mari.evaluate(() => { window.__abertos = []; window.__copiado = ''; });
  await botoes.nth(i).click();
  await mari.waitForTimeout(500);
  return mari.evaluate(() => ({ abertos: window.__abertos, copiado: window.__copiado || '' }));
};
const numero = (u) => (String(u || '').match(/wa\.me\/(\d+)/) || [])[1] || '';

let t = await tocar(0);
cobra('"048 99999-1234" (com o zero): abre o WhatsApp de 55 48 99999-1234', t.abertos.length === 1 && numero(t.abertos[0]) === '5548999991234', t.abertos.join(' '));
cobra('… com a mensagem pronta (nome, "hoje" e o horário)', /text=/.test(t.abertos[0] || '') && /Ana/.test(decodeURIComponent(t.abertos[0] || '')) && /hoje, às 19:00/.test(decodeURIComponent(t.abertos[0] || '')));

t = await tocar(2);
cobra('turista "+54 9 11 1234-5678": vai como está (5491112345678), sem 55 na frente', t.abertos.length === 1 && numero(t.abertos[0]) === '5491112345678', t.abertos.join(' '));

t = await tocar(3);
cobra('"(48) 98877-6655", o jeito de sempre, continua igual: 5548988776655', t.abertos.length === 1 && numero(t.abertos[0]) === '5548988776655', t.abertos.join(' '));

t = await tocar(1);
let tela = limpa(await mari.locator('body').innerText());
cobra('sem DDD: não abre um WhatsApp errado', t.abertos.length === 0, t.abertos.join(' '));
cobra('… copia a mensagem pra colar', /Bruno/.test(t.copiado) && /confirmar a tua reserva/.test(t.copiado), t.copiado.slice(0, 60));
cobra('… e diz o que falta: o DDD (não "sem telefone")', /O telefone de Bruno SemDDD está sem o DDD/.test(tela) && /editar/.test(tela) && !/Bruno SemDDD está sem telefone/.test(tela), (tela.match(/[^.]*DDD[^.]*\./) || [''])[0]);

t = await tocar(4);
tela = limpa(await mari.locator('body').innerText());
cobra('sem telefone nenhum: copia e diz "está sem telefone"', t.abertos.length === 0 && /Eva SemFone está sem telefone aqui/.test(tela) && /Eva/.test(t.copiado));
cobra('… e o recado do Bruno não fica pendurado', !/Bruno SemDDD está sem o DDD/.test(tela));

console.log('\n### O AVISO NA HORA DE ANOTAR');
await mari.locator('button:text-is("editar")').nth(1).click();
await mari.waitForTimeout(500);
const tel = mari.locator('input[type="tel"]');
cobra('editando a do Bruno: "Falta o DDD"', (await mari.locator('[data-aviso-telefone]').count()) === 1 && /Falta o DDD/.test(await mari.locator('[data-aviso-telefone]').innerText()));
await tel.fill('48 99999-1234');
await mari.waitForTimeout(200);
cobra('pôs o 48 na frente: o aviso some', (await mari.locator('[data-aviso-telefone]').count()) === 0);
await tel.fill('048 99999-1234');
await mari.waitForTimeout(200);
cobra('com o zero na frente também não reclama (o link se vira)', (await mari.locator('[data-aviso-telefone]').count()) === 0);
await tel.fill('');
await mari.waitForTimeout(200);
cobra('vazio não reclama (o telefone é opcional)', (await mari.locator('[data-aviso-telefone]').count()) === 0);
const larg = await mari.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular nada vaza pro lado', larg[0] <= larg[1], larg.join(' > '));

console.log('\n### A COBRANÇA DO FIADO USA A MESMA CONTA');
const g = await pedir(dona, '/api/gerencia');
const f = Object.fromEntries(((g.j && g.j.fiados) || []).map((x) => [x.nome, x]));
cobra('Rita "048 98888-7777": link pra 5548988887777', numero(f['Rita Souza']?.link) === '5548988887777', f['Rita Souza']?.link?.slice(0, 40));
cobra('Pablo "+54 9 11 2222-3333": link pra 5491122223333', numero(f['Pablo Gómez']?.link) === '5491122223333', f['Pablo Gómez']?.link?.slice(0, 40));
cobra('Tiago sem DDD: sem link (melhor que um link pro número errado)', f['Tiago Lima'] && !f['Tiago Lima'].link, JSON.stringify(f['Tiago Lima'] || {}).slice(0, 80));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
