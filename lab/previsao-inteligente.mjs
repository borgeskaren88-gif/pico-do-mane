// "BORA MELHORAR A PREVISÃO DENTRO DO PICOOS."
//
// O que os dados dela mostraram: o bar dobrou o movimento em 7 meses (~R$ 800
// por dia em maio, ~R$ 1.600 em dezembro), e a previsão antiga — média simples
// dos últimos 8 do mesmo dia da semana — ficava sempre pra trás: errava ~23%
// pra baixo. E só dizia quantas unidades de cada item, pra um "Sáb" sem data:
// sem R$, sem pessoas, sem reserva, sem feriado, sem dizer se dava pra confiar.
//
// O QUE ESTE TESTE GUARDA:
//   - A CONTA: mesmo dia da semana com mais peso pras semanas recentes, vezes
//     meia tendência; dia fechado não entra na média; numa série que cresce, o
//     erro pra baixo é menor que o da média simples; a previsão de um dia só
//     usa o que se sabia ANTES dele (sem "colar" do futuro).
//   - O QUE ENTRA: o caixa lançado, sem Recebimento Atrasado nem aporte, mais o
//     fiado das comandas; sem caixa lançado vale o total das comandas; comanda
//     cancelada não conta; "1 pessoa por mesa" em todas não é contagem.
//   - AS DATAS: feriados nacionais, Florianópolis, Páscoa e o que depende dela,
//     véspera, Dia das Mães/Pais.
//   - A TELA: 7 dias com data, "costuma fechar", reserva do dia (cancelada não
//     conta), o número da tela é o mesmo da conta, o dia escolhido explica de
//     onde veio, os itens, o preparo com "Pôr na Lista de Compras" (com a
//     quantidade, sem repetir o que já está lá) e "Como tem acertado".
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const gravarVarios = (pares) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pares.map(([c, v]) => ({ chave: `${MARCA}${c}`, valor: v }))) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

// O "hoje" do app: antes das 6h ainda é o dia anterior (o bar vira a noite).
const agoraSP = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
if (agoraSP.getHours() < 6) agoraSP.setDate(agoraSP.getDate() - 1);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const somaDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const HOJE = iso(agoraSP);
const ds = (s) => new Date(s + 'T12:00:00').getDay();
const reais = (v) => 'R$ ' + (Math.round((Number(v) || 0) / 10) * 10).toLocaleString('pt-BR');

await import('./sem-extensao.mjs');
const L = await import('../lib/previsaoDemanda.js');

console.log('\n### AS DATAS (sem tela)');
cobra('Páscoa: 2024-03-31, 2026-04-05, 2027-03-28', L.pascoa(2024) === '2024-03-31' && L.pascoa(2026) === '2026-04-05' && L.pascoa(2027) === '2027-03-28', `${L.pascoa(2024)} ${L.pascoa(2026)} ${L.pascoa(2027)}`);
const f = (d) => (L.feriadoDe(d) || {}).nome || '';
cobra('Carnaval 2027 (seg 08/02 e ter 09/02), Sexta-feira Santa 26/03, Corpus Christi 27/05', f('2027-02-08') === 'Carnaval' && f('2027-02-09') === 'Carnaval' && f('2027-03-26') === 'Sexta-feira Santa' && f('2027-05-27') === 'Corpus Christi');
cobra('Natal, Véspera de Natal, Véspera de Ano Novo, aniversário de Floripa (23/03)', f('2026-12-25') === 'Natal' && f('2026-12-24') === 'Véspera de Natal' && f('2026-12-31') === 'Véspera de Ano Novo' && f('2027-03-23') === 'Aniversário de Florianópolis');
cobra('véspera de feriado comum: 19/11 (Consciência Negra no dia 20)', f('2026-11-19') === 'Véspera de Consciência Negra' && L.feriadoDe('2026-11-19').tipo === 'vespera');
cobra('Dia das Mães 2027 = 09/05, Dia dos Pais 2027 = 08/08 (segundo domingo)', f('2027-05-09') === 'Dia das Mães' && f('2027-08-08') === 'Dia dos Pais');
cobra('dia comum não é nada', L.feriadoDe('2026-12-16') === null && L.feriadoDe('2027-07-14') === null);
cobra('a mesma data no ano passado: Páscoa 2027 -> 05/04/2026; Natal -> 25/12 do ano anterior', L.mesmaDataAnoPassado('2027-03-28') === '2026-04-05' && L.mesmaDataAnoPassado('2026-12-25') === '2025-12-25');
cobra('quantidade pra lista arredonda pra cima: 2,31 kg -> 2,4 kg; 2,01 un -> 3 un; 350,2 g -> 351 g', L.quantidadeParaLista(2.31, 'kg') === '2,4 kg' && L.quantidadeParaLista(2.01, 'un') === '3 un' && L.quantidadeParaLista(350.2, 'g') === '351 g' && L.quantidadeParaLista(0, 'kg') === '');

