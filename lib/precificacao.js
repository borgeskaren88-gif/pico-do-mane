import { num, addDays, diaOperacional, ymOf } from './util';
import { custoDaFicha, custoDosSabores } from './estoque';
import { estoqueNoMes } from './cmv';

// A PRECIFICAÇÃO — a conta da planilha do Sebrae, sem planilha.
//
// "Quero que nosso sistema funcione igual essa planilha, muito mais automatizado."
// A planilha pegava o cardápio, o custo da ficha técnica, o preço e quanto saiu, e
// dizia pra cada item: quanto sobra de verdade (já descontados imposto, cartão e a
// parte dos custos fixos e do pró-labore), se isso está dentro da meta da categoria
// e a que preço o item devia sair. Aqui os números vêm sozinhos do PicoOS; os
// parâmetros (as metas) são os da planilha, e ela edita quando quiser.
//
// AS CONTAS (as mesmas das colunas da planilha):
//   rateio ........ (fixas + pró-labore) ÷ faturamento ideal      — % do preço
//   custo total ... custo + preço × (impostos + cartão + rateio)
//   lucro ......... preço − custo total        margem ... lucro ÷ preço
//   situação ...... margem ≥ ideal → Ideal · ≥ mínima → Atenção · senão Abaixo
//   preço ideal ... custo ÷ (1 − rateio − cartão − impostos − margem ideal)
//   sugerido ...... o preço ideal arredondado pra cima, terminando em ,90
//                   (item já "Ideal" fica como está)
export const SITUACOES = ['Ideal', 'Atenção', 'Abaixo', 'Sem custo'];

export const CATEGORIAS_PADRAO = [
  { nome: 'Porções', cmv: 0.32, ideal: 0.18, minima: 0.10, porque: 'Prato de margem: porção boa sustenta o bar' },
  { nome: 'Drinks / Doses', cmv: 0.25, ideal: 0.20, minima: 0.12, porque: 'Drinks da casa aceitam preço pela vista' },
  { nome: 'Chopp / Cerveja', cmv: 0.40, ideal: 0.12, minima: 0.06, porque: 'Mercado compara preço; volume alto' },
  { nome: 'Não alcoólicos', cmv: 0.45, ideal: 0.10, minima: 0.05, porque: 'Preço de referência baixo' },
  { nome: 'Tabacaria', cmv: 0.30, ideal: 0.20, minima: 0.12, porque: 'Narguilé é experiência, não insumo' },
  { nome: 'Combos', cmv: 0.40, ideal: 0.12, minima: 0.06, porque: 'Combo dá desconto: margem menor por item' },
  { nome: 'Café & Tapiocas', cmv: 0.30, ideal: 0.15, minima: 0.08, porque: '' },
  { nome: 'Almoço', cmv: 0.35, ideal: 0.12, minima: 0.06, porque: 'Só como evento (feijoada)' },
  { nome: 'Sobremesas', cmv: 0.30, ideal: 0.15, minima: 0.08, porque: '' },
  { nome: 'Carta de Vinhos', cmv: 0.40, ideal: 0.12, minima: 0.06, porque: '' },
  { nome: 'Outros', cmv: 0.40, ideal: 0.10, minima: 0.05, porque: '' },
];

export const PARAMS_PADRAO = {
  faturamento: 20000, // faturamento ideal do mês
  fixas: 3659,        // despesas fixas por mês
  proLabore: 4000,    // pró-labore total por mês
  cartao: 0.0315,     // cartão + comissão
  impostos: 0.07,
  janelaDias: 90,     // quanto tempo de vendas entra na conta
  categorias: CATEGORIAS_PADRAO,
};

const clamp = (v, min, max, padrao) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};
const r2 = (x) => Math.round(x * 100) / 100;
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Os parâmetros que chegam (do banco ou da tela) viram valores seguros: número
// dentro de faixa, categorias sem repetir, mínima nunca acima da ideal. O que
// faltar volta ao valor da planilha.
export function paramsValidos(raw) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const P = PARAMS_PADRAO;
  const cats = [];
  const vistos = new Set();
  const fonte = Array.isArray(r.categorias) ? r.categorias : P.categorias;
  for (const c of fonte.slice(0, 30)) {
    const nome = String((c && c.nome) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!nome || vistos.has(norm(nome))) continue;
    vistos.add(norm(nome));
    const ideal = clamp(c.ideal, 0, 0.9, 0.1);
    cats.push({
      nome,
      cmv: clamp(c.cmv, 0.01, 0.99, 0.4),
      ideal,
      minima: Math.min(ideal, clamp(c.minima, 0, 0.9, 0.05)),
      porque: String((c && c.porque) || '').slice(0, 120),
    });
  }
  return {
    faturamento: clamp(r.faturamento, 1, 100000000, P.faturamento),
    fixas: clamp(r.fixas, 0, 100000000, P.fixas),
    proLabore: clamp(r.proLabore, 0, 100000000, P.proLabore),
    cartao: clamp(r.cartao, 0, 0.3, P.cartao),
    impostos: clamp(r.impostos, 0, 0.5, P.impostos),
    janelaDias: Math.round(clamp(r.janelaDias, 7, 365, P.janelaDias)),
    categorias: cats.length ? cats : P.categorias.map((c) => ({ ...c })),
  };
}

