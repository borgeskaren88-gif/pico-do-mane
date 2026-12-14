// "Está dando esse erro na maionese: 30 g custando R$ 1.716,75. No estoque e na
// cotação ela está com o valor certo."
//
// O custo do pacote era 11.445 (R$ 11,445). A tela de editar o item punha
// String(11.445) = "11.445" no campo, e ao salvar o servidor lia com num(), que
// trata ponto com três casas como MILHAR: virou R$ 11.445,00 o pacote.
// Este teste edita o item SEM mexer no custo e confere que o custo não muda.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravarPainel = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });

console.log('\n### o número vai pro campo com vírgula');
await import('./sem-extensao.mjs');
const { paraCampo, num, numQtd } = await import('../lib/util.js');
cobra('11.445 vira "11,445"', paraCampo(11.445) === '11,445', paraCampo(11.445));
cobra('e volta pelo num() como 11,445 (não 11.445 reais)', num(paraCampo(11.445)) === 11.445);
cobra('0,125 kg volta igual pelo numQtd()', numQtd(paraCampo(0.125)) === 0.125 && num(paraCampo(0.125)) === 0.125);
cobra('texto que já veio digitado passa intacto', paraCampo('9,90') === '9,90' && paraCampo('1.500,00') === '1.500,00');
cobra('vazio e nulo viram ""', paraCampo(null) === '' && paraCampo(undefined) === '' && paraCampo('') === '' && paraCampo(NaN) === '');
cobra('inteiro fica inteiro', paraCampo(200) === '200');

console.log('\n### editar o item do estoque não muda o custo');
const p0 = await painel();
await gravarPainel({ ...p0,
  estoque: [{ id: 'mai', nome: 'Maionese', categoria: 'Cozinha', unidade: 'pct', saldo: 1, minimo: 0.125, custo: 11.445, conteudo: 200, conteudoUnid: 'g', lotes: [{ id: 'l1', qtd: 1, validade: '' }], movimentos: [] }],
  fichas: [], cardapio: [], compras: [], cotacoes: [] });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
await pg.locator('select[data-quem]').selectOption('dona');
await pg.locator('input[type="password"]').fill('Teste@123');
await pg.locator('button:has-text("Entrar")').click(); await pg.waitForTimeout(3800);
await pg.evaluate(() => localStorage.setItem('picoos-tab', 'abastecimento'));
await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3800);
// Os itens ficam recolhidos por categoria: abre a "Cozinha".
await pg.evaluate(() => { const x = [...document.querySelectorAll('button, [role=button], div')].reverse().find((e) => /^▸?\s*cozinha\b/i.test((e.innerText || '').trim()) && (e.innerText || '').length < 60); if (x) x.click(); });
await pg.waitForTimeout(800);
const achou = await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Editar'); if (x) { x.click(); return true; } return false; });
await pg.waitForTimeout(800);
cobra('abriu o "Editar item" da maionese', achou && /Editar item/.test(await pg.locator('body').innerText()));
const valores = await pg.evaluate(() => [...document.querySelectorAll('input')].map((i) => i.value));
cobra('o campo do custo mostra 11,445 (com vírgula)', valores.includes('11,445'), JSON.stringify(valores.filter((v) => /\d/.test(v))));
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === 'Salvar item'); if (x) x.click(); });
await pg.waitForTimeout(1800);
const it = ((await painel()).estoque || []).find((x) => x.id === 'mai');
cobra('salvou sem mexer: o custo continua 11,445', Math.abs(Number(it?.custo) - 11.445) < 1e-9, `custo=${it?.custo}`);
cobra('e o mínimo continua 0,125', Math.abs(Number(it?.minimo) - 0.125) < 1e-9, `minimo=${it?.minimo}`);
cobra('e o conteúdo continua 200 g', Number(it?.conteudo) === 200);

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} FALHA(S)`);
process.exit(ruim ? 1 : 0);