// ---------- o histórico de mentira, parecido com o dela ----------
// Segunda fechada; sábado é o dia forte; o bar cresce ~45% em 16 semanas.
const BASE_DIA = [1600, 0, 500, 450, 800, 1200, 2500]; // dom..sáb
const ruido = (i) => 1 + 0.15 * Math.sin(i * 12.9898);
const receitas = [];
const vendas = [];
const SEMANAS_HIST = 16;
// O último dia aberto ela ainda não lançou o caixa (vale o total das comandas);
// no penúltimo teve um fiado de R$ 100 numa comanda.
const abertosAntes = [...Array(7)].map((_, k) => somaDias(HOJE, -1 - k)).filter((d) => BASE_DIA[ds(d)] > 0);
const SEM_CAIXA = abertosAntes[0], COM_FIADO = abertosAntes[1];
for (let i = SEMANAS_HIST * 7; i >= 1; i--) {
  const d = somaDias(HOJE, -i);
  const base = BASE_DIA[ds(d)];
  if (!base) continue;
  const nivel = 0.7 + 0.3 * ((SEMANAS_HIST * 7 - i) / (SEMANAS_HIST * 7)); // 0,7 -> 1,0
  const valor = Math.round(base * nivel * ruido(i) * 100) / 100;
  if (d !== SEM_CAIXA) receitas.push({ id: `r${i}`, data: d, categoria: 'Caixa', descricao: 'Caixa', valor: valor.toFixed(2).replace('.', ',') });
  // Comandas só nas últimas 8 semanas (como no bar: começaram depois).
  if (i <= 56) {
    const partes = [0.5, 0.3, 0.2];
    partes.forEach((p, j) => {
      const tot = Math.round(valor * p * 100) / 100;
      vendas.push({ id: `v${i}_${j}`, data: d, mesa: String(j + 1), pessoas: Math.max(1, Math.round(tot / 60)), total: tot,
        fiado: d === COM_FIADO && j === 0 ? 100 : 0, pagamento: d === COM_FIADO && j === 0 ? 'Fiado' : 'Pix',
        itens: [
          { cardapioId: 'hk', nome: 'Heineken', qtd: Math.round(tot / 40) },
          { cardapioId: 'pc', nome: 'Porção de fritas', qtd: Math.round(tot / 150) },
          { cardapioId: 'cp', nome: 'Caipirinha', qtd: Math.round(tot / 300) },
        ] });
    });
  }
}
// Uma segunda, 6 semanas atrás, ela abriu (feriado, evento): tem um número
// antigo, mas segunda continua sendo dia de fechar.
const SEG_VELHA = somaDias([...Array(7)].map((_, k) => somaDias(HOJE, k)).find((d) => ds(d) === 1), -42);
receitas.push({ id: 'segv', data: SEG_VELHA, categoria: 'Caixa', descricao: 'Caixa', valor: '300,00' });
// O que NÃO é movimento: fiado recebido depois, aporte e comanda cancelada.
const sabPassado = [...Array(7)].map((_, k) => somaDias(HOJE, -1 - k)).find((d) => ds(d) === 6);
receitas.push({ id: 'atr', data: sabPassado, categoria: 'Recebimento Atrasado', descricao: 'Fiado do Zé', valor: '5000' });
receitas.push({ id: 'apo', data: sabPassado, categoria: 'Empréstimo/Aporte', descricao: 'Aporte', valor: '10000' });
vendas.push({ id: 'vcanc', data: sabPassado, mesa: '9', pessoas: 50, total: 9000, cancelada: true, itens: [{ cardapioId: 'hk', nome: 'Heineken', qtd: 500 }] });

