import { num, ymOf } from './util';

// QUANTO DEVERIA TER NO CAIXA HOJE.
//
// "Mês passado estava com saldo final de 300,00, aí virou o mês e fica tudo
// zerado no Dashboard, e eu acho isso ótimo, porém no final das contas eu não
// sei quanto eu deveria ter em caixa."
//
// O Dashboard conta o MÊS, e tem que contar mesmo: é como ela sabe se este mês
// está indo bem. Mas o dinheiro não zera na virada — os R$ 300 que sobraram em
// outubro continuaram na gaveta no dia 1º de novembro. Faltava o número que
// atravessa os meses.
//
// POR QUE NÃO SOMAR TUDO DESDE O COMEÇO:
//
// Porque isso só daria certo se cada centavo que entrou e saiu na vida do bar
// estivesse lançado aqui, desde o primeiro dia. Não está, e nunca vai estar —
// ela começou a usar o PicoOS no meio do caminho, e sempre vai haver o dia em
// que alguém pagou algo e esqueceu de anotar. Um número errado com cara de
// certo é pior que número nenhum: ela confere, não bate, e para de acreditar.
//
// Então a conta parte de uma ÂNCORA: o dia em que ela contou o dinheiro e
// disse quanto tinha. Dali pra frente é só somar o que entrou e tirar o que
// saiu.
//
//     deveria ter = o que ela contou na última conferência
//                   + tudo que entrou depois
//                   − tudo que saiu depois
//
// E isso se conserta sozinho: cada conferência nova vira a âncora, e o erro
// acumulado volta a zero. A diferença encontrada é informação, não fracasso —
// é ela que mostra a despesa que ninguém lançou.
//
// AQUI ENTRA TUDO, ao contrário do DRE. Empréstimo que entrou, equipamento que
// ela comprou, lucro que ela tirou pra si: nada disso é resultado da operação,
// mas tudo isso MEXEU NO DINHEIRO. A pergunta aqui não é "o bar deu lucro?",
// é "quanto tem na mão?".

const n2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const arr = (v) => (Array.isArray(v) ? v : []);

// A conferência que vale: a mais recente que já aconteceu. Data no futuro é
// erro de digitação e não pode virar âncora — jogaria o saldo pro espaço.
export function ancoraDe(conferencias, hoje) {
  return arr(conferencias)
    .filter((c) => c && c.data && c.valor != null && c.data <= hoje)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.criadoEm || '').localeCompare(String(b.criadoEm || '')))
    .pop() || null;
}

// QUANDO O LANÇAMENTO FOI CRIADO, em milissegundos.
//
// Usa o `criadoEm` quando existe. Os lançamentos mais antigos não têm, mas o
// id deles nasce do relógio (uid() = hora em base 36 + sorteio), então a hora
// em que foram digitados está escrita ali mesmo. Quando nem isso dá, devolve
// null — e quem pergunta trata como "não sei", nunca como "agora".
export function criadoEmMs(item) {
  if (!item) return null;
  const direto = Date.parse(item.criadoEm || '');
  if (Number.isFinite(direto)) return direto;
  const m = /^([0-9a-z]{8})[0-9a-z]{2,8}$/.exec(String(item.id || ''));
  if (!m) return null;
  const ms = parseInt(m[1], 36);
  return ms > Date.UTC(2020, 0, 1) && ms < Date.UTC(2100, 0, 1) ? ms : null;
}

// O DIA EM QUE O DINHEIRO MEXEU. Quase sempre é a data do lançamento. Mas uma
// conta de 04/11 paga HOJE tem data de competência 04/11 (é isso que o relatório
// do mês usa) e o dinheiro saiu hoje: `caixaEm` diz isso SEM mexer na data. Só a
// conta do caixa lê este campo.
export const diaDoCaixa = (d) => String((d && (d.caixaEm || d.data)) || '');

// ENTRA NA CONTA? — a regra que decide, pra cada lançamento.
//
//   - data DEPOIS do dia da conferência: entra (aconteceu depois de contar).
//   - data ANTES do dia da conferência: fica de fora (a contagem já inclui).
//   - data IGUAL ao dia da conferência: a data sozinha não diz se foi antes ou
//     depois de contar. Antes, era tudo "antes" — e quem conferia de manhã e
//     lançava as despesas do dia via o número parado. Agora o carimbo de quando
//     o lançamento foi DIGITADO decide: digitado depois da conferência entra;
//     digitado antes, ou sem carimbo (lançamento antigo), fica de fora como sempre.
function entraNaConta(d, ancora, ancoraMs) {
  if (!ancora) return true;
  const dia = diaDoCaixa(d);
  if (dia > ancora.data) return true;
  if (dia === ancora.data && Number.isFinite(ancoraMs)) return (criadoEmMs(d) || 0) > ancoraMs;
  return false;
}

