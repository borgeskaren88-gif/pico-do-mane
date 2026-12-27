// Cérebro do Darci: lê os números do bar e monta as respostas. É lógica pura
// (sem React), pra a tela cheia e o balão flutuante responderem exatamente a
// mesma coisa. Ele NÃO inventa nada — tudo sai dos dados do próprio PicoOS.
// O sotaque é leve, do jeito da ilha: trata por "tu", direto e sem enrolação.
import { ehBalcao, soMesas, num, totalCompra, brl, addDays, ymOf, limparNome, fiadoDaVenda, abertoDaVenda, diaOperacional, weekday, classificarFiado, agruparContasAbertas, qtd3 } from './util';
import { custoDaFicha, custoDosSabores, itensVencendo, textoValidade } from './estoque';
import { resumoBusca } from './buscaLancamento';

const ATRASADO = 'Recebimento Atrasado';

const arr = (v) => (Array.isArray(v) ? v : []);
// Tira acento e caixa, pra casar a pergunta sem depender de como foi escrita.
export const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tem = (t, ...palavras) => palavras.some((p) => t.includes(p));
const lista = (a, n = 3) => a.slice(0, n).join(', ');
const plural = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;
// Dia da semana como número (0 = domingo), e o nome curto do jeito que a gente
// fala: "sexta", não "Sexta-Feira".
const diaSemanaNum = (iso) => { try { return new Date(iso + 'T12:00:00').getDay(); } catch { return 0; } };
const nomeDia = (iso) => weekday(iso).replace('-Feira', '').toLowerCase();
// "hoje", "amanhã", "sexta" ou "12/10" — como a gente falaria a data em voz alta.
const quandoFalado = (d, hoje) => {
  if (d === hoje) return 'hoje';
  if (d === addDays(hoje, 1)) return 'amanhã';
  if (d > hoje && d <= addDays(hoje, 6)) return nomeDia(d);
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
};
// Quanto por cento uma coisa está acima (+) ou abaixo (−) da outra.
const pctDe = (atual, base) => (base > 0 ? Math.round(((atual - base) / base) * 100) : 0);

// ---------------------------------------------------------------------------
// O Darci lembra até onde a dona já foi informada. Assim, quando ela abre o
// app, ele conta só o que aconteceu DEPOIS da última conversa — em vez de
// repetir tudo de novo.
export const CHAVE_VISTO = 'picoos-darci-visto';

export function lerVisto() {
  try {
    const v = parseInt(localStorage.getItem(CHAVE_VISTO), 10);
    if (v > 1600000000000) return v;
  } catch { /* ignora */ }
  // Primeira vez: conta o que rolou nas últimas 12 horas (o expediente de ontem).
  return Date.now() - 12 * 3600 * 1000;
}
export function marcarVisto(ms) {
  try { localStorage.setItem(CHAVE_VISTO, String(ms || Date.now())); } catch { /* ignora */ }
}

// Quase tudo no PicoOS nasce com um id que começa pelo relógio (Date.now em
// base 36). Dá pra saber quando a linha foi criada sem guardar campo novo.
const msDoId = (id) => {
  const ms = parseInt(String(id || '').slice(0, 8), 36);
  return (ms > 1600000000000 && ms < 4000000000000) ? ms : 0;
};
const nascidoDepois = (x, desde) => msDoId(x && x.id) > desde;