const cardapio = [
  { id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true },
  { id: 'pc', nome: 'Porção de fritas', categoria: 'Porções', preco: '38', ativo: true },
  { id: 'cp', nome: 'Caipirinha', categoria: 'Drinks', preco: '25', ativo: true },
];
const fichas = [
  { cardapioId: 'hk', itens: [{ estoqueId: 'hei', qtd: '1', unidade: 'un' }] },
  { cardapioId: 'pc', itens: [{ estoqueId: 'bat', qtd: '400', unidade: 'g' }] },
  { cardapioId: 'cp', itens: [{ estoqueId: 'lim', qtd: '100', unidade: 'g' }] },
];
const estoque = [
  { id: 'hei', nome: 'Heineken long neck', unidade: 'un', saldo: '12', minimo: '0', custo: '7', categoria: 'Bebidas', movimentos: [] },
  { id: 'bat', nome: 'Batata', unidade: 'kg', saldo: '1', minimo: '0', custo: '6', categoria: 'Cozinha', movimentos: [] },
  { id: 'lim', nome: 'Limão', unidade: 'kg', saldo: '40', minimo: '0', custo: '5', categoria: 'Cozinha', movimentos: [] },
];
// Próximo sábado (ou hoje, se hoje é sábado) — a reserva grande cai nele.
const SAB = [...Array(7)].map((_, k) => somaDias(HOJE, k)).find((d) => ds(d) === 6);
const reservas = [
  { id: 'rv1', nome: 'Aniversário da Bia', pessoas: 18, data: SAB, hora: '20:00', ocasiao: 'Aniversário' },
  { id: 'rv2', nome: 'Carlos', pessoas: 6, data: SAB, hora: '21:30' },
  { id: 'rv3', nome: 'Cancelou', pessoas: 40, data: SAB, hora: '19:00', status: 'cancelada' },
];

console.log('\n### O QUE ENTRA NA CONTA (sem tela)');
const serie = L.montarSerie({ receitas, vendas, cardapio });
const caixaDe = (d) => receitas.filter((r) => r.data === d && r.categoria === 'Caixa').reduce((s, r) => s + Number(String(r.valor).replace(',', '.')), 0);
const comandasDe = (d) => vendas.filter((v) => v.data === d && !v.cancelada).reduce((s, v) => s + v.total, 0);
const esperadoSab = sabPassado === SEM_CAIXA ? comandasDe(sabPassado) : caixaDe(sabPassado) + (sabPassado === COM_FIADO ? 100 : 0);
cobra('o sábado passado vale só o movimento: sem os 5.000 de fiado recebido, sem o aporte, sem a comanda cancelada', Math.abs(serie.valor.get(sabPassado) - esperadoSab) < 0.01, `${serie.valor.get(sabPassado)} vs ${esperadoSab}`);
cobra('dia com caixa lançado: o caixa + os R$ 100 de fiado da comanda', caixaDe(COM_FIADO) > 0 && Math.abs(serie.valor.get(COM_FIADO) - (caixaDe(COM_FIADO) + 100)) < 0.01, `${serie.valor.get(COM_FIADO)} vs ${caixaDe(COM_FIADO) + 100}`);
const comandasSemCaixa = comandasDe(SEM_CAIXA);
cobra('dia que ela ainda não lançou o caixa: vale o total das comandas', caixaDe(SEM_CAIXA) === 0 && comandasSemCaixa > 0 && Math.abs(serie.valor.get(SEM_CAIXA) - comandasSemCaixa) < 0.01, `${serie.valor.get(SEM_CAIXA)} vs ${comandasSemCaixa}`);
const s1 = L.montarSerie({ vendas: [{ data: '2026-11-01', total: 300, mesa: '1', pessoas: 1 }, { data: '2026-11-01', total: 200, mesa: '2', pessoas: 1 }, { data: '2026-11-02', total: 200, mesa: '2', pessoas: 5 }] });
cobra('"1 pessoa por mesa" em todas não é contagem; 5 numa mesa é', !s1.pessoas.has('2026-11-01') && s1.pessoas.get('2026-11-02') === 5 && s1.mesas.get('2026-11-01') === 2);
cobra('sem nada lançado não há histórico (a tela mostra o aviso)', L.montarSerie({}).primeiro === '');