export const taxaDeFixos = (p) => (num(p.fixas) + num(p.proLabore)) / Math.max(1, num(p.faturamento));

// A meta que vale pra uma categoria. Categoria que não está na lista usa "Outros".
export function metaDaCategoria(params, categoria) {
  const lista = params.categorias || [];
  const k = norm(categoria);
  return lista.find((c) => norm(c.nome) === k)
    || lista.find((c) => norm(c.nome) === 'outros')
    || { nome: categoria || '', cmv: 0.4, ideal: 0.1, minima: 0.05, porque: '' };
}

// Um item, todas as colunas da planilha. `custo` null = sem custo (ficha incompleta).
export function precificar({ custo, preco, qtd = 0 }, meta, params) {
  const c = custo == null || custo === '' ? null : Number(custo);
  const pv = Number(preco) || 0;
  const q = Number(qtd) || 0;
  const rateioPct = taxaDeFixos(params);
  const impostos = pv * params.impostos;
  const cartao = pv * params.cartao;
  const rateio = pv * rateioPct;
  const sem = c == null || !(pv > 0);
  const custoTotal = sem ? null : c + impostos + cartao + rateio;
  const lucroUn = sem ? null : pv - custoTotal;
  const margem = sem ? null : lucroUn / pv;
  const situacao = c == null ? 'Sem custo' : !(pv > 0) ? 'Sem preço' : margem >= meta.ideal - 1e-9 ? 'Ideal' : margem >= meta.minima - 1e-9 ? 'Atenção' : 'Abaixo';

  // O preço ideal só existe se sobra alguma coisa depois das taxas e da margem.
  const divisor = 1 - rateioPct - params.cartao - params.impostos - meta.ideal;
  const precoIdeal = c == null || divisor <= 0.02 ? null : c / divisor;
  const precoCmv = c == null || !(meta.cmv > 0) ? null : c / meta.cmv;
  // Arredonda pra cima terminando em ,90 (o 6º decimal absorve o ruído do ponto flutuante).
  const paraCima = (x) => Math.ceil(Math.round((x - 0.9) * 1e6) / 1e6) + 0.9;
  const precoSugerido = precoIdeal == null ? null : (situacao === 'Ideal' ? pv : paraCima(precoIdeal));
  const ajuste = precoSugerido == null || !(pv > 0) ? null : precoSugerido / pv - 1;
  // Como na planilha: item que não vendeu tem receita 0 (não "sem dado").
  const receita = pv > 0 ? pv * q : null;
  const lucroTotal = lucroUn == null ? null : lucroUn * q;
  return {
    cmvPct: c == null || !(pv > 0) ? null : c / pv,
    impostos, cartao, rateio, custoTotal, lucroUn, margem, situacao,
    metaIdeal: meta.ideal, metaMinima: meta.minima, metaCmv: meta.cmv,
    precoIdeal, precoCmv, precoSugerido, ajuste,
    receita, lucroTotal,
    custoVezesQtd: c == null ? null : c * q,
  };
}

