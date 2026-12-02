// "A LISTA DE ESTOQUE ZERADO ME CONFUNDE MUITO. QUERO QUE SEJA INTELIGENTE E
//  ESTRATÉGICO, A PONTO DE QUEM NÃO ENTENDE, ENTENDER."
//
// Dos 130 itens dela, 34 estavam zerados — só 7 com mínimo, 21 sem saída há
// mais de 60 dias, 15 sem movimento nenhum. A lista juntava "acabou o que vendo"
// com "cadastrei e nunca usei". O painel "O que fazer hoje" separa:
//
//   COMPRAR AGORA  — zerou E faz falta (entra em prato ativo, tem mínimo, saiu há pouco)
//   VAI ACABAR     — ainda tem, mas está no mínimo ou dura ≤ 3 dias
//   ZERADO, PARADO — zerou e nada depende dele: não precisa comprar, só esconder
//
// Cenário de mentira, com a resposta conhecida:
//   Carne      0 kg  entra na ficha de "A Favorita" (prato ativo)        → comprar (1 prato)
//   Heineken   0 un  saiu 24 há 10 dias                                   → comprar (sai ~17/semana)
//   Limão      0 kg  mínimo 5                                             → comprar
//   Panela     0 un  nunca teve movimento                                 → parado
//   Gin        0 un  última saída há 120 dias                             → parado
//   Bolinho    0 un  só entra em prato DESATIVADO                         → parado
//   Cebola     3 kg  saiu 9 kg há 9 dias (1 kg/dia) → dura 3 dias         → acabando
//   Cerveja    2 un  mínimo 10                                            → acabando
//   Arroz     50 kg  sem uso                                              → ok
//   Pimenta    0     já escondida                                         → escondido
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

console.log('\n### o painel "O que fazer hoje" separa o que é urgente do que está parado');
cobra('existe o painel', (await pg.locator('[data-painel-abastecimento]').count()) === 1);
const resumo = await painelTxt();
cobra('o resumo diz "3 pra comprar agora · 2 acabando · 3 zerados parados"', /3\s*pra comprar agora/.test(resumo) && /2\s*acabando/.test(resumo) && /3\s*zerados parados/.test(resumo), resumo.slice(0, 140));
cobra('"Comprar agora (3)"', /Comprar agora \(3\)/.test(await titulo('comprar')), await titulo('comprar'));
cobra('"Vai acabar logo (2)"', /Vai acabar logo \(2\)/.test(await titulo('acabando')), await titulo('acabando'));
cobra('"Zerado, mas parado (3)"', /Zerado, mas parado \(3\)/.test(await titulo('parado')), await titulo('parado'));
const comprar = await secao('comprar');
cobra('a Carne vem PRIMEIRO e diz que entra em "A Favorita"', comprar.indexOf('Carne') < comprar.indexOf('Heineken') && /A Favorita/.test(comprar), comprar.slice(0, 200));
cobra('a Heineken diz quanto sai por semana', /Saía uns 16,8 un por semana/.test(comprar), (comprar.match(/Saía[^.]*\./) || [''])[0]);
cobra('o Limão diz que tem mínimo de 5 kg', /Tem mínimo de 5 kg/.test(comprar));
const acabando = await secao('acabando');
cobra('a Cebola diz que dura 3 dias', /Cebola[\s\S]*Dura só uns 3 dia/.test(acabando), acabando.slice(0, 200));
cobra('a Cerveja diz que está no mínimo (2 de 10 un)', /Está no mínimo \(2 de 10 un\)/.test(acabando));
cobra('o Arroz (tem e não acaba) fica de fora de tudo', !/Arroz/.test(await painelTxt()));
cobra('a Pimenta (já escondida) não aparece nas listas de ação', !/Pimenta/.test(comprar + acabando));

console.log('\n### o "parado" começa fechado e explica por quê');
cobra('a seção dos parados começa FECHADA (não polui)', !/Panela velha/.test(await painelTxt()));
await pg.locator('[data-secao-titulo="parado"]').click();
await pg.waitForTimeout(300);
const parado = await secao('parado');
cobra('explica "não precisa comprar"', /não precisa comprar/i.test(parado));
cobra('a Panela: "Nunca teve movimento"', /Panela velha[\s\S]*Nunca teve movimento/.test(parado));
cobra('o Gin: "Não sai desde" a data', /Gin importado[\s\S]*Não sai desde \d\d\/\d\d/.test(parado), (parado.match(/Não sai desde[^.]*\./) || [''])[0]);
cobra('o Bolinho (só em prato DESATIVADO) conta como parado', /Bolinho de bacalhau/.test(parado));

