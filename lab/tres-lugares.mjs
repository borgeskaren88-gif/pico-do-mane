// "Tem a carne inteira. E aí quando eu limpo, eu separo em saquinhos. Eu
//  precisava saber quantas carnes inteiras tem no freezer, que seria o nosso
//  estoque de frios, e quantas tem no salva-vidas e na linha de frente."
// "Isso acontece com a calabresa, com a polenta, com a cebola e com a batata
//  frita. Vem um pacote de 2 kg, a gente separa por 400 gramas."
//
// O caso de verdade dela, de 27/12: entrou uma peça de 1,634 kg, limpou, sobrou
// 1,165 kg. Dá 3 saquinhos (0,9 kg); limpando pesou 469 g a menos.
import { chromium } from 'playwright';
await import('./sem-extensao.mjs');
const { oInteiro, separarSacos, contarPorcao, porcoesSemFicha } = await import('../lib/porcoes.js');
const { categoriaDaSaida } = await import('../lib/fechamento.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${ok || e === '' ? '' : `  [${typeof e === 'string' ? e : JSON.stringify(e)}]`}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const perto = (a, b) => Math.abs(Number(a) - b) < 0.0011;
const limpa = (s) => String(s || '').replace(/[\u00a0\u202f\n]+/g, ' ');

const saco = (id, nome, brutoId, gramas, linha, salva) => ({ id, nome, unidade: 'saco', categoria: 'Cozinha', custo: 0, saldo: linha + salva, linha, salva, separar: { brutoId, gramas, unidade: 'g', minLinha: 5, minSalva: 5 } });
const kg = (id, nome, saldo, custo) => ({ id, nome, unidade: 'kg', categoria: 'Cozinha', saldo, custo });

console.log('\n### a conta, sem tela');
{
  cobra('batata: 4,2 kg em pacote de 2 = 2 pacotes e 0,2 kg aberto', oInteiro({ saldo: 4.2, unidade: 'kg' }, 2).valor === '2' && /pacotes de 2 kg e 0,2 kg aberto/.test(oInteiro({ saldo: 4.2, unidade: 'kg' }, 2).legenda), oInteiro({ saldo: 4.2, unidade: 'kg' }, 2));
  cobra('pacote certinho não inventa resto (3 × 1,5)', oInteiro({ saldo: 4.5, unidade: 'kg' }, 1.5).legenda === 'pacotes de 1,5 kg', oInteiro({ saldo: 4.5, unidade: 'kg' }, 1.5));
  cobra('um só: "pacote", no singular', oInteiro({ saldo: 2, unidade: 'kg' }, 2).legenda === 'pacote de 2 kg');
  cobra('carne sem pacote: em quilo', oInteiro({ saldo: 1.165, unidade: 'kg' }, 0).valor === '1,165');
  const carne = kg('carne', 'Carne em tiras', 1.634, 40); const s = saco('c300', 'Carne 300g', 'carne', 300, 0, 0);
  const r = separarSacos(s, carne, 3, 'Cozinha', 1.369);
  cobra('limpou 1,369 kg, deu 3: sai 0,9 + 0,469 e sobra 0,265', perto(r.bruto.saldo, 0.265) && perto(r.limpeza, 0.469) && r.item.salva === 3, { s: r.bruto.saldo, l: r.limpeza });
  cobra('a perda da limpeza cai em Perda, o ensacado não', categoriaDaSaida(r.bruto.movimentos[0].motivo) === 'perda' && categoriaDaSaida(r.bruto.movimentos[1].motivo) === null, r.bruto.movimentos.map((m) => m.motivo));
  cobra('sem dizer o peso, só sai o que foi pro saco', perto(separarSacos(s, carne, 3).bruto.saldo, 0.734) && !separarSacos(s, carne, 3).limpeza);
  const c = contarPorcao(s, 1, 4, '', carne, true, 2);
  cobra('contou os três: o inteiro fica o contado, sem descontar os sacos a mais', perto(c.bruto.saldo, 2) && c.item.saldo === 5, c.bruto.saldo);
  const e = [kg('pol', 'Polenta', 1, 10), saco('p300', 'Polenta 300', 'pol', 300, 0, 0)];
  cobra('ficha que usa a polenta solta não leva bronca: já sai do saco', porcoesSemFicha(e, [{ itens: [{ estoqueId: 'pol' }] }]).length === 0);
  cobra('ficha nenhuma: avisa', porcoesSemFicha(e, []).length === 1);
}

const p0 = await painel();
await gravar({ ...p0, estoque: [
  kg('carne', 'Carne em tiras', 1.634, 40), saco('c300', 'Carne 300g', 'carne', 300, 0, 0),
  kg('bat', 'Batata frita', 4.2, 10), saco('b400', 'Batata 400g', 'bat', 400, 1, 0),
  kg('ceb', 'Anéis de Cebola 1,5kg', 10.415, 20), saco('ceb200', 'Anéis de Cebola', 'ceb', 200, 0, 0),
] });
const est = async (id) => (await painel()).estoque.find((i) => i.id === id);

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const entrar = async (quem, senha) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1500);
  await pg.locator('select[data-quem]').selectOption({ label: quem });
  await pg.locator('input[type="password"]').first().fill(senha);
  await pg.locator('button:has-text("Entrar")').first().click();
  await pg.waitForTimeout(3500);
  return pg;
};
const clicar = (pg, rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
const quadro = (pg, id) => pg.locator(`[data-tres-lugares="${id}"]`);
const lugar = async (pg, id, l) => limpa(await quadro(pg, id).locator(`[data-lugar="${l}"]`).innerText());
const botao = (pg, id, rot) => quadro(pg, id).locator('button', { hasText: rot }).first();
const campo = (pg, id, c) => quadro(pg, id).locator(`[data-campo="${c}"] input`);

console.log('\n### na tela dela: três números, na ordem do caminho');
{
  const pg = await entrar('Dona', 'Teste@123');
  if (!(await clicar(pg, 'Abastecimento'))) { await clicar(pg, 'Mais'); await pg.waitForTimeout(500); await clicar(pg, 'Abastecimento'); }
  await pg.waitForTimeout(2200);
  const t = limpa(await quadro(pg, 'c300').innerText());
  cobra('Estoque de frios → Salva-vidas → Linha de frente', /Estoque de frios.*Salva-vidas.*Linha de frente/.test(t), t.slice(0, 200));
  cobra('carne: 1,634 kg inteira, dá 5 saquinhos', /1,634 kg/.test(await lugar(pg, 'c300', 'inteiro')) && /dá 5 saquinhos/.test(await lugar(pg, 'c300', 'inteiro')), await lugar(pg, 'c300', 'inteiro'));

  console.log('\n### limpou a carne: diz o peso de antes e a perda sai sozinha');
  await botao(pg, 'c300', 'Separei').click();
  await campo(pg, 'c300', 'sacos').fill('3');
  await campo(pg, 'c300', 'antes').fill('0,5');
  cobra('peso menor que os saquinhos: não deixa', await botao(pg, 'c300', 'Confirmar').isDisabled());
  await campo(pg, 'c300', 'antes').fill('1,369');
  const conta = limpa(await quadro(pg, 'c300').locator('[data-conta]').innerText());
  cobra('mostra a conta antes de confirmar', /Tira 1,369 kg/.test(conta) && /0,469 kg é perda/.test(conta), conta);
  await quadro(pg, 'c300').scrollIntoViewIfNeeded();
  await pg.screenshot({ path: 'lab/tela-tres-lugares-limpar.png' });
  await botao(pg, 'c300', 'Confirmar').click();
  await pg.waitForTimeout(1300);
  cobra('sobrou 0,265 kg inteira e 3 saquinhos no salva-vidas', perto((await est('carne')).saldo, 0.265) && (await est('c300')).salva === 3, [(await est('carne')).saldo, (await est('c300')).salva]);

  console.log('\n### batata: "vem um pacote de 2 kg"');
  await quadro(pg, 'b400').locator('button', { hasText: 'vem em pacote' }).click();
  await campo(pg, 'b400', 'pacote').fill('2');
  await botao(pg, 'b400', 'Confirmar').click();
  await pg.waitForTimeout(1300);
  const f = await lugar(pg, 'b400', 'inteiro');
  cobra('mostra 2 pacotes de 2 kg e 0,2 aberto, dá 10 saquinhos', /2 pacotes de 2 kg e 0,2 kg aberto/.test(f) && /dá 10 saquinhos/.test(f), f);
  await quadro(pg, 'ceb200').locator('button', { hasText: 'vem em pacote' }).click();
  cobra('cebola: já sugere 1,5, que está no nome', (await campo(pg, 'ceb200', 'pacote').inputValue()) === '1,5');
  await botao(pg, 'ceb200', 'Confirmar').click();
  await pg.waitForTimeout(1300);
  await botao(pg, 'b400', 'Separei').click();
  cobra('batata não pergunta peso de limpeza', (await campo(pg, 'b400', 'antes').count()) === 0);
  await botao(pg, 'b400', 'Cancelar').click();
  await quadro(pg, 'b400').scrollIntoViewIfNeeded();
  await pg.evaluate(() => window.scrollBy(0, 120));
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'lab/tela-tres-lugares.png' });

  console.log('\n### contou os três lugares de uma vez');
  await botao(pg, 'b400', 'Contei').click();
  await campo(pg, 'b400', 'inteira').fill('3');
  await campo(pg, 'b400', 'salva').fill('4');
  await campo(pg, 'b400', 'linha').fill('6');
  cobra('contou o inteiro: não pergunta de onde saíram os sacos', (await quadro(pg, 'b400').locator('[data-tirar-pacote]').count()) === 0);
  await botao(pg, 'b400', 'Confirmar').click();
  await pg.waitForTimeout(1300);
  const s = await est('b400');
  cobra('3 pacotes = 6 kg, 4 no salva-vidas, 6 na frente', perto((await est('bat')).saldo, 6) && s.salva === 4 && s.linha === 6, [(await est('bat')).saldo, s.salva, s.linha]);
  cobra('e o tamanho do pacote continua guardado', s.separar.pacote === 2 && s.separar.minLinha === 5, s.separar);
  await pg.context().close();
}

