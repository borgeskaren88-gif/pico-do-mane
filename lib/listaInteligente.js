import { num, numQtd, limparNome, addDays, daysBetween, todayISO, brl, uid } from './util';
import { chaveNome, resolverCompraNoEstoque, entradaDaCompra } from './estoque';
import { analisarAbastecimento } from './abastecimento';
import { analisarPrecos } from './inteligenciaCompras';
import { dadosDoFornecedor } from './cotacao';

// A LISTA DE COMPRAS QUE PENSA JUNTO.
//
// "Deixe a lista de compras mais inteligente."
//
// O que os dados dela mostraram (dez/2026):
//   - 51 dos 52 itens da lista dela foram só MARCADOS como comprados — quase
//     nunca "lançados". O formulário que abria a cada toque no quadradinho era
//     um passo a mais toda vez.
//   - só 8 de 52 tinham quantidade. "Quanto?" é a pergunta que ela não para
//     pra responder digitando.
//   - 52 itens, 40 nomes diferentes: ela repõe SEMPRE as mesmas coisas. E 43
//     produtos têm um ritmo de compra (3 vezes ou mais em 4 meses).
//   - o app já sabia o que acabou no estoque, quanto sai por semana e quem
//     vende mais barato — mas cada coisa numa tela, e a lista não usava nada.
//
// Então a lista passa a:
//   - SUGERIR o que falta: o que acabou ou está acabando no estoque e o que
//     ela costuma comprar e já passou da hora;
//   - dizer QUANTO: pelo consumo do estoque, ou o mesmo da última compra;
//   - mostrar o que se sabe de cada item: quanto tem, quanto dura, onde sai
//     mais barato;
//   - separar por ONDE COMPRAR e montar a mensagem do pedido;
//   - entender uma frase com vários itens ("2 fardos de heineken, limão e
//     gelo") e não repetir o que já está na lista.
//
// Sem banco e sem tela: dá pra conferir sozinho.

const JANELA_RITMO = 120;   // dias olhados pra achar o ritmo de compra
const MIN_VEZES = 3;        // compras (em dias diferentes) pra ter ritmo
const JANELA_FREQ = 90;     // "compras de sempre": as dos últimos 3 meses
const MIN_FREQ = 2;
const MAX_FREQ = 12;
export const ADIAR_DIAS = 7; // "agora não" esconde a sugestão por uma semana

const lista = (a) => (Array.isArray(a) ? a : []);
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const fmt = (v) => Number(r1(v)).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ddmm = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const ehISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const capitalizar = (s) => { const t = limparNome(s); return t ? t[0].toLocaleUpperCase('pt-BR') + t.slice(1) : t; };
const porUn = (u) => (u ? `/${u}` : '');

// O dia (em Floripa) de um carimbo de tempo — o "compradoEm" da lista.
const FMT_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const diaDoCarimbo = (ms) => { const d = new Date(Number(ms)); return isNaN(d.getTime()) ? '' : FMT_DIA.format(d); };