// ---------------------------------------------------------------------------
// O CARDÁPIO INTEIRO, a partir do que o PicoOS já sabe.
//
// O custo é o MESMO da tela de Margem (ficha técnica + fruta do sabor, com o custo
// que vem das notas de compra) — duas réguas pro mesmo prato seria pior que uma
// régua torta. Ficha incompleta (falta custo de um ingrediente) NÃO vira custo
// baixo: vira "Sem custo", com o nome de quem está faltando.
export function linhasDePrecificacao({ cardapio = [], fichas = [], estoque = [], compras = [], vendas = [], params, hoje = diaOperacional() } = {}) {
  const p = paramsValidos(params);
  const estoqueCusteado = estoqueNoMes(estoque, compras, ymOf(hoje)).estoque;
  const fichaPorId = new Map((fichas || []).filter((f) => f && f.cardapioId).map((f) => [f.cardapioId, Array.isArray(f.itens) ? f.itens : []]));

  // O que saiu no período: por id do cardápio e, na falta dele, pelo nome.
  const de = addDays(hoje, -(p.janelaDias - 1));
  const porId = new Map();
  const porNome = new Map();
  for (const v of vendas || []) {
    const d = String((v && v.data) || '');
    if (!d || d < de || d > hoje) continue;
    for (const it of (v.itens || [])) {
      const q = num(it && it.qtd);
      if (!(q > 0)) continue;
      if (it.cardapioId) porId.set(it.cardapioId, (porId.get(it.cardapioId) || 0) + q);
      const k = norm(it.nome);
      if (k) porNome.set(k, (porNome.get(k) || 0) + q);
    }
  }

  const linhas = [];
  for (const c of cardapio || []) {
    if (!c || !c.id || c.ativo === false) continue;
    const categoria = c.categoria || 'Outros';
    const meta = metaDaCategoria(p, categoria);
    const ficha = fichaPorId.get(c.id);
    let custo = null;
    let fichaTxt = 'Sem ficha técnica';
    let faltando = [];
    if (ficha && ficha.length) {
      const base = custoDaFicha(ficha, estoqueCusteado);
      if (base.completo) {
        const sab = custoDosSabores(c.sabores, estoqueCusteado, c.saboresTotal);
        custo = r2(base.custo + sab.medio);
        fichaTxt = 'Completa';
      } else {
        faltando = (base.faltando || []).filter(Boolean);
        fichaTxt = `Incompleta${faltando.length ? ` — falta ${faltando.join(', ')}` : ''}`;
      }
    }
    const preco = num(c.preco);
    const qtd = porId.has(c.id) ? porId.get(c.id) : (porNome.get(norm(c.nome)) || 0);
    linhas.push({ id: c.id, nome: c.nome || '', categoria, preco, qtd, custo, ficha: fichaTxt, faltando, ...precificar({ custo, preco, qtd }, meta, p) });
  }
  return { linhas, params: p, janela: { de, ate: hoje, dias: p.janelaDias }, insumosSemCusto: insumosSemCusto({ cardapio, fichas, estoque: estoqueCusteado }) };
}

