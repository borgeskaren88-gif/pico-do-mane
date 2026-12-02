// "E SE FOSSE ALGO ASSIM?" (um app de mercado: categorias em quadradinhos com
//  ícone, cartões com o produto, botão "+ Add", busca com microfone, carrinho).
// — "Ícone tá bom."
//
// A visão em CARTÕES do estoque: a vitrine. Os mesmos dados do painel, em cartões
// de 2 colunas com ícone de desenho (sem foto), o status em destaque, o botão
// "+ lista" num toque e a Lista de Compras (o carrinho) sempre à vista. A
// urgência vem primeiro. Tocar no cartão leva pra lista completa, onde estão a
// entrada, a saída, a contagem e a edição.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

// O "hoje" do bar: de madrugada ainda é o dia de ontem.
const horaBR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HOJE = horaBR < 6 ? maisDias(calBR, -1) : calBR;
const saida = (qtd, dias) => ({ id: `m${Math.random().toString(36).slice(2, 8)}`, tipo: 'saida', qtd, motivo: 'Consumo', data: maisDias(HOJE, -dias), ts: Date.now() - dias * 864e5, saldoDepois: 0 });
const item = (id, nome, unidade, saldo, extra = {}) => ({ id, nome, unidade, saldo: String(saldo), minimo: '0', custo: '5', categoria: 'Cozinha', movimentos: [], ...extra });

