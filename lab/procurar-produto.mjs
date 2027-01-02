// "ESTOU NO SUPERMERCADO. PRA PESQUISAR A COTAÇÃO, OU A QUANTIDADE QUE EU TENHO
//  NO ESTOQUE, TENHO QUE DESCER A TELA INTEIRA PRA ESCREVER COCA-COLA."
//
// O QUE ESTE TESTE GUARDA (num celular, com o tanto de dados que ela tem):
//   - de QUALQUER tela: um toque na lupa, escreve "coca", e a quantidade e os
//     preços aparecem na parte da tela que sobra com o teclado aberto;
//   - acha sem acento, em qualquer ordem e pela marca que veio na nota;
//   - funciona sem sinal;
//   - o preço da prateleira: diz se está caro antes de guardar, guarda nas
//     Cotações com dois campos, e lembra o mercado no próximo produto;
//   - a barra do topo cabe nos celulares pequenos.
import { chromium } from 'playwright';
await import('./sem-extensao.mjs');
const P = await import('../lib/procurarProduto.js');
const { analisarPrecos } = await import('../lib/inteligenciaCompras.js');

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const limpa = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const br = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - n * 864e5));
const dm = (n) => `${br(n).slice(8)}/${br(n).slice(5, 7)}`;

const it = (id, nome, unidade, saldo, x = {}) => ({ id, nome, unidade, saldo, minimo: 1, custo: 4, categoria: 'Bebidas', lotes: [], movimentos: [], ...x });
const nota = (produto, fornecedor, dias, valorUnit, estoqueId, quantidade = '6') => ({ id: `n${Math.random().toString(36).slice(2, 9)}`, data: br(dias), produto, fornecedor, quantidade, valorUnit, estoqueId, estoqueEm: br(dias), pago: true });
const estoque = [
  it('coca', 'Coca Cola', 'un', 6), it('zero', 'Coca Cola zero', 'un', 1), it('choc', 'Chocolate em pó 50% cacau', 'kg', 0.85),
  it('muss', 'Mussarela', 'kg', 10.154, { custo: 38.2 }), it('maio', 'Maionese', 'pct', 0), it('acu', 'Açúcar', 'kg', 3, { custo: 5.5 }),
  it('oreg', 'Orégano', 'g', 350, { custo: 0.09 }),
  it('velho', 'Coca Cola garrafa antiga', 'un', 4, { arquivado: true }),
  ...Array.from({ length: 145 }, (_, i) => it(`x${i}`, `Produto ${i} marca ${String.fromCharCode(65 + (i % 26))}`, 'un', i % 9)),
];
const compras = [
  nota('Coca Cola', 'Brasil Atacadista', 22, '3,99', 'coca', '12'), nota('Coca cola', 'Komprão', 28, '3.89', 'coca', '12'), nota('Coca Cola', 'Komprão', 35, '4,19', 'coca'),
  nota('Coca Cola zero', 'Komprão', 28, '4,39', 'zero'), nota('Mussarela', 'Nutrifrios', 50, '38,20', 'muss', '4'), nota('Orégano', 'Copal', 12, '45,00', 'oreg', '1'),
  nota('Hellmanns 200g', 'Komprão', 15, '9,90', 'maio', '2'),
  ...Array.from({ length: 620 }, (_, i) => nota(`Produto ${i % 145} marca ${String.fromCharCode(65 + ((i % 145) % 26))}`, ['Komprão', 'Komprão', 'Copal', 'Brasil Atacadista'][i % 4], 1 + (i % 110), '5,00', `x${i % 145}`)),
];
const cotacoes = Array.from({ length: 590 }, (_, i) => ({ id: `c${i}`, data: br(1 + (i % 50)), produto: `Produto ${i % 145} marca ${String.fromCharCode(65 + ((i % 145) % 26))}`, fornecedor: ['Komprão', 'Ambev'][i % 2], preco: '5,10', categoria: 'Bebidas' }));

