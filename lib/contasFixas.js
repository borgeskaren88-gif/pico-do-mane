import { num, limparNome, ymOf, todayISO, addDays } from './util';

// AS CONTAS QUE VOLTAM TODO MÊS.
//
// Internet, aluguel, salário, pró-labore: ela lançava uma por uma, de cabeça, e
// a que esquecia só aparecia quando o mês "sobrava" dinheiro que não existia.
//
// Aqui fica a LISTA das contas fixas (`painel.contasFixas`). Todo mês o sistema
// cria cada uma em Contas a Pagar, com o vencimento certo. E é só isso que ele
// faz sozinho: dinheiro só sai de verdade quando alguém paga, então a conta só
// vira DESPESA quando ela marca como paga. Se o salário entrasse direto em
// Despesas no dia 1º, o "Quanto eu tenho" mostraria menos do que tem na conta.
//
// A conta criada mora em `compras`, igual a qualquer boleto, com `fixaId` e
// `fixaMes`. Assim o aviso de vencimento, o calendário, o Brain, o Google e o
// "desfazer" já funcionam. O que ela NÃO é: compra de mercadoria. Quem analisa
// compra (fornecedor, preço, estoque) usa `semFixas`.

const arr = (v) => (Array.isArray(v) ? v : []);
const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const valorTxt = (v) => cent(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

export const ehContaFixa = (c) => !!(c && c.fixaId);
export const semFixas = (compras) => arr(compras).filter((c) => !ehContaFixa(c));

// Conta de gente costuma sair em pedaços (um vale antes, o resto depois).
export const DE_PESSOAL = ['Pró-labore (sócios)', 'Salários'];

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const LIMITE = 80;

export function lerContasFixas(raw) {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const vistos = new Set();
  const lista = [];
  for (const f of arr(r.lista).slice(0, LIMITE)) {
    const id = String((f && f.id) || '').slice(0, 40);
    const nome = limparNome(f && f.nome).slice(0, 60);
    const valor = cent(num(f && f.valor));
    if (!id || !nome || vistos.has(id) || !(valor > 0)) continue;
    vistos.add(id);
    lista.push({
      id, nome, valor,
      categoria: String((f && f.categoria) || 'Despesas diversas').slice(0, 60),
      dia: Math.min(31, Math.max(1, Math.floor(Number(f.dia)) || 10)),
      desde: MES.test(String(f.desde || '')) ? f.desde : '',
    });
  }
  return {
    lista,
    puladas: arr(r.puladas).map(String).slice(-200),
    ignoradas: arr(r.ignoradas).map(String).slice(-200),
  };
}

export const chaveDoMes = (fixaId, ym) => `${fixaId}|${ym}`;

export function mesSeguinte(ym) {
  const [a, m] = String(ym).split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

// Dia 31 em mês de 30 vence no último dia: a conta não pula o mês.
export function vencimentoNoMes(dia, ym) {
  const [a, m] = String(ym).split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${ym}-${String(Math.min(Number(dia) || 1, ultimo)).padStart(2, '0')}`;
}

export function linhaDaConta(f, ym, hoje = todayISO()) {
  return {
    // O id é sempre o mesmo pra mesma conta no mesmo mês. É o que garante que o
    // despertador da manhã e a tela dela, juntos, nunca criem duas.
    id: `fixa-${f.id}-${ym}`,
    data: `${ym}-01`, produto: f.categoria, fornecedor: f.nome, categoria: '',
    quantidade: '1', valorUnit: valorTxt(f.valor),
    formaPagto: 'Prazo', prazoDias: '', vencimento: vencimentoNoMes(f.dia, ym),
    pago: 'Não', dataPagamento: '', obs: '', tipoConta: f.categoria,
    fixaId: f.id, fixaMes: ym,
    // Não é mercadoria: nunca pode aparecer como "compra que não entrou no estoque".
    estoqueEm: hoje, estoqueDispensada: true,
  };
}

// As contas deste mês que ainda faltam criar. A que ela excluiu de propósito
// (`puladas`) não volta; no mês que vem, sim.
export function contasQueFaltam(raw, compras, hoje = todayISO()) {
  const cfg = lerContasFixas(raw);
  if (!cfg.lista.length) return [];
  const ym = ymOf(hoje);
  const tem = new Set(arr(compras).filter(ehContaFixa).map((c) => chaveDoMes(c.fixaId, c.fixaMes)));
  const puladas = new Set(cfg.puladas);
  return cfg.lista
    .filter((f) => (!f.desde || f.desde <= ym) && !tem.has(chaveDoMes(f.id, ym)) && !puladas.has(chaveDoMes(f.id, ym)))
    .map((f) => linhaDaConta(f, ym, hoje));
}

// Cria no banco o que falta deste mês. Relê o painel na hora de gravar e não
// grava nada quando não falta nada (que é quase sempre).
export async function criarContasDoMes(sb, hoje = todayISO()) {
  const { data, error } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
  if (error) throw error;
  const blob = (data?.valor && typeof data.valor === 'object') ? data.valor : {};
  const novas = contasQueFaltam(blob.contasFixas, blob.compras, hoje);
  if (!novas.length) return { criadas: 0, compras: arr(blob.compras) };
  const compras = [...novas, ...arr(blob.compras)];
  const { error: eg } = await sb.from('pdm_dados').upsert(
    { chave: 'painel', valor: { ...blob, compras }, atualizado_em: new Date().toISOString() },
    { onConflict: 'chave' },
  );
  if (eg) throw eg;
  return { criadas: novas.length, compras };
}

// Ela excluiu a conta deste mês: anota, senão o sistema criaria de novo na
// próxima vez que abrisse. Devolve a mesma configuração quando nada mudou.
export function anotarPuladas(raw, antes, depois) {
  const ficou = new Set(arr(depois).filter(ehContaFixa).map((c) => chaveDoMes(c.fixaId, c.fixaMes)));
  const sairam = [...new Set(arr(antes).filter(ehContaFixa).map((c) => chaveDoMes(c.fixaId, c.fixaMes)))].filter((k) => !ficou.has(k));
  if (!sairam.length) return raw;
  const cfg = lerContasFixas(raw);
  return { ...cfg, puladas: [...new Set([...cfg.puladas, ...sairam])].slice(-200) };
}

// Mudou o valor, o dia ou o nome da conta fixa: a deste mês que ainda está em
// aberto acompanha. A que já foi paga é história, e história não muda.
export function atualizarAbertas(compras, f, hoje = todayISO()) {
  const ym = ymOf(hoje);
  return arr(compras).map((c) => {
    if (!ehContaFixa(c) || c.fixaId !== f.id || c.fixaMes !== ym || c.pago === 'Sim' || c.fixaResto) return c;
    const n = linhaDaConta(f, ym, hoje);
    return { ...c, produto: n.produto, fornecedor: n.fornecedor, valorUnit: n.valorUnit, vencimento: n.vencimento, tipoConta: n.tipoConta };
  });
}

// ---------------------------------------------------------------------------
// RECONHECER A MESMA CONTA ESCRITA DE JEITOS DIFERENTES
// ---------------------------------------------------------------------------
// "Claro TV" e "TV Claro", "GoStudy" e "Go Study ", "Tiago" e "Pró-labore Tiago".
const VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'a', 'o', 'e', 'em', 'pro', 'labore', 'prolabore', 'salario', 'salarios',
  'internet', 'wifi', 'aluguel', 'assinatura', 'assinaturas', 'mensalidade', 'conta', 'pagamento', 'armazenamento', 'taxa', 'lixo', 'das', 'mei', 'imposto', 'impostos', 'socio', 'socios']);
const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const palavras = (s) => semAcento(s).split(/[^a-z0-9]+/).filter((p) => p && !VAZIAS.has(p));
const chaveNome = (s) => palavras(s).sort().join('');

// Categorias que são UMA conta só por mês, tenha o nome que tiver: o aluguel já
// foi escrito "Aluguel", "Vó", "Casa Vó" e em branco, e é sempre o mesmo.
const CONTA_UNICA = ['Aluguel', 'Energia elétrica', 'Água/esgoto', 'Contabilidade', 'Impostos (DAS MEI)', 'Taxa de lixo'];
const VARIAS = ['Pró-labore (sócios)', 'Salários', 'Encargos e benefícios', 'Internet/Wifi', 'Assinaturas', 'Sistemas', 'Seguros'];

const APELIDO = { 'Pró-labore (sócios)': 'Pró-labore', Salários: 'Salário', Aluguel: 'Aluguel', 'Impostos (DAS MEI)': 'DAS MEI', 'Taxa de lixo': 'Lixo', 'Energia elétrica': 'Luz', 'Água/esgoto': 'Água', Contabilidade: 'Contador' };
function nomeSugerido(categoria, descricao) {
  const d = limparNome(descricao);
  const a = APELIDO[categoria] || '';
  if (CONTA_UNICA.includes(categoria) && categoria !== 'Aluguel') return a || categoria;
  if (!d) return a || categoria;
  // "Tiago" sozinho não diz o que é; "Pró-labore Tiago" diz. Já "Spotnet" ela sabe.
  if (!a || !palavras(d).length || semAcento(d).startsWith(semAcento(a))) return d;
  return `${a} ${d}`;
}

const mediana = (l) => { const o = [...l].sort((x, y) => x - y); return o[Math.floor((o.length - 1) / 2)]; };

// AS CONTAS QUE JÁ SE REPETEM NAS DESPESAS DELA, pra ela só conferir em vez de
// cadastrar tudo do zero. É palpite, então nunca entra sozinho: vira sugestão.
// Conta como repetida a que apareceu em 2 meses diferentes dos últimos 5 e que
// ainda está viva (a última há menos de 50 dias).
export function sugerirContasFixas(despesas, raw, hoje = todayISO()) {
  const cfg = lerContasFixas(raw);
  const jaTem = new Set(cfg.lista.map((f) => (CONTA_UNICA.includes(f.categoria) ? f.categoria : chaveNome(f.nome))));
  const ignoradas = new Set(cfg.ignoradas);
  const desde = addDays(hoje, -150);
  const grupos = new Map();
  for (const d of arr(despesas)) {
    if (!d || !d.data || d.data < desde || d.data > hoje || !(num(d.valor) > 0)) continue;
    const unica = CONTA_UNICA.includes(d.categoria);
    if (!unica && !VARIAS.includes(d.categoria)) continue;
    const chave = unica ? d.categoria : chaveNome(d.descricao);
    if (!chave) continue;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push({ data: d.data, valor: cent(num(d.valor)), categoria: d.categoria, descricao: limparNome(d.descricao) });
  }
  const out = [];
  for (const [chave, l] of grupos) {
    if (jaTem.has(chave) || ignoradas.has(chave)) continue;
    l.sort((a, b) => a.data.localeCompare(b.data));
    const meses = [...new Set(l.map((x) => ymOf(x.data)))];
    const ultima = l[l.length - 1];
    if (meses.length < 2 || ultima.data < addDays(hoje, -50)) continue;
    const pessoal = DE_PESSOAL.includes(ultima.categoria);
    // De gente, vale o maior do último mês (os menores são vale). Do resto, o último.
    const doMes = l.filter((x) => ymOf(x.data) === ymOf(ultima.data));
    const valor = pessoal ? Math.max(...doMes.map((x) => x.valor)) : ultima.valor;
    const porMes = meses.map((m) => l.filter((x) => ymOf(x.data) === m).sort((a, b) => b.valor - a.valor)[0]);
    const comNome = [...l].reverse().find((x) => x.descricao) || ultima;
    out.push({
      chave, nome: nomeSugerido(ultima.categoria, comNome.descricao), categoria: ultima.categoria, valor,
      dia: mediana(porMes.map((x) => Number(x.data.slice(8, 10)))), meses: meses.length,
      // Já saiu este mês? Então a primeira que o sistema cria é a do mês que vem.
      desde: ymOf(ultima.data) === ymOf(hoje) ? mesSeguinte(ymOf(hoje)) : ymOf(hoje),
    });
  }
  return out.sort((a, b) => b.valor - a.valor);
}

// "TU JÁ LANÇASTE ESSA?"
//
// Ela (e o Darci) continuam podendo escrever a despesa na mão. Se a internet já
// está em Despesas e a conta fixa segue em aberto, marcar como paga contaria a
// internet duas vezes. Então a tela pergunta. Só pergunta: quem sabe é ela.
export function despesaParecida(conta, despesas, compras) {
  if (!ehContaFixa(conta) || conta.pago === 'Sim') return null;
  const ligadas = new Set(arr(compras).flatMap((c) => [c && c.despesaId, c && c.jurosDespesaId]).filter(Boolean));
  const naoE = new Set(arr(conta.naoSao));
  const nome = new Set(palavras(conta.fornecedor));
  const valor = num(conta.valorUnit);
  const cat = conta.tipoConta;
  return arr(despesas).find((d) => {
    if (!d || !d.id || ymOf(d.data) !== conta.fixaMes || ligadas.has(d.id) || naoE.has(d.id)) return false;
    if (d.origem === 'conta-a-pagar-juros') return false;
    const mesmaPalavra = palavras(d.descricao).some((p) => nome.has(p));
    if (d.categoria !== cat) return mesmaPalavra && Math.abs(num(d.valor) - valor) < 0.005;
    if (CONTA_UNICA.includes(cat)) return true;
    return mesmaPalavra || (!palavras(d.descricao).length && Math.abs(num(d.valor) - valor) < 0.005);
  }) || null;
}

// O RESTO DE UMA CONTA PAGA EM PEDAÇO: pagou R$ 1.800 de R$ 3.000, a conta paga
// fica com 1.800 e nasce outra de 1.200, em aberto, no mesmo vencimento.
export function restoDaConta(conta, pago, id) {
  const falta = cent(num(conta.valorUnit) - pago);
  if (!(falta > 0.005)) return null;
  const { despesaId, jurosDespesaId, despesaManual, dataPagamento, naoSao, valorPrevisto, ...base } = conta;
  return { ...base, id, pago: 'Não', dataPagamento: '', valorUnit: valorTxt(falta), fixaResto: true, restoDe: conta.id, obs: `Falta de ${valorTxt(num(conta.valorUnit))}` };
}

// As contas fixas que ainda vão nascer dentro de um período (a previsão de 30
// dias passa da virada do mês, e o mês que vem ainda não foi criado).
export function fixasPorNascer(raw, compras, de, ate) {
  const cfg = lerContasFixas(raw);
  const tem = new Set(arr(compras).filter(ehContaFixa).map((c) => chaveDoMes(c.fixaId, c.fixaMes)));
  const puladas = new Set(cfg.puladas);
  const out = [];
  for (let ym = ymOf(de); ym <= ymOf(ate); ym = mesSeguinte(ym)) {
    for (const f of cfg.lista) {
      const k = chaveDoMes(f.id, ym);
      if ((f.desde && f.desde > ym) || tem.has(k) || puladas.has(k)) continue;
      const l = linhaDaConta(f, ym, de);
      if (l.vencimento >= de && l.vencimento <= ate) out.push(l);
    }
  }
  return out;
}

export const totalPorMes = (raw) => cent(lerContasFixas(raw).lista.reduce((s, f) => s + f.valor, 0));