// Quanto tempo faz, em palavras de gente.
export function faz(ms) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 2) return 'agora há pouco';
  if (min < 60) return `há ${min} minutos`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${plural(h, 'hora', 'horas')}`;
  const d = Math.round(h / 24);
  return `há ${plural(d, 'dia', 'dias')}`;
}

// Começo da resposta de quando ele não entendeu. A tela olha por isso pra
// mostrar as sugestões prontas — assim a dona toca em vez de brigar com o
// ditado do teclado.
export const NAO_ENTENDI = 'Essa eu ainda não sei responder.';

export const ATALHOS = [
  'O que mudou?',
  'Briefing do dia',
  'Previsão de hoje',
  'Ontem foi bom ou ruim?',
  'O que vai acabar?',
  'O que está vencendo?',
  'Qual meu melhor dia?',
  'Como foi ontem?',
  'Quanto tenho a receber?',
  'O que está acabando?',
  'Como está o mês?',
  'O que eu faço hoje?',
  'O que mais vende?',
  'Quantas pessoas vieram ontem?',
  'Alguma coisa subiu de preço?',
  'Tenho conta pra pagar?',
];

// O que aconteceu no PicoOS depois de um certo momento. É isso que faz o Darci
// ser prático: em vez de repetir tudo, ele conta só o que mudou desde a última
// vez que a dona falou com ele.
export function listaNovidades({ receitas = [], despesas = [], compras = [], vendas = [], estoque = [], tarefas = [] } = {}, desdeMs = 0) {
  const d = Number(desdeMs) || 0;
  const fora = [];
  if (!d) return fora;
  const soma = (a) => Math.round(a.reduce((s, x) => s + num(x.valor), 0) * 100) / 100;
  const unicos = (a) => [...new Set(a)];

  // Comandas fechadas (com o fiado que saiu nelas).
  const vs = arr(vendas).filter((v) => v && v.fechadaEm && Date.parse(v.fechadaEm) > d);
  if (vs.length) {
    const total = vs.reduce((s, v) => s + num(v.total), 0);
    const fia = vs.reduce((s, v) => s + fiadoDaVenda(v), 0);
    const nomes = unicos(vs.filter((v) => fiadoDaVenda(v) > 0.005).map((v) => limparNome(v.nome) || `${v.pulseira ? 'Pulseira' : 'Mesa'} ${v.mesa}`));
    fora.push(`${plural(vs.length, 'comanda fechada', 'comandas fechadas')}, ${brl(total)}${fia > 0.005 ? `, sendo ${brl(fia)} no fiado${nomes.length ? ` — ${lista(nomes, 3)}` : ''}` : ''}.`);
  }

  // Lançamentos novos em Finanças.
  const recs = arr(receitas).filter((r) => nascidoDepois(r, d));
  const atrasados = recs.filter((r) => (r.categoria || '') === ATRASADO);
  const caixas = recs.filter((r) => (r.categoria || '') !== ATRASADO);
  if (caixas.length) fora.push(`${plural(caixas.length, 'receita lançada', 'receitas lançadas')}: ${brl(soma(caixas))}.`);
  if (atrasados.length) fora.push(`Fiado recebido: ${brl(soma(atrasados))}.`);
  const des = arr(despesas).filter((x) => nascidoDepois(x, d));
  if (des.length) {
    const maior = [...des].sort((a, b) => num(b.valor) - num(a.valor))[0];
    fora.push(`${plural(des.length, 'despesa lançada', 'despesas lançadas')}: ${brl(soma(des))}${maior ? ` — a maior é ${maior.categoria || 'sem categoria'}, ${brl(num(maior.valor))}` : ''}.`);
  }
  const cps = arr(compras).filter((x) => x && !x.fixaId && nascidoDepois(x, d));
  if (cps.length) fora.push(`${plural(cps.length, 'compra registrada', 'compras registradas')} nas contas.`);

  // Estoque: cada movimento guarda a hora, então dá pra ver o que mexeu.
  const movs = [];
  for (const it of arr(estoque)) for (const m of arr(it.movimentos)) if (m && Number(m.ts) > d) movs.push({ m, it });
  if (movs.length) {
    const zerou = movs.filter((x) => num(x.m.saldoDepois) <= 0.0001);
    const perdas = movs.filter((x) => x.m.tipo === 'saida' && /(desperd|vencid|quebr|perda)/i.test(x.m.motivo || ''));
    const entrou = movs.filter((x) => x.m.tipo === 'compra' || x.m.tipo === 'entrada');
    if (zerou.length) fora.push(`Acabou no estoque: ${lista(unicos(zerou.map((x) => limparNome(x.it.nome))), 4)}.`);
    if (perdas.length) fora.push(`${plural(perdas.length, 'perda registrada', 'perdas registradas')}: ${lista(unicos(perdas.map((x) => limparNome(x.it.nome))), 3)}.`);
    if (entrou.length) fora.push(`${plural(unicos(entrou.map((x) => x.it.id)).length, 'item repôs', 'itens repuseram')} estoque.`);
  }

  // TO DO.
  const tns = arr(tarefas).filter((t) => nascidoDepois(t, d) && !t.feito);
  if (tns.length) fora.push(`${plural(tns.length, 'tarefa nova', 'tarefas novas')} no TO DO.`);

  return fora;
}

// Lê tudo que o Darci precisa saber sobre o bar agora.
export function analisarBar({ receitas = [], despesas = [], compras = [], vendas = [], estoque = [], tarefas = [], clientes = [], cardapio = [], fichas = [], reservas = [], desdeMs = 0 } = {}) {
  receitas = arr(receitas); despesas = arr(despesas); compras = arr(compras);
  vendas = arr(vendas); estoque = arr(estoque); tarefas = arr(tarefas); clientes = arr(clientes);
  cardapio = arr(cardapio); fichas = arr(fichas); reservas = arr(reservas);

  const hoje = diaOperacional();
  const ontem = addDays(hoje, -1);
  const ym = ymOf(hoje);

  // Caixa lançado na Finanças (mesmo critério do Log: sem "Recebimento Atrasado").
  const caixaDe = (d) => receitas.filter((r) => r && r.data === d && (r.categoria || '') !== ATRASADO).reduce((s, r) => s + num(r.valor), 0);
  const caixaOntem = caixaDe(ontem);
  const vendasOntem = vendas.filter((v) => (v.data || '') === ontem);
  const fiadoOntem = vendasOntem.reduce((s, v) => s + fiadoDaVenda(v), 0);

  // Mês corrente.
  const recMes = receitas.filter((r) => r && ymOf(r.data) === ym && (r.categoria || '') !== ATRASADO).reduce((s, r) => s + num(r.valor), 0);
  const despMes = despesas.filter((d) => d && ymOf(d.data) === ym).reduce((s, d) => s + num(d.valor), 0);
  const resultado = Math.round((recMes - despMes) * 100) / 100;
  const porCat = {};
  for (const d of despesas) if (d && ymOf(d.data) === ym) { const k = d.categoria || 'Outros'; porCat[k] = (porCat[k] || 0) + num(d.valor); }
  const maiorCat = Object.entries(porCat).sort((a, b) => b[1] - a[1])[0] || null;

  // Fiado em aberto, por cliente.
  const aReceber = Math.round(vendas.reduce((s, v) => s + abertoDaVenda(v), 0) * 100) / 100;
  const mapa = new Map();
  for (const v of vendas) {
    const a = abertoDaVenda(v);
    if (a <= 0.005) continue;
    const k = limparNome(v.nome) || `${v.pulseira ? 'Pulseira' : 'Mesa'} ${v.mesa}`;
    mapa.set(k, (mapa.get(k) || 0) + a);
  }
  const devedores = [...mapa.entries()].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total);
  // O fiado fecha no fim do mês. Quem tem conta do mês passado em aberto paga
  // tudo agora (dia 01 ao 10); quem só consumiu depois do dia 1º fica pro próximo.
  const idadeFiado = classificarFiado(vendas, ym);
  const aReceberAgora = Math.round(vendas.filter((v) => idadeFiado.balde.get(v.id) !== 'proximo').reduce((s, v) => s + abertoDaVenda(v), 0) * 100) / 100;
  const aReceberProximo = Math.round((aReceber - aReceberAgora) * 100) / 100;
  const diaDoMes = Number(hoje.slice(8, 10)) || 1;
  const noLimite = devedores.filter((d) => {
    const cli = clientes.find((c) => limparNome(c?.nome).toLowerCase() === d.nome.toLowerCase());
    const lim = cli ? num(cli.limite) : 0;
    return lim > 0 && d.total >= lim - 0.005;
  });

  // Estoque.
  const baixos = estoque.filter((it) => num(it.minimo) > 0 && num(it.saldo) <= num(it.minimo));
  // ZERADO SÓ VALE PRO QUE ELA MANDOU O APP VIGIAR.
  //
  // "Ali fala que tem 34 itens faltantes, entro no estoque e diz que tem 18."
  //
  // Mesma doença da contagem dos boletos, em outro canto: aqui "zerado" era
  // QUALQUER item com saldo 0, inclusive os que nunca receberam um mínimo —
  // os que ela nem pediu pro app vigiar. E saldo 0 num item sem mínimo quase
  // sempre quer dizer "nunca foi contado", não "acabou".
  //
  // O resto do sistema já usa mínimo > 0 pra dizer o que está faltando: o
  // cartão do Dashboard, o "Acabando" da tela de Estoque, o "Repor todos na
  // lista". O Darci era o único fora do compasso — e alarme urgente sobre
  // coisa que a tela não mostra é o caminho mais curto pra ela parar de
  // acreditar no aviso, inclusive quando ele estiver certo.
  const zerados = estoque.filter((it) => num(it.minimo) > 0 && num(it.saldo) <= 0);
  const valorEstoque = estoque.reduce((s, it) => s + num(it.saldo) * num(it.custo), 0);

  // CONTAS A PAGAR, CONTADAS COMO BOLETO — não como item de nota.
  //
  // "Ali diz que tem 16 boletos a pagar, porém no A Pagar diz que tem 4."
  //
  // Os dois estavam certos e contando coisas diferentes. Aqui era uma linha
  // por ITEM de compra, então uma nota com quatro itens virava quatro
  // "contas". A tela de Contas a Pagar junta os itens da mesma nota num
  // boleto só — que é o que ela paga de verdade: um papel, um código de
  // barras, um pagamento.
  //
  // O agrupador agora é o MESMO das outras telas, de propósito. Dois jeitos
  // de contar a mesma coisa é como um número fica mentiroso sem ninguém ter
  // mexido nele: cada tela estava certa sozinha e erradas juntas, e quem
  // paga a conta não tem como saber qual acreditar.
  const itensAbertos = compras.filter((c) => c && c.pago !== 'Sim' && c.vencimento);
  const abertas = agruparContasAbertas(itensAbertos);
  const vencidas = abertas.filter((g) => g.vencimento < hoje);
  const venceHoje = abertas.filter((g) => g.vencimento === hoje);
  const vence7 = abertas.filter((g) => g.vencimento >= hoje && g.vencimento <= addDays(hoje, 7));
  // Salário/vale/folha é conta que não pode atrasar um dia: entra separada.
  // O teste é feito item a item — o grupo não tem produto nem categoria —, e
  // basta um item do boleto ser de pessoal pra ele entrar aqui.
  const ehSalario = (c) => /sal[aá]rio|folha|vale |vale-|funcion|diarist|pagamento pessoal/i.test(`${c.produto || ''} ${c.fornecedor || ''} ${c.categoria || ''}`);
  const salarios = abertas.filter((g) => g.vencimento <= addDays(hoje, 3) && g.itens.some(ehSalario));
  // Cada boleto já traz somado o total dos seus itens.
  const somaC = (a) => Math.round(a.reduce((s, g) => s + (g && g.total != null ? g.total : totalCompra(g)), 0) * 100) / 100;

  // O que mais vende (últimos 30 dias de comanda).
  const desde = addDays(hoje, -30);
  const prod = new Map();
  for (const v of vendas) {
    if ((v.data || '') < desde) continue;
    for (const it of (v.itens || [])) {
      const q = num(it.qtd);
      if (q <= 0) continue;
      const k = it.nome || '—';
      const cur = prod.get(k) || { nome: k, qtd: 0, total: 0 };
      cur.qtd += q; cur.total += q * num(it.preco);
      prod.set(k, cur);
    }
  }
  const topProdutos = [...prod.values()].sort((a, b) => b.total - a.total);
  // Ticket é por MESA: uma long neck no balcão não é uma mesa que consumiu
  // pouco, e misturar as duas afunda a média sem ninguém perceber.
  const mesasOntem = soMesas(vendasOntem);
  const ticketOntem = mesasOntem.length ? mesasOntem.reduce((s, v) => s + num(v.total), 0) / mesasOntem.length : 0;

  // Previsão de hoje: o que costuma acontecer nos últimos dias iguais a esse
  // (as últimas oito sextas, se hoje é sexta). Mesma ideia da tela Previsão,
  // só que aqui em dinheiro, que é o que ela quer ouvir de manhã.
  const diaSemana = weekday(hoje);
  // Os últimos dias da semana iguais a um dia qualquer (as últimas oito sextas,
  // se a base é uma sexta). Serve pra prever hoje E pra dizer se ontem foi bom.
  const diasIguaisA = (base, quantos = 8) => {
    const out = [];
    for (let i = 7; out.length < quantos && i <= quantos * 7 + 28; i += 7) {
      const d = addDays(base, -i);
      const cx = caixaDe(d);
      const vs = vendas.filter((v) => (v.data || '') === d);
      if (cx <= 0 && !vs.length) continue; // dia fechado ou sem lançamento: não conta
      const fi = vs.reduce((s, v) => s + fiadoDaVenda(v), 0);
      const pes = vs.reduce((s2, v) => s2 + (num(v.pessoas) || 0), 0);
      out.push({ data: d, caixa: cx, fiado: fi, total: cx + fi, pedidos: vs.length, pessoas: pes, itens: vs });
    }
    return out;
  };
  const diasIguais = diasIguaisA(hoje, 8);
  const media = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  const totais = diasIguais.map((d) => d.total);
  const espTotal = media(totais);
  const desvio = totais.length > 1 ? Math.sqrt(media(totais.map((x) => (x - espTotal) ** 2))) : 0;
  // Itens que costumam sair nesse dia da semana.
  const porItem = new Map();
  for (const d of diasIguais) for (const v of d.itens) for (const it of (v.itens || [])) {
    const q = num(it.qtd); if (q <= 0) continue;
    const k = it.nome || '—';
    porItem.set(k, (porItem.get(k) || 0) + q);
  }
  const itensPrevistos = [...porItem.entries()]
    .map(([nome, q]) => ({ nome, qtd: Math.round(q / (diasIguais.length || 1)) }))
    .filter((x) => x.qtd >= 1).sort((a, b) => b.qtd - a.qtd);
  const previsao = {
    diaSemana,
    dias: diasIguais.length,
    total: Math.round(espTotal * 100) / 100,
    min: Math.round(Math.max(0, espTotal - desvio) * 100) / 100,
    max: Math.round((espTotal + desvio) * 100) / 100,
    caixa: Math.round(media(diasIguais.map((d) => d.caixa)) * 100) / 100,
    fiado: Math.round(media(diasIguais.map((d) => d.fiado)) * 100) / 100,
    pedidos: Math.round(media(diasIguais.map((d) => d.pedidos))),
    // Gente esperada: só vale quando alguém marcou de verdade quantas pessoas
    // eram (se deu uma por mesa, é o padrão do sistema, não contagem).
    pessoas: (() => {
      const bons = diasIguais.filter((d) => d.pessoas > 0 && !(d.pessoas === d.pedidos && d.pedidos > 1));
      return bons.length ? Math.round(media(bons.map((d) => d.pessoas))) : 0;
    })(),
    itens: itensPrevistos,
  };
  // Quanto já entrou hoje, pra comparar com a previsão durante o expediente.
  const vendasHoje = vendas.filter((v) => (v.data || '') === hoje);
  const hojeAteAgora = Math.round((caixaDe(hoje) + vendasHoje.reduce((s, v) => s + fiadoDaVenda(v), 0)) * 100) / 100;

  // Quanta gente esteve no bar. Vem do nº de pessoas que o garçom informa ao
  // fechar cada comanda — então conta quem consumiu, mesa por mesa.
  const pessoasDe = (d) => vendas.filter((v) => (v.data || '') === d).reduce((s, v) => s + (num(v.pessoas) || 0), 0);
  // Mesas do dia. Balcão fica de fora de propósito: ele não ocupou mesa, e é
  // este número que vira "em N mesas" e o aviso de "uma pessoa por mesa".
  const comandasDe = (d) => soMesas(vendas).filter((v) => (v.data || '') === d).length;
  const balcaoDe = (d) => vendas.filter((v) => ehBalcao(v) && (v.data || '') === d).length;
  const gastoDe = (d) => vendas.filter((v) => (v.data || '') === d).reduce((s, v) => s + num(v.total), 0);
  const noPeriodo = (ini, fim) => vendas.filter((v) => (v.data || '') >= ini && (v.data || '') <= fim);
  const pessoasEntre = (ini, fim) => noPeriodo(ini, fim).reduce((s, v) => s + (num(v.pessoas) || 0), 0);
  const diasComMovimento = (ini, fim) => new Set(noPeriodo(ini, fim).filter((v) => num(v.pessoas) > 0).map((v) => v.data)).size;
  const diaMaisCheio = (ini, fim) => {
    const porDia = {};
    for (const v of noPeriodo(ini, fim)) { const d = v.data || ''; porDia[d] = (porDia[d] || 0) + (num(v.pessoas) || 0); }
    const top = Object.entries(porDia).sort((a, b) => b[1] - a[1])[0];
    return top ? { data: top[0], pessoas: top[1] } : null;
  };
  const publico = { de: pessoasDe, comandasDe, balcaoDe, gastoDe, entre: pessoasEntre, dias: diasComMovimento, maisCheio: diaMaisCheio };

  // Margem de cada produto do cardápio (mesma conta da tela Margem) e o que
  // subiu de preço nas compras. É o vigia silencioso do lucro.
  const fichaPorId = new Map(fichas.filter((f) => f && f.cardapioId).map((f) => [f.cardapioId, arr(f.itens)]));
  const margens = [];
  for (const c of cardapio) {
    if (!c || c.ativo === false) continue;
    const ficha = fichaPorId.get(c.id);
    if (!ficha || !ficha.length) continue;
    const preco = num(c.preco);
    const base = custoDaFicha(ficha, estoque);
    const sab = custoDosSabores(c.sabores, estoque, c.saboresTotal);
    const custo = Math.round((base.custo + sab.medio) * 100) / 100;
    const lucro = Math.round((preco - custo) * 100) / 100;
    margens.push({ nome: c.nome || '', preco, custo, lucro, margem: preco > 0 ? (lucro / preco) * 100 : 0, completo: base.completo });
  }
  margens.sort((a, b) => a.margem - b.margem); // pior primeiro
  const noPrejuizo = margens.filter((m) => m.completo && m.lucro < -0.005);

  // Alta de custo: compara o preço unitário da última compra de cada produto
  // com o da compra anterior. Só o que subiu de verdade (10% ou mais).
  const porProduto = new Map();
  for (const c of compras) {
    const nome = limparNome(c && !c.fixaId && c.produto);
    if (!nome || !(num(c.valorUnit) > 0) || !c.data) continue;
    const k = nome.toLowerCase();
    if (!porProduto.has(k)) porProduto.set(k, []);
    porProduto.get(k).push({ nome, data: c.data, unit: num(c.valorUnit) });
  }
  const altasCusto = [];
  for (const [, hist] of porProduto) {
    if (hist.length < 2) continue;
    hist.sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const nova = hist[hist.length - 1];
    const velha = hist[hist.length - 2];
    if (!(velha.unit > 0) || nova.data < addDays(hoje, -45)) continue; // compra velha demais não é notícia
    const pct = ((nova.unit - velha.unit) / velha.unit) * 100;
    if (pct >= 10) altasCusto.push({ nome: nova.nome, de: velha.unit, para: nova.unit, pct: Math.round(pct), data: nova.data });
  }
  altasCusto.sort((a, b) => b.pct - a.pct);

  // ===========================================================================
  // 1. COMPARAR COM O PASSADO
  // Número sozinho não diz nada: R$ 1.400 num sábado é ruim, numa terça é ótimo.
  // Aqui cada número ganha uma referência — o mesmo dia da semana, a semana
  // anterior, o mesmo pedaço do mês passado.
  // ===========================================================================
  const fiadoDe = (d) => vendas.filter((v) => (v.data || '') === d).reduce((s, v) => s + fiadoDaVenda(v), 0);
  const totalDia = (d) => caixaDe(d) + fiadoDe(d);
  const cent = (v) => Math.round(v * 100) / 100;

  // Ontem foi bom ou ruim? Compara com os outros dias iguais a ontem.
  const iguaisOntem = diasIguaisA(ontem, 6);
  const mediaOntem = cent(media(iguaisOntem.map((d) => d.total)));
  const totalOntemN = cent(caixaOntem + fiadoOntem);
  const cmpOntem = (iguaisOntem.length >= 2 && mediaOntem > 0 && totalOntemN > 0)
    ? { dia: nomeDia(ontem), total: totalOntemN, media: mediaOntem, dias: iguaisOntem.length, pct: pctDe(totalOntemN, mediaOntem) }
    : null;

  // Últimos sete dias fechados contra os sete anteriores.
  const somaDias = (ini, fim) => { let s = 0; for (let d = ini; d <= fim; d = addDays(d, 1)) s += totalDia(d); return cent(s); };
  const sem1 = somaDias(addDays(ontem, -6), ontem);
  const sem2 = somaDias(addDays(ontem, -13), addDays(ontem, -7));
  const cmpSemana = sem2 > 0 ? { atual: sem1, antes: sem2, pct: pctDe(sem1, sem2) } : null;

  // Este mês, do dia 1 até hoje, contra o MESMO pedaço do mês passado — senão
  // comparar mês começado com mês inteiro engana, e engana sempre pra pior.
  const primeiroDoMes = `${ym}-01`;
  const fimDoMesPassado = addDays(primeiroDoMes, -1);
  const ymAnt = ymOf(fimDoMesPassado);
  const mesmoDiaAnt = `${ymAnt}-${hoje.slice(8, 10)}`;
  const fimAnt = mesmoDiaAnt > fimDoMesPassado ? fimDoMesPassado : mesmoDiaAnt;
  const somaRec = (ini, fim) => receitas.filter((r) => r && r.data >= ini && r.data <= fim && (r.categoria || '') !== ATRASADO).reduce((s, r) => s + num(r.valor), 0);
  const somaDesp = (ini, fim) => despesas.filter((d) => d && d.data >= ini && d.data <= fim).reduce((s, d) => s + num(d.valor), 0);
  const recMesAte = cent(somaRec(primeiroDoMes, hoje));
  const despMesAte = cent(somaDesp(primeiroDoMes, hoje));
  const recAnt = cent(somaRec(`${ymAnt}-01`, fimAnt));
  const despAnt = cent(somaDesp(`${ymAnt}-01`, fimAnt));
  const cmpMes = (recAnt > 0 || despAnt > 0)
    ? { recAnt, despAnt, resultadoAnt: cent(recAnt - despAnt), rec: recMesAte, desp: despMesAte, pctRec: pctDe(recMesAte, recAnt), pctDesp: pctDe(despMesAte, despAnt), ateDia: Number(hoje.slice(8, 10)) || 1 }
    : null;

  // O melhor e o pior dia da semana, na média das últimas oito semanas. É o tipo
  // de coisa que dono de bar leva anos pra enxergar sozinho.
  const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const porDiaSemana = NOMES_DIA.map((nome, idx) => {
    const ts = [];
    for (let i = 1; i <= 56; i++) {
      const d = addDays(hoje, -i);
      if (diaSemanaNum(d) !== idx) continue;
      const t2 = totalDia(d);
      // Dia sem nada lançado é dia fechado, não dia ruim — não entra na média.
      if (t2 > 0 || vendas.some((v) => (v.data || '') === d)) ts.push(t2);
    }
    return { dia: nome, idx, dias: ts.length, media: cent(media(ts)) };
  }).filter((x) => x.dias >= 2 && x.media > 0);
  const ranking = [...porDiaSemana].sort((a, b) => b.media - a.media);
  const melhorDia = ranking[0] || null;
  const piorDia = ranking.length > 1 ? ranking[ranking.length - 1] : null;

  // Produto que subiu ou sumiu: últimos 30 dias contra os 30 anteriores.
  const qtdPorProduto = (ini, fim) => {
    const m2 = new Map();
    for (const v of vendas) {
      const d = v.data || '';
      if (d < ini || d > fim) continue;
      for (const it of (v.itens || [])) {
        const q = num(it.qtd); if (q <= 0) continue;
        m2.set(it.nome || '—', (m2.get(it.nome || '—') || 0) + q);
      }
    }
    return m2;
  };
  // Mesma janela do "mais vendidos" logo acima, senão o mesmo produto aparece
  // com duas quantidades diferentes e o Darci se contradiz.
  const q30 = qtdPorProduto(desde, hoje);
  const q60 = qtdPorProduto(addDays(hoje, -61), addDays(hoje, -31));
  const mudouProduto = [];
  for (const [nome, qtd] of q30) {
    const antes = q60.get(nome) || 0;
    if (antes < 5) continue; // sem base de comparação não é notícia, é ruído
    const pct = pctDe(qtd, antes);
    if (Math.abs(pct) < 30) continue;
    mudouProduto.push({ nome, qtd, antes, pct });
  }
  for (const [nome, antes] of q60) {
    if (q30.has(nome) || antes < 5) continue; // vendia e parou de vender
    mudouProduto.push({ nome, qtd: 0, antes, pct: -100 });
  }
  mudouProduto.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  const subiram = mudouProduto.filter((p) => p.pct > 0);
  const cairam = mudouProduto.filter((p) => p.pct < 0);

  // ===========================================================================
  // 2. AVISAR ANTES
  // "O gelo está abaixo do mínimo" avisa quando já está baixo. Aqui ele olha o
  // ritmo de consumo dos últimos dias e diz EM QUE DIA o item acaba — e cruza
  // isso com o fim de semana e com as mesas reservadas que já estão marcadas.
  // ===========================================================================
  const JANELA = 21;
  const iniRitmo = addDays(hoje, -JANELA);
  const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const ritmo = [];
  for (const it of estoque) {
    const movs = arr(it.movimentos);
    const saidas = movs.filter((m) => m && (m.tipo === 'saida' || m.tipo === 'venda') && (m.data || '') >= iniRitmo);
    const consumo = saidas.reduce((s, m) => s + num(m.qtd), 0);
    if (!(consumo > 0)) continue;
    // Item novo no PicoOS: divide pelos dias de vida dele, senão o ritmo sai
    // menor do que é de verdade e o aviso chega tarde.
    const maisAntigo = movs.map((m) => (m && m.data) || '').filter(Boolean).sort()[0] || iniRitmo;
    const desdeQuando = maisAntigo > iniRitmo ? maisAntigo : iniRitmo;
    const dias = Math.max(3, diasEntre(desdeQuando, hoje) || JANELA);
    const porDia = consumo / dias;
    if (!(porDia > 0)) continue;
    const saldo = qtd3(num(it.saldo));
    const diasAte = Math.floor(saldo / porDia);
    ritmo.push({
      nome: it.nome || '—', saldo, unidade: it.unidade || 'un',
      porDia: Math.round(porDia * 100) / 100, diasAte, jaAcabou: saldo <= 0,
      acabaEm: addDays(hoje, Math.max(0, Math.min(365, diasAte))),
    });
  }
  ritmo.sort((a, b) => a.diasAte - b.diasAte);
  // O que já está zerado tem aviso próprio ("item zerado"), então aqui fica só
  // o que AINDA tem saldo — senão ele diz duas vezes a mesma coisa.
  const acabandoLogo = ritmo.filter((r) => r.diasAte <= 7 && r.saldo > 0);
  // Pra cruzar com as reservas, o que já zerou também conta: é o pior caso.
  const jaZerados = zerados.map((it) => ({ nome: it.nome || '—', saldo: 0, unidade: it.unidade || 'un', porDia: 0, diasAte: 0, jaAcabou: true, acabaEm: hoje }));
  const noFim = [...jaZerados, ...acabandoLogo.filter((r) => !zerados.some((z) => (z.nome || '') === r.nome))];

  // O que está pra vencer. Diferente do "acabando": aqui o produto existe, está
  // pago, e vira lixo se ninguém usar. É a perda mais boba que um bar tem.
  const vencendo = itensVencendo(estoque, hoje, 7);
  const jaVenceu = vencendo.filter((v) => v.dias < 0);

  // O próximo fim de semana (a sexta que vem), que é quando o bar enche.
  const proximaSexta = (() => { for (let i = 0; i <= 7; i++) { const d = addDays(hoje, i); if (diaSemanaNum(d) === 5) return d; } return addDays(hoje, 7); })();
  const faltaNoFds = acabandoLogo.filter((r) => r.acabaEm <= proximaSexta);

  // Mesas já reservadas, e o que pode faltar antes de cada uma delas.
  const reservasFuturas = reservas
    .filter((r) => r && r.data && r.data >= hoje)
    .sort((a, b) => `${a.data} ${a.hora || ''}`.localeCompare(`${b.data} ${b.hora || ''}`));
  const proximaReserva = reservasFuturas[0] || null;
  const pessoasReservadas = reservasFuturas
    .filter((r) => r.data <= addDays(hoje, 7))
    .reduce((s, r) => s + (num(r.pessoas) || 1), 0);
  const riscoReserva = [];
  for (const r of reservasFuturas.slice(0, 6)) {
    const itens = noFim.filter((x) => x.acabaEm <= r.data);
    if (itens.length) riscoReserva.push({ reserva: r, itens: itens.slice(0, 3) });
  }

  return {
    margens, noPrejuizo, altasCusto, publico,
    cmpOntem, cmpSemana, cmpMes, porDiaSemana, melhorDia, piorDia, subiram, cairam,
    recMesAte, despMesAte,
    ritmo, acabandoLogo, noFim, faltaNoFds, proximaSexta, vencendo, jaVenceu,
    reservasFuturas, proximaReserva, pessoasReservadas, riscoReserva,
    hoje, ontem, caixaOntem, fiadoOntem, totalOntem: Math.round((caixaOntem + fiadoOntem) * 100) / 100,
    recMes, despMes, resultado, maiorCat, aReceber, aReceberAgora, aReceberProximo, diaDoMes, devedores, noLimite,
    baixos, zerados, valorEstoque, vencidas, venceHoje, vence7, salarios, somaC,
    topProdutos, ticketOntem, pedidosOntem: mesasOntem.length, balcaoOntem: vendasOntem.length - mesasOntem.length,
    previsao, hojeAteAgora,
    desdeMs, novidades: listaNovidades({ receitas, despesas, compras, vendas, estoque, tarefas }, desdeMs),
    tarefasAbertas: tarefas.filter((t) => t && !t.feito),
    // As despesas inteiras, uma por uma. Todo o resto aqui é número já somado;
    // a pergunta "quanto paguei de X em N dias" precisa procurar nas linhas.
    despesasTodas: despesas,
  };
}

// O que o Darci puxa a dona pelo braço pra ver assim que ela abre o PicoOS.
// Vem em ordem de urgência: o que dói hoje primeiro, o resto depois. Cada aviso
// carrega a pergunta que abre o assunto, pra ela tocar e ele explicar.
export function alertas(n) {
  const a = [];
  // `valor` vem separado do título de propósito: assim a tela consegue alinhar
  // os números numa coluna, em vez de enfiar tudo numa frase só.
  // `tela` é PRA ONDE ESSE AVISO LEVA.
  //
  // "Poderia clicar na informação e ele me direcionar pra página certa, né."
  // Antes o aviso só abria um parágrafo cinza e morria ali: ela lia "16 contas
  // a pagar" e tinha que achar sozinha o caminho até a lista.
  //
  // O destino mora AQUI, junto com o aviso que o gerou, e não na tela que
  // desenha a lista: quem sabe que "item zerado" se resolve no estoque é quem
  // escreveu o aviso. Aviso sem destino continua só abrindo o detalhe.
  const põe = (id, nivel, titulo, valor, detalhe, pergunta, tela = '') => a.push({ id, nivel, titulo, valor: valor || '', detalhe, pergunta, tela });

  if (n.vencidas && n.vencidas.length) {
    põe('vencidas', 'urgente', plural(n.vencidas.length, 'conta vencida', 'contas vencidas'), brl(n.somaC(n.vencidas)),
      'Juro corre todo dia. Resolve essas primeiro.', 'Tenho conta pra pagar?', 'pagar');
  }
  if (n.salarios && n.salarios.length) {
    põe('salario', 'urgente', 'Pagamento de pessoal', brl(n.somaC(n.salarios)),
      `${plural(n.salarios.length, 'lançamento', 'lançamentos')} de salário/vale vencendo agora.`, 'Tenho conta pra pagar?', 'pagar');
  }
  if (n.venceHoje && n.venceHoje.length) {
    põe('hoje', 'urgente', 'Vence hoje', brl(n.somaC(n.venceHoje)),
      `${plural(n.venceHoje.length, 'conta', 'contas')} com vencimento hoje.`, 'Tenho conta pra pagar?', 'pagar');
  }
  if (n.zerados && n.zerados.length) {
    põe('zerados', 'urgente', `${plural(n.zerados.length, 'item zerado', 'itens zerados')} no estoque`, '',
      `${lista(n.zerados.map((i) => i.nome), 3)}. Venda perdida é a mais cara.`, 'O que está acabando?', 'estoque');
  }
  // Já venceu: é perda consumada, e cada dia parado é risco de alguém usar.
  if (n.jaVenceu && n.jaVenceu.length) {
    põe('venceu', 'urgente', `${plural(n.jaVenceu.length, 'item venceu', 'itens venceram')}`, '',
      `${lista(n.jaVenceu.map((v) => v.item.nome), 3)}. Tira do estoque e dá saída como vencido.`,
      'O que está vencendo?', 'estoque');
  }
  // Vence nos próximos dias: ainda dá pra salvar usando ou promovendo.
  const pertoDeVencer = (n.vencendo || []).filter((v) => v.dias >= 0);
  if (pertoDeVencer.length) {
    const v0 = pertoDeVencer[0];
    põe('vencendo', v0.dias <= 3 ? 'urgente' : 'atencao', `${v0.item.nome} ${textoValidade(v0.dias)}`, '',
      `${pertoDeVencer.length > 1 ? `E mais ${plural(pertoDeVencer.length - 1, 'item', 'itens')} essa semana. ` : ''}Usa, encaixa num prato ou faz promoção — é dinheiro que tu já pagou.`,
      'O que está vencendo?', 'estoque');
  }

  // Avisar ANTES: o que vai faltar num dia que já tem mesa reservada. Esse é o
  // pior de todos, porque a venda já está marcada na agenda.
  if (n.riscoReserva && n.riscoReserva.length) {
    const r0 = n.riscoReserva[0];
    const q = Math.round(Number(r0.reserva.pessoas) || 1);
    põe('reserva-estoque', 'urgente', `Mesa reservada ${quandoFalado(r0.reserva.data, n.hoje)} e item no fim`, '',
      `${lista(r0.itens.map((i) => i.nome), 3)} ${r0.itens.length === 1 ? 'acaba' : 'acabam'} antes — e são ${plural(q, 'pessoa', 'pessoas')} na mesa de ${r0.reserva.nome}. Compra antes.`,
      'O que vai acabar?', 'estoque');
  }
  // O que não chega no fim de semana, que é quando o bar enche.
  else if (n.faltaNoFds && n.faltaNoFds.length) {
    const f0 = n.faltaNoFds[0];
    põe('acaba-fds', 'atencao', `${f0.nome} acaba ${quandoFalado(f0.acabaEm, n.hoje)}`, '',
      `No ritmo dos últimos dias sai ${f0.porDia} ${f0.unidade} por dia e tu tem ${f0.saldo}. Isso é antes do fim de semana.${n.faltaNoFds.length > 1 ? ` Tem mais ${plural(n.faltaNoFds.length - 1, 'item assim', 'itens assim')}.` : ''}`,
      'O que vai acabar?', 'estoque');
  }
  else if (n.acabandoLogo && n.acabandoLogo.length) {
    const a0 = n.acabandoLogo[0];
    põe('acabando', 'atencao', `${a0.nome} acaba ${quandoFalado(a0.acabaEm, n.hoje)}`, '',
      `Sai ${a0.porDia} ${a0.unidade} por dia e tu tem ${a0.saldo}.${n.acabandoLogo.length > 1 ? ` Tem mais ${plural(n.acabandoLogo.length - 1, 'item acabando', 'itens acabando')} essa semana.` : ''}`,
      'O que vai acabar?', 'estoque');
  }
  const proximas = (n.vence7 || []).filter((c) => c.vencimento !== n.hoje);
  if (proximas.length) {
    põe('vence7', 'atencao', `${plural(proximas.length, 'conta', 'contas')} nos próximos dias`, brl(n.somaC(proximas)),
      'Deixa o caixa preparado.', 'Tenho conta pra pagar?', 'pagar');
  }
  if (n.baixos && n.baixos.length && !(n.zerados && n.zerados.length)) {
    põe('baixos', 'atencao', `${plural(n.baixos.length, 'item', 'itens')} abaixo do mínimo`, '',
      `${lista(n.baixos.map((i) => i.nome), 3)}. Repõe antes do fim de semana.`, 'O que está acabando?', 'estoque');
  }
  if (n.aReceberAgora > 0.005 && n.diaDoMes <= 10) {
    const faltam = 10 - n.diaDoMes;
    põe('fiado', 'atencao', 'Fiado pra receber', brl(n.aReceberAgora),
      faltam > 0 ? `O prazo é até o dia 10 — faltam ${plural(faltam, 'dia', 'dias')}.` : 'O prazo acaba hoje.', 'Quanto tenho a receber?', 'fiados');
  } else if (n.aReceberAgora > 0.005 && n.diaDoMes > 10) {
    põe('fiado', 'urgente', 'Fiado vencido', brl(n.aReceberAgora),
      'Passou do dia 10. Manda a cobrança pelo WhatsApp.', 'Quanto tenho a receber?', 'fiados');
  }
  if (n.noLimite && n.noLimite.length) {
    põe('limite', 'atencao', `${lista(n.noLimite.map((d) => d.nome), 2)} no limite do fiado`, '',
      'Não libera mais nada sem receber.', 'Quanto tenho a receber?', 'fiados');
  }
  if (n.noPrejuizo && n.noPrejuizo.length) {
    põe('prejuizo', 'urgente', `${lista(n.noPrejuizo.map((m) => m.nome), 2)} saindo no prejuízo`, '',
      'Vende por menos do que custa. Sobe o preço ou muda a ficha.', 'Alguma coisa subiu de preço?', 'preco');
  }
  // Queda feia contra os dias iguais: isso não é notícia, é problema.
  const queda = !!(n.cmpOntem && n.cmpOntem.pct <= -25 && n.cmpOntem.dias >= 3);
  if (queda) {
    põe('queda', 'atencao', `Ontem foi ${Math.abs(n.cmpOntem.pct)}% abaixo do normal`, brl(n.cmpOntem.total),
      `${maiuscula(n.cmpOntem.dia)} costuma dar ${brl(n.cmpOntem.media)} aqui, na média de ${plural(n.cmpOntem.dias, 'dia igual', 'dias iguais')}. Vale entender o que foi.`,
      'Ontem foi bom ou ruim?', 'relatorios');
  }
  // Notícia do dia: fecha com o que ela sempre quer saber — agora com referência,
  // porque número sozinho não diz se foi bom ou ruim. Se a queda já virou aviso
  // ali em cima, esse não repete.
  if ((n.caixaOntem > 0 || n.fiadoOntem > 0) && !queda) {
    const base = `${brl(n.caixaOntem)} no caixa${n.fiadoOntem > 0.005 ? ` e ${brl(n.fiadoOntem)} no fiado` : ''}.`;
    const c = n.cmpOntem;
    const ref = c && c.dias >= 2
      ? ` ${c.pct > 4 ? `${c.pct}% ACIMA` : c.pct < -4 ? `${Math.abs(c.pct)}% abaixo` : 'Na média'} do que ${c.dia} costuma dar (${brl(c.media)}).`
      : '';
    põe('ontem', 'info', 'Ontem', brl(n.totalOntem), base + ref, 'Ontem foi bom ou ruim?', 'relatorios');
  }
  if (n.cmpSemana && Math.abs(n.cmpSemana.pct) >= 20 && n.cmpSemana.antes > 0) {
    const sobe = n.cmpSemana.pct > 0;
    põe('semana', 'info', `A semana veio ${sobe ? 'melhor' : 'mais fraca'}`, `${sobe ? '+' : ''}${n.cmpSemana.pct}%`,
      `Últimos sete dias: ${brl(n.cmpSemana.atual)}, contra ${brl(n.cmpSemana.antes)} nos sete anteriores.`,
      'Comparado com a semana passada?', 'relatorios');
  }
  if (n.previsao && n.previsao.dias) {
    põe('previsao', 'info', 'Previsão de hoje', brl(n.previsao.total),
      `Faixa normal de ${brl(n.previsao.min)} a ${brl(n.previsao.max)}.`, 'Previsão de hoje', 'previsao');
  }
  return a;
}

// O que ele mandaria fazer, por ordem de urgência.
export function recomendacoes(n) {
  const r = [];
  if (n.vencidas.length) r.push(`tu tem ${plural(n.vencidas.length, 'conta vencida', 'contas vencidas')} somando ${brl(n.somaC(n.vencidas))}. Resolve isso hoje — juro só cresce e come tua margem.`);
  if (n.resultado < 0) r.push(`o mês está negativo em ${brl(Math.abs(n.resultado))}.${n.maiorCat ? ` Teu maior gasto é ${n.maiorCat[0]}, com ${brl(n.maiorCat[1])}. Ataca essa linha primeiro.` : ''}`);
  if (n.aReceber > 0 && n.recMes > 0 && n.aReceber / n.recMes > 0.25) r.push(`o fiado em aberto já é ${Math.round((n.aReceber / n.recMes) * 100)}% do que tu faturou no mês. Está alto. Prioriza cobrar ${lista(n.devedores.map((d) => d.nome), 2)}.`);
  if (n.noLimite.length) r.push(`${lista(n.noLimite.map((d) => d.nome), 3)} ${n.noLimite.length === 1 ? 'bateu' : 'bateram'} o limite de fiado. Não libera mais nada sem receber.`);
  if (n.zerados.length) r.push(`${plural(n.zerados.length, 'item zerado', 'itens zerados')} no estoque. Venda perdida é a mais cara que existe.`);
  // Antes do "está abaixo do mínimo" vem o que já dá pra prever que vai faltar.
  if (n.riscoReserva && n.riscoReserva.length) {
    const r0 = n.riscoReserva[0];
    const q = Math.round(Number(r0.reserva.pessoas) || 1);
    r.push(`${quandoFalado(r0.reserva.data, n.hoje)} tem mesa de ${plural(q, 'pessoa', 'pessoas')} (${r0.reserva.nome}) e ${lista(r0.itens.map((i) => i.nome), 3)} ${r0.itens.length === 1 ? 'acaba' : 'acabam'} antes disso. Compra hoje.`);
  } else if (n.faltaNoFds && n.faltaNoFds.length) {
    r.push(`${lista(n.faltaNoFds.map((x) => x.nome), 3)} não ${n.faltaNoFds.length === 1 ? 'chega' : 'chegam'} no fim de semana, no ritmo que está saindo. Repõe antes de sexta.`);
  } else if (!n.zerados.length && n.baixos.length) {
    r.push(`${plural(n.baixos.length, 'item', 'itens')} abaixo do mínimo. Repõe antes do fim de semana.`);
  }
  if (n.cmpOntem && n.cmpOntem.pct <= -25 && n.cmpOntem.dias >= 3) {
    r.push(`ontem veio ${Math.abs(n.cmpOntem.pct)}% abaixo do que ${n.cmpOntem.dia} costuma dar (${brl(n.cmpOntem.media)} contra ${brl(n.cmpOntem.total)}). Se repetir, é padrão, não azar.`);
  }
  const caiu0 = (n.cairam || [])[0];
  if (caiu0 && caiu0.pct <= -50) r.push(`${caiu0.nome} caiu ${Math.abs(caiu0.pct)}% de saída: era ${caiu0.antes} em 30 dias, agora é ${caiu0.qtd}. Ou o preço, ou o lugar no cardápio.`);
  if (n.vence7.length) r.push(`${plural(n.vence7.length, 'conta vence', 'contas vencem')} nos próximos sete dias, ${brl(n.somaC(n.vence7))}. Deixa o caixa preparado.`);
  if (n.noPrejuizo && n.noPrejuizo.length) r.push(`${lista(n.noPrejuizo.map((m) => m.nome), 3)} ${n.noPrejuizo.length === 1 ? 'está saindo' : 'estão saindo'} por menos do que custa. Ou sobe o preço, ou muda a ficha.`);
  else if (n.altasCusto && n.altasCusto.length) { const a = n.altasCusto[0]; r.push(`${a.nome} subiu ${a.pct}% na última compra, de ${brl(a.de)} pra ${brl(a.para)}. Confere o preço de venda do que leva ele.`); }
  if (!r.length) {
    const top = n.topProdutos[0];
    r.push(`está tudo redondo. Foca em vender mais: ${top ? `teu carro-chefe é ${top.nome}` : 'trabalha teu carro-chefe'}.`);
  }
  return r;
}

// O relatório do que mudou. Se não mudou nada, ele diz isso e emenda com o que
// está pedindo atenção — pra a conversa nunca terminar em "nada".
export function novidadesTexto(n) {
  const l = arr(n.novidades);
  const quando = n.desdeMs ? faz(n.desdeMs) : '';
  const rec = recomendacoes(n);
  if (!l.length) {
    return `Desde a última vez que a gente falou${quando ? `, ${quando}` : ''}, nada mudou por aqui. Do que já estava: ${rec[0]}`;
  }
  return `Desde a última vez${quando ? `, ${quando}` : ''}: ${l.join(' ')} Agora, o que eu faria primeiro: ${rec[0]}`;
}

// Entende de que dia (ou período) a pergunta fala: "ontem", "sexta passada",
// "dia 3", "03/09", "essa semana", "mês passado"…
export function periodoDaPergunta(t, hoje) {
  const dd = (d) => d;
  if (tem(t, 'hoje', 'agora')) return { tipo: 'dia', ini: hoje, rotulo: 'hoje' };
  if (tem(t, 'ontem')) return { tipo: 'dia', ini: addDays(hoje, -1), rotulo: 'ontem' };
  if (tem(t, 'anteontem')) return { tipo: 'dia', ini: addDays(hoje, -2), rotulo: 'anteontem' };
  if (tem(t, 'semana passada', 'semana retrasada')) return { tipo: 'periodo', ini: addDays(hoje, -14), fim: addDays(hoje, -8), rotulo: 'na semana passada' };
  if (tem(t, 'essa semana', 'esta semana', 'na semana', 'ultimos 7', 'ultimos sete', 'semana')) return { tipo: 'periodo', ini: addDays(hoje, -6), fim: hoje, rotulo: 'nos últimos sete dias' };
  if (tem(t, 'mes passado')) { const d = addDays(hoje, -1); const ym = ymOf(`${ymOf(hoje)}-01`); const iniAnt = addDays(`${ym}-01`, -1); return { tipo: 'periodo', ini: `${ymOf(iniAnt)}-01`, fim: iniAnt, rotulo: 'no mês passado', _d: dd(d) }; }
  if (tem(t, 'esse mes', 'este mes', 'no mes', 'mes')) return { tipo: 'periodo', ini: `${ymOf(hoje)}-01`, fim: hoje, rotulo: 'neste mês' };

  // "03/09" ou "3/9"
  const mData = /(\d{1,2})[\/\-](\d{1,2})/.exec(t);
  if (mData) {
    const dia = String(Math.min(31, Math.max(1, +mData[1]))).padStart(2, '0');
    const mes = String(Math.min(12, Math.max(1, +mData[2]))).padStart(2, '0');
    const ano = hoje.slice(0, 4);
    const alvo = `${ano}-${mes}-${dia}`;
    return { tipo: 'dia', ini: alvo > hoje ? `${Number(ano) - 1}-${mes}-${dia}` : alvo, rotulo: `no dia ${dia}/${mes}` };
  }
  // "dia 3"
  const mDia = /dia (\d{1,2})\b/.exec(t);
  if (mDia) {
    const dia = String(Math.min(31, Math.max(1, +mDia[1]))).padStart(2, '0');
    let alvo = `${hoje.slice(0, 7)}-${dia}`;
    if (alvo > hoje) { const anterior = addDays(`${hoje.slice(0, 7)}-01`, -1); alvo = `${anterior.slice(0, 7)}-${dia}`; }
    return { tipo: 'dia', ini: alvo, rotulo: `no dia ${dia}/${alvo.slice(5, 7)}` };
  }
  // "sexta", "sábado"… : a última vez que esse dia da semana aconteceu.
  const DIAS_T = [['domingo', 0], ['segunda', 1], ['terca', 2], ['quarta', 3], ['quinta', 4], ['sexta', 5], ['sabado', 6]];
  for (const [nome] of DIAS_T) {
    if (t.includes(nome)) {
      for (let i = 0; i <= 7; i++) {
        const d = addDays(hoje, -i);
        if (norm(weekday(d)).startsWith(nome.slice(0, 5))) return { tipo: 'dia', ini: d, rotulo: `${nome === 'sabado' ? 'no sábado' : nome === 'domingo' ? 'no domingo' : `na ${nome}`}${i === 0 ? ' (hoje)' : ''}` };
      }
    }
  }
  return null;
}

// Quanta gente esteve no bar.
export function quantasPessoas(t, n) {
  const p = n.publico;
  const per = periodoDaPergunta(t, n.hoje) || { tipo: 'dia', ini: n.ontem, rotulo: 'ontem' };
  const fmtDia = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

  if (per.tipo === 'dia') {
    const pessoas = p.de(per.ini);
    const comandas = p.comandasDe(per.ini);
    const balcao = p.balcaoDe(per.ini);
    const maisBalcao = balcao ? ` Fora isso, ${plural(balcao, 'venda', 'vendas')} de balcão.` : '';
    if (!comandas) {
      return balcao
        ? `${maiuscula(per.rotulo)} não teve mesa — só ${plural(balcao, 'venda', 'vendas')} de balcão.`
        : `${maiuscula(per.rotulo)} não tem comanda fechada — ou o bar não abriu, ou ninguém fechou conta no sistema.`;
    }
    if (!pessoas) return `${maiuscula(per.rotulo)} foram ${plural(comandas, 'comanda', 'comandas')}, mas ninguém marcou quantas pessoas em cada mesa. Ao fechar a comanda, o garçom informa o número de pessoas — aí eu passo a te dizer isso.`;
    const gasto = p.gastoDe(per.ini);
    const porPessoa = pessoas > 0 ? gasto / pessoas : 0;
    // Se deu exatamente 1 por mesa, provavelmente ninguém contou de verdade.
    const suspeito = pessoas === comandas && comandas > 1
      ? ' Mas olha: deu exatamente uma pessoa por mesa, então acho que o pessoal não marcou quantos eram na comanda.'
      : '';
    return `${maiuscula(per.rotulo)} passaram ${plural(pessoas, 'pessoa', 'pessoas')} pelo bar, em ${plural(comandas, 'mesa', 'mesas')}. Deu ${brl(porPessoa)} por pessoa.${maisBalcao}${suspeito}`;
  }

  const pessoas = p.entre(per.ini, per.fim);
  if (!pessoas) return `${maiuscula(per.rotulo)} eu não tenho contagem de pessoas. Ela vem do número que o garçom informa ao fechar cada comanda.`;
  const dias = p.dias(per.ini, per.fim);
  const cheio = p.maisCheio(per.ini, per.fim);
  const media = dias > 0 ? Math.round(pessoas / dias) : 0;
  return `${maiuscula(per.rotulo)} passaram ${plural(pessoas, 'pessoa', 'pessoas')} pelo bar, em ${plural(dias, 'dia', 'dias')} de movimento — média de ${plural(media, 'pessoa', 'pessoas')} por dia.${cheio ? ` O dia mais cheio foi ${fmtDia(cheio.data)}, ${norm(weekday(cheio.data)).replace('-feira', '')}, com ${cheio.pessoas}.` : ''}`;
}

// Previsão de hoje, em dinheiro e em produto.
export function previsaoDoDia(n) {
  const p = n.previsao || {};
  const dia = (p.diaSemana || '').replace('-Feira', '').toLowerCase();
  if (!p.dias) {
    return `Ainda não tenho ${dia ? `${dia}s` : 'dias'} parecidos no histórico pra te dar previsão. Vai fechando as comandas e lançando o caixa que em duas ou três semanas eu te digo com segurança.`;
  }
  const partes = [`Pra hoje, ${dia}, eu espero uns ${brl(p.total)} — a faixa normal é de ${brl(p.min)} a ${brl(p.max)}.`];
  partes.push(`É a média ${p.dias === 1 ? 'do último dia igual a hoje' : `${p.dias === 8 ? 'das últimas oito' : `dos últimos ${p.dias}`} dias iguais a hoje`}: ${brl(p.caixa)} no caixa e ${brl(p.fiado)} no fiado${p.pedidos ? `, ${p.pedidos === 1 ? 'um pedido' : `uns ${p.pedidos} pedidos`}` : ''}${p.pessoas ? `, com ${p.pessoas === 1 ? 'uma pessoa' : `umas ${p.pessoas} pessoas`} no bar` : ''}.`);
  if (p.itens && p.itens.length) {
    partes.push(`Deve sair: ${p.itens.slice(0, 5).map((i) => `${i.qtd} ${i.nome}`).join(', ')}.`);
    // Cruza com o estoque: o que costuma sair hoje e está no fim é venda perdida.
    const risco = [];
    for (const prev of p.itens.slice(0, 12)) {
      const alvo = norm(prev.nome);
      const it = [...n.zerados, ...n.baixos].find((e) => {
        const en = norm(e.nome);
        return en === alvo || en.includes(alvo) || alvo.includes(en);
      });
      if (it && !risco.includes(it.nome)) risco.push(it.nome);
    }
    if (risco.length) partes.push(`Olha o estoque: ${lista(risco, 3)} ${risco.length === 1 ? 'está' : 'estão'} no fim e ${risco.length === 1 ? 'é' : 'são'} do que mais sai hoje. Repõe antes de abrir.`);
  }
  if (n.hojeAteAgora > 0.005) {
    const pct = p.total > 0 ? Math.round((n.hojeAteAgora / p.total) * 100) : 0;
    partes.push(`Até agora tu já fez ${brl(n.hojeAteAgora)}${pct ? `, ${pct}% da previsão` : ''}.`);
  }
  return partes.join(' ');
}

// Como foi, comparado com o que costuma ser. É o que transforma um número
// numa notícia: R$ 1.400 não diz nada; "26% abaixo do teu sábado normal" diz.
export function comparativoTexto(n) {
  const p = [];
  if (n.cmpOntem) {
    const c = n.cmpOntem;
    const quanto = Math.abs(c.pct);
    const base = `${c.dia} aqui costuma dar ${brl(c.media)}, na média ${c.dias === 1 ? 'do último dia igual' : `dos últimos ${c.dias} dias iguais`}.`;
    p.push(
      quanto <= 4
        ? `Ontem tu fez ${brl(c.total)} — em cima da média. ${maiuscula(base)}`
        : c.pct > 0
          ? `Ontem tu fez ${brl(c.total)}, ${quanto}% ACIMA do normal: ${base} Dia bom.`
          : `Ontem tu fez ${brl(c.total)}, ${quanto}% abaixo do normal: ${base}`,
    );
  } else {
    p.push('Ainda não tenho dias iguais suficientes pra comparar ontem. Vai lançando o caixa que em duas ou três semanas eu te digo.');
  }
  if (n.cmpSemana && n.cmpSemana.antes > 0) {
    const s = n.cmpSemana;
    p.push(`Na semana: ${brl(s.atual)} nos últimos sete dias, contra ${brl(s.antes)} nos sete anteriores — ${s.pct > 0 ? `${s.pct}% a mais` : s.pct < 0 ? `${Math.abs(s.pct)}% a menos` : 'igualzinho'}.`);
  }
  if (n.cmpMes) {
    const m = n.cmpMes;
    p.push(`No mês, até o dia ${m.ateDia}: ${brl(m.rec)} de receita contra ${brl(m.recAnt)} no mesmo pedaço do mês passado (${m.pctRec > 0 ? `+${m.pctRec}%` : `${m.pctRec}%`}), e ${brl(m.desp)} de gasto contra ${brl(m.despAnt)} (${m.pctDesp > 0 ? `+${m.pctDesp}%` : `${m.pctDesp}%`}).`);
    if (m.pctRec < -10 && m.pctDesp > 10) p.push('Vendendo menos e gastando mais: essa é a combinação que mata bar. Olha as despesas essa semana.');
  }
  if (n.melhorDia && n.piorDia && n.melhorDia.dia !== n.piorDia.dia) {
    p.push(`Teu melhor dia é ${n.melhorDia.dia}, média de ${brl(n.melhorDia.media)}; o pior é ${n.piorDia.dia}, ${brl(n.piorDia.media)}.`);
  }
  const sub = (n.subiram || [])[0];
  const cai = (n.cairam || [])[0];
  if (sub) p.push(`Subindo: ${sub.nome}, ${sub.qtd} unidades nos últimos 30 dias contra ${sub.antes} nos 30 antes (+${sub.pct}%).`);
  if (cai) p.push(`Caindo: ${cai.nome}, de ${cai.antes} pra ${cai.qtd} (${cai.pct}%).${cai.pct <= -80 ? ' Esse praticamente parou de sair — vale ver se ainda faz sentido no cardápio.' : ''}`);
  return p.join(' ');
}

// O melhor e o pior dia da semana, sozinhos.
export function diasDaSemanaTexto(n) {
  const l = arr(n.porDiaSemana);
  if (!l.length) return 'Ainda não tenho semanas suficientes lançadas pra te dizer qual é teu melhor dia. Vai fechando as comandas e lançando o caixa.';
  const ord = [...l].sort((a, b) => b.media - a.media);
  const linha = ord.map((d) => `${d.dia} ${brl(d.media)}`).join(', ');
  const melhor = ord[0], pior = ord[ord.length - 1];
  const extra = ord.length > 1 && pior.media > 0 && melhor.media / pior.media >= 3
    ? ` ${maiuscula(melhor.dia)} rende ${Math.round(melhor.media / pior.media)} vezes o que ${pior.dia} rende. Vale pensar se ${pior.dia} compensa abrir, ou se pede uma promoção.`
    : '';
  return `Na média das últimas semanas: ${linha}. Teu melhor dia é ${melhor.dia}.${extra}`;
}

// Avisar ANTES: em que dia cada coisa acaba, no ritmo que está saindo.
export function antecipacaoTexto(n) {
  const l = arr(n.ritmo).filter((r) => r.diasAte <= 14);
  if (!arr(n.ritmo).length) {
    return 'Ainda não consigo calcular o ritmo: preciso de saídas de estoque registradas (venda por comanda ou baixa manual) pra saber quanto sai por dia.';
  }
  if (!l.length) {
    const prox = arr(n.ritmo)[0];
    return `Nada acabando nas próximas duas semanas. O primeiro a pedir reposição é ${prox.nome}, e ainda dura uns ${plural(prox.diasAte, 'dia', 'dias')}.`;
  }
  const p = [];
  const comoEsta = (r) => (r.jaAcabou
    ? `${r.nome} já está zerado (saía ${r.porDia} ${r.unidade} por dia)`
    : `${r.nome} acaba ${quandoFalado(r.acabaEm, n.hoje)} (sai ${r.porDia} ${r.unidade} por dia e tem ${r.saldo})`);
  p.push(`No ritmo dos últimos dias: ${l.slice(0, 5).map(comoEsta).join('; ')}.`);
  if (n.riscoReserva && n.riscoReserva.length) {
    const r0 = n.riscoReserva[0];
    const q = Math.round(Number(r0.reserva.pessoas) || 1);
    p.push(`E olha o cruzamento: ${quandoFalado(r0.reserva.data, n.hoje)} tem mesa reservada pra ${plural(q, 'pessoa', 'pessoas')} (${r0.reserva.nome}), e ${lista(r0.itens.map((i) => i.nome), 3)} ${r0.itens.length === 1 ? 'acaba' : 'acabam'} antes disso. Compra antes.`);
  } else if (n.faltaNoFds && n.faltaNoFds.length) {
    p.push(`${lista(n.faltaNoFds.map((r) => r.nome), 3)} não ${n.faltaNoFds.length === 1 ? 'chega' : 'chegam'} no fim de semana. Repõe antes de sexta.`);
  }
  return p.join(' ');
}

// O que está pra vencer, em ordem de urgência.
export function validadeTexto(n) {
  const l = arr(n.vencendo);
  if (!l.length) {
    return 'Nada vencendo nos próximos sete dias. Lembrando que só entra nessa conta o que tem data de validade preenchida no estoque — item sem data eu não tenho como vigiar.';
  }
  const venceu = l.filter((v) => v.dias < 0);
  const perto = l.filter((v) => v.dias >= 0);
  const p = [];
  if (venceu.length) p.push(`Já venceu: ${venceu.map((v) => `${v.item.nome} (${textoValidade(v.dias)})`).join(', ')}. Tira do estoque e dá saída como vencido, pra a perda entrar no teu controle.`);
  if (perto.length) p.push(`${venceu.length ? 'E vence' : 'Vence'} nos próximos dias: ${perto.map((v) => `${v.item.nome} ${textoValidade(v.dias)}`).join(', ')}.`);
  if (perto.length) p.push('Dá pra salvar: encaixa num prato do dia, numa promoção ou no consumo da casa. Vencido é dinheiro que tu já pagou e vai pro lixo.');
  return p.join(' ');
}

export function briefing(n) {
  const p = ['Ó, Karen.'];
  if (n.caixaOntem > 0 || n.fiadoOntem > 0) {
    // Sempre com referência: o número sozinho não diz se foi bom ou ruim.
    const c = n.cmpOntem;
    const ref = c && c.dias >= 2
      ? ` Isso é ${Math.abs(c.pct) <= 4 ? 'em cima da' : c.pct > 0 ? `${c.pct}% acima da` : `${Math.abs(c.pct)}% abaixo da`} média de ${c.dia}, que é ${brl(c.media)}.`
      : '';
    p.push(`Ontem entrou ${brl(n.caixaOntem)} no caixa${n.fiadoOntem > 0.005 ? `, e mais ${brl(n.fiadoOntem)} ficaram no fiado — o dia fechou em ${brl(n.totalOntem)}` : ''}.${ref}`);
  } else {
    p.push('Ontem ainda não tem caixa lançado.');
  }
  if (n.recMes > 0 || n.despMes > 0) {
    const m = n.cmpMes;
    const ref = m ? ` Mês passado, até o dia ${m.ateDia}, tinha feito ${brl(m.recAnt)} — tu está ${m.pctRec > 0 ? `${m.pctRec}% acima` : m.pctRec < 0 ? `${Math.abs(m.pctRec)}% abaixo` : 'igual'}.` : '';
    p.push(`No mês tu fez ${brl(n.recMes)} de receita e gastou ${brl(n.despMes)}. ${n.resultado >= 0 ? `Está positivo em ${brl(n.resultado)}` : `Está negativo em ${brl(Math.abs(n.resultado))}`}.${ref}`);
  }
  if (n.previsao && n.previsao.dias) p.push(`Pra hoje eu espero uns ${brl(n.previsao.total)}.`);
  if (n.proximaReserva) {
    const q = Math.round(Number(n.proximaReserva.pessoas) || 1);
    p.push(`Tem mesa reservada ${quandoFalado(n.proximaReserva.data, n.hoje)}${n.proximaReserva.hora ? ` às ${n.proximaReserva.hora}` : ''}: ${n.proximaReserva.nome}, ${plural(q, 'pessoa', 'pessoas')}.`);
  }
  if (n.aReceber > 0.005) p.push(`Tem ${brl(n.aReceber)} pra receber de fiado${n.devedores[0] ? `, e o maior é ${n.devedores[0].nome}, com ${brl(n.devedores[0].total)}` : ''}.`);
  if (n.baixos.length) p.push(`${plural(n.baixos.length, 'item', 'itens')} abaixo do mínimo.`);
  const rec = recomendacoes(n);
  p.push(`O que eu faria primeiro: ${rec[0]}`);
  if (rec[1]) p.push(`Depois disso, ${rec[1]}`);
  return p.join(' ');
}

// Entende a pergunta e responde com os dados reais.
// ---------------------------------------------------------------------------
// "QUANTO PAGUEI DE PRÓ-LABORE NOS ÚLTIMOS 90 DIAS?"
//
// "Quero que o Darci saiba falar todas as minhas despesas, tipo o botão de
// procurar."
//
// É o botão de procurar, falado. E por isso usa A MESMA busca (resumoBusca):
// se o Darci somasse do jeito dele, um dia ele diria R$ 4.500 e a tela diria
// R$ 4.380, e ela não teria como saber em qual acreditar.
//
// Esta resposta NÃO passa pela IA. A IA recebe um resumo do bar, não cada
// lançamento — pra essa pergunta ela teria que chutar. Aqui a conta é exata.
// ---------------------------------------------------------------------------
const VOCATIVO = /^\s*(o |oi |ei |ola |hey |e ai )?darci[\s,.!:;-]*/;
const VERBO_GASTO = '(paguei|pagamos|pagou|pago|gastei|gastamos|gastou|gasto|gastos|saiu|sairam|despesa|despesas|custou)';
const EH_GASTO = new RegExp(`(quanto|quantos|qual|total|soma)\\b.*\\b${VERBO_GASTO}\\b|\\b${VERBO_GASTO}\\b.*\\bquanto\\b`);

export function ehPerguntaDeDespesa(texto) {
  const t = norm(texto).replace(VOCATIVO, '').replace(/[?!.]/g, ' ');
  return EH_GASTO.test(t);
}

const NUM_FALADO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, dez: 10, doze: 12, quinze: 15, trinta: 30, sessenta: 60, noventa: 90 };
const numeroDe = (s) => (/^\d+$/.test(s) ? Number(s) : (NUM_FALADO[s] || 0));

// De quando a pergunta fala — e a frase sem esse pedaço, pra o que sobrar ser
// só o nome da despesa. Sem período nenhum, vale 90 dias: é o mesmo padrão da
// aba Procurar, e a resposta avisa que foi isso que ela olhou.
export function periodoDaDespesa(t, hoje) {
  const tira = (re) => t.replace(re, ' ').replace(/\s+/g, ' ').trim();
  let m;
  if ((m = /\b(n?os |d?os )?ultim[oa]s? (\d+|[a-z]+) dias?\b/.exec(t)) && numeroDe(m[2]) > 0) {
    const d = numeroDe(m[2]);
    return { de: addDays(hoje, -(d - 1)), ate: hoje, rotulo: `nos últimos ${d} dias`, resto: tira(m[0]) };
  }
  if ((m = /\b(n?os |d?os )?ultim[oa]s? (\d+|[a-z]+) mes(es)?\b/.exec(t)) && numeroDe(m[2]) > 0) {
    const k = numeroDe(m[2]);
    return { de: addDays(hoje, -(k * 30 - 1)), ate: hoje, rotulo: `nos últimos ${k} meses`, resto: tira(m[0]) };
  }
  if ((m = /\b(n?o |d?o )?ultimo ano\b|\b(n?os |d?os )?ultimos 12 meses\b/.exec(t))) {
    return { de: addDays(hoje, -364), ate: hoje, rotulo: 'nos últimos 12 meses', resto: tira(m[0]) };
  }
  if ((m = /\b(n?o |d?o )?mes passado\b/.exec(t))) {
    const fim = addDays(`${ymOf(hoje)}-01`, -1);
    return { de: `${ymOf(fim)}-01`, ate: fim, rotulo: 'no mês passado', resto: tira(m[0]) };
  }
  if ((m = /\b(n?ess?e|n?este|d?ess?e|d?este|no|do) mes\b/.exec(t))) {
    return { de: `${ymOf(hoje)}-01`, ate: hoje, rotulo: 'neste mês', resto: tira(m[0]) };
  }
  if ((m = /\b(n?ess?e|n?este|d?ess?e|d?este|no|do) ano\b/.exec(t))) {
    return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje, rotulo: 'neste ano', resto: tira(m[0]) };
  }
  if ((m = /\b(n?ess?a|n?esta|d?ess?a|d?esta|na|da) semana\b|\b(n?os )?ultimos sete dias\b/.exec(t))) {
    return { de: addDays(hoje, -6), ate: hoje, rotulo: 'nos últimos 7 dias', resto: tira(m[0]) };
  }
  if ((m = /\bontem\b/.exec(t))) return { de: addDays(hoje, -1), ate: addDays(hoje, -1), rotulo: 'ontem', resto: tira(m[0]) };
  if ((m = /\bhoje\b/.exec(t))) return { de: hoje, ate: hoje, rotulo: 'hoje', resto: tira(m[0]) };
  return { de: addDays(hoje, -89), ate: hoje, rotulo: 'nos últimos 90 dias', resto: t, padrao: true };
}

// O que sobra da frase depois de tirar a pergunta, o verbo e o período: o
// nome da despesa. "quanto paguei de pro labore" -> "pro labore".
const LIGA = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'em', 'no', 'na', 'nos', 'nas', 'o', 'a', 'os', 'as', 'pelo', 'pela', 'para', 'pra', 'ja', 'eu', 'nos', 'a gente', 'que', 'foi', 'no total', 'ao todo', 'total', 'tudo', 'so', 'desde']);
function assuntoDaDespesa(resto) {
  let s = resto;
  const iv = s.search(new RegExp(`\\b${VERBO_GASTO}\\b`));
  if (iv >= 0) {
    const depois = s.slice(iv).replace(new RegExp(`^${VERBO_GASTO}\\b`), '').trim();
    // "pró-labore, quanto paguei?" — o assunto veio antes do verbo.
    s = depois || s.slice(0, iv).replace(/\b(quanto|quantos|qual|total|soma)\b.*$/, '').trim();
  }
  let pal = s.split(' ').filter(Boolean);
  while (pal.length && LIGA.has(pal[0])) pal.shift();
  while (pal.length && LIGA.has(pal[pal.length - 1])) pal.pop();
  return pal.join(' ');
}

// A FALA PERDOA MAIS QUE O TECLADO PRECISA.
//
// Ela escreveu "pró labora". O microfone escreve "pró-labor", "aluguéis",
// "assinatura". Uma letra no fim não pode ser a diferença entre a resposta e
// "não achei". Então, se a palavra inteira não acha nada, tenta de novo sem a
// última letra, e depois sem as duas últimas — só em palavra comprida, pra
// "gás" não virar "g".
function buscarComPerdao(despesas, termo, de, ate) {
  let r = resumoBusca(despesas, { termo, de, ate });
  if (r.n || !termo) return r;
  for (const corte of [1, 2]) {
    const curto = termo.split(' ').map((w) => (w.length >= 4 + corte ? w.slice(0, -corte) : w)).join(' ');
    if (curto === termo) continue;
    r = resumoBusca(despesas, { termo: curto, de, ate });
    if (r.n) return r;
  }
  return r;
}

export function despesaTexto(texto, n) {
  const hoje = n.hoje;
  const t = norm(texto).replace(VOCATIVO, '').replace(/[?!.,;:]/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  const per = periodoDaDespesa(t, hoje);
  const termo = assuntoDaDespesa(per.resto);
  const r = buscarComPerdao(arr(n.despesasTodas), termo, per.de, per.ate);
  const Rot = per.rotulo.charAt(0).toUpperCase() + per.rotulo.slice(1);
  const aviso = per.padrao ? ' Olhei os últimos 90 dias; se quiser outro período, é só dizer.' : '';

  if (!r.n) {
    return termo
      ? `Não achei nenhuma despesa com "${termo}" ${per.rotulo}. Tenta outra palavra, ou um período maior.${aviso}`
      : `Não tem nenhuma despesa lançada ${per.rotulo}.${aviso}`;
  }

  const vezes = plural(r.n, 'lançamento', 'lançamentos');
  const cats = r.porCategoria;
  let frase;
  if (!termo) {
    const top = cats.slice(0, 3).map((c) => `${c.categoria} ${brl(c.total)}`).join(', ');
    frase = `${Rot} saíram ${brl(r.total)} em despesas, em ${vezes}. Onde mais foi: ${top}.`;
  } else {
    // Tudo numa categoria só: o nome dela é o jeito certo de dizer. Espalhado
    // em várias, repete a palavra que ela usou.
    const nome = cats.length === 1 ? cats[0].categoria : `"${termo}"`;
    frase = `${Rot} tu pagou ${brl(r.total)} de ${nome}, em ${vezes}.`;
    if (cats.length > 1) frase += ` Está em ${cats.length} categorias: ${cats.slice(0, 3).map((c) => `${c.categoria} ${brl(c.total)}`).join(', ')}.`;
  }
  if (r.mesesNaJanela > 1) frase += ` Dá ${brl(r.mediaMes)} por mês.`;
  if (r.anterior && r.variacaoPct != null && r.dias > 1) {
    frase += r.variacaoPct === 0
      ? ` Nos ${r.dias} dias antes disso foi a mesma coisa.`
      : ` Nos ${r.dias} dias antes disso foram ${brl(r.anterior.total)}: ${r.variacaoPct > 0 ? 'subiu' : 'caiu'} ${Math.abs(r.variacaoPct)}%.`;
  }
  return frase + aviso;
}

function responderCru(texto, n) {
  const t = norm(texto);
  if (!t.trim()) return 'Pode falar. Me pergunta a previsão de hoje, como foi ontem, quanto tu tem pra receber, o que está acabando, ou pede o briefing do dia.';

  // "Quanto paguei de pró-labore nos últimos 90 dias?" vem ANTES de tudo o
  // mais: a frase quase sempre tem "mês", "conta" ou "pagar" dentro, e cairia
  // numa resposta genérica do mês em vez da soma que ela pediu.
  if (ehPerguntaDeDespesa(texto)) return despesaTexto(texto, n);

  if (tem(t, 'mudou', 'novidade', 'aconteceu', 'me atualiza', 'o que rolou', 'algo novo', 'alguma nova', 'desde ontem', 'novidades')) return novidadesTexto(n);

  if (tem(t, 'briefing', 'resumo', 'como estamos', 'como esta o bar', 'panorama', 'bom dia', 'boa tarde', 'boa noite', 'me atualiza')) return briefing(n);

  if (tem(t, 'quantas pessoas', 'quanta gente', 'quantos clientes', 'publico', 'movimento de pessoas', 'quantas pessoa', 'gente veio', 'gente esteve', 'pessoas vieram', 'pessoas estiveram', 'lotacao', 'fluxo de pessoas')) return quantasPessoas(t, n);

  if (tem(t, 'previsao', 'previsto', 'projecao', 'estimativa', 'espero hoje', 'espera hoje', 'esperar hoje', 'vou vender', 'devo vender', 'vai vender', 'vai render', 'movimento hoje', 'movimento de hoje', 'como vai ser hoje', 'venda de hoje', 'vendas de hoje', 'quanto hoje', 'quanto vou fazer', 'quanto devo fazer')) return previsaoDoDia(n);

  // Comparar com o passado. Vem antes das outras porque "como foi ontem
  // comparado" tem que cair aqui, não na resposta seca de ontem.
  if (tem(t, 'melhor dia', 'pior dia', 'dia da semana', 'que dia rende', 'qual dia vende', 'dias da semana')) return diasDaSemanaTexto(n);
  if (tem(t, 'comparado', 'comparando', 'compara', 'comparacao', 'melhorou', 'piorou', 'foi bom ou ruim', 'bom ou ruim', 'foi bom', 'caiu', 'cresceu', 'aumentou o movimento', 'diminuiu', 'esta melhor', 'esta pior', 'em relacao', 'que o mes passado', 'que a semana passada', 'que o normal', 'dentro da media', 'acima da media', 'abaixo da media')) return comparativoTexto(n);
  // Avisar antes.
  // "vence" também é palavra de boleto ("tenho conta vencendo?"). Quando a
  // frase fala de conta, deixa passar pra resposta das contas lá embaixo.
  const ehDeConta = tem(t, 'conta', 'boleto', 'pagar', 'fornecedor', 'vencimento');
  if (!ehDeConta && tem(t, 'vencendo', 'vence', 'validade', 'vencido', 'estragar', 'estragando', 'perto de vencer', 'prazo')) return validadeTexto(n);
  if (tem(t, 'vai acabar', 'quando acaba', 'quanto dura', 'dura quanto', 'ate quando', 'preciso comprar', 'tenho que comprar', 'o que comprar', 'da pra quantos dias', 'quantos dias', 'ritmo', 'aguenta ate')) return antecipacaoTexto(n);

  if (tem(t, 'ontem', 'fechou ontem')) {
    if (!(n.caixaOntem > 0 || n.fiadoOntem > 0)) return 'Ontem ainda não tem caixa lançado na Finanças. Lança lá que eu te digo o número.';
    const pesOntem = n.publico.de(n.ontem);
    const contou = pesOntem > 0 && !(pesOntem === n.pedidosOntem && n.pedidosOntem > 1);
    const gente = contou ? ` Passaram ${plural(pesOntem, 'pessoa', 'pessoas')} pelo bar, ${brl(n.publico.gastoDe(n.ontem) / pesOntem)} por pessoa.` : '';
    return `Ontem entrou ${brl(n.caixaOntem)} no caixa${n.fiadoOntem > 0.005 ? `, mais ${brl(n.fiadoOntem)} no fiado. O dia fechou em ${brl(n.totalOntem)}` : ''}.${n.pedidosOntem ? ` Foram ${plural(n.pedidosOntem, 'pedido', 'pedidos')}, ticket médio de ${brl(n.ticketOntem)}.` : ''}${gente}`;
  }

  if (tem(t, 'receber', 'fiado', 'devendo', 'deve', 'cobrar', 'devedor')) {
    if (n.aReceber <= 0.005) return 'Ninguém está te devendo. Fiado zerado — isso é ótimo pro teu caixa.';
    const top = n.devedores.slice(0, 4).map((d) => `${d.nome} ${brl(d.total)}`).join(', ');
    const alerta = n.noLimite.length ? ` E olha: ${lista(n.noLimite.map((d) => d.nome), 3)} já bateu o limite.` : '';
    // Separa o que já venceu (consumo dos meses passados) do que ainda corre.
    const ciclo = n.aReceberAgora > 0.005 && n.aReceberProximo > 0.005
      ? ` Desse total, ${brl(n.aReceberAgora)} é de quem tem conta do mês passado e ${n.diaDoMes <= 10 ? 'vence até o dia 10' : 'já passou do dia 10'}; ${brl(n.aReceberProximo)} é de quem só começou a consumir depois que o mês virou, e cai no ciclo que vem.`
      : n.aReceberAgora > 0.005
        ? ` Tudo isso entra na cobrança e ${n.diaDoMes <= 10 ? 'vence até o dia 10' : 'já passou do dia 10 — está atrasado'}.`
        : ' É tudo de gente que só começou a consumir depois que o mês virou — paga do dia 01 ao 10 do mês que vem.';
    return `Tu tem ${brl(n.aReceber)} pra receber, de ${plural(n.devedores.length, 'cliente', 'clientes')}. Os maiores: ${top}.${ciclo}${alerta} Cobrança se faz cedo, não na véspera.`;
  }

  if (tem(t, 'acabando', 'estoque', 'falta', 'faltando', 'repor', 'acabou', 'minimo')) {
    if (!n.baixos.length && !n.zerados.length) return `Está tranquilo, nada abaixo do mínimo. Tu tem ${brl(n.valorEstoque)} parado em mercadoria.`;
    const nomes = lista(n.baixos.map((it) => it.nome), 5);
    const zer = n.zerados.length ? ` E tem ${plural(n.zerados.length, 'item zerado', 'itens zerados')}.` : '';
    return `${plural(n.baixos.length, 'item', 'itens')} abaixo do mínimo: ${nomes}${n.baixos.length > 5 ? ', e mais alguns' : ''}.${zer} Repõe antes do fim de semana pra não perder venda.`;
  }

  if (tem(t, 'mes', 'mensal', 'lucro', 'prejuizo', 'resultado', 'sobrou', 'ganhando')) {
    if (n.recMes <= 0 && n.despMes <= 0) return 'Esse mês ainda não tem lançamento. Assim que tu lançar receita e despesa eu te digo o resultado.';
    const margem = n.recMes > 0 ? Math.round((n.resultado / n.recMes) * 100) : 0;
    return `No mês tu fez ${brl(n.recMes)} de receita e gastou ${brl(n.despMes)}. ${n.resultado >= 0 ? `Sobrou ${brl(n.resultado)}, margem de ${margem}%` : `Faltou ${brl(Math.abs(n.resultado))}`}.${n.maiorCat ? ` Teu maior gasto é ${n.maiorCat[0]}, ${brl(n.maiorCat[1])}.` : ''}`;
  }

  if (tem(t, 'conta', 'boleto', 'pagar', 'vencendo', 'vencer', 'vencida')) {
    if (!n.vencidas.length && !n.vence7.length) return 'Nenhuma conta vencida nem vencendo essa semana. Caixa livre.';
    const a = n.vencidas.length ? `Tu tem ${plural(n.vencidas.length, 'conta vencida', 'contas vencidas')}, ${brl(n.somaC(n.vencidas))}. ` : '';
    const b = n.vence7.length ? `${plural(n.vence7.length, 'conta vence', 'contas vencem')} nos próximos sete dias, ${brl(n.somaC(n.vence7))}.` : '';
    return `${a}${b} ${n.vencidas.length ? 'Paga ou negocia as vencidas hoje — juro só cresce.' : 'Deixa o caixa preparado.'}`;
  }

  if (tem(t, 'mais vende', 'mais vendido', 'top', 'carro-chefe', 'carro chefe', 'melhor produto', 'campeao')) {
    if (!n.topProdutos.length) return 'Ainda não tenho venda de comanda suficiente pra te dizer. Conforme tu for fechando comanda eu te falo.';
    const top = n.topProdutos.slice(0, 5).map((p) => `${p.nome}, ${plural(p.qtd, 'unidade', 'unidades')}`).join('; ');
    return `Nos últimos trinta dias, teus campeões: ${top}. O primeiro é teu carro-chefe: não deixa faltar e cuida bem da margem dele.`;
  }

  if (tem(t, 'faco hoje', 'o que fazer', 'prioridade', 'conselho', 'recomenda', 'foco', 'devo fazer')) {
    const r = recomendacoes(n);
    return `Tuas prioridades: ${r.slice(0, 3).map((x, i) => `${i + 1}. ${x}`).join(' ')}`;
  }

  if (tem(t, 'tarefa', 'pendencia', 'to do', 'todo')) {
    if (!n.tarefasAbertas.length) return 'Nenhuma tarefa em aberto. Lista limpa.';
    return `Tu tem ${plural(n.tarefasAbertas.length, 'tarefa', 'tarefas')} em aberto. As primeiras: ${lista(n.tarefasAbertas.map((t2) => t2.texto), 4)}.`;
  }

  if (tem(t, 'quanto tem em estoque', 'valor do estoque', 'parado', 'mercadoria')) {
    return `Tu tem ${brl(n.valorEstoque)} parado em mercadoria. Dinheiro em prateleira não rende — cuidado pra não comprar demais.`;
  }

  if (tem(t, 'margem', 'quanto sobra', 'quanto lucro', 'lucro do', 'custa', 'custo do', 'subiu', 'encareceu', 'aumentou de preco')) {
    // Perguntou de um produto específico? Procura pelo nome na pergunta.
    const alvo = n.margens.find((m) => t.includes(norm(m.nome)) && norm(m.nome).length > 3);
    if (alvo) {
      return `${alvo.nome}: tu vende a ${brl(alvo.preco)} e o custo da ficha é ${brl(alvo.custo)}. Sobra ${brl(alvo.lucro)}, ${Math.round(alvo.margem)}% de margem.${alvo.completo ? '' : ' Mas olha: falta custo de algum ingrediente na ficha, então esse número está por baixo.'}`;
    }
    if (tem(t, 'subiu', 'encareceu', 'custo', 'aumentou')) {
      if (!n.altasCusto.length) return 'Nenhum insumo subiu de preço nas últimas compras. Teus custos estão firmes.';
      const top = n.altasCusto.slice(0, 3).map((a) => `${a.nome} subiu ${a.pct}%, de ${brl(a.de)} pra ${brl(a.para)}`).join('; ');
      return `Subiu de preço na última compra: ${top}. Confere se o preço de venda do que usa isso ainda fecha.`;
    }
    if (!n.margens.length) return 'Ainda não dá pra calcular margem: os produtos precisam de ficha técnica com os ingredientes e o custo do estoque.';
    const piores = n.margens.filter((m) => m.completo).slice(0, 3).map((m) => `${m.nome} (${Math.round(m.margem)}%)`).join(', ');
    const prej = n.noPrejuizo.length ? ` E olha, ${plural(n.noPrejuizo.length, 'produto está dando prejuízo', 'produtos estão dando prejuízo')}: ${lista(n.noPrejuizo.map((m) => m.nome), 3)}.` : '';
    return `Tuas piores margens: ${piores}.${prej} Me pergunta de um produto pelo nome que eu te dou o número dele.`;
  }

  if (tem(t, 'obrigad', 'valeu', 'legal', 'otimo')) return 'Que isso. Estamos juntos — qualquer hora tu me chama.';
  if (tem(t, 'quem e voce', 'o que voce faz', 'seu nome', 'teu nome', 'darci')) {
    return 'Eu sou o Darci, teu sócio aqui dentro do PicoOS. Manezinho da ilha. Leio teus números o tempo todo — caixa, fiado, estoque, contas e vendas — e te digo, sem enrolação, onde está o dinheiro e onde está o problema.';
  }

  return `${NAO_ENTENDI} Toca numa das sugestões aqui embaixo, ou me pergunta assim: a previsão de hoje, como foi ontem, quanto tenho a receber, o que está acabando, como está o mês, tenho conta pra pagar, o que mais vende, ou o que eu faço hoje.`;
}

// ---------------------------------------------------------------------------
// O jeito de falar. O conteúdo é sempre o mesmo — muda o tempero.
//   leve       = português correto, direto
//   manezinho  = jeito da ilha: "tá", "pra", "ó", "tô de olho" (padrão)
//   carregado  = mais o ritmo com "né" (e, na voz, o chiado da ilha)
// Nada de gramática quebrada: manezinho fala certo, só fala solto.
const ABERTURAS = ['Ó, ', 'Olha só, ', 'Ó só, ', 'Pois é, '];
const FECHOS = ['', '', '', ' É isso, ó.', ' Vai por mim.', ' Tô de olho aqui.'];
// Só troca a maiúscula do começo se a primeira palavra não for nome próprio.
const COMUNS = /^(tu|ainda|nos|no|na|essa|esse|esta|est[aá]|t[aá]|pra|para|eu|deve|pode|tem|como|se|nenhum|nenhuma|ningu[eé]m|que|hoje|ontem|isso|foi|falta|faltou|sobrou|paga|rep[oõ]e|olha|tua|tuas|teu|teus|meu|minha|nada|desde|agora|quem|quanto|vamos|acabou|entrou|saiu|d[eé])$/i;
const embaralha = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

// Troca uma palavra inteira. Não dá pra usar \b: em JavaScript o "á" não conta
// como letra, então /\bestá\b/ nunca casaria com "está no limite".
const solta = (t, de, por) => t.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${de}(?![\\p{L}\\p{N}])`, 'gu'), (m, antes) => antes + por);

