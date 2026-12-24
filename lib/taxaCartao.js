import { num } from './util';
import { criadoEmMs } from './saldo';
import { esperadoPorForma } from './caixaConferencia';

// A TAXA DA MAQUININHA, DESCONTADA SOZINHA.
//
// "Ali diz que temos mais dinheiro do que de fato temos."
//
// Uma parte era isto: a venda no cartão entra em Receitas pelo valor cheio, mas
// a maquininha fica com um pedaço antes de o dinheiro cair no banco. Ninguém
// lança R$ 12,34 de taxa toda noite, então o app contava com um dinheiro que
// nunca chegou — e a diferença só crescia.
//
// Agora cada caixa lançado em Receitas leva junto a sua despesa "Taxas
// (cartões)", calculada pelo que passou no débito e no crédito daquele caixa.
//
// ONDE MORA: `painel.saldoCfg.taxa` = { ligada, debito, credito, desde, puladas }.
// Nasce desligada: cada bar tem a sua maquininha e a sua taxa, e o sistema não
// pode inventar despesa em quem não pediu.

export const CATEGORIA_TAXA = 'Taxas (cartões)';
export const ORIGEM_TAXA = 'taxa-cartao';
// A tabela da InfinitePay pra quem vende até R$ 20 mil por mês. É só o que já
// vem escrito nos campos; quem manda é o que ela digitar.
export const TAXA_INICIAL = { debito: 1.37, credito: 3.15 };

const arr = (v) => (Array.isArray(v) ? v : []);
const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pct = (v, padrao) => { const n = num(v); return v == null || v === '' || !(n >= 0 && n <= 30) ? padrao : Math.round(n * 1000) / 1000; };
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export const idDaTaxa = (caixaId) => `taxa-${caixaId}`;
export const ehTaxa = (d) => !!d && d.origem === ORIGEM_TAXA;

export function lerTaxa(cfg) {
  const t = (cfg && typeof cfg === 'object' && cfg.taxa && typeof cfg.taxa === 'object') ? cfg.taxa : {};
  return {
    ligada: t.ligada === true,
    debito: pct(t.debito, TAXA_INICIAL.debito),
    credito: pct(t.credito, TAXA_INICIAL.credito),
    desde: DIA.test(String(t.desde || '')) ? t.desde : '',
    puladas: arr(t.puladas).map(String).slice(-400),
  };
}

// Quanto passou na maquininha neste caixa: as contas do dia, o fiado que
// alguém pagou no cartão e o dinheiro trocado por cartão no balcão.
export function cartaoDoCaixa(caixa) {
  const e = esperadoPorForma(caixa, caixa && caixa.entradas, caixa && caixa.fiadoRecebido);
  return { debito: Math.max(0, cent(e['Débito'])), credito: Math.max(0, cent(e['Crédito'])) };
}

export function valorDaTaxa({ debito = 0, credito = 0 } = {}, taxa) {
  return cent(num(debito) * taxa.debito / 100 + num(credito) * taxa.credito / 100);
}

const mesmaBase = (a, b) => !!a && !!b && cent(a.debito) === cent(b.debito) && cent(a.credito) === cent(b.credito);
// Ela corrigiu o valor na mão (olhou no app da maquininha)? Esse é o certo.
const mexidaNaMao = (d) => cent(num(d.valor)) !== cent(num(d.taxaAuto));

export function despesaDaTaxa({ caixa, receita, taxa }) {
  const base = { debito: cent(caixa.debito), credito: cent(caixa.credito) };
  const valor = valorDaTaxa(base, taxa);
  if (!(valor > 0.004)) return null;
  // Nasce com a MESMA hora da receita daquele caixa: se a venda conta no
  // "Quanto eu tenho", a taxa dela conta também; se não conta, nenhuma das duas.
  const ms = criadoEmMs(receita);
  return {
    id: idDaTaxa(caixa.id), criadoEm: new Date(ms || Date.now()).toISOString(),
    data: receita.data, ...(receita.caixaEm ? { caixaEm: receita.caixaEm } : {}),
    categoria: CATEGORIA_TAXA, descricao: 'Taxa da maquininha', valor, obs: '',
    origem: ORIGEM_TAXA, refCaixa: caixa.id, taxaBase: base, taxaAuto: valor,
  };
}

const receitasDeCaixa = (receitas, taxa) => arr(receitas).filter((r) => r && r.refCaixa && r.data && (!taxa.desde || r.data >= taxa.desde));

// FALTA ALGUMA? Pergunta barata, feita só com o que já está na tela, pra não ir
// ao banco à toa toda vez que o app abre.
export function faltaTaxa({ receitas, despesas, cfg } = {}) {
  const taxa = lerTaxa(cfg);
  if (!taxa.ligada) return false;
  const tem = new Set([...arr(despesas).filter(ehTaxa).map((d) => d.refCaixa), ...taxa.puladas]);
  return receitasDeCaixa(receitas, taxa).some((r) => !tem.has(r.refCaixa));
}