console.log('\n### pôr na lista de compras, com um toque');
await pg.locator('[data-item-painel="heineken"] [data-por-lista]').click();
await pg.waitForTimeout(800);
let topo = limpa(await pg.locator('body').innerText());
cobra('um item: "1 item(ns) adicionado(s) à Lista de Compras"', /1 item\(ns\) adicionado\(s\) à Lista de Compras/.test(topo));
await pg.locator('[data-por-todos] button').click();
await pg.waitForTimeout(800);
topo = limpa(await pg.locator('body').innerText());
cobra('"Pôr os 3": só os 2 que faltavam entram (a Heineken já estava)', /2 item\(ns\) adicionado\(s\) à Lista de Compras/.test(topo));
const lista = ((await painel()).listaCompras || []).map((i) => i.nome).sort();
cobra('a Lista de Compras tem os 3', JSON.stringify(lista) === JSON.stringify(['Carne', 'Heineken long neck', 'Limão']), JSON.stringify(lista));

console.log('\n### esconder o que está parado');
await pg.locator('[data-esconder-todos] button').click();
await pg.waitForTimeout(1800);
const est = (await painel()).estoque;
const arq = (id) => !!est.find((i) => i.id === id).arquivado;
cobra('Panela, Gin e Bolinho ficaram escondidos', arq('panela') && arq('gin') && arq('bolinho'));
cobra('mas nada que faz falta foi escondido', !arq('carne') && !arq('heineken') && !arq('limao') && !arq('cebola') && !arq('arroz'));
cobra('o item continua no estoque (só tem a marca; nada foi apagado)', est.length === 10);
cobra('a seção dos parados some do painel', (await pg.locator('[data-secao="parado"]').count()) === 0);
cobra('"Ver escondidos (4)" (a Pimenta já estava)', /Ver escondidos \(4\)/.test(await painelTxt()), (await painelTxt()).slice(-80));

console.log('\n### a lista de baixo acompanha: filtros e selos');
const listaTxt = async () => limpa(await pg.locator('body').innerText());
let t = await listaTxt();
cobra('"Meu estoque (6)": só o que está ativo', /Meu estoque \(6\)/i.test(t), (t.match(/Meu estoque \(\d+\)/i) || [''])[0]);
const abrirCategorias = () => pg.evaluate(() => { [...document.querySelectorAll('button')].filter((e) => (e.innerText || '').trim().startsWith('▸') && /\d+ ·/.test(e.innerText || '')).forEach((e) => e.click()); });
// "Tudo" NÃO mostra o que ela escondeu — nem o nome na lista, só o número no título.
await abrirCategorias();
await pg.waitForTimeout(500);
{
  const lt = limpa(await pg.locator('body').innerText());
  cobra('na lista "Tudo", os 4 escondidos NÃO aparecem (o número do título não basta)', !['Panela velha', 'Gin importado', 'Bolinho de bacalhau', 'Pimenta rosa'].some((n) => lt.includes(n)), ['Panela velha', 'Gin importado', 'Bolinho de bacalhau', 'Pimenta rosa'].filter((n) => lt.includes(n)).join(', '));
  cobra('e os ativos aparecem (Cebola, Arroz)', lt.includes('Cebola') && lt.includes('Arroz'));
}
await pg.locator('[data-filtro="comprar"]').click();
await pg.waitForTimeout(500);
await abrirCategorias();
await pg.waitForTimeout(500);
const selos = await pg.$$eval('[data-selo="comprar"]', (els) => els.length);
cobra('filtro "Comprar": 3 itens com o selo COMPRAR', selos === 3, String(selos));
await pg.locator('[data-filtro="escondidos"]').click();
await pg.waitForTimeout(500);
await abrirCategorias();
await pg.waitForTimeout(500);
const esc = limpa(await pg.locator('body').innerText());
cobra('filtro "Escondidos" lista os 4', ['Panela velha', 'Gin importado', 'Bolinho de bacalhau', 'Pimenta rosa'].every((n) => esc.includes(n)));

console.log('\n### mostrar de novo');
await pg.locator('[data-filtro="tudo"]').click();
await pg.locator('[data-ver-escondidos]').click();
await pg.waitForTimeout(300);
await pg.locator('[data-escondido="panela"] [data-mostrar]').click();
await pg.waitForTimeout(1500);
cobra('a Panela voltou (sem a marca)', !(await painel()).estoque.find((i) => i.id === 'panela').arquivado);
if (!/Panela velha/.test(await secao('parado'))) { await pg.locator('[data-secao-titulo="parado"]').click(); await pg.waitForTimeout(300); }
cobra('e volta a aparecer entre os parados', /Panela velha/.test(await secao('parado')));

console.log('\n### "não uso mais" tira um item da lista de comprar, num toque');
await pg.locator('[data-item-painel="limao"] [data-esconder]').click();
await pg.waitForTimeout(1500);
cobra('o Limão foi escondido', !!(await painel()).estoque.find((i) => i.id === 'limao').arquivado);
cobra('"Comprar agora" cai pra 2', /Comprar agora \(2\)/.test(await titulo('comprar')), await titulo('comprar'));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