console.log('\n### A CONTA (sem tela)');
// Pesos: o sábado mais recente pesa mais que o de 5 semanas atrás.
const m = new Map([['2026-11-28', 3000], ['2026-11-21', 1000], ['2026-11-14', 1000], ['2026-11-07', 1000]]);
const p = L.preverNumero(m, '2026-12-01', '2026-12-05');
cobra('mais peso pro recente: 3000,1000,1000,1000 dá mais que a média simples (1500)', p.esperado > 1500 && p.esperado < 3000, String(Math.round(p.esperado)));
cobra('cada amostra traz o peso, e os pesos somam 100%', Math.abs(p.base.reduce((s, b) => s + b.peso, 0) - 1) < 1e-9 && p.base[0].peso > p.base[3].peso);
const mz = new Map([['2026-11-28', 2000], ['2026-11-21', 0], ['2026-11-14', 2000]]);
cobra('sábado fechado (0) não puxa a média pra baixo', Math.round(L.preverNumero(mz, '2026-12-01', '2026-12-05').esperado) === 2000);
cobra('só usa o que veio ANTES da origem (o dia de hoje, ainda sem caixa, não entra)', L.preverNumero(new Map([['2026-12-05', 9999], ['2026-11-28', 1000]]), '2026-12-05', '2026-12-12').esperado === 1000);
const t = L.tendencia(serie.valor, HOJE, serie.primeiro);
cobra('tendência: o bar cresceu -> fator > 1, e no máximo raiz de 2', t.fator > 1 && t.fator <= Math.SQRT2 + 1e-9 && t.mudanca > 0, JSON.stringify(t));
cobra('sem 8 semanas de histórico não inventa tendência', L.tendencia(serie.valor, HOJE, somaDias(HOJE, -30)).fator === 1);
const seg = [...Array(7)].map((_, k) => somaDias(HOJE, k)).find((d) => ds(d) === 1);
cobra('segunda: costuma fechar; sábado: abre', L.costumaAbrir(serie.valor, HOJE, seg, serie.primeiro).abre === false && L.costumaAbrir(serie.valor, HOJE, SAB, serie.primeiro).abre === true);

// Numa série que cresce, o jeito novo erra menos pra baixo que a média simples.
const mediaSimples = (mapa, d) => { const xs = []; for (let k = 1; xs.length < 8 && k < 30; k++) { const v = mapa.get(somaDias(d, -7 * k)) || 0; if (v > 0) xs.push(v); } return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; };
let real = 0, velho = 0, novo = 0;
for (let i = 28; i >= 1; i--) {
  const d = somaDias(HOJE, -i);
  const r = serie.valor.get(d) || 0;
  if (!(r > 0)) continue;
  real += r; velho += mediaSimples(serie.valor, d);
  novo += L.preverNumero(serie.valor, d, d, { tend: L.tendencia(serie.valor, d, serie.primeiro) }).esperado;
}
const viesVelho = (velho - real) / real, viesNovo = (novo - real) / real;
cobra('num bar que cresce, a previsão nova fica mais perto que a média simples (que fica pra trás)', viesVelho < 0 && Math.abs(viesNovo) < Math.abs(viesVelho), `antiga ${(viesVelho * 100).toFixed(1)}%  nova ${(viesNovo * 100).toFixed(1)}%`);