// PÕE EM DIA: cria as que faltam, refaz a do caixa que foi corrigido (venda
// cancelada depois de fechar) e tira a do caixa que ela tirou de Receitas.
// `caixas` = [{ id, debito, credito }]. Devolve a lista e a configuração novas,
// ou as mesmas de antes quando não há nada a fazer.
export function porTaxasEmDia({ receitas, despesas, caixas, cfg } = {}) {
  const taxa = lerTaxa(cfg);
  const igual = { despesas, cfg, novas: [], mudou: false };
  if (!taxa.ligada) return igual;
  const porCaixa = new Map(arr(caixas).filter((c) => c && c.id).map((c) => [c.id, c]));
  const receitaDe = new Map(receitasDeCaixa(receitas, taxa).map((r) => [r.refCaixa, r]));
  const puladas = new Set(taxa.puladas);
  let mudou = false;
  const jaTem = new Set();
  const lista = [];
  for (const d of arr(despesas)) {
    if (!ehTaxa(d)) { lista.push(d); continue; }
    if (jaTem.has(d.refCaixa)) { mudou = true; continue; } // nunca duas do mesmo caixa
    jaTem.add(d.refCaixa);
    const cx = porCaixa.get(d.refCaixa);
    if (!cx || mexidaNaMao(d)) { lista.push(d); continue; }
    if (!arr(receitas).some((r) => r && r.refCaixa === d.refCaixa)) { mudou = true; continue; }
    if (mesmaBase(d.taxaBase, cx)) { lista.push(d); continue; }
    mudou = true;
    const valor = valorDaTaxa(cx, taxa);
    if (valor > 0.004) lista.push({ ...d, valor, taxaAuto: valor, taxaBase: { debito: cent(cx.debito), credito: cent(cx.credito) } });
  }
  const novas = [];
  const semCartao = [];
  for (const [id, receita] of receitaDe) {
    if (jaTem.has(id) || puladas.has(id)) continue;
    const cx = porCaixa.get(id);
    if (!cx) continue;
    const d = despesaDaTaxa({ caixa: cx, receita, taxa });
    if (d) novas.push(d); else semCartao.push(id);
  }
  if (!mudou && !novas.length && !semCartao.length) return igual;
  return {
    despesas: mudou || novas.length ? [...novas, ...lista] : despesas,
    // Noite sem cartão nenhum: anota, pra não procurar de novo toda vez.
    cfg: semCartao.length ? comPuladas(cfg, semCartao) : cfg,
    novas, mudou: true,
  };
}

function comPuladas(cfg, ids) {
  const base = (cfg && typeof cfg === 'object') ? cfg : {};
  return { ...base, taxa: { ...(base.taxa || {}), puladas: [...new Set([...lerTaxa(cfg).puladas, ...ids])].slice(-400) } };
}

// ELA APAGOU UMA TAXA: fica anotado, senão ela nasceria de novo sozinha.
export function anotarTaxasApagadas(cfg, antes, depois) {
  const ficou = new Set(arr(depois).filter(ehTaxa).map((d) => d.refCaixa));
  const sumiram = arr(antes).filter((d) => ehTaxa(d) && !ficou.has(d.refCaixa)).map((d) => d.refCaixa);
  return sumiram.length ? comPuladas(cfg, sumiram) : cfg;
}

// A TAXA MUDOU (ou estava errada): refaz as já lançadas a partir de um dia. As
// que ela corrigiu na mão ficam como estão.
export function refazerTaxas(despesas, cfg, aPartirDe) {
  const taxa = lerTaxa(cfg);
  let mudou = false;
  const lista = arr(despesas).map((d) => {
    if (!ehTaxa(d) || !d.taxaBase || mexidaNaMao(d) || (aPartirDe && d.data < aPartirDe)) return d;
    const valor = valorDaTaxa(d.taxaBase, taxa);
    if (valor === cent(num(d.valor)) || !(valor > 0.004)) return d;
    mudou = true;
    return { ...d, valor, taxaAuto: valor };
  });
  return mudou ? lista : despesas;
}

// Quanto a maquininha fica, em média, de uma venda (a previsão usa: prometer o
// valor cheio era prometer dinheiro que não chega).
export function taxaDaVenda(venda, cfg) {
  const taxa = lerTaxa(cfg);
  if (!taxa.ligada || !venda) return 0;
  const pags = Array.isArray(venda.pagamentos) ? venda.pagamentos : (venda.pagamento ? [{ forma: venda.pagamento, valor: venda.total }] : []);
  const soma = (f) => pags.filter((p) => p && p.forma === f).reduce((s, p) => s + num(p.valor), 0);
  return valorDaTaxa({ debito: soma('Débito'), credito: soma('Crédito') }, taxa);
}