export function saldoDoBar({ receitas = [], despesas = [], conferencias = [], hoje } = {}) {
  const ancora = ancoraDe(conferencias, hoje);
  const ancoraMs = ancora ? Date.parse(ancora.criadoEm || '') : NaN;
  const conta = (lista) => n2(arr(lista)
    .filter((d) => d && d.data && diaDoCaixa(d) <= hoje && entraNaConta(d, ancora, ancoraMs))
    .reduce((s, d) => s + num(d.valor), 0));

  const entrou = conta(receitas);
  const saiu = conta(despesas);
  const base = ancora ? n2(ancora.valor) : 0;

  // OS QUE FICARAM DE FORA SEM ELA SABER.
  //
  // "Eu lanço despesa e o valor que eu tenho não diminui." Um lançamento digitado
  // DEPOIS de contar, mas com data de ANTES da conferência, não entra: a contagem
  // já inclui o que aconteceu até ali. Certo se o dinheiro já tinha saído antes de
  // contar, errado se saiu depois. A conta não tem como saber qual dos dois — mas
  // pode DIZER que ignorou, e quanto. Antes ela sumia em silêncio.
  const deFora = (lista, tipo) => (ancora && Number.isFinite(ancoraMs)
    ? arr(lista)
      .filter((d) => d && d.data && diaDoCaixa(d) < ancora.data && (criadoEmMs(d) || 0) > ancoraMs)
      .map((d) => ({ tipo, id: d.id, data: d.data, descricao: String(d.descricao || d.categoria || '').trim(), valor: n2(num(d.valor)) }))
    : []);
  const ficaramDeFora = [...deFora(receitas, 'receita'), ...deFora(despesas, 'despesa')]
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));

  return {
    ficaramDeFora,
    foraSaiu: n2(ficaramDeFora.filter((x) => x.tipo === 'despesa').reduce((t, x) => t + x.valor, 0)),
    foraEntrou: n2(ficaramDeFora.filter((x) => x.tipo === 'receita').reduce((t, x) => t + x.valor, 0)),
    // Dinheiro não fica negativo na gaveta: conferência negativa é número
    // digitado do que o app mostrava, não contagem.
    ancoraNegativa: !!ancora && num(ancora.valor) < 0,
    ancora,
    desde: ancora ? ancora.data : null,
    base,
    entrou,
    saiu,
    esperado: n2(base + entrou - saiu),
    // Sem âncora o número existe, mas vale o que valem os lançamentos: tudo.
    // A tela precisa saber disso pra não apresentar chute como certeza.
    semAncora: !ancora,
  };
}

// O histórico, do mais novo pro mais velho, já com a diferença de cada vez.
// A diferença é o que interessa de verdade: uma conferência que fecha certo é
// um alívio; três seguidas faltando R$ 50 é um problema com nome e endereço.
export function historicoConferencias(conferencias) {
  return arr(conferencias)
    .filter((c) => c && c.data)
    .map((c) => ({ ...c, diferenca: n2(num(c.valor) - num(c.esperado)) }))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
}

// O que sobrou no fim de cada mês fechado, pra ela ver a linha do tempo que o
// Dashboard zera. Parte da âncora e vai somando mês a mês.
export function porMes({ receitas = [], despesas = [], conferencias = [], hoje, quantos = 6 } = {}) {
  const ancora = ancoraDe(conferencias, hoje);
  const ancoraMs = ancora ? Date.parse(ancora.criadoEm || '') : NaN;
  const vale = (d) => d && d.data && diaDoCaixa(d) <= hoje && entraNaConta(d, ancora, ancoraMs);
  const meses = [...new Set([...arr(receitas), ...arr(despesas)].filter(vale).map((d) => ymOf(diaDoCaixa(d))))].sort();

  let acumulado = ancora ? n2(ancora.valor) : 0;
  const linhas = meses.map((m) => {
    const ent = n2(arr(receitas).filter((r) => vale(r) && ymOf(diaDoCaixa(r)) === m).reduce((s, r) => s + num(r.valor), 0));
    const sai = n2(arr(despesas).filter((d) => vale(d) && ymOf(diaDoCaixa(d)) === m).reduce((s, d) => s + num(d.valor), 0));
    acumulado = n2(acumulado + ent - sai);
    return { mes: m, entrou: ent, saiu: sai, doMes: n2(ent - sai), acumulado };
  });
  return linhas.slice(-quantos).reverse();
}