// "Limões" e "limão" são a mesma coisa na lista. Plural simples do português,
// palavra por palavra, só pra comparar (nunca pra mostrar).
export function singular(chave) {
  return String(chave || '').split(' ').map((w) => {
    if (w.length <= 3 || /\d/.test(w)) return w;
    if (/[oa]es$/.test(w)) return `${w.slice(0, -3)}ao`;   // limoes, paes -> limao, pao
    if (/eis$/.test(w)) return `${w.slice(0, -3)}el`;      // papeis -> papel
    if (/[rz]es$/.test(w)) return w.slice(0, -2);          // colheres -> colher
    if (/s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }).join(' ');
}
export const chaveSimples = (nome) => singular(chaveNome(nome));

// Qual produto é este nome? O item do estoque (pelo mesmo caminho que a nota
// usa pra dar entrada) ou, sem item, o nome no singular.
function criarResolver(estoque) {
  const itens = lista(estoque);
  const cache = new Map();
  return (nome, estoqueId = '') => {
    const k = `${estoqueId || ''}|${chaveNome(nome)}`;
    if (!cache.has(k)) {
      let item = null;
      const r = resolverCompraNoEstoque({ produto: nome, estoqueId }, itens);
      if (r) item = r.item;
      else if (!estoqueId) {
        const s = chaveSimples(nome);
        const cands = itens.filter((it) => it && chaveSimples(it.nome) === s);
        if (cands.length === 1) item = cands[0];
      }
      cache.set(k, item ? { chave: `i:${item.id}`, item } : { chave: `p:${chaveSimples(nome)}`, item: null });
    }
    return cache.get(k);
  };
}

// ---------------------------------------------------------------- a frase

const NUM_PALAVRA = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20, trinta: 30, meia: 0.5, meio: 0.5 };
const UNIDADES = [
  [/^(?:un|und|unid|unidades?)$/, 'un'],
  [/^(?:kg|kgs|quilos?|kilos?)$/, 'kg'],
  [/^(?:g|gr|grs|gramas?)$/, 'g'],
  [/^(?:l|lt|lts|litros?)$/, 'L'],
  [/^ml$/, 'ml'],
  [/^(?:cx|cxs|caixas?)$/, 'cx'],
  [/^(?:fd|fds|fardos?)$/, 'fardo'],
  [/^(?:pct|pcts|pc|pacotes?)$/, 'pct'],
  [/^sacos?$/, 'saco'],
  [/^(?:grf|garrafas?)$/, 'garrafa'],
  [/^latas?$/, 'lata'],
  [/^duzias?$/, 'dúzia'],
  [/^bandejas?$/, 'bandeja'],
  [/^macos?$/, 'maço'],
  [/^potes?$/, 'pote'],
  [/^gal(?:ao|oes)$/, 'galão'],
  [/^rolos?$/, 'rolo'],
  [/^pecas?$/, 'peça'],
  [/^vidros?$/, 'vidro'],
  [/^bisnagas?$/, 'bisnaga'],
  [/^cartelas?$/, 'cartela'],
];
const MEDIDAS = new Set(['kg', 'g', 'L', 'ml']);
const semAcento = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export function unidadeDaPalavra(w) {
  const k = semAcento(w).replace(/\.$/, '');
  for (const [re, u] of UNIDADES) if (re.test(k)) return u;
  return '';
}
// "2", "1,5", "dois" — e devolve o número como ela escreveria.
function lerNumero(w) {
  const k = semAcento(w);
  if (/^\d+(?:[.,]\d+)?$/.test(k)) return { valor: numQtd(k), txt: k.replace('.', ',') };
  if (NUM_PALAVRA[k] != null) return { valor: NUM_PALAVRA[k], txt: NUM_PALAVRA[k] === 0.5 ? k : String(NUM_PALAVRA[k]) };
  return null;
}

// Um pedaço da frase: "2 fardos de heineken" -> 2 fardos + heineken.
function lerParte(texto) {
  const s = limparNome(texto).replace(/[.!?]+$/, '').trim();
  const w = s.split(' ').filter(Boolean);
  if (!w.length) return { nome: '', quantidade: '' };
  // Quantidade NA FRENTE: "2 fardos de heineken", "3kg de carne", "uma caixa
  // de limão", "10 limões", "meio kg de queijo".
  let n = lerNumero(w[0]);
  let unidadeTxt = '';
  let i = 1;
  if (!n) {
    const colado = /^(\d+(?:[.,]\d+)?)([a-zA-ZçÇ]+)$/.exec(w[0]);
    if (colado && unidadeDaPalavra(colado[2])) { n = { valor: numQtd(colado[1]), txt: colado[1].replace('.', ',') }; unidadeTxt = colado[2].toLowerCase(); }
  } else if (w[1] && unidadeDaPalavra(w[1])) { unidadeTxt = w[1].toLowerCase().replace(/\.$/, ''); i = 2; }
  if (n) {
    if (w[i] && /^(?:de|do|da|dos|das)$/i.test(w[i])) i++;
    const nome = w.slice(i).join(' ');
    // "2 kg" sozinho não é item; "meia" sozinha também não.
    if (nome && !(n.valor === 0.5 && !unidadeTxt)) return { nome, quantidade: [n.txt, unidadeTxt].filter(Boolean).join(' ') };
  }
  // Quantidade NO FIM, só com embalagem: "heineken 2 fardos", "gelo 10 sacos",
  // "carvão x3". Medida no fim fica no nome: "Coca 2L" é o produto.
  const fim = /^(.+?)\s+(?:x\s*)?(\d+(?:[.,]\d+)?)\s*([a-zA-Zçãõ]+)?$/i.exec(s);
  if (fim) {
    const u = fim[3] ? unidadeDaPalavra(fim[3]) : '';
    const comX = /\sx\s*\d/i.test(s);
    if ((u && !MEDIDAS.has(u)) || (comX && !fim[3])) return { nome: fim[1], quantidade: [fim[2].replace('.', ','), u ? fim[3].toLowerCase() : ''].filter(Boolean).join(' ') };
  }
  return { nome: s, quantidade: '' };
}

