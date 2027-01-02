import { num, limparNome, brl, todayISO, uid } from './util';
import { chaveNome } from './estoque';

// PROCURAR UM PRODUTO EM PÉ NO CORREDOR DO MERCADO.
//
// "Estou no supermercado. Pra pesquisar a cotação ou a quantidade que eu tenho
// no estoque, tenho que descer a tela inteira pra escrever Coca-Cola."
//
// Junta numa resposta só as duas perguntas de quem está com o carrinho: quanto
// eu tenho e quanto custa em cada lugar. Os preços vêm prontos de
// analisarPrecos (lib/inteligenciaCompras), já na unidade do item de estoque.
// Sem banco e sem tela.

const ddmm = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;

// A MEDIDA DA PRATELEIRA. Tem item guardado em gramas e em ml (orégano, dose de
// licor), e no mercado ninguém vê "preço de 1 g": a etiqueta é do quilo e do
// litro. Só o preço muda de régua; o saldo fica como está no estoque.
const MEDIDA = { g: ['kg', 1000], ml: ['L', 1000] };
const naPrateleira = (unidade, a, custo) => {
  const [medida, vezes] = MEDIDA[unidade] || [unidade, 1];
  const conv = (p) => (vezes === 1 ? p : { ...p, unit: r4(p.unit * vezes) });
  return { medida, custo: r4(custo * vezes), precos: a ? a.fornecedores.map(conv) : [] };
};

// Todos os nomes com que um item já foi comprado: procurar pela marca da nota
// ("hellmanns") tem que achar o item do estoque ("Maionese").
function apelidos(compras) {
  const m = new Map();
  for (const c of Array.isArray(compras) ? compras : []) {
    if (!c || !c.estoqueId || !c.produto) continue;
    if (!m.has(c.estoqueId)) m.set(c.estoqueId, new Set());
    m.get(c.estoqueId).add(chaveNome(c.produto));
  }
  return m;
}

// Monta uma vez, quando a busca abre; cada letra digitada só filtra.
export function prepararBusca({ estoque = [], compras = [], analise = [] } = {}) {
  const precoDe = new Map((Array.isArray(analise) ? analise : []).map((a) => [a.chave, a]));
  const nomes = apelidos(compras);
  const out = [];
  for (const it of Array.isArray(estoque) ? estoque : []) {
    if (!it || !it.nome || it.arquivado) continue;
    const a = precoDe.get(`i:${it.id}`);
    precoDe.delete(`i:${it.id}`);
    out.push({
      chave: `i:${it.id}`, nome: limparNome(it.nome), categoria: it.categoria || '', unidade: it.unidade || 'un',
      noEstoque: true, saldo: num(it.saldo), minimo: num(it.minimo), ...naPrateleira(it.unidade || 'un', a, num(it.custo)),
      onde: chaveNome(it.nome), tambem: [...(nomes.get(it.id) || [])].join(' | '),
    });
  }
  // O que tem preço mas não é item de estoque (ou está escondido lá).
  for (const a of precoDe.values()) {
    if (a.itemId) continue;
    out.push({ chave: a.chave, nome: a.nome, categoria: '', unidade: a.unidade || 'un', noEstoque: false, saldo: 0, minimo: 0, ...naPrateleira(a.unidade || 'un', a, 0), onde: chaveNome(a.nome), tambem: '' });
  }
  return out;
}

// Palavras em qualquer ordem e sem acento: "zero coca" acha "Coca Cola zero".
// "coca-cola" e "coca cola" são a mesma coisa.
const limpa = (s) => chaveNome(String(s || '').replace(/[-/.,]+/g, ' '));
export function procurarProduto(base, texto, max = 12) {
  const q = limpa(texto);
  if (q.length < 2) return [];
  const palavras = q.split(' ').filter(Boolean);
  const nota = (p) => {
    const nome = limpa(p.onde);
    const tem = (onde) => palavras.every((w) => onde.includes(w));
    if (tem(nome)) {
      if (nome === q) return 0;
      if (nome.startsWith(q)) return 1;
      if (palavras.every((w) => ` ${nome}`.includes(` ${w}`))) return 2;
      return 4;
    }
    return p.tambem && tem(limpa(p.tambem)) ? 5 : -1;
  };
  return (Array.isArray(base) ? base : [])
    .map((p) => ({ p, n: nota(p) })).filter((x) => x.n >= 0)
    .sort((a, b) => (Number(b.p.noEstoque) - Number(a.p.noEstoque)) || (a.n - b.n) || (b.p.precos.length - a.p.precos.length) || a.p.nome.localeCompare(b.p.nome, 'pt-BR'))
    .slice(0, max).map((x) => x.p);
}

// O preço da prateleira está bom? Compara com o mais barato que ela já tem.
export function compararPreco(preco, produto) {
  const p = num(preco);
  if (!(p > 0) || !produto) return null;
  const melhor = (produto.precos || [])[0];
  if (!melhor) return { nivel: 'novo', texto: 'É o primeiro preço deste produto. Guarda pra comparar na próxima.' };
  const dif = r2(p - melhor.unit);
  const ref = `${brl(melhor.unit)} no ${melhor.fornecedor} em ${ddmm(melhor.data)}`;
  if (dif < -0.004) return { nivel: 'bom', texto: `Bom preço: ${brl(-dif)} mais barato que ${ref}.` };
  if (dif <= 0.004) return { nivel: 'bom', texto: `Igual ao mais barato que tu tens: ${ref}.` };
  const pct = Math.round((dif / melhor.unit) * 100);
  return { nivel: pct >= 5 ? 'caro' : 'perto', texto: `${pct >= 5 ? 'Mais caro' : 'Quase igual'}: estava ${ref}. Aqui são ${brl(dif)} a mais${pct >= 1 ? ` (${pct}%)` : ''}.` };
}

// Onde ela compra, do mais frequente pro menos, pra escolher com um toque.
export function mercadosDela(compras = [], cotacoes = [], max = 5) {
  const m = new Map();
  for (const c of [...(Array.isArray(compras) ? compras : []), ...(Array.isArray(cotacoes) ? cotacoes : [])]) {
    const nome = limparNome(c && c.fornecedor); if (!nome) continue;
    const k = chaveNome(nome); const v = m.get(k) || { nome, n: 0 };
    v.n += 1; m.set(k, v);
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.nome);
}

// O preço que ela viu, no formato das Cotações. Vai na medida que a tela
// perguntou ("preço de 1 kg"); a comparação converte pra unidade do item.
export const cotacaoDoMercado = ({ nome, categoria, medida, preco, onde, hoje = todayISO() }) => ({
  id: uid(), data: hoje, produto: limparNome(nome), fornecedor: limparNome(onde), preco: String(preco).trim(),
  categoria: categoria || '', embalagem: medida || 'un', conteudo: '', prazoPag: '', minPedido: '', prazoEntrega: '',
});