export function temperar(texto, nivel = 'manezinho') {
  let t = String(texto == null ? '' : texto).trim();
  if (!t || nivel === 'leve') return t;
  for (const [de, por] of [['Está', 'Tá'], ['está', 'tá'], ['Estão', 'Tão'], ['estão', 'tão'],
    ['Estou', 'Tô'], ['estou', 'tô'], ['para', 'pra'], ['Você', 'Tu'], ['você', 'tu'], ['muito', 'bem']]) {
    t = solta(t, de, por);
  }
  const h = embaralha(t);
  if (!/^(Ó|Olha|Pois é)/.test(t)) {
    const primeira = t.split(/[\s,.]/)[0];
    const corpo = COMUNS.test(primeira) ? t[0].toLowerCase() + t.slice(1) : t;
    t = ABERTURAS[h % ABERTURAS.length] + corpo;
  }
  // Um "né" no fim da primeira frase. O ponto tem que ser mesmo de fim de
  // frase — o "." de R$ 2.413,23 não vale.
  if (nivel === 'carregado') t = t.replace(/^([^.!?]{18,}?)([.!?])(?=\s|$)/, (m, frase, p) => `${frase}, né${p}`);
  const fecho = FECHOS[(h >>> 3) % FECHOS.length];
  return fecho && !/\?$/.test(t) ? t + fecho : t;
}