// Os nomes que o app já conhece, do jeito certo de escrever (e a categoria):
// o estoque manda, depois as notas e as cotações.
export function nomesConhecidos({ estoque = [], compras = [], cotacoes = [] } = {}) {
  const m = new Map();
  const cat = (c) => (c && c !== 'Sem cotação' ? c : '');
  const poe = (n, categoria) => {
    const k = chaveSimples(n);
    if (!k) return;
    if (!m.has(k)) m.set(k, { nome: limparNome(n), categoria: cat(categoria) });
    else if (!m.get(k).categoria && cat(categoria)) m.get(k).categoria = cat(categoria);
  };
  for (const it of lista(estoque)) if (it && !it.arquivado) poe(it.nome, it.categoria);
  for (const c of [...lista(compras)].sort((a, b) => String((b && b.data) || '').localeCompare(String((a && a.data) || '')))) if (c) poe(c.produto, c.categoria);
  for (const c of lista(cotacoes)) if (c) poe(c.produto, c.categoria);
  return m;
}

// "Comprar 2 fardos de heineken, limão e gelo" -> três itens.
export function entenderItens(texto, conhecidos = new Map()) {
  let t = limparNome(texto);
  // O que o ditado põe na frente e não é produto.
  t = t.replace(/^(?:(?:tem que|tenho que|preciso|precisa|precisamos)\s+(?:de\s+)?)?(?:comprar|repor|pegar)\s+/i, '')
    .replace(/^(?:falta(?:m|ndo)?|acabou|acabaram)\s+(?:(?:o|a|os|as)\s+)?/i, '');
  const conhecido = (s) => conhecidos.has(chaveSimples(lerParte(s).nome));
  const partes = [];
  for (const b of t.split(/[,;\n]+|\s+\+\s+/).map(limparNome).filter(Boolean)) {
    // "limão e gelo" são dois — a não ser que o nome inteiro já exista
    // ("Pão de alho e ervas").
    if (/\s+e\s+/i.test(b) && !conhecido(b)) partes.push(...b.split(/\s+e\s+/i).map(limparNome).filter(Boolean));
    else partes.push(b);
  }
  const out = [];
  for (const p of partes) {
    const { nome, quantidade } = lerParte(p);
    const limpo = limparNome(nome).replace(/^(?:o|a|os|as)\s+/i, '');
    if (!limpo) continue;
    const c = conhecidos.get(chaveSimples(limpo));
    out.push({ nome: c ? c.nome : capitalizar(limpo), quantidade, categoria: c ? c.categoria : '' });
  }
  return out;
}