const ac = L.acertos(serie.valor, HOJE, { primeiro: serie.primeiro });
cobra('como tem acertado: só dias abertos, e cada um com previsto e real', ac.length >= 20 && ac.every((x) => x.real > 0 && x.previsto > 0 && ds(x.data) !== 1), String(ac.length));
const alvoAc = ac[ac.length - 5];
const mexido = new Map(serie.valor); mexido.set(alvoAc.data, alvoAc.real * 10); mexido.set(somaDias(alvoAc.data, 1), 99999);
const ac2 = L.acertos(mexido, HOJE, { primeiro: serie.primeiro }).find((x) => x.data === alvoAc.data);
cobra('a previsão de um dia não "cola" do próprio dia nem do futuro', Math.abs(ac2.previsto - alvoAc.previsto) < 1e-6);
const res = L.resumoAcertos(ac.filter((x) => x.data >= somaDias(HOJE, -28)));
cobra('o resumo traz o erro do dia, o da semana e se fica abaixo ou acima', res && res.erroDia > 0 && res.erroSemana != null && typeof res.vies === 'number', JSON.stringify(res));
cobra('faixa: com menos de 8 dias de erro não inventa (usa o desvio)', L.faixaPelosErros(ac.slice(0, 7)) === null && L.faixaPelosErros(ac) !== null);

const prev = L.preverDias({ serie, reservas, hoje: HOJE });
cobra('7 dias, começando por "Hoje" e "Amanhã"', prev.dias.length === 7 && prev.dias[0].rotulo === 'Hoje' && prev.dias[1].rotulo === 'Amanhã' && prev.dias[0].data === HOJE);
const dSeg = prev.dias.find((d) => d.data === seg), dSab = prev.dias.find((d) => d.data === SAB);
cobra('a segunda "costuma fechar" e não entra no total da semana (mesmo tendo um número antigo)', dSeg.abre === false && dSeg.esperado > 0 && Math.abs(prev.total - prev.dias.filter((d) => d.abre !== false).reduce((s, d) => s + d.esperado, 0)) < 1e-6, `segunda ${Math.round(dSeg.esperado)}`);
cobra('o sábado é o dia mais forte, com faixa em volta do número', prev.dias.every((d) => d.esperado <= dSab.esperado) && dSab.baixo <= dSab.esperado && dSab.alto >= dSab.esperado && dSab.baixo > 0);
cobra('reservas do sábado: 2 (a cancelada não conta), 24 pessoas', dSab.reservas.n === 2 && dSab.reservas.pessoas === 24, JSON.stringify(dSab.reservas.n));
cobra('pessoas e mesas previstas pelo histórico das comandas', dSab.pessoas > 10 && dSab.mesas >= 2.5 && dSab.mesas <= 3.5, `${dSab.pessoas.toFixed(1)} pessoas, ${dSab.mesas.toFixed(1)} mesas`);

const itensSab = L.preverItens({ serie, hoje: HOJE, datas: [SAB] });
cobra('itens do sábado: Heineken na frente, depois Porção, depois Caipirinha', itensSab.map((x) => x.cid).join() === 'hk,pc,cp', itensSab.map((x) => `${x.nome} ${x.esperado.toFixed(1)}`).join(' | '));
cobra('a comanda cancelada (500 Heineken) não entra', itensSab[0].esperado < 100, itensSab[0].esperado.toFixed(1));
const itensSemana = L.preverItens({ serie, hoje: HOJE, datas: prev.dias.filter((d) => d.abre !== false).map((d) => d.data) });
cobra('na semana sai mais que num dia só', itensSemana[0].esperado > itensSab[0].esperado * 2);
const prep = L.preparoDosItens(itensSab, { fichas, estoque });
const pHei = prep.find((x) => x.id === 'hei'), pBat = prep.find((x) => x.id === 'bat'), pLim = prep.find((x) => x.id === 'lim');
cobra('preparo: Heineken = 1 por venda; falta o que passa do saldo (12)', Math.abs(pHei.precisa - itensSab[0].esperado) < 1e-6 && Math.abs(pHei.falta - (pHei.precisa - 12)) < 1e-6);
cobra('preparo: 400 g de batata por porção vira kg; limão sobra', Math.abs(pBat.precisa - 0.4 * itensSab[1].esperado) < 1e-6 && pBat.falta > 0 && pLim.falta === 0);
cobra('o que falta vem primeiro', prep.findIndex((x) => x.falta > 0) === 0 && prep[prep.length - 1].id === 'lim');

