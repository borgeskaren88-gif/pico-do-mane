import { num, limparNome, JUROS_ATRASO } from './util';
import { ancoraDe, criadoEmMs, diaDoCaixa } from './saldo';
import { ehTaxa } from './taxaCartao';

// O QUE PODE ESTAR DEIXANDO O "QUANTO EU TENHO" ERRADO.
//
// "Acho que tem algo errado, ali diz que temos mais dinheiro do que de fato
//  temos."
//
// Pra responder isso foi preciso comparar, na mão, 40 caixas, 190 despesas e
// 440 vendas. O sistema tem tudo isso — então quem compara agora é ele, e a
// tela só mostra o que achou, com o botão que resolve. Quem decide é ela: aqui
// ninguém apaga nem lança nada.
//
// Só olha o que aconteceu DEPOIS da última contagem. O que veio antes já está
// dentro do número que ela contou — por isso contar o dinheiro de verdade
// limpa esta lista inteira.

const arr = (v) => (Array.isArray(v) ? v : []);
const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;

// A MESMA COMANDA FECHADA DUAS VEZES. Duas comandas diferentes nunca abrem no
// mesmo milésimo de segundo na mesma mesa: se a abertura é idêntica, é a mesma.
const cara = (itens) => arr(itens).filter((i) => i && num(i.qtd) > 0)
  .map((i) => `${i.cardapioId || i.nome || ''}|${i.sabor || ''}x${num(i.qtd)}`).sort().join(';');
export const mesmaComanda = (a, b) => !!a && !!b && !a.balcao && !b.balcao && a.id !== b.id
  && ((!!a.comandaId && a.comandaId === b.comandaId)
    || (!!a.abertaEm && a.abertaEm === b.abertaEm && String(a.mesa) === String(b.mesa)));

export function vendasEmDobro(vendas) {
  const grupos = new Map();
  for (const v of arr(vendas)) {
    if (!v || !v.id || v.balcao || !v.abertaEm || v.cancelada) continue;
    const k = `${v.mesa}|${v.abertaEm}|${cent(v.total)}|${cara(v.itens)}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(v);
  }
  const out = [];
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => String(a.fechadaEm || '').localeCompare(String(b.fechadaEm || '')));
    // A primeira é a que vale; as outras são a repetição dela.
    for (const v of g.slice(1)) {
      out.push({
        id: v.id, data: v.data, mesa: String(v.mesa || ''), pulseira: !!v.pulseira, total: cent(v.total),
        primeiraEm: g[0].fechadaEm || '', fechadaEm: v.fechadaEm || '', n: arr(v.itens).length,
        formas: arr(v.pagamentos).filter((p) => p && num(p.valor) > 0).map((p) => p.forma),
      });
    }
  }
  return out;
}

const depoisDe = (caixa, ancora) => {
  if (!ancora) return true;
  if (caixa.dia !== ancora.data) return caixa.dia > ancora.data;
  return String(caixa.fechadoEm || '') > String(ancora.criadoEm || '');
};

// CAIXA FECHADO QUE NÃO FOI PRA RECEITAS. Venda que aconteceu e o financeiro
// não sabe. Se ela lançou na mão (mesmo dia, mesmo valor), não cobra de novo.
export function caixasForaDasReceitas(caixas, receitas) {
  const refs = new Set(arr(receitas).map((r) => r && r.refCaixa).filter(Boolean));
  return arr(caixas).filter((c) => c && c.aLancar > 0.005 && !refs.has(c.id)
    && !arr(receitas).some((r) => r && !r.refCaixa && r.data === c.dia && Math.abs(num(r.valor) - c.aLancar) < 0.01));
}

export const parDe = (a, b) => [a, b].map(String).sort().join('+');

// DESPESAS IGUAIS: mesmo dia, mesmo valor. Pode ser a mesma nota lançada duas
// vezes ou duas contas de verdade — só ela sabe, então a tela mostra as duas.
export function despesasIguais(despesas, { ancora = null, diferentes = [] } = {}) {
  const jaDisse = new Set(arr(diferentes));
  const conta = (d) => !ancora || diaDoCaixa(d) > ancora.data
    || (diaDoCaixa(d) === ancora.data && (criadoEmMs(d) || 0) > (Date.parse(ancora.criadoEm || '') || Infinity));
  const grupos = new Map();
  for (const d of arr(despesas)) {
    if (!d || !d.id || !d.data || !(num(d.valor) >= 20) || ehTaxa(d) || d.categoria === JUROS_ATRASO) continue;
    const k = `${d.data}|${cent(num(d.valor))}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(d);
  }
  const out = [];
  for (const g of grupos.values()) {
    // Tem que ter duas CONTANDO no saldo: se uma já ficou de fora, não há dobro.
    const l = g.filter(conta).sort((a, b) => (criadoEmMs(a) || 0) - (criadoEmMs(b) || 0));
    for (let i = 0; i < l.length; i += 1) {
      for (let j = i + 1; j < l.length; j += 1) {
        const chave = parDe(l[i].id, l[j].id);
        if (jaDisse.has(chave)) continue;
        const linha = (d) => ({ id: d.id, nome: limparNome(d.descricao) || d.categoria || 'Despesa', categoria: d.categoria || '', ligada: !!d.origem });
        out.push({
          chave, data: l[i].data, valor: cent(num(l[i].valor)), itens: [linha(l[i]), linha(l[j])],
          mesmoNome: limparNome(l[i].descricao).toLowerCase() === limparNome(l[j].descricao).toLowerCase(),
        });
      }
    }
  }
  return out.sort((a, b) => Number(b.mesmoNome) - Number(a.mesmoNome) || b.valor - a.valor);
}