// Põe na lista sem repetir: o que já está em aberto (pelo mesmo produto, até
// com nome diferente — "heineken" e "Heineken long neck") só ganha a
// quantidade nova.
export function juntarNaLista(itens, novos, { estoque = [], agora = Date.now() } = {}) {
  const resolver = criarResolver(estoque);
  const abertos = new Map();
  for (const it of lista(itens)) if (it && !it.comprado && it.nome) abertos.set(resolver(it.nome).chave, it.id);
  let atual = [...lista(itens)];
  const frente = [];
  const adicionados = [];
  const jaTinha = [];
  for (const n of lista(novos)) {
    if (!n || !limparNome(n.nome)) continue;
    const k = resolver(n.nome).chave;
    const q = limparNome(n.quantidade);
    if (abertos.has(k)) {
      const id = abertos.get(k);
      const velho = [...frente, ...atual].find((x) => x.id === id);
      const muda = q && limparNome(velho && velho.quantidade) !== q;
      if (muda) {
        frente.forEach((x, i) => { if (x.id === id) frente[i] = { ...x, quantidade: q }; });
        atual = atual.map((x) => (x.id === id ? { ...x, quantidade: q } : x));
      }
      jaTinha.push({ nome: velho ? velho.nome : n.nome, quantidade: muda ? q : '' });
      continue;
    }
    const novo = { id: uid(), nome: limparNome(n.nome), quantidade: q, categoria: n.categoria || '', comprado: false, criadoEm: agora };
    abertos.set(k, novo.id);
    frente.push(novo);
    adicionados.push(novo.nome);
  }
  return { itens: [...frente, ...atual], adicionados, jaTinha };
}

// ---------------------------------------------------------------- o que se sabe

function montarHistorico({ compras, listas, resolver, hoje }) {
  const h = new Map();
  const desde = addDays(hoje, -365);
  const pega = (r, nome, dia) => {
    if (!h.has(r.chave)) h.set(r.chave, { chave: r.chave, item: r.item, nome: '', nomeDia: '', categoria: '', datas: new Set(), notas: [] });
    const g = h.get(r.chave);
    // O nome que aparece: o do estoque; sem item, o mais recente que ela usou.
    if (r.item) g.nome = limparNome(r.item.nome);
    else if (!g.nome || dia > g.nomeDia) { g.nome = capitalizar(nome); g.nomeDia = dia; }
    return g;
  };
  for (const c of lista(compras)) {
    if (!c || !c.produto || !ehISO(c.data) || c.data < desde || c.data > hoje) continue;
    // Parcela 2/3, 3/3…: é pagamento da mesma compra, não outra compra.
    const parc = /^(\d+)\/(\d+)$/.exec(String(c.parcela || ''));
    if (parc && Number(parc[1]) > 1) continue;
    const g = pega(resolver(c.produto, c.estoqueId === 'nenhum' ? '' : c.estoqueId), c.produto, c.data);
    g.datas.add(c.data);
    g.notas.push(c);
    if (!g.categoria && c.categoria && c.categoria !== 'Sem cotação') g.categoria = c.categoria;
  }
  // O que ela só marcou como comprado na lista também é compra: é o jeito
  // que ela mais usa.
  for (const it of listas) {
    if (!it || !it.comprado || !it.compradoEm || !it.nome) continue;
    const d = diaDoCarimbo(it.compradoEm);
    if (!d || d < desde || d > hoje) continue;
    const g = pega(resolver(it.nome), it.nome, d);
    g.datas.add(d);
    if (!g.categoria && it.categoria) g.categoria = it.categoria;
  }
  for (const g of h.values()) {
    g.notas.sort((a, b) => b.data.localeCompare(a.data));
    if (!g.categoria && g.item && g.item.categoria) g.categoria = g.item.categoria;
  }
  return h;
}

// De quanto em quanto tempo ela compra. null sem compras suficientes.
export function ritmoDeCompra(datas, hoje = todayISO()) {
  const ds = [...new Set(lista([...(datas || [])]))].filter((d) => ehISO(d) && d >= addDays(hoje, -JANELA_RITMO) && d <= hoje).sort();
  if (ds.length < MIN_VEZES) return null;
  const gaps = [];
  for (let i = 1; i < ds.length; i++) gaps.push(daysBetween(ds[i - 1], ds[i]));
  const intervalo = Math.max(1, Math.round(mediana(gaps)));
  const ultima = ds[ds.length - 1];
  return { vezes: ds.length, intervalo, ultima, desde: daysBetween(ultima, hoje) };
}
// Passou da hora — mas não tanto a ponto de ela ter parado de comprar.
const passouDaHora = (r) => !!r && r.desde >= r.intervalo && r.desde <= Math.max(r.intervalo * 3, r.intervalo + 10);
const frasePasso = (r) => `${r.intervalo <= 1 ? 'Compras quase todo dia' : `Compras a cada uns ${r.intervalo} dias`}; a última foi há ${r.desde} ${r.desde === 1 ? 'dia' : 'dias'}`;