// ---------- a tela ----------
await fetch(`${BANCO}?chave=like.${MARCA}venda:*`, { method: 'DELETE' });
await fetch(`${BANCO}?chave=like.${MARCA}reserva:*`, { method: 'DELETE' });
const p0 = (await linha('painel')) || {};
await gravarVarios([['painel', {
  ...p0, receitas, cardapio, fichas, estoque, despesas: [], compras: [], diario: [], cotacoes: [],
  listaCompras: [{ id: 'l1', nome: 'Batata', quantidade: '5 kg', categoria: 'Cozinha', comprado: false, criadoEm: Date.now() - 3600e3 }],
}]]);
for (let i = 0; i < vendas.length; i += 60) await gravarVarios(vendas.slice(i, i + 60).map((v) => [`venda:${v.id}`, v]));
await gravarVarios(reservas.map((r) => [`reserva:${r.id}`, r]));

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 2400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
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
await clicar('Previsão');
await pg.waitForTimeout(3500);
const txt = async (sel) => limpa(await pg.locator(sel).first().innerText().catch(() => ''));

console.log('\n### A TELA: os 7 dias');
const diasTela = await pg.$$eval('[data-pv-dia]', (els) => els.map((e) => e.getAttribute('data-pv-dia')));
cobra('7 dias com data, de hoje em diante', JSON.stringify(diasTela) === JSON.stringify(prev.dias.map((d) => d.data)), JSON.stringify(diasTela));
cobra('o primeiro diz "Hoje"', /^Hoje/.test(await txt(`[data-pv-dia="${HOJE}"]`)));
cobra('a segunda diz "costuma fechar"', (await pg.locator(`[data-pv-dia="${seg}"] [data-pv-fecha]`).count()) === 1);
cobra('o sábado mostra as 2 reservas (a cancelada não)', /2 reservas/.test(await txt(`[data-pv-dia="${SAB}"] [data-pv-reservas]`)));
cobra('o total da tela é o mesmo da conta', (await txt('[data-pv-total]')) === limpa('~' + reais(prev.total)), `${await txt('[data-pv-total]')} vs ~${reais(prev.total)}`);
cobra('o jeito antigo (pílulas "Fim de semana", "Sáb" sem data) saiu', !(await pg.locator('button:has-text("Fim de semana")').count()));
const larg = await pg.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular a página não vaza pro lado (só a faixa dos dias rola)', larg[0] <= larg[1], JSON.stringify(larg));

console.log('\n### A TELA: o dia escolhido');
await pg.locator(`[data-pv-dia="${SAB}"]`).click();
await pg.waitForTimeout(500);
cobra('tocar no sábado abre o sábado', (await pg.locator(`[data-pv-detalhe="${SAB}"]`).count()) === 1);
cobra('o número do sábado é o da conta', (await txt('[data-pv-esperado]')) === limpa('~' + reais(dSab.esperado)), `${await txt('[data-pv-esperado]')} vs ~${reais(dSab.esperado)}`);
cobra('com a faixa "normalmente entre"', (await txt('[data-pv-entre]')) === limpa(`normalmente entre ${reais(dSab.baixo)} e ${reais(dSab.alto)}`), await txt('[data-pv-entre]'));
cobra('pessoas e mesas', /~\d+ pessoas/.test(await txt('[data-pv-pessoas]')) && /~\d+ mesas/.test(await txt('[data-pv-mesas]')));
cobra('de onde vem: os últimos sábados com o valor de cada um', /os últimos sábados/.test(await txt('[data-pv-base]')) && (await pg.locator('[data-pv-base] span').count()) >= 4, await txt('[data-pv-base]'));
cobra('os 5 mil de fiado recebido não aparecem no sábado passado', !(await txt('[data-pv-base]')).includes('R$ 5.') && !(await txt('[data-pv-base]')).includes('mil'));
cobra('reservas do dia listadas, com a ocasião', /Aniversário da Bia/.test(await txt('[data-pv-reservas-dia]')) && /Carlos/.test(await txt('[data-pv-reservas-dia]')) && !/Cancelou/.test(await txt('[data-pv-reservas-dia]')));
const avisoCheia = (await pg.locator('[data-pv-reserva-cheia]').count()) === 1;
cobra('24 pessoas reservadas num sábado de ~' + Math.round(dSab.pessoas) + ' -> avisa que pode encher', avisoCheia === (24 >= dSab.pessoas * 0.5));
cobra('os itens do sábado, Heineken primeiro', /^Heineken/.test(await txt('[data-pv-item]')) && (await pg.locator('[data-pv-item]').count()) === 3);

