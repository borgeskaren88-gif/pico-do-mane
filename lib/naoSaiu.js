import { num, addDays } from './util';
import { ingredientesDoSabor, semSaldoDe, sugerirItemEstoque } from './estoque';

// VENDEU E NÃO SAIU DO ESTOQUE.
//
// A venda baixa o que a ficha técnica manda. Quando a ficha não existe, ou o
// saldo já estava zerado, a venda fecha do mesmo jeito e nada avisa: o estoque
// fica dizendo uma coisa e a prateleira outra. Aqui ficam os dois casos, com o
// que falta fazer pra cada um. (O ingrediente apagado tem o cartão dele.)
const arr = (v) => (Array.isArray(v) ? v : []);
const MEDIDA = new Set(['g', 'kg', 'ml', 'l', 'L']);
// Isto não é mercadoria: não tem o que baixar.
const NAO_E_MERCADORIA = /couvert|servi[cç]o|gorjeta|taxa|reserva|entrada/i;

// Quantas unidades de cada produto foram vendidas nos últimos `dias`.
export function vendidosNoPeriodo(vendas, hoje, dias = 30) {
  const desde = addDays(hoje, -dias);
  const mapa = new Map();
  for (const v of arr(vendas)) {
    if (!v || (v.data || '') < desde) continue;
    for (const it of arr(v.itens)) {
      if (!it || !it.cardapioId || !(num(it.qtd) > 0)) continue;
      const a = mapa.get(it.cardapioId) || { qtd: 0, comExtras: 0 };
      a.qtd += num(it.qtd);
      if (arr(it.extras).some((x) => x && x.estoqueId)) a.comExtras += num(it.qtd);
      mapa.set(it.cardapioId, a);
    }
  }
  return mapa;
}

export function vendidosSemFicha({ vendas, fichas, cardapio, estoque, hoje, dias = 30, naoUsam = [] }) {
  const vendidos = vendidosNoPeriodo(vendas, hoje, dias);
  const comFicha = new Set(arr(fichas).filter((f) => f && arr(f.itens).length).map((f) => f.cardapioId));
  const dispensa = new Set(arr(naoUsam).map(String));
  const vivos = arr(estoque).filter((e) => e && !e.arquivado);
  return arr(cardapio)
    .filter((c) => c && vendidos.has(c.id) && !comFicha.has(c.id) && !dispensa.has(c.id) && !NAO_E_MERCADORIA.test(c.nome || ''))
    // Produto de sabor (a essência, o combo) baixa pelo sabor escolhido.
    .filter((c) => !arr(c.sabores).some((s) => ingredientesDoSabor(s).length))
    .map((c) => {
      // Só sugere o que se conta (lata, garrafa, pacote): "1 kg" seria chute.
      const s = sugerirItemEstoque(c.nome, vivos);
      return { cardapioId: c.id, nome: c.nome || '', qtd: vendidos.get(c.id).qtd, sugestao: s && !MEDIDA.has(s.item.unidade) ? s.item : null };
    })
    .sort((a, b) => b.qtd - a.qtd);
}

export function vendidosSemSaldo(estoque) {
  return arr(estoque).map((it) => {
    const lista = semSaldoDe(it);
    return { item: it, qtd: Math.round(lista.reduce((s, x) => s + num(x.qtd), 0) * 1000) / 1000, desde: lista[0]?.data || '' };
  }).filter((x) => x.qtd > 0).sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
}