// Os insumos que travam as fichas: sem custo (ou que sumiram do estoque), com a
// lista dos pratos que ficam sem preço por causa deles. Quem trava mais pratos vem primeiro.
export function insumosSemCusto({ cardapio = [], fichas = [], estoque = [] } = {}) {
  const porId = new Map((estoque || []).map((it) => [it.id, it]));
  const ativos = new Map((cardapio || []).filter((c) => c && c.id && c.ativo !== false).map((c) => [c.id, c.nome || '']));
  const mapa = new Map();
  for (const f of fichas || []) {
    if (!f || !ativos.has(f.cardapioId)) continue;
    for (const ing of (Array.isArray(f.itens) ? f.itens : [])) {
      if (!ing || !ing.estoqueId) continue;
      const it = porId.get(ing.estoqueId);
      if (it && num(it.custo) > 0) continue;
      const m = mapa.get(ing.estoqueId) || { id: ing.estoqueId, nome: it ? it.nome : '(item removido do estoque)', removido: !it, categoria: it ? (it.categoria || '') : '', unidade: it ? (it.unidade || '') : '', saldo: it ? num(it.saldo) : 0, pratos: [] };
      const nome = ativos.get(f.cardapioId);
      if (!m.pratos.includes(nome)) m.pratos.push(nome);
      mapa.set(ing.estoqueId, m);
    }
  }
  return [...mapa.values()].sort((a, b) => b.pratos.length - a.pratos.length || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

// ---------------------------------------------------------------------------
// O PAINEL — as mesmas somas do Dashboard da planilha.
// Margem e CMV médios usam só a receita dos itens QUE TÊM custo (item sem custo
// não pode puxar a média pra baixo, nem pra cima).
export function resumoDaPrecificacao(linhas = []) {
  const comCusto = linhas.filter((l) => l.custo != null && l.preco > 0);
  const receita = r2(linhas.reduce((s, l) => s + (l.receita || 0), 0));
  const receitaCusteada = comCusto.reduce((s, l) => s + (l.receita || 0), 0);
  const lucroBruto = comCusto.reduce((s, l) => s + (l.lucroTotal || 0), 0); // sem arredondar: as razões saem exatas
  const lucro = r2(lucroBruto);
  const custoVendido = comCusto.reduce((s, l) => s + (l.custoVezesQtd || 0), 0);
  return {
    receita, lucro,
    margem: receitaCusteada > 0 ? lucroBruto / receitaCusteada : null,
    cmv: receitaCusteada > 0 ? custoVendido / receitaCusteada : null,
    abaixo: linhas.filter((l) => l.situacao === 'Abaixo').length,
    atencao: linhas.filter((l) => l.situacao === 'Atenção').length,
    ideal: linhas.filter((l) => l.situacao === 'Ideal').length,
    semCusto: linhas.filter((l) => l.situacao === 'Sem custo').length,
    itens: linhas.length,
  };
}

export function resultadoPorCategoria(linhas = [], params) {
  const p = paramsValidos(params);
  const nomes = p.categorias.map((c) => c.nome);
  const conhecidas = new Set(nomes.map(norm));
  for (const l of linhas) if (!conhecidas.has(norm(l.categoria))) { conhecidas.add(norm(l.categoria)); nomes.push(l.categoria); }
  const totalReceita = linhas.reduce((s, l) => s + (l.receita || 0), 0);
  return nomes.map((nome) => {
    const doGrupo = linhas.filter((l) => norm(l.categoria) === norm(nome));
    const comCusto = doGrupo.filter((l) => l.custo != null && l.preco > 0);
    const receita = r2(doGrupo.reduce((s, l) => s + (l.receita || 0), 0));
    const recCusteada = comCusto.reduce((s, l) => s + (l.receita || 0), 0);
    const lucroBruto = comCusto.reduce((s, l) => s + (l.lucroTotal || 0), 0);
    const lucro = r2(lucroBruto);
    return {
      nome, meta: metaDaCategoria(p, nome),
      itens: doGrupo.length,
      qtd: doGrupo.reduce((s, l) => s + (l.qtd || 0), 0),
      receita, pctReceita: totalReceita > 0 ? receita / totalReceita : null,
      cmv: recCusteada > 0 ? comCusto.reduce((s, l) => s + (l.custoVezesQtd || 0), 0) / recCusteada : null,
      margem: recCusteada > 0 ? lucroBruto / recCusteada : null,
      lucro,
      ideal: doGrupo.filter((l) => l.situacao === 'Ideal').length,
      atencao: doGrupo.filter((l) => l.situacao === 'Atenção').length,
      abaixo: doGrupo.filter((l) => l.situacao === 'Abaixo').length,
      semCusto: doGrupo.filter((l) => l.situacao === 'Sem custo').length,
    };
  }).filter((c) => c.itens > 0 || p.categorias.some((x) => norm(x.nome) === norm(c.nome)));
}

// Os 10 que mais pagam as contas e os 10 com a pior margem (já com o preço sugerido).
export const maisLucram = (linhas, n = 10) => linhas.filter((l) => l.lucroTotal != null && l.lucroTotal > 0 && l.qtd > 0).sort((a, b) => b.lucroTotal - a.lucroTotal).slice(0, n);
export const pioresMargens = (linhas, n = 10) => linhas.filter((l) => l.margem != null).sort((a, b) => a.margem - b.margem).slice(0, n);

// "E SE EU APLICAR TODOS OS PREÇOS SUGERIDOS?" — o que muda no período, mantendo o
// mesmo volume de vendas. É conta, não promessa: preço maior pode vender menos, e a
// tela diz isso. Só entram os itens que têm preço sugerido diferente do atual.
export function simularPrecos(linhas = [], params, situacoes = ['Abaixo', 'Atenção']) {
  const p = paramsValidos(params);
  const rateio = taxaDeFixos(p);
  const mudam = linhas.filter((l) => situacoes.includes(l.situacao) && l.precoSugerido != null && l.precoSugerido > l.preco + 0.004 && l.custo != null);
  let lucroAntes = 0; let lucroDepois = 0; let receitaAntes = 0; let receitaDepois = 0;
  for (const l of mudam) {
    const novo = l.precoSugerido;
    const lucroNovo = novo - l.custo - novo * (p.impostos + p.cartao + rateio);
    lucroAntes += (l.lucroUn || 0) * l.qtd; lucroDepois += lucroNovo * l.qtd;
    receitaAntes += l.preco * l.qtd; receitaDepois += novo * l.qtd;
  }
  const resumoAntes = resumoDaPrecificacao(linhas);
  const receitaCusteada = linhas.filter((l) => l.custo != null && l.preco > 0).reduce((s, l) => s + (l.receita || 0), 0);
  const ganho = lucroDepois - lucroAntes;
  const receitaNova = receitaCusteada + (receitaDepois - receitaAntes);
  return {
    itens: mudam,
    quantos: mudam.length,
    ganho: r2(ganho),
    lucroAntes: resumoAntes.lucro,
    lucroDepois: r2(resumoAntes.lucro + ganho),
    margemAntes: resumoAntes.margem,
    margemDepois: receitaNova > 0 ? (resumoAntes.margem * receitaCusteada + ganho) / receitaNova : null,
  };
}

// O preço no formato que o cardápio guarda ("28,90").
export const precoParaCardapio = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2).replace('.', ',');