// O DINHEIRO QUE SAIU DA GAVETA ENTRE UM CAIXA E OUTRO, sem ficar anotado:
// fechou com R$ 750 e o seguinte abriu com zero. Se foi pro banco, tudo certo.
// Se pagou uma conta, o app não ficou sabendo.
export function saidasDaGaveta(caixas, guardado = new Set()) {
  const l = arr(caixas).filter((c) => c && c.abertoEm).sort((a, b) => a.abertoEm.localeCompare(b.abertoEm));
  const itens = [];
  for (let i = 0; i < l.length - 1; i += 1) {
    const ficou = cent(l[i].gavetaFim);
    const abriu = cent(l[i + 1].saldoInicial);
    if (ficou - abriu >= 20 && !guardado.has(l[i].id)) itens.push({ id: l[i].id, de: l[i].dia, ate: l[i + 1].dia, ficou, abriu, saiu: cent(ficou - abriu) });
  }
  return { itens: itens.reverse(), total: cent(itens.reduce((s, x) => s + x.saiu, 0)) };
}

const REPASSE = /\b10\s*%|gorjeta|taxa de servi|servi[cç]o d[oe]s? gar/i;

export function pontosPraConferir({ receitas = [], despesas = [], conferencias = [], caixas = [], abertos = [], repetidas = [], cfg = null, hoje } = {}) {
  const ancora = ancoraDe(conferencias, hoje);
  const valem = arr(caixas).filter((c) => c && depoisDe(c, ancora));
  const noPeriodo = (d) => d && d.data && (!ancora || diaDoCaixa(d) > ancora.data);
  const caixasFora = caixasForaDasReceitas(valem, receitas);
  const iguais = despesasIguais(despesas, { ancora, diferentes: cfg && cfg.diferentes });
  const dobro = arr(repetidas).filter((v) => !ancora || v.data > ancora.data);
  // O que ela já respondeu não se pergunta de novo: "tá guardado" vale pros dias
  // daquela lista; "os 10% ficam pro bar" vale sempre.
  const guardado = new Set(arr(cfg && cfg.gavetaOk));
  const gaveta = saidasDaGaveta([...valem, ...arr(abertos)], guardado);
  const servico = cfg && cfg.servicoDoBar ? 0 : cent(valem.reduce((s, c) => s + num(c.servico), 0));
  const repassado = cent(arr(despesas).filter((d) => noPeriodo(d) && REPASSE.test(`${d.descricao || ''} ${d.obs || ''}`)).reduce((s, d) => s + num(d.valor), 0));
  return {
    ancora, caixasFora, iguais, dobro, gaveta, servico, repassado,
    resolver: caixasFora.length + iguais.length + dobro.length,
  };
}

// O caixa resumido, do jeito que a tela precisa (o servidor manda assim: sem
// nome de cliente, sem extrato, sem o que cada um contou).
export function resumirCaixa(c, { dia, cartao }) {
  return {
    id: c.id, dia, abertoEm: c.abertoEm || '', fechadoEm: c.fechadoEm || '', aberto: !!c.aberto,
    saldoInicial: cent(num(c.saldoInicial)),
    gavetaFim: cent(c.contado != null ? num(c.contado) : num(c.dinheiroFinal)),
    aLancar: cent(Math.max(0, num(c.recebido) - num(c.fiadoRecebido && c.fiadoRecebido.total))),
    servico: cent(num(c.servico)), debito: cartao.debito, credito: cartao.credito,
  };
}

// A receita de um caixa fechado. Uma só receita (de bolo), usada pela tela do
// Caixa e pela do saldo: as duas têm que lançar igualzinho.
export const receitaDoCaixa = ({ id, dia, aLancar }, novoId) => ({
  id: novoId, criadoEm: new Date().toISOString(), data: dia, categoria: 'Caixa',
  descricao: 'Fechamento do caixa', valor: aLancar, obs: '', refCaixa: id,
});