console.log('\n### A TELA: preparo e compras');
cobra(`no sábado faltam 2 (Heineken e Batata)`, (await pg.locator('[data-pv-preparo] [data-pv-faltam]').getAttribute('data-pv-faltam')) === '2');
cobra('a Batata, que já está na lista, diz "já na lista"', /já na lista/.test(await txt('[data-pv-ingrediente="falta"]:has-text("Batata")')));
cobra('o botão conta só o que ainda não está na lista', /Pôr o que falta na Lista de Compras/.test(await txt('[data-pv-por-lista]')), await txt('[data-pv-por-lista]'));
await pg.locator('[data-pv-por-lista]').click();
await pg.waitForTimeout(2500);
const lista = ((await linha('painel')) || {}).listaCompras || [];
const hei = lista.find((i) => i.nome === 'Heineken long neck');
cobra('a Heineken foi pra lista, com a quantidade que falta', hei && hei.quantidade === L.quantidadeParaLista(pHei.falta, 'un') && !hei.comprado, JSON.stringify(hei));
cobra('a Batata não repetiu e a quantidade dela ficou a que ela escreveu', lista.filter((i) => i.nome === 'Batata').length === 1 && lista.find((i) => i.nome === 'Batata').quantidade === '5 kg');
cobra('o recado diz quantos foram', /1 item foi pra Lista de Compras/.test(await txt('[data-pv-recado]')));
cobra('e o botão vira "já está na lista"', (await pg.locator('[data-pv-tudo-na-lista]').count()) === 1 && !(await pg.locator('[data-pv-por-lista]').count()));
const precisaDia = await txt('[data-pv-ingrediente]:has-text("Heineken long neck")');
await pg.locator('[data-pv-periodo="semana"]').click();
await pg.waitForTimeout(400);
const precisaSemana = await txt('[data-pv-ingrediente]:has-text("Heineken long neck")');
const n = (s) => Number((/precisa ~([\d,]+)/.exec(s) || [])[1]?.replace(',', '.') || 0);
cobra('"Os 7 dias" soma a semana inteira (precisa mais)', n(precisaSemana) > n(precisaDia) * 2, `${n(precisaDia)} -> ${n(precisaSemana)}`);

console.log('\n### A TELA: como tem acertado');
cobra('o quadro aparece com o erro da semana e do dia', /soma da semana/.test(await txt('[data-pv-acerto-resumo]')) && /dia sozinho/.test(await txt('[data-pv-acerto-resumo]')) && /\d+%/.test(await txt('[data-pv-acerto-resumo]')));
const linhas = await pg.locator('[data-pv-acerto-dia]').count();
cobra('os últimos dias, previsto -> real (até 10)', linhas > 0 && linhas <= 10, String(linhas));
cobra('nenhuma segunda (fechado) no "como acertou"', !(await pg.$$eval('[data-pv-acerto-dia]', (els) => els.some((e) => /^Seg /.test(e.innerText.trim())))));

console.log('\n### "Ver a lista" leva pra Lista de Compras');
await pg.locator('[data-pv-ver-lista]').click();
await pg.waitForTimeout(2500);
cobra('abriu a Lista de Compras, com a Heineken lá', (await pg.locator('[data-lista-entrada]').count()) === 1 && /Heineken long neck/.test(limpa(await pg.locator('body').innerText())));

console.log('\n### no computador os 7 dias cabem numa linha só');
await pg.setViewportSize({ width: 1280, height: 1600 });
await clicar('Previsão');
await pg.waitForTimeout(2500);
const tops = await pg.$$eval('[data-pv-dia]', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
cobra('mesma altura, sem rolar', tops.length === 7 && new Set(tops).size === 1, JSON.stringify(tops));

await b.close();
console.log(ruim ? `\n${ruim} PROBLEMA(S)` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
