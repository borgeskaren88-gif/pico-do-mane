// "QUERO O MARCAR COMO PAGO SIM." (no painel Pagar da folha do Ponto)
//
// O que este teste guarda:
//   - "Marcar como pago" guarda quem, de qual folha, quanto e quando; a pessoa sai
//     do "a pagar" (✓ Pago) e o "Todo mundo junto" cai;
//   - pagamento parcial: mostra "já pagou X, falta Y", e o valor pra copiar passa a ser o que falta;
//   - dá pra desfazer; o extra (sem valor calculado) também marca;
//   - cada pagamento é de UMA folha (não mexe nas outras);
//   - só a dona vê e marca; entrada inválida é recusada; toque duplo não paga duas vezes.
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

const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0, negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } }, estoque: [], cardapio: [], receitas: [], despesas: [], compras: [], diario: [], tarefasGerente: [] });
await gravarLinha('jornadas', {
  garcom: { nome: 'Taiane', dias: [0, 1, 2, 3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 1500 },
  gerente: { nome: 'Sarah Lima', dias: [0, 1, 2, 3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 },
});
for (const k of ['pontoConfig', 'pontoPix']) await fetch(`${BANCO}?chave=eq.${MARCA}${k}`, { method: 'DELETE' });
await fetch(`${BANCO}?chave=like.${MARCA}ponto:*`, { method: 'DELETE' });
const turno = (id, nome, papel) => ({ chave: `${MARCA}ponto:${id}`, valor: { id, nome, papel, data: HOJE, entrada: `${HOJE}T19:00:00.000Z`, saida: `${maisDias(HOJE, 1)}T03:00:00.000Z` } });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([turno('t1', 'Taiane', 'garcom'), turno('t2', 'Sarah Lima', 'gerente'), turno('t3', 'João Extra', 'extra')]) });
const pixDb = async () => (await linha('pontoPix')) || {};


