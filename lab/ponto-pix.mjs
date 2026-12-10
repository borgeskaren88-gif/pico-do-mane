// "NA FOLHA PONTO EU QUERO TER A OPÇÃO DE CLICAR EM PAGAR E ALI JÁ TER A CHAVE PIX
//  DE CADA FUNCIONÁRIO PRA EU SÓ COPIAR E COLAR."
//
// O que este teste guarda:
//   - cada pessoa da folha tem o botão "Pagar"; o painel mostra o valor e a chave PIX;
//   - sem chave guardada ele pede (e guarda); com chave, um toque copia (de verdade,
//     na área de transferência), dá pra trocar e apagar, e a chave sobrevive ao recarregar;
//   - a chave é SÓ DA DONA: a gerente não recebe (nem a dela) e não consegue guardar;
//   - o extra (sem salário) também tem Pagar e chave.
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

console.log('\n### O BOTÃO PAGAR');
const botoes = await dona.locator('[data-pagar]').count();
cobra('cada pessoa da folha tem o botão "Pagar" (Taiane, Sarah e o extra)', botoes === 3, String(botoes));
const bT = dona.locator('[data-pagar="taiane"]');
await bT.click();
await dona.waitForTimeout(500);
let pT = limpa(await dona.locator('[data-painel-pagar="taiane"]').innerText());
cobra('abre o painel "Pagar Taiane" com o valor', /Pagar Taiane/.test(pT) && /R\$\s?[\d.]+,\d\d/.test(pT), pT.slice(0, 80));
cobra('sem chave guardada, pede pra colar (e diz de quem)', /Ainda não tem a chave PIX de Taiane/.test(pT) && (await dona.locator('[data-pix-input]').count()) === 1);
cobra('"Guardar chave" fica parado enquanto o campo está vazio', await dona.locator('button:has-text("Guardar chave")').isDisabled());

console.log('\n### GUARDAR E COPIAR');
await dona.locator('[data-pix-input]').fill('  taiane@email.com  ');
await dona.locator('button:has-text("Guardar chave")').click();
await dona.waitForTimeout(1200);
cobra('a chave aparece grande no painel, sem os espaços', (await dona.locator('[data-pix-chave]').innerText()) === 'taiane@email.com');
cobra('guardou no banco, na linha da dona, pelo nome da pessoa', (await pixDb())['taiane']?.chave === 'taiane@email.com' && (await pixDb())['taiane']?.nome === 'Taiane', JSON.stringify(await pixDb()));
await dona.locator('[data-copiar-pix]').click();
await dona.waitForTimeout(500);
cobra('um toque copia a chave de verdade (área de transferência)', (await copiado()) === 'taiane@email.com', await copiado());
cobra('e avisa "Chave PIX copiado!"', /Chave PIX copiado/.test(limpa(await dona.locator('[data-pix-aviso]').innerText())));
await dona.locator('[data-copiar-valor]').click();
await dona.waitForTimeout(500);
const valorTela = (limpa(await dona.locator('[data-painel-pagar="taiane"]').innerText()).match(/Pagar Taiane · R\$\s?([\d.]+,\d\d)/) || [])[1] || '';
cobra('o valor também copia, pronto pra colar no banco (sem R$ nem ponto de milhar)', valorTela && (await copiado()) === valorTela.replace(/\./g, ''), `${await copiado()} vs ${valorTela}`);

console.log('\n### TROCAR E APAGAR');
await dona.locator('button:has-text("Trocar a chave")').click();
await dona.waitForTimeout(300);
cobra('"Trocar a chave" abre o campo já com a chave de agora', (await dona.locator('[data-pix-input]').inputValue()) === 'taiane@email.com');
await dona.locator('[data-pix-input]').fill('48 99999-1111');
await dona.locator('button:has-text("Guardar chave")').click();
await dona.waitForTimeout(1200);
cobra('a chave nova vale (telefone)', (await dona.locator('[data-pix-chave]').innerText()) === '48 99999-1111' && (await pixDb())['taiane']?.chave === '48 99999-1111');
await dona.reload({ waitUntil: 'domcontentloaded' });
await dona.waitForTimeout(3800);
await abrirPonto();
await dona.locator('[data-pagar="taiane"]').click();
await dona.waitForTimeout(500);
cobra('depois de recarregar a chave continua lá', (await dona.locator('[data-pix-chave]').innerText()) === '48 99999-1111');
await dona.locator('button:text-is("Apagar")').click();
await dona.waitForTimeout(1200);
cobra('"Apagar" tira a chave do banco e volta a pedir', !('taiane' in (await pixDb())) && /Ainda não tem a chave PIX de Taiane/.test(limpa(await dona.locator('[data-painel-pagar="taiane"]').innerText())));

console.log('\n### O EXTRA TAMBÉM');
await dona.locator('[data-pagar="taiane"]').click();
await dona.locator('[data-pagar="joão extra|extra"], [data-pagar="joao extra|extra"]').first().click();
await dona.waitForTimeout(500);
const pe = limpa(await dona.locator('[data-painel-pagar]').first().innerText());
cobra('o extra (sem salário) tem o painel, sem valor inventado', /Pagar João Extra/.test(pe) && !/R\$/.test(pe.split('Ainda')[0] || ''), pe.slice(0, 90));
await dona.locator('[data-pix-input]').fill('11122233344');
await dona.locator('button:has-text("Guardar chave")').click();
await dona.waitForTimeout(1200);
cobra('guarda a chave do extra', (await pixDb())['joão extra']?.chave === '11122233344', JSON.stringify(await pixDb()));

console.log('\n### A CHAVE É SÓ DA DONA');
const sarah = await novo();
await entrar(sarah, 'Gerente', 'x').catch(() => {});
const rua = await novo();
await dona.evaluate(async () => { await fetch('/api/acessos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'senha', papel: 'gerente', nova: 'Sarah@2026' }) }); });
const sarah2 = await novo();
await entrar(sarah2, 'Gerente', 'Sarah@2026');
await sarah2.waitForTimeout(1200);
const gp = await pedir(sarah2, '/api/ponto');
cobra('a gerente recebe o ponto, mas SEM o campo pix e sem nenhuma chave', gp.status === 200 && !('pix' in gp.j) && !/11122233344|chave/i.test(gp.t), gp.t.slice(0, 100));
const gs = await pedir(sarah2, '/api/ponto', { acao: 'pix', nome: 'Sarah Lima', chave: 'sarah@x.com' });
cobra('e não consegue guardar chave (403)', gs.status === 403 && !('sarah lima' in (await pixDb())), String(gs.status));
const dn = await pedir(dona, '/api/ponto');
cobra('a dona recebe todas as chaves no ponto', dn.j.pix?.['joão extra']?.chave === '11122233344', JSON.stringify(dn.j.pix));
const sem = await pedir(dona, '/api/ponto', { acao: 'pix', nome: '', chave: 'x' });
cobra('sem dizer de quem é a chave: 400', sem.status === 400, String(sem.status));
const sujo = await pedir(dona, '/api/ponto', { acao: 'pix', nome: 'Taiane', chave: `a\u0000b\nc${'x'.repeat(300)}` });
cobra('caractere de controle sai, e a chave é cortada em 140', sujo.status === 200 && sujo.j.pix?.taiane?.chave.length === 140 && !/[\u0000-\u001f]/.test(sujo.j.pix.taiane.chave), String(sujo.j.pix?.taiane?.chave.length));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
