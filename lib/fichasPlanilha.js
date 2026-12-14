import { numQtd } from './util';
import { fichasCompletas } from './fichaCompleta';

// AS FICHAS TÉCNICAS NUMA PLANILHA — no formato das planilhas de ficha técnica
// (Sebrae e afins): uma aba com o resumo de cada prato, uma com os ingredientes
// linha a linha e uma com o modo de preparo. Os números são os da tela de
// Fichas técnicas; as contas simples (CMV, lucro, preço pela meta) vão como
// FÓRMULA, pra quem mexer no preço ver o resto mudar junto.
export function montarPlanilhaFichas({ dados = {}, params = null, hoje, nomeNegocio = '' } = {}) {
  const lista = fichasCompletas({
    cardapio: dados.cardapio, fichas: dados.fichas, estoque: dados.estoque, compras: dados.compras, params, hoje,
  });
  const vazio = (v) => (v == null ? '' : v);

  const resumo = lista.map((f) => [
    f.nome, f.categoria,
    vazio(f.custo), f.preco > 0 ? f.preco : '',
    { f: 'IF(AND(ISNUMBER(C{r}),ISNUMBER(D{r})),C{r}/D{r},"")', v: vazio(f.cmvPct) },
    vazio(f.metaCmv),
    { f: 'IF(AND(ISNUMBER(C{r}),ISNUMBER(D{r})),D{r}-C{r},"")', v: vazio(f.lucroBruto) },
    { f: 'IF(AND(ISNUMBER(C{r}),ISNUMBER(F{r}),F{r}>0),C{r}/F{r},"")', v: vazio(f.precoCmv) },
    f.conta ? vazio(f.conta.lucroUn) : '',
    f.conta ? vazio(f.conta.margem) : '',
    f.conta ? f.conta.situacao : (f.completo ? '' : 'Sem custo'),
    f.conta ? vazio(f.conta.precoSugerido) : '',
    f.completo ? 'Completa' : `Incompleta — falta ${(f.faltando || []).join(', ') || 'custo'}`,
  ]);

  const ingredientes = [];
  for (const f of lista) {
    for (const l of f.linhas) {
      ingredientes.push([f.nome, l.nome, numQtd(l.qtd), l.unidade, vazio(l.custoUnit), l.porUnid ? `por ${l.porUnid}` : '', vazio(l.custo), vazio(l.pct)]);
    }
    if (f.sabores) ingredientes.push([f.nome, `Sabor (média de ${f.sabores.n})`, '', '', '', '', f.sabores.medio, vazio(f.sabores.pct)]);
  }

  const preparo = lista.filter((f) => f.preparo).map((f) => [f.nome, f.categoria, f.preparo]);

  const abas = [
    {
      nome: 'Fichas',
      notas: [
        `Fichas técnicas${nomeNegocio ? ` — ${nomeNegocio}` : ''}, com o custo das notas de compra do mês (gerado em ${hoje}).`,
        'CMV = custo do prato ÷ preço. Preço pela meta = custo ÷ meta de CMV da categoria. Mexe no preço (coluna D) e o resto recalcula.',
        'Sobra de verdade = preço − custo − impostos − cartão − parte dos custos fixos e pró-labore (os parâmetros da Precificação).',
      ],
      colunas: [
        { h: 'Prato', w: 30 }, { h: 'Categoria', w: 16 }, { h: 'Custo do prato', w: 13, t: 'brl' }, { h: 'Preço de venda', w: 13, t: 'brl' },
        { h: 'CMV', w: 9, t: 'pct' }, { h: 'Meta de CMV', w: 10, t: 'pct' }, { h: 'Lucro bruto', w: 12, t: 'brl' }, { h: 'Preço pela meta', w: 13, t: 'brl' },
        { h: 'Sobra de verdade', w: 13, t: 'brl' }, { h: 'Margem', w: 9, t: 'pct' }, { h: 'Situação', w: 11 }, { h: 'Preço sugerido', w: 13, t: 'brl' },
        { h: 'Ficha', w: 30 },
      ],
      linhas: resumo,
    },
    {
      nome: 'Ingredientes',
      notas: ['Cada ingrediente de cada ficha: quanto vai, quanto custa a unidade (R$/kg, R$/L ou por unidade) e quanto pesa no custo do prato.'],
      colunas: [
        { h: 'Prato', w: 30 }, { h: 'Ingrediente', w: 30 }, { h: 'Quantidade', w: 11, t: 'num' }, { h: 'Unidade', w: 9 },
        { h: 'Custo unitário', w: 13, t: 'brl' }, { h: 'Por', w: 9 }, { h: 'Custo na ficha', w: 13, t: 'brl' }, { h: '% do prato', w: 10, t: 'pct' },
      ],
      linhas: ingredientes,
    },
  ];
  if (preparo.length) {
    abas.push({
      nome: 'Modo de preparo',
      colunas: [{ h: 'Prato', w: 30 }, { h: 'Categoria', w: 16 }, { h: 'Modo de preparo', w: 90 }],
      linhas: preparo,
    });
  }
  return { geradoEm: new Date().toISOString(), abas, fichas: lista.length };
}
