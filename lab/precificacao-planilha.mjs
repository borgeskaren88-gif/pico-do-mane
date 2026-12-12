// "EU QUERO QUE NOSSO SISTEMA FUNCIONE IGUAL ESSA PLANILHA" (Precificação Pico do
// Mané, com o Matheus do Sebrae).
//
// A planilha é a RÉGUA: este teste lê os números que ela calculou (lab/fixtures/
// planilha-precificacao.json — as entradas, e os resultados que o Excel guardou) e
// confere que a conta do PicoOS dá o MESMO resultado, item por item, coluna por
// coluna: CMV, impostos, cartão, rateio, custo total, lucro, margem, situação,
// preço ideal, preço pelo CMV alvo, preço sugerido, ajuste, receita e lucro total —
// e depois o painel (por categoria e geral).
//
// Sem navegador nem banco: é só a conta.
import { readFileSync } from 'node:fs';
await import('./sem-extensao.mjs');
const L = await import('../lib/precificacao.js');

let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const centavos = (a, b) => a != null && b != null && b !== '' && Math.abs(a - b) <= 0.006; // o painel mostra centavos
const perto = (a, b, tol = 1e-9) => (a == null && (b == null || b === '')) || (a != null && b != null && b !== '' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

const F = JSON.parse(readFileSync(new URL('./fixtures/planilha-precificacao.json', import.meta.url), 'utf8'));
const params = L.paramsValidos(F.params);

console.log('\n### OS PARÂMETROS DA PLANILHA ENTRAM COMO ELA TEM');
cobra('faturamento 20.000, fixas 3.659, pró-labore 4.000, cartão 3,15%, impostos 7%', params.faturamento === 20000 && params.fixas === 3659 && params.proLabore === 4000 && params.cartao === 0.0315 && params.impostos === 0.07);
cobra('o rateio dos fixos + pró-labore é 38,295% do preço (a célula B10 da planilha)', perto(L.taxaDeFixos(params), 0.38295));
cobra('as 11 categorias, com CMV alvo, margem ideal e mínima', params.categorias.length === 11 && params.categorias[0].nome === 'Porções' && params.categorias[0].cmv === 0.32 && params.categorias[0].ideal === 0.18 && params.categorias[0].minima === 0.1);
cobra('os padrões do PicoOS são os mesmos da planilha', JSON.stringify(L.paramsValidos({}).categorias.map((c) => [c.nome, c.cmv, c.ideal, c.minima])) === JSON.stringify(params.categorias.map((c) => [c.nome, c.cmv, c.ideal, c.minima])));

console.log('\n### ITEM POR ITEM, COLUNA POR COLUNA');
const COLUNAS = [['cmvPct', 'cmvPct'], ['impostos', 'impostos'], ['cartao', 'cartao'], ['rateio', 'rateio'], ['custoTotal', 'custoTotal'], ['lucroUn', 'lucroUn'], ['margem', 'margem'], ['precoIdeal', 'precoIdeal'], ['precoCmv', 'precoCmv'], ['precoSugerido', 'precoSugerido'], ['ajuste', 'ajuste'], ['receita', 'receita'], ['lucroTotal', 'lucroTotal']];
let itens = 0; let comCusto = 0; const erros = [];
const linhas = [];
for (const it of F.itens) {
  const custo = it.custo === '' ? null : it.custo;
  const r = L.precificar({ custo, preco: it.preco, qtd: it.qtd }, L.metaDaCategoria(params, it.categoria), params);
  linhas.push({ nome: it.nome, categoria: it.categoria, custo, preco: it.preco, qtd: it.qtd, ...r });
  itens += 1; if (custo != null) comCusto += 1;
  if (r.situacao !== it.situacao) erros.push(`${it.nome}: situação ${r.situacao} ≠ ${it.situacao}`);
  for (const [meu, dela] of COLUNAS) {
    const esperado = it[dela];
    // a planilha só calcula o que depende do custo; a receita ela calcula sempre
    if (!perto(r[meu], esperado)) erros.push(`${it.nome}: ${meu} ${r[meu]} ≠ ${esperado}`);
  }
}
cobra(`os ${itens} itens da planilha (${comCusto} com custo) dão o mesmo resultado em todas as colunas`, erros.length === 0, erros.slice(0, 4).join(' | '));
cobra('a situação bate nos 4 tipos: Ideal, Atenção, Abaixo e Sem custo', ['Ideal', 'Atenção', 'Abaixo', 'Sem custo'].every((s) => F.itens.some((i) => i.situacao === s)) && erros.filter((e) => /situação/.test(e)).length === 0);
const sug = F.itens.filter((i) => i.situacao !== 'Ideal' && i.precoSugerido);
cobra('todo preço sugerido (fora os "Ideal") termina em ,90', sug.every((i) => { const v = L.precificar({ custo: i.custo, preco: i.preco, qtd: i.qtd }, L.metaDaCategoria(params, i.categoria), params).precoSugerido; return Math.abs((v * 100) % 100 - 90) < 1e-6; }));
const ideais = F.itens.filter((i) => i.situacao === 'Ideal');
cobra('item que já está "Ideal" mantém o preço que tem', ideais.length > 0 && ideais.every((i) => L.precificar({ custo: i.custo, preco: i.preco, qtd: i.qtd }, L.metaDaCategoria(params, i.categoria), params).precoSugerido === i.preco));

console.log('\n### O PAINEL (as mesmas somas do Dashboard)');
const resumo = L.resumoDaPrecificacao(linhas);
cobra('receita no período (B7)', centavos(resumo.receita, F.painel.receita), `${resumo.receita} vs ${F.painel.receita}`);
cobra('lucro estimado (D7)', centavos(resumo.lucro, F.painel.lucro), `${resumo.lucro} vs ${F.painel.lucro}`);
cobra('CMV médio (H7)', perto(resumo.cmv, F.painel.cmv, 1e-9), `${resumo.cmv} vs ${F.painel.cmv}`);
cobra('itens abaixo da mínima (J7) e sem custo (L7)', resumo.abaixo === F.painel.abaixo && resumo.semCusto === F.painel.semCusto, `${resumo.abaixo}/${resumo.semCusto} vs ${F.painel.abaixo}/${F.painel.semCusto}`);
const receitaCusteada = linhas.filter((l) => l.custo != null).reduce((s, l) => s + (l.receita || 0), 0);
const lucroBruto = linhas.filter((l) => l.custo != null).reduce((s, l) => s + (l.lucroTotal || 0), 0);
cobra('margem média = lucro ÷ receita dos itens COM custo (a planilha dividia pela receita toda: 19,5%)', perto(resumo.margem, lucroBruto / receitaCusteada, 1e-12) && resumo.margem > F.painel.margem, `${(resumo.margem * 100).toFixed(2)}% (planilha: ${(F.painel.margem * 100).toFixed(2)}%)`);
const cats = L.resultadoPorCategoria(linhas, params);
let errosCat = [];
for (const e of F.painel.categorias) {
  const c = cats.find((x) => x.nome === e.nome);
  if (!c) { errosCat.push(`${e.nome}: não veio`); continue; }
  const ok = c.itens === e.itens && c.qtd === e.qtd && centavos(c.receita, e.receita) && perto(c.cmv, e.cmv) && perto(c.margem, e.margem) && centavos(c.lucro, e.lucro) && c.ideal === e.ideal && c.atencao === e.atencao && c.abaixo === e.abaixo && c.semCusto === e.semCusto;
  if (!ok) errosCat.push(`${e.nome}: ${JSON.stringify({ itens: c.itens, qtd: c.qtd, receita: c.receita, cmv: c.cmv, margem: c.margem, lucro: c.lucro })}`);
}
cobra(`as ${F.painel.categorias.length} categorias: itens, qtd, receita, CMV, margem, lucro e a contagem por situação batem`, errosCat.length === 0, errosCat.slice(0, 2).join(' | '));
cobra('% da receita de cada categoria soma 100%', Math.abs(cats.reduce((s, c) => s + (c.pctReceita || 0), 0) - 1) < 1e-9);
const top = L.maisLucram(linhas);
const topPlan = [...F.itens].filter((i) => i.lucroTotal != null && i.lucroTotal !== '').sort((a, b) => b.lucroTotal - a.lucroTotal).slice(0, 10).map((i) => i.nome);
cobra('os 10 que mais dão lucro são os mesmos (e na mesma ordem)', JSON.stringify(top.map((l) => l.nome)) === JSON.stringify(topPlan), top.slice(0, 3).map((l) => l.nome).join(', '));
const piores = L.pioresMargens(linhas);
const pioresPlan = [...F.itens].filter((i) => i.margem != null && i.margem !== '').sort((a, b) => a.margem - b.margem).slice(0, 10).map((i) => i.nome);
cobra('as 10 piores margens são as mesmas (e na mesma ordem)', JSON.stringify(piores.map((l) => l.nome)) === JSON.stringify(pioresPlan), piores.slice(0, 3).map((l) => l.nome).join(', '));

console.log('\n### A CONTA, À MÃO (cobre o que a planilha não mostra)');
const zero = L.paramsValidos({ faturamento: 20000, fixas: 0, proLabore: 0, cartao: 0.035, impostos: 0.06, categorias: [{ nome: 'Porções', cmv: 0.3, ideal: 0.25, minima: 0.1 }] });
const bate = L.precificar({ custo: 8, preco: 10, qtd: 100 }, L.metaDaCategoria(zero, 'Porções'), zero);
cobra('custo 8, taxas 9,5%, margem 25%: preço ideal = 8 ÷ (1 − 0,345) = 12,2137', perto(bate.precoIdeal, 8 / 0.655));
cobra('e o sugerido, arredondado pra cima terminando em ,90, é R$ 12,90', perto(bate.precoSugerido, 12.9));
cobra('quem faz "custo × (1 + margem)" chega em 10,00 e ignora as taxas — o sugerido NÃO é isso', bate.precoSugerido !== 10 && bate.precoSugerido > 12);
const exato = L.precificar({ custo: 5.45, preco: 9, qtd: 1 }, { nome: 'x', cmv: 0.5, ideal: 0.5, minima: 0.2 }, L.paramsValidos({ fixas: 0, proLabore: 0, cartao: 0, impostos: 0 }));
cobra('preço ideal que já cai em ,90 (10,90) fica 10,90 — não pula pra 11,90 por erro de arredondamento', perto(exato.precoIdeal, 10.9) && exato.precoSugerido === 10.9, String(exato.precoSugerido));
const impossivel = L.precificar({ custo: 5, preco: 20, qtd: 1 }, { nome: 'x', cmv: 0.3, ideal: 0.9, minima: 0.1 }, L.paramsValidos({ fixas: 8000, proLabore: 4000, faturamento: 20000, cartao: 0.1, impostos: 0.1 }));
cobra('quando as taxas + margem passam de 100% o preço ideal NÃO existe (sem número absurdo)', impossivel.precoIdeal === null && impossivel.precoSugerido === null);
cobra('categoria que não está na lista usa as metas de "Outros"', L.metaDaCategoria(params, 'Categoria nova').nome === 'Outros');

console.log('\n### PARÂMETROS: ENTRADA LIMPA');
const sujo = L.paramsValidos({ faturamento: -5, fixas: 'abc', proLabore: 1e15, cartao: 9, impostos: -1, janelaDias: 9999, categorias: [{ nome: ' Porções ', cmv: 5, ideal: 0.2, minima: 0.5 }, { nome: 'porções', cmv: 0.1, ideal: 0.1, minima: 0.1 }, { nome: '', cmv: 0.1 }, { nome: 'Nova', cmv: 'x', ideal: 'y', minima: 'z' }] });
cobra('número fora da faixa ou lixo volta pra uma faixa segura', sujo.faturamento === 1 && sujo.fixas === 3659 && sujo.proLabore === 100000000 && sujo.cartao === 0.3 && sujo.impostos === 0 && sujo.janelaDias === 365, JSON.stringify([sujo.faturamento, sujo.fixas, sujo.proLabore, sujo.cartao, sujo.impostos, sujo.janelaDias]));
cobra('categoria repetida (mesmo nome, outra caixa/espaço) e sem nome saem', sujo.categorias.length === 2 && sujo.categorias[0].nome === 'Porções' && sujo.categorias[1].nome === 'Nova');
cobra('a margem mínima nunca passa da ideal, e o CMV fica entre 1% e 99%', sujo.categorias.every((c) => c.minima <= c.ideal) && sujo.categorias[0].cmv === 0.99 && sujo.categorias[0].ideal === 0.2 && sujo.categorias[0].minima === 0.2);

console.log('\n### DO CARDÁPIO DO PICOOS PRA TELA');
const hoje = '2026-12-12';
const dados = {
  cardapio: [
    { id: 'c1', nome: 'Porção de batata', categoria: 'Porções', preco: '10,00', ativo: true },
    { id: 'c2', nome: 'Calabresa', categoria: 'Porções', preco: '30,00', ativo: true },
    { id: 'c3', nome: 'Prato antigo', categoria: 'Porções', preco: '20', ativo: false },
    { id: 'c4', nome: 'Água', categoria: 'Categoria Inventada', preco: '5', ativo: true },
    { id: 'c5', nome: 'Caipirinha', categoria: 'Drinks / Doses', preco: '25', ativo: true, saboresTotal: 1, sabores: [{ id: 's1', nome: 'Limão', estoqueId: 'lim', qtd: '100', unidade: 'g' }, { id: 's2', nome: 'Morango', estoqueId: 'mor', qtd: '100', unidade: 'g' }] },
  ],
  estoque: [
    { id: 'bat', nome: 'Batata congelada', custo: '20', unidade: 'kg', saldo: '30', categoria: 'Cozinha' },
    { id: 'cal', nome: 'Calabresa 300', custo: '0', unidade: 'saco', saldo: '3', categoria: 'Cozinha' },
    { id: 'cach', nome: 'Cachaça', custo: '40', unidade: 'L', saldo: '5', categoria: 'Bebidas' },
    { id: 'lim', nome: 'Limão', custo: '8', unidade: 'kg', saldo: '5', categoria: 'Bebidas' },
    { id: 'mor', nome: 'Morango', custo: '16', unidade: 'kg', saldo: '5', categoria: 'Bebidas' },
  ],
  fichas: [
    { cardapioId: 'c1', itens: [{ estoqueId: 'bat', qtd: '0,4', unidade: 'kg' }] },
    { cardapioId: 'c2', itens: [{ estoqueId: 'cal', qtd: '1', unidade: 'saco' }, { estoqueId: 'bat', qtd: '0,1', unidade: 'kg' }] },
    { cardapioId: 'c5', itens: [{ estoqueId: 'cach', qtd: '0,05', unidade: 'L' }] },
    { cardapioId: 'c3', itens: [{ estoqueId: 'bat', qtd: '1', unidade: 'kg' }, { estoqueId: 'sumiu', qtd: '1', unidade: 'un' }] },
  ],
  compras: [],
  vendas: [
    { data: '2026-12-10', itens: [{ cardapioId: 'c1', nome: 'Porção de batata', qtd: 3 }, { nome: 'Água', qtd: 2 }] },
    { data: '2026-11-20', itens: [{ cardapioId: 'c1', nome: 'Porção de batata', qtd: 5 }] },
    { data: '2026-06-01', itens: [{ cardapioId: 'c1', nome: 'Porção de batata', qtd: 100 }] },
    { data: '2026-12-13', itens: [{ cardapioId: 'c1', nome: 'Porção de batata', qtd: 100 }] },
  ],
};
const R = L.linhasDePrecificacao({ ...dados, params: zero, hoje });
const by = (id) => R.linhas.find((l) => l.id === id);
cobra('item inativo fica de fora (3 ativos + a caipirinha = 4 linhas)', R.linhas.length === 4 && !by('c3'), String(R.linhas.length));
cobra('o custo vem da ficha: 0,4 kg × R$ 20,00 = R$ 8,00 ("Completa")', by('c1').custo === 8 && by('c1').ficha === 'Completa');
cobra('o preço de R$ 10,00 com custo 8 dá margem de 10,5%: "Atenção" (acima da mínima de 10%, abaixo da ideal de 25%), e o sugerido é R$ 12,90 (conta à mão)', by('c1').situacao === 'Atenção' && perto(by('c1').margem, 0.105) && perto(by('c1').precoSugerido, 12.9), `${by('c1').situacao} ${by('c1').margem}`);
cobra('conta só as vendas da janela (90 dias): 3 + 5 = 8 (não os 100 de junho nem os do futuro)', by('c1').qtd === 8, String(by('c1').qtd));
cobra('sem id na venda, casa pelo nome (Água: 2)', by('c4').qtd === 2, String(by('c4').qtd));
cobra('ficha incompleta NÃO vira custo baixo: "Sem custo", dizendo quem falta (Calabresa 300)', by('c2').custo === null && by('c2').situacao === 'Sem custo' && /Incompleta — falta Calabresa 300/.test(by('c2').ficha), by('c2').ficha);
cobra('item sem ficha: "Sem custo" e "Sem ficha técnica"', by('c4').custo === null && by('c4').ficha === 'Sem ficha técnica');
cobra('categoria que não existe na lista usa "Outros" (CMV alvo 40%)', by('c4').metaCmv === 0.4);
cobra('o drink soma o custo médio do sabor: 0,05 L × 40 + média(limão 0,8; morango 1,6) = 3,20', by('c5').custo === 3.2, String(by('c5').custo));
cobra('os insumos sem custo travam pratos: Calabresa 300 (Calabresa) e o item removido (Prato antigo está inativo, não conta)', R.insumosSemCusto.length === 1 && R.insumosSemCusto[0].nome === 'Calabresa 300' && R.insumosSemCusto[0].pratos.join() === 'Calabresa', JSON.stringify(R.insumosSemCusto.map((i) => i.nome)));
cobra('a janela de vendas fica registrada (90 dias até hoje)', R.janela.ate === hoje && R.janela.dias === 90 && R.janela.de === '2026-09-14', JSON.stringify(R.janela));

console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
