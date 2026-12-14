import { num, diaOperacional, ymOf } from './util';
import { custoDaFicha, custoDosSabores, derivarCustosDosSacos, qtdNaUnidadeDoItem, conversaoDaReceita } from './estoque';
import { estoqueNoMes } from './cmv';
import { metaDaCategoria, paramsValidos, precificar } from './precificacao';

// A FICHA TÉCNICA COMPLETA — a receita com o dinheiro do lado.
//
// "Quero a ficha técnica completa com os valores de quanto eu gasto e com o
// preço dela." A ficha só dizia O QUE vai no prato (é ela que baixa o estoque).
// As planilhas de ficha técnica (a do Sebrae e as de mercado) põem do lado de
// cada ingrediente: o custo da unidade (R$/kg), quanto custa a quantidade da
// receita, quanto isso pesa no prato — e embaixo o custo total, o preço de
// venda, o CMV (custo ÷ preço) e o preço que fecha a meta.
//
// Nada aqui é conta nova: o custo de cada linha é o MESMO da Precificação e da
// Margem (custo das notas de compra do mês, saco separado pelo custo do bruto,
// conversão g→kg do estoque), e a "conta de verdade" (imposto, cartão, custos
// fixos) é o `precificar` da planilha do Sebrae. Duas réguas pro mesmo prato
// seria pior que uma régua torta.
//
// FATOR DE CORREÇÃO (peso bruto × líquido) não tem coluna: a quantidade da
// ficha já é a que SAI do estoque (o bruto), porque é ela que baixa o saldo.
// Então o custo já inclui a perda da limpeza.

const r2 = (x) => Math.round(x * 100) / 100;
const MASSA = new Set(['g', 'kg']);
const VOLUME = new Set(['ml', 'L', 'l']);

// "R$ 48,00/kg" ou "R$ 0,90/un": o custo de UMA unidade na régua da receita.
// Receita em gramas mostra o quilo (é o preço que ela conhece da nota); em ml,
// o litro; o resto, a própria unidade da receita.
function custoUnitario(ing, it, c) {
  const u = String(ing.unidade || '');
  let por = u || it.unidade || 'un';
  if (MASSA.has(u)) por = 'kg';
  else if (VOLUME.has(u)) por = 'L';
  if (conversaoDaReceita(por, it).ok) return { valor: r2(qtdNaUnidadeDoItem('1', por, it) * c), por };
  // Sem conversão: mostra pela unidade do estoque (é o que ela digitou lá).
  return { valor: r2(c), por: it.unidade || 'un' };
}