console.log('\n### a busca (lib/procurarProduto)');
const analise = analisarPrecos({ compras, cotacoes, estoque });
const base = P.prepararBusca({ estoque, compras, analise });
const nomes = (q) => P.procurarProduto(base, q).map((p) => p.nome);
cobra('"coca": a Coca primeiro, depois a zero; a escondida não vem', nomes('coca').join() === 'Coca Cola,Coca Cola zero', nomes('coca').join());
cobra('"Coca-Cola", "zero coca", "acucar"', nomes('Coca-Cola')[0] === 'Coca Cola' && nomes('zero coca').join() === 'Coca Cola zero' && nomes('acucar').join() === 'Açúcar');
cobra('pela marca da nota: "hellmanns" acha a Maionese', nomes('hellmanns').join() === 'Maionese', nomes('hellmanns').join());
cobra('uma letra só não lista o estoque inteiro', nomes('c').length === 0);
const coca = P.procurarProduto(base, 'coca')[0];
cobra('preço mais recente de cada mercado, do mais barato pro mais caro', coca.precos.map((p) => `${p.fornecedor} ${p.unit}`).join(' | ') === 'Komprão 3.89 | Brasil Atacadista 3.99', coca.precos.map((p) => `${p.fornecedor} ${p.unit}`).join(' | '));
const v = (x) => P.compararPreco(x, coca);
cobra('R$ 4,29 é mais caro, 3,79 é bom, 3,89 é igual, 3,95 é quase igual', [v('4,29').nivel, v('3,79').nivel, v('3,89').nivel, v('3,95').nivel].join() === 'caro,bom,bom,perto' && /R\$\s0,40 a mais \(10%\)/.test(v('4,29').texto) && v('') === null, v('4,29').texto);
const oreg = P.procurarProduto(base, 'oregano')[0];
cobra('o que é guardado em gramas: saldo em g, preço do quilo', oreg.unidade === 'g' && oreg.saldo === 350 && oreg.medida === 'kg' && oreg.custo === 90 && P.cotacaoDoMercado({ ...oreg, preco: '80', onde: 'Copal' }).embalagem === 'kg');
const oreg2 = P.procurarProduto(P.prepararBusca({ estoque, compras: [], analise: analisarPrecos({ compras: [], cotacoes: [P.cotacaoDoMercado({ ...oreg, preco: '80', onde: 'Copal', hoje: br(0) })], estoque }) }), 'oregano')[0];
cobra('e o preço do quilo guardado volta como o mesmo quilo', oreg2.precos.length === 1 && oreg2.precos[0].unit === 80, JSON.stringify(oreg2.precos));
cobra('produto sem preço nenhum: diz que é o primeiro', P.compararPreco('5', { precos: [] }).nivel === 'novo');

const p0 = await painel();
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: { ...p0, estoque, compras, cotacoes, negocio: { nome: 'Pico do Mané', dona: 'Karen', papeis: { dona: 'Karen' } } } }]) });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { ruim++; console.log('[pageerror]', e.message.slice(0, 200)); });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('select[data-quem]');
await pg.waitForTimeout(800);
await pg.locator('select[data-quem]').selectOption('dona'); await pg.locator('input[type=password]').first().fill('Teste@123'); await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForSelector('[data-abrir-procurar="topo"]'); await pg.waitForTimeout(2500);