console.log('\n### a cozinha vê o mesmo quadro');
{
  const pg = await entrar('Cozinha', '1234');
  await clicar(pg, 'Porções');
  await pg.waitForTimeout(1500);
  const f = await lugar(pg, 'b400', 'inteiro').catch(() => '(não achei)');
  cobra('3 pacotes de 2 kg', /3 pacotes de 2 kg/.test(f), f);
  cobra('mas não muda o tamanho do pacote (é da dona)', (await quadro(pg, 'b400').locator('button', { hasText: 'peso do pacote' }).count()) === 0);
  await botao(pg, 'b400', 'Levei pra frente').click();
  await campo(pg, 'b400', 'sacos').fill('2');
  await botao(pg, 'b400', 'Confirmar').click();
  await pg.waitForTimeout(1200);
  const s = await est('b400');
  cobra('levou 2: 2 no salva-vidas, 8 na frente', s.salva === 2 && s.linha === 8, [s.salva, s.linha]);
  const r = await pg.evaluate(() => fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'porcaoPacote', id: 'b400', pacote: 5 }) }).then((x) => x.status));
  cobra('nem pela porta dos fundos', r === 403, r);
  await pg.screenshot({ path: 'lab/tela-tres-lugares-cozinha.png' });
}

await b.close();
console.log(ruim === 0 ? '\nTUDO OK' : `\n${ruim} COISA(S) RUIM(NS)`);
process.exit(ruim === 0 ? 0 : 1);