function arredondar(q, unidade) {
  if (unidade === 'kg' || unidade === 'L') return Math.ceil(q * 2) / 2;
  if (unidade === 'g' || unidade === 'ml') return Math.ceil(q / 50) * 50;
  return Math.ceil(q - 0.0001);
}

// Quanto comprar: o que cobre o consumo até a próxima compra (pelo estoque)
// ou, sem consumo medido, o mesmo da última vez.
function quantoComprar({ item, abast, ritmo, notas }) {
  if (item && abast && abast.usoSemana > 0) {
    const unidade = item.unidade || 'un';
    const dias = ritmo ? Math.min(30, Math.max(3, ritmo.intervalo)) : 7;
    const alvo = Math.max(num(item.minimo) || 0, (abast.usoSemana / 7) * dias);
    const falta = alvo - Math.max(0, num(abast.saldo));
    if (falta > 0) return { texto: `${fmt(arredondar(falta, unidade))} ${unidade}`, motivo: `dá pra uns ${dias} dias` };
  }
  // Sem consumo medido, mas com mínimo: o que falta pra chegar nele.
  if (item && num(item.minimo) > 0 && num(item.saldo) < num(item.minimo)) {
    const unidade = item.unidade || 'un';
    return { texto: `${fmt(arredondar(num(item.minimo) - Math.max(0, num(item.saldo)), unidade))} ${unidade}`, motivo: 'pra chegar no mínimo' };
  }
  const n = lista(notas)[0];
  if (n) {
    if (item) {
      const e = entradaDaCompra(n, item);
      if (e && !e.erro && e.qtd > 0) return { texto: `${fmt(e.qtd)} ${item.unidade || 'un'}`, motivo: 'o mesmo da última compra' };
    }
    const q = numQtd(n.qtdCompra || n.quantidade);
    if (q > 0) return { texto: fmt(q), motivo: 'o mesmo da última compra' };
  }
  return null;
}

function textoDoEstoque(e) {
  if (!e) return null;
  if (e.nivel === 'comprar') return { nivel: 'comprar', texto: 'Acabou no estoque' };
  if (e.nivel === 'acabando') return { nivel: 'acabando', texto: e.motivo };
  if (e.nivel === 'parado') return { nivel: 'parado', texto: 'Zerado no estoque' };
  if (e.nivel === 'ok') return { nivel: 'ok', texto: `No estoque: ${fmt(e.saldo)} ${e.unidade}${e.dias != null ? ` (dá uns ${e.dias} ${e.dias === 1 ? 'dia' : 'dias'})` : ''}` };
  return null;
}

function textoDoPreco(a) {
  if (!a || !a.melhor) return null;
  const m = a.melhor;
  const fonte = m.fonte === 'nota' ? `pagaste em ${ddmm(m.data)}` : `cotado em ${ddmm(m.data)}`;
  if (a.ultima && a.pctMaisCaro > 0) {
    return { maisBarato: true, texto: `Mais barato no ${m.fornecedor}: ${brl(m.unit)}${porUn(a.unidade)} (${fonte}), ${a.pctMaisCaro}% abaixo do que pagaste no ${a.ultima.fornecedor}` };
  }
  return { maisBarato: false, texto: `${brl(m.unit)}${porUn(a.unidade)} no ${m.fornecedor} (${fonte})` };
}

// A quantidade escrita está na mesma unidade do preço? Só aí dá pra somar.
function mesmaUnidade(quantidade, unidadeDoPreco) {
  const palavra = limparNome(quantidade).replace(/^[\d.,\s]+/, '').split(' ')[0] || '';
  if (!palavra) return true;
  const u = unidadeDaPalavra(palavra);
  return !!u && !!unidadeDoPreco && u.toLowerCase() === String(unidadeDoPreco).toLowerCase();
}