// A resposta que sai pra ela: o conteúdo do Darci, no jeito de falar escolhido.
export function responder(texto, n, nivel) {
  return temperar(responderCru(texto, n), nivel == null ? 'manezinho' : nivel);
}

// ---------------------------------------------------------------------------
// Anotar por voz. O Darci entende uma ordem falada e devolve o que ENTENDEU —
// quem grava é a tela, e só depois da dona confirmar. Nada é salvo no escuro.
//
//   "lança 50 de gelo"            -> despesa de R$ 50, Gelo
//   "dá baixa de 3 bacon, perda"  -> saída de 3 no estoque, motivo Desperdício
//   "anota comprar guardanapo"    -> tarefa no TO DO
// Pelo `num` da casa. A régua própria apagava todo ponto antes de ler, então
// "lança 150.50 de gelo" virava quinze mil. `num` entende as duas escritas:
// ponto com duas casas é decimal, com três é milhar.
const numeroBR = (s) => num(s);
const qtdBR = (v) => Number(Number(v).toFixed(3)).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const maiuscula = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function interpretarComando(texto, { estoque = [], despesas = [] } = {}) {
  // Chamar ele pelo nome é natural ("Darci, anota…") — tira isso da frente
  // antes de tentar entender a ordem.
  const cru = String(texto || '').trim().replace(/^\s*(?:darc[iyí]|darce)\s*[,.:!]?\s*/i, '');
  const t = norm(cru);
  if (!t) return null;
  // PERGUNTA NÃO É ORDEM. "Quanto paguei de pró-labore nos últimos 90 dias?"
  // tem "paguei" e tem um número solto: sem esta linha, o Darci oferecia
  // LANÇAR uma despesa de R$ 90. Quem pergunta um número não pode sair com um
  // lançamento novo no financeiro.
  if (ehPerguntaDeDespesa(texto)) return null;

  // Onde está o dinheiro na frase: "R$60", "60 reais", "60,50" ou um número solto.
  const mVal = /r\$\s*(\d+(?:[.,]\d+)?)/.exec(t)
    || /(\d+(?:[.,]\d+)?)\s*(?:reais?|conto|pila)/.exec(t)
    || /(?:^|\s)(\d+(?:[.,]\d+)?)(?:\s|$)/.exec(t);
  const valor = mVal ? numeroBR(mVal[1]) : 0;

  const falaDePerda = /baixa|perd[ai]|quebr|estrag|joguei fora|venceu|vencid/.test(t);
  const falaDeDespesa = /despes|gast|paguei|pagamos|comprei|compramos|lan[cç]|nota|anota|registra|conta de/.test(t);
  const falaDeTarefa = /(?:^|\s)(anota|anotar|nota|lembra|lembre|lembrete|preciso|tenho que|tarefa|bota na lista|p[oõ]e na lista)(?:\s|$)/.test(t);

  // 1) Perda no estoque: precisa casar com um item cadastrado.
  if (falaDePerda) {
    const achados = arr(estoque)
      .map((it) => ({ it, nome: norm(it.nome) }))
      .filter((x) => x.nome.length > 2 && t.includes(x.nome))
      .sort((a, b) => b.nome.length - a.nome.length);
    if (achados.length) {
      const it = achados[0].it;
      const motivo = /venceu|vencid/.test(t) ? 'Vencido' : /quebr/.test(t) ? 'Quebra' : 'Desperdício';
      const qtd = valor > 0 ? valor : 1;
      return {
        tipo: 'perda',
        titulo: 'Baixar do estoque',
        resumo: `Baixar ${qtdBR(qtd)} ${it.unidade || 'un'} de ${limparNome(it.nome)}, como ${motivo.toLowerCase()}.`,
        dados: { itemId: it.id, nome: limparNome(it.nome), qtd, motivo, unidade: it.unidade || 'un' },
      };
    }
  }

  // 2) Compromisso na agenda: tem dia e/ou hora marcada. Vem antes da despesa,
  // senão "dia 12 às 15h" viraria uma despesa de R$ 12.
  const hoje = diaOperacional();
  const dataMarcada = proximaData(t, hoje);
  const horaMarcada = horaDaFrase(t);
  const falaDeCompromisso = falaDeTarefa || /agenda|marca[r]?(?:\s|$)|compromisso|reuniao|ligar|contato|visita|entrega/.test(t);
  if (falaDeCompromisso && (dataMarcada || horaMarcada)) {
    const tituloEv = maiuscula(tituloLimpo(cru));
    if (tituloEv.length > 2) {
      const data = dataMarcada || hoje;
      return {
        tipo: 'agenda',
        titulo: 'Marcar na agenda',
        resumo: `${tituloEv} — ${data.slice(8, 10)}/${data.slice(5, 7)}${horaMarcada ? ` às ${horaMarcada}` : ' (dia todo)'}.`,
        dados: { titulo: tituloEv, data, hora: horaMarcada || '', diaTodo: !horaMarcada },
      };
    }
  }

  // 3) Despesa: qualquer jeito de falar, desde que tenha um valor.
  if (falaDeDespesa && valor > 0) {
    const descricao = maiuscula(descricaoLimpa(cru));
    const parecida = descricao && arr(despesas).find((d) => d && d.descricao && norm(d.descricao).includes(norm(descricao).slice(0, 6)));
    const categoria = (parecida && parecida.categoria) || 'A classificar';
    return {
      tipo: 'despesa',
      titulo: 'Lançar despesa',
      resumo: descricao
        ? `Lançar despesa de ${brl(valor)} — ${descricao} (${categoria}), hoje.`
        : `Lançar despesa de ${brl(valor)} hoje. Me diz do que foi, que aí eu completo.`,
      dados: { valor, descricao, categoria },
    };
  }

  // 4) Tarefa: o resto do que começa com "anota/lembra/preciso".
  const mTar = /(?:^|\s)(?:me\s+)?(?:anota|anotar|nota|lembra|lembre|lembrete|preciso|tenho que|tarefa|bota na lista|p[oõ]e na lista)\s+(?:que\s+|de\s+|do\s+|da\s+|pra\s+|para\s+)?(.+)$/i.exec(cru);
  if (falaDeTarefa && mTar && mTar[1].trim().length > 2) {
    const texto2 = maiuscula(limparNome(mTar[1]));
    return { tipo: 'tarefa', titulo: 'Anotar no TO DO', resumo: `Anotar no TO DO: "${texto2}".`, dados: { texto: texto2 } };
  }

  return null;
}