// Um prato. `estoque` já vem com o custo do mês (estoqueNoMes); `params` são
// os da Precificação (null = só a parte que não depende deles).
export function fichaCompleta({ item, ficha, estoque = [], params = null }) {
  const itensFicha = Array.isArray(ficha && ficha.itens) ? ficha.itens : [];
  const lista = derivarCustosDosSacos(estoque || []);
  const byId = new Map((lista || []).map((it) => [it.id, it]));
  const preco = num(item && item.preco);

  const base = custoDaFicha(itensFicha, estoque);
  const sab = custoDosSabores(item && item.sabores, estoque, item && item.saboresTotal);
  const custoParcial = r2(base.custo + sab.medio);
  const custo = base.completo && itensFicha.length ? custoParcial : null;

  const linhas = itensFicha.map((ing) => {
    const it = byId.get(ing.estoqueId);
    if (!it) {
      return { estoqueId: ing.estoqueId, nome: '(item removido do estoque)', qtd: String(ing.qtd ?? ''), unidade: ing.unidade || '', custoUnit: null, porUnid: '', custo: null, pct: null, semCusto: true, removido: true, chute: false, absurdo: false };
    }
    const c = num(it.custo);
    const semCusto = !(c > 0);
    const quanto = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it);
    const linha = semCusto ? null : r2(quanto * c);
    const cu = semCusto ? { valor: null, por: '' } : custoUnitario(ing, it, c);
    return {
      estoqueId: ing.estoqueId, nome: it.nome || '—', qtd: String(ing.qtd ?? ''), unidade: ing.unidade || '',
      custoUnit: cu.valor, porUnid: cu.por, custo: linha, pct: null, semCusto, removido: false,
      chute: !conversaoDaReceita(ing.unidade, it).ok,
      // Um ingrediente sozinho mais caro que o prato inteiro quase nunca é
      // verdade: é custo digitado errado (11.445 lido como onze mil) ou
      // unidade trocada. Foi assim que a maionese apareceu a R$ 1.716.
      absurdo: linha != null && preco > 0 && linha > preco,
    };
  });
  const somaLinhas = linhas.reduce((s, l) => s + (l.custo || 0), 0) + (sab.n ? sab.medio : 0);
  for (const l of linhas) l.pct = l.custo != null && somaLinhas > 0 ? l.custo / somaLinhas : null;
  linhas.sort((a, b) => (b.custo ?? -1) - (a.custo ?? -1));
  const sabores = sab.n ? { ...sab, pct: somaLinhas > 0 ? sab.medio / somaLinhas : null } : null;

  const p = params ? paramsValidos(params) : null;
  const meta = p ? metaDaCategoria(p, item && item.categoria) : null;
  const metaCmv = meta ? meta.cmv : null;
  const cmvPct = custo != null && preco > 0 ? custo / preco : null;
  const lucroBruto = custo != null && preco > 0 ? r2(preco - custo) : null;
  const precoCmv = custo != null && metaCmv > 0 ? r2(custo / metaCmv) : null;
  let cmvSituacao = null;
  if (cmvPct != null && metaCmv != null) cmvSituacao = cmvPct <= metaCmv + 1e-9 ? 'ok' : (cmvPct <= metaCmv + 0.05 + 1e-9 ? 'atencao' : 'alto');
  const conta = p && custo != null ? precificar({ custo, preco, qtd: 0 }, meta, p) : null;

  const alertas = [];
  const removidos = linhas.filter((l) => l.removido).length;
  const semCusto = linhas.filter((l) => l.semCusto && !l.removido).map((l) => l.nome);
  if (semCusto.length) alertas.push({ tipo: 'semCusto', texto: `Sem custo no estoque: ${semCusto.join(', ')}. O total fica incompleto até pôr o custo (ou lançar a nota de compra).` });
  if (removidos) alertas.push({ tipo: 'removido', texto: `${removidos} ingrediente(s) desta ficha foram apagados do estoque. Tira da ficha ou escolhe o item certo.` });
  for (const l of linhas.filter((x) => x.absurdo)) {
    alertas.push({ tipo: 'absurdo', texto: `${l.nome} sozinho custa ${brlTxt(l.custo)}, mais que o preço do prato (${brlTxt(preco)}). Quase sempre é custo errado no estoque ou unidade trocada — confere o item.` });
  }
  const chutes = linhas.filter((l) => l.chute && !l.semCusto).map((l) => l.nome);
  if (chutes.length) alertas.push({ tipo: 'chute', texto: `Unidade da receita não bate com a do estoque em: ${chutes.join(', ')}. Diz no Estoque quanto vem em cada unidade (ex.: pacote de 1000 g), senão o custo dessa linha é um chute.` });
  if (!(preco > 0)) alertas.push({ tipo: 'semPreco', texto: 'Este item está sem preço no cardápio.' });

  return {
    id: item && item.id, nome: (item && item.nome) || '', categoria: (item && item.categoria) || 'Outros',
    preco, linhas, sabores, custo, custoParcial, completo: custo != null, faltando: base.faltando || [],
    cmvPct, metaCmv, cmvSituacao, lucroBruto, precoCmv,
    meta, conta,
    preparo: String((ficha && ficha.preparo) || ''),
    alertas,
  };
}

// Dinheiro em texto, pros avisos (sem o espaço "duro" do Intl).
function brlTxt(v) {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  const [i, d] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}R$ ${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
}

// Todas as fichas do cardápio (itens ativos que têm ficha), com o custo do mês.
export function fichasCompletas({ cardapio = [], fichas = [], estoque = [], compras = [], params = null, hoje = diaOperacional() } = {}) {
  const estoqueCusteado = estoqueNoMes(estoque, compras, ymOf(hoje)).estoque;
  const fichaPorId = new Map((fichas || []).filter((f) => f && f.cardapioId).map((f) => [f.cardapioId, f]));
  const out = [];
  for (const c of cardapio || []) {
    if (!c || !c.id || c.ativo === false) continue;
    const f = fichaPorId.get(c.id);
    if (!f || !((Array.isArray(f.itens) && f.itens.length) || (f.preparo && String(f.preparo).trim()))) continue;
    out.push(fichaCompleta({ item: c, ficha: f, estoque: estoqueCusteado, params }));
  }
  return out.sort((a, b) => String(a.categoria).localeCompare(String(b.categoria), 'pt-BR') || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

// O texto do modo de preparo que o servidor aceita guardar.
export const PREPARO_MAX = 3000;
export const limparPreparo = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, PREPARO_MAX);

// O que chega na ação "fichas" vira lista limpa. Ficha que chega SEM o campo
// `preparo` (tela antiga no celular, ajudante da fritadeira) mantém o modo de
// preparo que já estava guardado: quem só mexeu num ingrediente não pode
// apagar a receita escrita.
export function mesclarFichas(recebidas, atuais) {
  const preparoAtual = new Map((Array.isArray(atuais) ? atuais : []).filter((f) => f && f.cardapioId).map((f) => [String(f.cardapioId), f.preparo]));
  const arr = (v) => (Array.isArray(v) ? v : []);
  return arr(recebidas).filter((f) => f && f.cardapioId).map((f) => {
    const cardapioId = String(f.cardapioId);
    const itens = arr(f.itens).map((x) => ({ estoqueId: String(x.estoqueId), qtd: String(x.qtd), unidade: String(x.unidade || '') }));
    const preparo = Object.prototype.hasOwnProperty.call(f, 'preparo') ? limparPreparo(f.preparo) : limparPreparo(preparoAtual.get(cardapioId));
    return preparo ? { cardapioId, itens, preparo } : { cardapioId, itens };
  });
}