// a dona, num aparelho que deixa copiar
const ctxD = await b.newContext({ viewport: { width: 1100, height: 1000 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
const dona = await ctxD.newPage();
dona.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
dona.on('dialog', (d) => d.accept());
await dona.goto(BASE, { waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(1800);
await dona.locator('select[data-quem]').selectOption({ label: 'Karen' });
await dona.locator('input[type="password"]').first().fill('Teste@123');
await dona.locator('button:has-text("Entrar")').first().click();
await dona.waitForTimeout(4000);
const abrirPonto = async () => {
  await dona.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => /^ponto$/i.test(String(e.innerText || '').trim()) || e.getAttribute('data-nav') === 'ponto'); if (x) x.click(); });
  await dona.waitForTimeout(2500);
};
const copiado = () => dona.evaluate(() => navigator.clipboard.readText());
await abrirPonto();

const dinheiro = (txt) => { const m = String(txt || '').match(/(\d[\d.]*,\d\d)/); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : (Number(String(txt || '').replace(/[R$\s.]/g, '').replace(',', '.'))); };
const pagDb = async () => ((await linha('pontoPagamentos')) || {}).lista || [];
const pegarPainel = async (chave) => limpa(await dona.locator(`[data-painel-pagar="${chave}"]`).innerText());
const aPagar = async (chave) => dinheiro(await dona.locator(`[data-a-pagar="${chave}"]`).innerText());
const juntos = async () => dinheiro((limpa(await dona.locator('body').innerText()).match(/Todo mundo junto[^R]*R\$\s?([\d.]+,\d\d)/) || [])[1]);
const calBR2 = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const FOLHA = HOJE.slice(0, 7);
await fetch(`${BANCO}?chave=eq.${MARCA}pontoPagamentos`, { method: 'DELETE' });

console.log('\n### O BOTÃO NO PAINEL');
const antesTaiane = await aPagar('taiane');
const antesJuntos = await juntos();
cobra('Taiane tem um valor a pagar na folha', antesTaiane > 0, String(antesTaiane));
await dona.locator('[data-pagar="taiane"]').click();
await dona.waitForTimeout(500);
cobra('o painel tem "Marcar como pago", com o valor que falta já preenchido', (await dona.locator('[data-marcar-pago] button:has-text("Marcar como pago")').count()) === 1 && dinheiro(await dona.locator('[data-valor-pago]').inputValue()) === antesTaiane, await dona.locator('[data-valor-pago]').inputValue());

console.log('\n### MARCAR COMO PAGO');
await dona.locator('[data-marcar-pago] button:has-text("Marcar como pago")').click();
await dona.waitForTimeout(1200);
cobra('a linha vira "✓ Pago R$ x" (e some o "a pagar")', (await dona.locator('[data-quitado="taiane"]').count()) === 1 && dinheiro(await dona.locator('[data-quitado="taiane"]').innerText()) === antesTaiane && (await dona.locator('[data-a-pagar="taiane"]').count()) === 0, await dona.locator('[data-quitado="taiane"]').innerText().catch(() => ''));
let lp = await pagDb();
cobra('guardou: quem, de qual folha, quanto e quando', lp.length === 1 && lp[0].chave === 'taiane' && lp[0].nome === 'Taiane' && lp[0].folha === FOLHA && lp[0].valor === antesTaiane && lp[0].data === calBR2 && !!lp[0].id, JSON.stringify(lp[0]));
cobra('o "Todo mundo junto" caiu o que a Taiane recebeu', Math.abs((await juntos()) - (antesJuntos - antesTaiane)) < 0.011, `${antesJuntos} -> ${await juntos()}`);
cobra('o painel diz que já está pago e lista o pagamento da folha', /já está pago/.test(await pegarPainel('taiane')) && (await dona.locator('[data-pagamento]').count()) === 1);
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3800);
await abrirPonto();
cobra('depois de recarregar continua "Pago"', (await dona.locator('[data-quitado="taiane"]').count()) === 1);

console.log('\n### DESFAZER');
await dona.locator('[data-pagar="taiane"]').click();
await dona.waitForTimeout(400);
await dona.locator('[data-pagamento] button:text-is("desfazer")').click();
await dona.waitForTimeout(1200);
cobra('"desfazer" apaga o pagamento e a Taiane volta a ter o valor a pagar', (await pagDb()).length === 0 && (await aPagar('taiane')) === antesTaiane, String(await aPagar('taiane').catch(() => 'sem a pagar')));

console.log('\n### PAGAMENTO PARCIAL');
await dona.locator('[data-valor-pago]').fill('20,00');
await dona.locator('[data-marcar-pago] button:has-text("Marcar como pago")').click();
await dona.waitForTimeout(1200);
const falta = Math.round((antesTaiane - 20) * 100) / 100;
let linhaT = limpa(await dona.locator('body').innerText());
cobra(`mostra "já pagou R$ 20,00, falta R$ ${String(falta).replace('.', ',')}" e o a pagar vira o que falta`, /já pagou R\$\s?20,00, falta R\$/.test(linhaT) && (await aPagar('taiane')) === falta, String(await aPagar('taiane')));
await dona.locator('[data-copiar-valor]').click().catch(() => {});
await dona.waitForTimeout(400);
const cop = await dona.evaluate(() => navigator.clipboard.readText());
cobra('o valor pra copiar agora é só o que falta', dinheiro(cop) === falta, cop);
await dona.locator('[data-valor-pago]').fill(String(falta).replace('.', ','));
await dona.locator('[data-marcar-pago] button:has-text("Marcar como pago")').click();
await dona.waitForTimeout(1200);
cobra('pagando o resto, quita (2 pagamentos na lista, somando o total)', (await dona.locator('[data-quitado="taiane"]').count()) === 1 && (await pagDb()).length === 2 && Math.abs((await pagDb()).reduce((s, x) => s + x.valor, 0) - antesTaiane) < 0.011);

console.log('\n### O EXTRA (sem valor calculado)');
const kx = await dona.locator('[data-pagar]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pagar')).find((k) => /extra/.test(k)));
await dona.locator(`[data-pagar="${kx}"]`).click();
await dona.waitForTimeout(400);
cobra('o extra pode marcar o que pagou (a diária combinada)', (await dona.locator(`[data-painel-pagar="${kx}"] [data-marcar-pago] button`).isDisabled()) === true);
await dona.locator(`[data-painel-pagar="${kx}"] [data-valor-pago]`).fill('100');
await dona.locator(`[data-painel-pagar="${kx}"] button:has-text("Marcar como pago")`).click();
await dona.waitForTimeout(1200);
cobra('e a linha dele mostra "✓ Pago R$ 100,00"', dinheiro(await dona.locator(`[data-quitado="${kx}"]`).innerText()) === 100, await dona.locator(`[data-quitado="${kx}"]`).innerText().catch(() => ''));