export function analisarLista({
  itens = [], outraLista = [], estoque = [], compras = [], cotacoes = [], fichas = [], cardapio = [],
  hoje = todayISO(), adiados = {}, sugerir = true,
} = {}) {
  const resolver = criarResolver(estoque);
  const abast = analisarAbastecimento({ itens: estoque, fichas, cardapio, hoje });
  const abastPorId = new Map();
  for (const g of ['comprar', 'acabando', 'parado', 'escondido', 'ok']) for (const e of abast[g]) abastPorId.set(String(e.id), e);
  const precos = new Map();
  for (const a of analisarPrecos({ compras, cotacoes, estoque, hoje })) {
    // "Guardanapo" e "guardanapos" sem item de estoque são o mesmo produto
    // aqui; fica o que tem a compra mais recente.
    const k = a.chave.startsWith('i:') ? a.chave : `p:${singular(a.chave.slice(2))}`;
    const recente = (x) => (x.ultima && x.ultima.data) || x.melhor.data || '';
    const antes = precos.get(k);
    if (!antes || recente(a) > recente(antes)) precos.set(k, a);
  }
  const hist = montarHistorico({ compras, listas: [...lista(itens), ...lista(outraLista)], resolver, hoje });

  // ---- cada item da lista
  const info = new Map();
  for (const it of lista(itens)) {
    if (!it || !it.id) continue;
    const r = resolver(it.nome || '');
    const e = r.item ? abastPorId.get(String(r.item.id)) : null;
    const a = precos.get(r.chave) || null;
    const h = hist.get(r.chave) || null;
    const ultimaNota = h && h.notas[0] ? h.notas[0] : null;
    const fornecedor = limparNome(it.fornecedor) || (a ? a.melhor.fornecedor : '') || (ultimaNota ? limparNome(ultimaNota.fornecedor) : '');
    const q = numQtd(it.quantidade);
    const subtotal = a && q > 0 && mesmaUnidade(it.quantidade, a.unidade) ? Math.round(q * a.melhor.unit * 100) / 100 : 0;
    info.set(it.id, {
      chave: r.chave,
      item: r.item,
      estoque: textoDoEstoque(e),
      preco: textoDoPreco(a),
      fornecedor,
      subtotal,
      sugestaoQtd: limparNome(it.quantidade) ? null : quantoComprar({ item: r.item, abast: e, ritmo: h ? ritmoDeCompra(h.datas, hoje) : null, notas: h ? h.notas : [] }),
      ultimaNota,
    });
  }

  // ---- onde comprar: um pedido por fornecedor
  const abertos = lista(itens).filter((it) => it && it.id && !it.comprado);
  const porForn = new Map();
  for (const it of abertos) {
    const inf = info.get(it.id);
    const f = inf.fornecedor || 'A definir';
    const k = f === 'A definir' ? '~' : chaveNome(f);
    if (!porForn.has(k)) porForn.set(k, { fornecedor: f, definido: f !== 'A definir', itens: [], total: 0, comPreco: 0, ...(f !== 'A definir' ? dadosDoFornecedor(cotacoes, f) : { prazoPag: 0, minPedido: 0, prazoEntrega: 0 }) });
    const g = porForn.get(k);
    g.itens.push(it);
    if (inf.subtotal > 0) { g.total = Math.round((g.total + inf.subtotal) * 100) / 100; g.comPreco += 1; }
  }
  const grupos = [...porForn.values()]
    .sort((a, b) => (a.definido === b.definido ? (b.itens.length - a.itens.length) || a.fornecedor.localeCompare(b.fornecedor, 'pt-BR') : a.definido ? -1 : 1))
    .map((g) => ({
      ...g,
      abaixoDoMinimo: g.minPedido > 0 && g.total > 0 && g.total < g.minPedido,
      mensagem: `Olá! Segue o pedido:\n${g.itens.map((i) => `• ${limparNome(i.quantidade) ? `${limparNome(i.quantidade)} ` : ''}${limparNome(i.nome)}`).join('\n')}\nPode me confirmar o valor e a entrega? Valeu!`,
    }));

  // ---- o que falta e não está na lista
  const naLista = new Set([...lista(itens), ...lista(outraLista)].filter((it) => it && !it.comprado && it.nome).map((it) => resolver(it.nome).chave));
  const adiado = (k) => !!(adiados && adiados[k] && adiados[k] >= hoje);
  const sug = new Map();
  if (sugerir) {
    const doEstoque = (e, tipo, prioridade) => {
      const k = `i:${e.id}`;
      if (naLista.has(k) || adiado(k) || sug.has(k)) return;
      const motivo = tipo === 'acabou' ? `Acabou no estoque${e.pratos.length ? ` · entra em ${e.pratos.length === 1 ? '1 prato' : `${e.pratos.length} pratos`}` : ''}` : e.motivo;
      sug.set(k, { chave: k, tipo, prioridade, nome: e.nome, motivo, itemId: e.id, peso: e.pratos.length * 1000 + e.usoSemana });
    };
    for (const e of abast.comprar) doEstoque(e, 'acabou', 0);
    for (const e of abast.acabando) doEstoque(e, 'acabando', 1);
    for (const g of hist.values()) {
      const r = ritmoDeCompra(g.datas, hoje);
      if (!passouDaHora(r)) continue;
      if (g.item) {
        if (g.item.arquivado) continue;
        const e = abastPorId.get(String(g.item.id));
        // O estoque diz que tem: confia no estoque. (O "parado" fica: zerado
        // sem saída registrada, mas se ela compra toda semana, é usado.)
        if (e && (e.nivel === 'ok' || e.nivel === 'escondido')) continue;
      }
      if (naLista.has(g.chave) || adiado(g.chave)) continue;
      if (sug.has(g.chave)) continue;
      sug.set(g.chave, { chave: g.chave, tipo: 'ritmo', prioridade: 2, nome: g.nome, motivo: frasePasso(r), peso: r.desde / r.intervalo });
    }
  }
  const sugestoes = [...sug.values()]
    .sort((a, b) => (a.prioridade - b.prioridade) || (b.peso - a.peso) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((s) => {
      const item = s.itemId ? lista(estoque).find((x) => x && String(x.id) === String(s.itemId)) : (hist.get(s.chave) || {}).item || null;
      const h = hist.get(s.chave);
      const e = item ? abastPorId.get(String(item.id)) : null;
      const a = precos.get(s.chave);
      const qtd = quantoComprar({ item, abast: e, ritmo: h ? ritmoDeCompra(h.datas, hoje) : null, notas: h ? h.notas : [] });
      const { peso, itemId, ...resto } = s;
      return {
        ...resto,
        quantidade: qtd ? qtd.texto : '',
        qtdMotivo: qtd ? qtd.motivo : '',
        categoria: (item && item.categoria) || (h && h.categoria) || '',
        onde: a ? `${brl(a.melhor.unit)}${porUn(a.unidade)} no ${a.melhor.fornecedor}` : '',
      };
    });

  // ---- compras de sempre: um toque pra pôr
  const sugChaves = new Set(sugestoes.map((s) => s.chave));
  const desdeFreq = addDays(hoje, -JANELA_FREQ);
  const frequentes = [...hist.values()]
    .map((g) => ({ g, n: [...g.datas].filter((d) => d >= desdeFreq).length }))
    .filter(({ g, n }) => n >= MIN_FREQ && g.nome && !naLista.has(g.chave) && !sugChaves.has(g.chave) && !(g.item && g.item.arquivado))
    .sort((a, b) => (b.n - a.n) || a.g.nome.localeCompare(b.g.nome, 'pt-BR'))
    .slice(0, MAX_FREQ)
    .map(({ g, n }) => ({ chave: g.chave, nome: g.nome, categoria: g.categoria || '', vezes: n }));

  return { info, grupos, sugestoes, frequentes };
}