// Tira da frase o valor e as palavras de comando, pra sobrar só o "do que foi".
// "Nota em despesas R$60" -> "" (aí ela completa na tela);
// "paguei 340 de fornecedor" -> "fornecedor".
function descricaoLimpa(cru) {
  return String(cru)
    .replace(/r\$\s*\d+(?:[.,]\d+)?/gi, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*(?:reais?|conto|pila)?/gi, ' ')
    .replace(/^\s*(?:anota(?:r)?|nota|lan[cç]a(?:r)?|registra(?:r)?|paguei|pagamos|gastei|gastamos|comprei|compramos|bota|p[oõ]e)\s*/i, '')
    .replace(/\b(?:em|no|na|nas|nos|de|do|da|pra|para|com)\s+(?:despesas?|finan[cç]as?|gastos?|contas?)\b/gi, ' ')
    .replace(/^\s*(?:em|no|na|de|do|da|pra|para|com|a|o)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// A PRÓXIMA vez que esse dia acontece (agenda olha pra frente, não pra trás).
function proximaData(t, hoje) {
  if (/depois de amanha/.test(t)) return addDays(hoje, 2);
  if (/amanha/.test(t)) return addDays(hoje, 1);
  if (/\bhoje\b|hoje a noite|essa noite|mais tarde/.test(t)) return hoje;

  const mData = /(\d{1,2})[\/\-](\d{1,2})/.exec(t);
  if (mData) {
    const dia = String(Math.min(31, Math.max(1, +mData[1]))).padStart(2, '0');
    const mes = String(Math.min(12, Math.max(1, +mData[2]))).padStart(2, '0');
    const alvo = `${hoje.slice(0, 4)}-${mes}-${dia}`;
    return alvo < hoje ? `${Number(hoje.slice(0, 4)) + 1}-${mes}-${dia}` : alvo;
  }
  const mDia = /dia (\d{1,2})\b/.exec(t);
  if (mDia) {
    const dia = String(Math.min(31, Math.max(1, +mDia[1]))).padStart(2, '0');
    const alvo = `${hoje.slice(0, 7)}-${dia}`;
    if (alvo >= hoje) return alvo;
    const proxMes = addDays(`${hoje.slice(0, 7)}-28`, 7); // cai no mês seguinte
    return `${proxMes.slice(0, 7)}-${dia}`;
  }
  const nomes = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  for (const nome of nomes) {
    if (!t.includes(nome)) continue;
    for (let i = 1; i <= 7; i++) {
      const d = addDays(hoje, i);
      if (norm(weekday(d)).startsWith(nome.slice(0, 5))) return d;
    }
  }
  return '';
}

// "13h", "13:30", "9h30", "as 8" -> "13:00", "13:30", "09:30", "08:00".
function horaDaFrase(t) {
  const m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(t) || /\b[aà]s?\s+(\d{1,2})\b/.exec(t);
  if (!m) return '';
  let h = Math.min(23, Math.max(0, parseInt(m[1], 10) || 0));
  const min = m[2] ? Math.min(59, parseInt(m[2], 10)) : 0;
  // "às 8 da noite" / "8 da tarde" viram 20h.
  if (h <= 11 && /da noite|a noite|da tarde|de tarde|da madrugada/.test(t)) h += 12;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// Tira da frase o comando e as marcas de tempo, pra sobrar só o compromisso.
// "anota que segunda as 13h tenho que entrar em contato com Destino Floripa"
//   -> "entrar em contato com Destino Floripa"
function tituloLimpo(cru) {
  return String(cru)
    .replace(/^\s*(?:me\s+)?(?:anota(?:r)?|nota|lembra|lembre|lembrete|marca(?:r)?|agenda(?:r)?|bota|p[oõ]e|preciso|tenho que)\s*/i, '')
    .replace(/^\s*(?:que|de|pra|para)\s+/i, '')
    .replace(/(?:^|\s)(?:na|no|nesta|nessa|neste|nesse|toda|todo)?\s*(?:segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(?:-?\s*feira)?(?![\p{L}])/giu, ' ')
    .replace(/(?:depois de amanh[aã]|amanh[aã]|hoje|mais tarde)(?![\p{L}])/giu, ' ')
    .replace(/\bdia \d{1,2}\b/gi, ' ')
    .replace(/\b\d{1,2}[\/\-]\d{1,2}\b/g, ' ')
    .replace(/(?:^|\s)[aà]s?\s*\d{1,2}\s*(?:h(?:\d{2})?|:\d{2})?(?![\p{L}])/giu, ' ')
    .replace(/\b\d{1,2}\s*(?:h(?:\d{2})?|:\d{2})\b/gi, ' ')
    .replace(/\b(?:da|de|a)\s+(?:manh[aã]|tarde|noite|madrugada)\b/gi, ' ')
    .replace(/\b(?:eu\s+)?(?:tenho que|preciso|devo)\b/gi, ' ')
    .replace(/\bna agenda\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Depois de tirar o dia e a hora costuma sobrar um "de"/"que" órfão na frente.
    .replace(/^(?:que|de|do|da|pra|para|com)\s+/i, '')
    .trim();
}