console.log('\n### CADA PAGAMENTO É DE UMA FOLHA');
const outra = await pedir(dona, '/api/ponto', { acao: 'pagar', nome: 'Sarah Lima', folha: '2020-05', valor: '300' });
cobra('pagamento de uma folha antiga entra (200) mas não mexe na folha de agora', outra.status === 200 && (await dona.evaluate(() => 1)) === 1);
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3800);
await abrirPonto();
cobra('a Sarah continua com valor a pagar nesta folha (o pagamento era de 2020-05)', (await dona.locator('[data-a-pagar="sarah lima"]').count()) === 1 && (await dona.locator('[data-quitado="sarah lima"]').count()) === 0);

console.log('\n### SÓ A DONA, E ENTRADA LIMPA');
const rua = await novo();
await dona.evaluate(async () => { await fetch('/api/acessos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'senha', papel: 'gerente', nova: 'Sarah@2026' }) }); });
const sarah = await novo();
await entrar(sarah, 'Gerente', 'Sarah@2026');
await sarah.waitForTimeout(1200);
const gp = await pedir(sarah, '/api/ponto');
cobra('a gerente não recebe os pagamentos', gp.status === 200 && !('pagamentos' in gp.j), gp.t.slice(0, 60));
const g1 = await pedir(sarah, '/api/ponto', { acao: 'pagar', nome: 'Sarah Lima', folha: FOLHA, valor: '10' });
const g2 = await pedir(sarah, '/api/ponto', { acao: 'desfazerPagamento', id: (await pagDb())[0]?.id });
cobra('e não marca nem desfaz pagamento (403)', g1.status === 403 && g2.status === 403, `${g1.status} ${g2.status}`);
for (const [rot, corpo] of [['valor zero', { nome: 'Taiane', folha: FOLHA, valor: '0' }], ['valor negativo', { nome: 'Taiane', folha: FOLHA, valor: '-5' }], ['valor em texto', { nome: 'Taiane', folha: FOLHA, valor: 'abc' }], ['valor absurdo', { nome: 'Taiane', folha: FOLHA, valor: '99999999' }], ['folha inválida', { nome: 'Taiane', folha: '2026-13', valor: '10' }], ['sem nome', { nome: '', folha: FOLHA, valor: '10' }]]) {
  const r = await pedir(dona, '/api/ponto', { acao: 'pagar', ...corpo });
  cobra(`${rot}: recusado (400)`, r.status === 400, String(r.status));
}
const totalAntes = (await pagDb()).length;
const [d1, d2] = await Promise.all([pedir(dona, '/api/ponto', { acao: 'pagar', nome: 'Taiane', folha: FOLHA, valor: '7,77' }), pedir(dona, '/api/ponto', { acao: 'pagar', nome: 'Taiane', folha: FOLHA, valor: '7,77' })]);
await dona.waitForTimeout(400);
const dp = (await pagDb()).filter((x) => x.valor === 7.77);
cobra('toque duplo (o mesmo valor, na hora) não paga duas vezes', d1.status === 200 && d2.status === 200 && dp.length === 1, String(dp.length));
const un = await pedir(dona, '/api/ponto', { acao: 'desfazerPagamento', id: 'nao-existe' });
cobra('desfazer um id que não existe: 404', un.status === 404, String(un.status));
cobra('valor com vírgula e milhar ("1.234,50") entra certo', (await pedir(dona, '/api/ponto', { acao: 'pagar', nome: 'Taiane', folha: FOLHA, valor: '1.234,50' })).j.pagamentos.some((x) => x.valor === 1234.5));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