const p0 = await painel();
await gravar({ ...p0,
  estoque: [
    item('carne', 'Carne', 'kg', 0),
    item('heineken', 'Heineken long neck', 'un', 0, { categoria: 'Bebidas', movimentos: [saida(24, 10)] }),
    item('limao', 'Limão', 'kg', 0, { minimo: '5' }),
    item('panela', 'Panela velha', 'un', 0, { categoria: 'Outros' }),
    item('gin', 'Gin importado', 'un', 0, { categoria: 'Bebidas', movimentos: [saida(3, 120)] }),
    item('bolinho', 'Bolinho de bacalhau', 'un', 0),
    item('cebola', 'Cebola', 'kg', 3, { movimentos: [saida(9, 9)] }),
    item('cerveja', 'Cerveja artesanal', 'un', 2, { minimo: '10', categoria: 'Bebidas' }),
    item('arroz', 'Arroz', 'kg', 50),
    item('pimenta', 'Pimenta rosa', 'g', 0, { arquivado: true }),
  ],
  cardapio: [
    { id: 'c1', nome: 'A Favorita', categoria: 'Porções', preco: '79,99', ativo: true },
    { id: 'c2', nome: 'Prato velho', categoria: 'Porções', preco: '30', ativo: false },
  ],
  fichas: [
    { cardapioId: 'c1', itens: [{ estoqueId: 'carne', qtd: '300', unidade: 'g' }] },
    { cardapioId: 'c2', itens: [{ estoqueId: 'bolinho', qtd: '1', unidade: 'un' }] },
  ],
  listaCompras: [], compras: [], receitas: [], despesas: [], diario: [],
});

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 420, height: 1800 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
pg.on('dialog', (d) => d.accept());
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
await pg.locator('select[data-quem]').selectOption({ label: 'Dona' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
await clicar('Abastecimento'); await pg.waitForTimeout(2000);
const titulo = async (k) => limpa(await pg.locator(`[data-secao-titulo="${k}"]`).innerText().catch(() => ''));
const secao = async (k) => limpa(await pg.locator(`[data-secao="${k}"]`).innerText().catch(() => ''));
const painelTxt = async () => limpa(await pg.locator('[data-painel-abastecimento]').innerText().catch(() => ''));


console.log('\n### a vitrine: Lista | Cartões');
cobra('começa na visão "Lista" (a de sempre)', (await pg.locator('[data-visao-estoque="lista"]').getAttribute('aria-pressed')) === 'true' && (await pg.locator('[data-cartoes]').count()) === 0);
await pg.locator('[data-visao-estoque="cartoes"]').click();
await pg.waitForTimeout(600);
cobra('abre os cartões', (await pg.locator('[data-cartoes]').count()) === 1);
cobra('e a lista de baixo (filtros) sai da frente', (await pg.locator('[data-filtros-lista]').count()) === 0);
const ids = async () => pg.$$eval('[data-cartao]', (els) => els.map((e) => e.getAttribute('data-cartao')));
cobra('9 cartões (o escondido não entra)', (await ids()).length === 9 && !limpa(await pg.locator('[data-cartoes]').innerText()).includes('Pimenta rosa'), String((await ids()).length));
cobra('a URGÊNCIA vem primeiro: comprar, acabando, ok, parado', JSON.stringify(await ids()) === JSON.stringify(['carne', 'heineken', 'limao', 'cebola', 'cerveja', 'arroz', 'bolinho', 'gin', 'panela']), JSON.stringify(await ids()));

console.log('\n### o ícone de cada um (sem foto)');
const icone = (id) => pg.$eval(`[data-cartao="${id}"] [data-icone]`, (e) => e.getAttribute('data-icone'));
cobra('Carne 🥩, Heineken 🍺, Limão 🍋', await icone('carne') === '🥩' && await icone('heineken') === '🍺' && await icone('limao') === '🍋', `${await icone('carne')} ${await icone('heineken')} ${await icone('limao')}`);
cobra('Cebola 🧅, Arroz 🍚, Gin 🥃', await icone('cebola') === '🧅' && await icone('arroz') === '🍚' && await icone('gin') === '🥃', `${await icone('cebola')} ${await icone('arroz')} ${await icone('gin')}`);
cobra('o que não casa cai no ícone da categoria (Panela, "Outros" → 📦)', await icone('panela') === '📦', await icone('panela'));
cobra('o cartão mostra o motivo e o selo (Carne: COMPRAR)', /COMPRAR/.test(limpa(await pg.locator('[data-cartao="carne"]').innerText())) && /Acabou/.test(limpa(await pg.locator('[data-cartao="carne"]').innerText())));
cobra('o que está ok não tem selo (Arroz)', (await pg.locator('[data-cartao="arroz"] [data-selo-cartao]').count()) === 0);

console.log('\n### categorias em quadradinhos e filtros de status');
const tiles = await pg.$$eval('[data-categoria]', (els) => els.map((e) => e.getAttribute('data-categoria')));
cobra('quadradinhos: Todas, Bebidas, Cozinha, Outros', JSON.stringify(tiles) === JSON.stringify(['todas', 'Bebidas', 'Cozinha', 'Outros']), JSON.stringify(tiles));
await pg.locator('[data-categoria="Bebidas"]').click();
await pg.waitForTimeout(300);
cobra('Bebidas: Heineken, Cerveja e Gin', JSON.stringify((await ids()).sort()) === JSON.stringify(['cerveja', 'gin', 'heineken']), JSON.stringify(await ids()));
await pg.locator('[data-categoria="todas"]').click();
await pg.locator('[data-status="parado"]').click();
await pg.waitForTimeout(300);
cobra('filtro "Parados": só os 3 parados', JSON.stringify(await ids()) === JSON.stringify(['bolinho', 'gin', 'panela']), JSON.stringify(await ids()));
await pg.locator('[data-status="tudo"]').click();

console.log('\n### "+ lista" num toque, e o carrinho conta');
cobra('o carrinho começa em 0', limpa(await pg.locator('[data-carrinho-n]').innerText()) === '0');
await pg.locator('[data-mais-lista="heineken"]').click();
await pg.waitForTimeout(900);
cobra('o botão vira "✓ na lista" (e não dá pra pôr duas vezes)', /✓ na lista/.test(await pg.locator('[data-mais-lista="heineken"]').innerText()) && await pg.locator('[data-mais-lista="heineken"]').isDisabled());
cobra('o carrinho vai pra 1', limpa(await pg.locator('[data-carrinho-n]').innerText()) === '1', limpa(await pg.locator('[data-carrinho-n]').innerText()));
cobra('e a Lista de Compras tem a Heineken', ((await painel()).listaCompras || []).some((i) => i.nome === 'Heineken long neck'));
await pg.locator('[data-carrinho]').click();
await pg.waitForTimeout(900);
cobra('tocar no carrinho abre a Lista de Compras', /Heineken long neck/.test(limpa(await pg.locator('body').innerText())) && (await pg.locator('[data-cartoes]').count()) === 0);
await clicar('Estoque'); await pg.waitForTimeout(1200);
cobra('voltando ao Estoque, continua nos cartões (lembrado)', (await pg.locator('[data-cartoes]').count()) === 1);

console.log('\n### busca');
await pg.locator('[data-cartoes] input').first().fill('cebo');
await pg.waitForTimeout(300);
cobra('"cebo" acha só a Cebola', JSON.stringify(await ids()) === JSON.stringify(['cebola']), JSON.stringify(await ids()));

console.log('\n### tocar no cartão leva pra lista completa, já procurando o item');
await pg.locator('[data-cartao="cebola"] button').first().click();
await pg.waitForTimeout(800);
cobra('volta pra visão Lista', (await pg.locator('[data-visao-estoque="lista"]').getAttribute('aria-pressed')) === 'true' && (await pg.locator('[data-cartoes]').count()) === 0);
cobra('com a busca preenchida ("Cebola") e o item na tela', /Cebola/.test(limpa(await pg.locator('body').innerText())) && (await pg.locator('input[placeholder="Buscar item…"]').inputValue()) === 'Cebola');

console.log('\n### o aparelho lembra a escolha');
await pg.locator('[data-visao-estoque="cartoes"]').click();
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3800);
await clicar('Abastecimento'); await pg.waitForTimeout(2000);
cobra('depois de recarregar, abre direto nos cartões', (await pg.locator('[data-cartoes]').count()) === 1);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