console.log('\n### no celular, do Dashboard');
await pg.evaluate(() => window.scrollTo(0, 900)); await pg.waitForTimeout(200);
const rolou = await pg.evaluate(() => window.scrollY);
const t0 = Date.now();
await pg.locator('[data-abrir-procurar="topo"]').click();
await pg.waitForSelector('[data-procurar-campo]');
cobra('abriu rápido e o cursor já está no campo', await pg.evaluate(() => document.activeElement?.hasAttribute('data-procurar-campo')) && Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
await pg.keyboard.type('coca', { delay: 40 });
await pg.waitForSelector('[data-produto="Coca Cola"] [data-preco]');
const cartao = pg.locator('[data-produto="Coca Cola"]');
cobra('mostra quanto tem', limpa(await cartao.locator('[data-tem]').innerText()) === 'Tem 6 un', await cartao.locator('[data-tem]').innerText());
cobra('e o preço de cada mercado, com a data', limpa(await cartao.innerText()).includes(`Komprão ${dm(28)} R$ 3,89`) && limpa(await cartao.innerText()).includes(`Brasil Atacadista ${dm(22)} R$ 3,99`), limpa(await cartao.innerText()));
const cx = await cartao.boundingBox();
cobra('cabe acima do teclado, sem rolar (508 px livres)', cx.y + cx.height < 508, `termina em ${Math.round(cx.y + cx.height)} px`);
cobra('o que está acabando aparece diferente do que tem', limpa(await pg.locator('[data-produto="Coca Cola zero"] [data-tem]').innerText()) === 'Tem 1 un');
await pg.screenshot({ path: 'lab/tela-procurar.png' });
await ctx.setOffline(true);
await pg.locator('[data-procurar-limpar]').click(); await pg.keyboard.type('muss');
await pg.waitForSelector('[data-produto="Mussarela"]');
cobra('sem sinal a busca continua funcionando', limpa(await pg.locator('[data-produto="Mussarela"]').innerText()).includes('Tem 10,154 kg') && /R\$ 38,20\/kg/.test(limpa(await pg.locator('[data-produto="Mussarela"]').innerText())), limpa(await pg.locator('[data-produto="Mussarela"]').innerText()));
await ctx.setOffline(false);

console.log('\n### o preço da prateleira');
const troca = async (q) => { await pg.locator('[data-procurar-campo]').fill(q); await pg.waitForTimeout(150); };
await troca('coca');
await cartao.locator('[data-vi-preco]').click();
await cartao.locator('[data-preco-visto] input').first().fill('4,29');
cobra('diz que está caro antes de guardar', (await cartao.locator('[data-veredito]').getAttribute('data-veredito')) === 'caro', limpa(await cartao.locator('[data-veredito]').innerText()));
cobra('sem dizer onde, não guarda', await cartao.locator('button:has-text("Guardar preço")').isDisabled());
await cartao.locator('[data-mercado="Brasil Atacadista"]').click();
await pg.screenshot({ path: 'lab/tela-procurar-preco.png' });
await cartao.locator('button:has-text("Guardar preço")').click();
await pg.waitForSelector('[data-guardado]');
await pg.waitForFunction(() => /4,29/.test(document.querySelector('[data-produto="Coca Cola"]')?.innerText || ''), null, { timeout: 1500 }).catch(() => {});
cobra('o preço novo já vale na hora', limpa(await cartao.innerText()).includes('R$ 4,29'), limpa(await cartao.innerText()));
await pg.waitForTimeout(2500);
let c = (await painel()).cotacoes;
cobra('foi pras Cotações, sem apagar as outras', c.length === cotacoes.length + 1 && c[0].produto === 'Coca Cola' && c[0].fornecedor === 'Brasil Atacadista' && c[0].preco === '4,29' && c[0].data === br(0) && c[0].embalagem === 'un', `${c.length} ${JSON.stringify(c[0])}`);
await troca('mussarela');
await pg.locator('[data-vi-preco]').first().click();
cobra('pergunta por quilo o que é por quilo, e lembra o mercado', /Preço de 1 kg/.test(await pg.locator('[data-preco-visto]').innerText()) && await pg.locator('[data-onde]').inputValue() === 'Brasil Atacadista');
await pg.locator('[data-preco-visto] input').first().fill('35'); await pg.locator('button:has-text("Guardar preço")').click(); await pg.waitForSelector('[data-guardado]');
await pg.waitForFunction(() => /35,00/.test(document.querySelector('[data-produto="Mussarela"]')?.innerText || ''), null, { timeout: 1500 }).catch(() => {});
cobra('o quilo guardado entra na comparação como quilo', /Brasil Atacadista \d\d\/\d\d R\$ 35,00\/kg/.test(limpa(await pg.locator('[data-produto="Mussarela"]').innerText())), limpa(await pg.locator('[data-produto="Mussarela"]').innerText()));
await troca('guardanapo');
await pg.waitForSelector('[data-procurar-nada]');
await pg.locator('[data-vi-preco]').click(); await pg.locator('[data-preco-visto] input').first().fill('7,50'); await pg.locator('button:has-text("Guardar preço")').click();
await pg.waitForTimeout(2500);
c = (await painel()).cotacoes;
cobra('produto que não existe ainda também dá pra guardar', c.length === cotacoes.length + 3 && c[0].produto === 'guardanapo' && c[0].preco === '7,50', JSON.stringify(c[0]));

console.log('\n### fechar, Abastecimento e celular pequeno');
await pg.locator('[data-procurar-fechar]').click(); await pg.waitForTimeout(200);
cobra('fechou e voltou pro mesmo lugar da tela', await pg.locator('[data-procurar]').count() === 0 && Math.abs(await pg.evaluate(() => window.scrollY) - rolou) < 5);
for (const w of [390, 375, 360]) {
  await pg.setViewportSize({ width: w, height: 740 }); await pg.waitForTimeout(250);
  const m = await pg.evaluate(() => { const t = document.querySelector('.pos-topbar'); const r = [...t.querySelectorAll('button')].filter((x) => x.offsetWidth).map((x) => x.getBoundingClientRect()).sort((a, c2) => a.left - c2.left); return { n: r.length, dir: Math.round(Math.max(...r.map((x) => x.right))), junto: r.some((x, i) => i && x.left < r[i - 1].right), larg: document.documentElement.scrollWidth }; });
  cobra(`a barra do topo cabe em ${w} px`, m.dir <= w - 8 && !m.junto && m.larg <= w, JSON.stringify(m));
}
await pg.setViewportSize({ width: 390, height: 844 });
await pg.locator('.pos-burger').click(); await pg.waitForTimeout(400); await pg.locator('.pos-navitem', { hasText: 'Abastecimento' }).click(); await pg.waitForTimeout(900);
await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(150);
const campo = pg.locator('[data-abrir-procurar="abastecimento"]');
cobra('no Abastecimento o campo é a primeira coisa da tela', (await campo.boundingBox()).y < 260, `y ${Math.round((await campo.boundingBox()).y)}`);
await pg.locator('[data-aba-item="cotacoes"]').click(); await pg.waitForTimeout(700);
cobra('e continua lá em Cotações', await campo.isVisible());
await pg.evaluate(() => window.scrollTo(0, 0)); await pg.screenshot({ path: 'lab/tela-abastecimento-procurar.png' });
await campo.click(); await pg.waitForSelector('[data-procurar-campo]');
await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
cobra('abre dali e o Esc fecha', await pg.locator('[data-procurar]').count() === 0);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
