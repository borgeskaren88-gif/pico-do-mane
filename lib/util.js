// Entradas que NÃO são resultado da operação (não entram no lucro operacional):
// dinheiro de empréstimo/aporte que entra no caixa mas não é venda.
export const FONTES_NAO_OPERACIONAL = ['Empréstimo/Aporte'];
export const FONTES_RECEITA = ['Caixa', 'Caixa Ao Vivo', 'Promoções', 'Recebimento Atrasado', ...FONTES_NAO_OPERACIONAL];
// CUSTO VARIÁVEL: só existe se vender. Sobe quando o bar enche, some quando o
// bar fecha. É o que entra no cálculo da margem de contribuição.
export const CUSTO_VARIAVEL = [
  'Fornecedores de insumo', 'Zé Delivre + Supermercado', 'Compras Estratégicas (Supermercados)',
  'Reposição Emergencial', 'Supermercado', 'Descartáveis e embalagens', 'Gelo',
  'Cachê Musical', 'Extra', 'A classificar',
];
// JUROS E MULTA DE BOLETO PAGO ATRASADO.
//
// Fica entre as operacionais, do lado de "Tarifas bancárias", porque é dinheiro
// que SAI do bar este mês e ela precisa ver no resultado — jogar lá embaixo,
// fora da operação, sumiria com ele do lucro que ela olha.
//
// Mas fica FORA do rateio de custo fixo (lib/rateio.js), e isso é o ponto:
// atraso de boleto não é custo de fazer o prato. Se entrasse ali, o sistema
// mandaria ela SUBIR O PREÇO DO CARDÁPIO porque ela pagou uma conta fora do
// prazo — conselho errado, e nascido de um detalhe de categoria.
export const JUROS_ATRASO = 'Juros e multas por atraso';
// DESPESA OPERACIONAL: o que roda o bar todo mês, vendendo muito ou pouco.
//
// O PRÓ-LABORE fica aqui de propósito: é o pagamento do trabalho dos sócios.
// Se a dona e o sócio não estivessem no balcão, alguém teria que ser contratado
// — então esse trabalho tem custo e precisa aparecer no resultado. É diferente
// de DISTRIBUIÇÃO DE LUCROS, que é a sobra depois de tudo pago e por isso vive
// lá embaixo, fora do resultado da operação.
export const DESPESA_OPERACIONAL = [
  'Pró-labore (sócios)', 'Salários', 'Encargos e benefícios',
  'Aluguel', 'Energia elétrica', 'Água/esgoto', 'Gás',
  'Taxas (cartões)', 'Internet/Wifi', 'Assinaturas', 'Sistemas',
  'Manutenções', 'Limpeza', 'Marketing e divulgação',
  'Contabilidade', 'Impostos (DAS MEI)', 'Taxa de lixo', 'Alvarás e licenças',
  'Seguros', 'Tarifas bancárias', JUROS_ATRASO, 'Perdas e quebras', 'Transporte/combustível',
  'Despesas diversas',
];
// Saídas que NÃO são custo da operação (não entram no lucro operacional):
// investimento (equipamento, reforma), pagamento de empréstimo/dívida e a
// distribuição de lucro pros sócios — essa é a sobra, não é despesa do bar.
export const DESPESA_NAO_OPERACIONAL = ['Investimento', 'Empréstimo/Dívida', 'Distribuição de lucros'];
export const CATEGORIAS_DESPESA = [...CUSTO_VARIAVEL, ...DESPESA_OPERACIONAL, ...DESPESA_NAO_OPERACIONAL];
export const CATEGORIAS_PRODUTO = ['Bebidas', 'Cozinha', 'Limpeza', 'Descartáveis/Apoio', 'Tabacaria', 'Sem cotação', 'Outros'];
export const DIAS = ['Domingo', 'Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado'];
export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Porcentagem do jeito daqui: 60,4% (com vírgula). O toFixed escrevia 60.4%,
// que no Brasil se lê como "sessenta mil e quatro".
export const pctBR = (n, casas = 1) => `${(Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
// Converte texto para número, entendendo o padrão brasileiro E o ponto como
// decimal (o teclado do celular costuma digitar ponto). Regras:
//  - "1.234,50" -> 1234.5  (ponto = milhar, vírgula = decimal)
//  - "12,50"    -> 12.5    (vírgula = decimal)
//  - "12.50" / "12.5" -> 12.5  (ponto com 1-2 casas = decimal)
//  - "1.234" / "1.234.567" -> milhar (ponto com 3 casas ou vários pontos)
//  - número puro (12.5) -> 12.5  (sem mexer)
export const num = (v) => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (v == null) return 0;
  let s = String(v).trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const temVirgula = s.includes(','), temPonto = s.includes('.');
  if (temVirgula && temPonto) s = s.replace(/\./g, '').replace(',', '.');
  else if (temVirgula) s = s.replace(',', '.');
  else if (temPonto) {
    const partes = s.split('.');
    const dec = partes[partes.length - 1];
    if (partes.length > 2 || dec.length === 3) s = partes.join(''); // milhar
    // senão (1 ou 2 casas): ponto é decimal — mantém como está
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
};
// A idade do fiado, pela regra do Pico. Vale por CLIENTE, não por compra:
//
//   - Tem conta do mês passado em aberto? Então JUNTA TUDO o que essa pessoa
//     deve — inclusive o que ela pegou depois do dia 1º — e cobra até o dia 10.
//     (Quando ela vem acertar, acerta tudo que está na conta dela.)
//   - Só começou a consumir depois que o mês virou? Então nada dela se cobra
//     agora: fecha no fim do mês e ela paga do dia 01 ao 10 do mês que vem.
//
// Ex.: a Jessica pegou 28/08 e 02/09 -> junta tudo, paga até 10/09. Se tivesse
// pego só no 02/09, ficaria toda pro mês que vem. O Henry, que quitou agosto
// hoje, já não tem nada da fatura fechada — o que pegar agora é da próxima.
export function classificarFiado(vendas, ymAtual) {
  const lista = Array.isArray(vendas) ? vendas : [];
  const chaveDe = (v) => (limparNome(v && v.nome).toLowerCase() || `mesa:${v && v.mesa}`);
  const ymDe = (v) => String((v && (v.data || v.fechadaEm)) || '').slice(0, 7);

  // Quem tem alguma coisa de mês passado ainda em aberto entra na cobrança.
  const naCobranca = new Set();
  for (const v of lista) {
    if (!v || v.pago) continue;
    const ym = ymDe(v);
    if (ym && ym < ymAtual) naCobranca.add(chaveDe(v));
  }

  // Última vez que cada cliente pôs dinheiro na conta — só pra mostrar na tela.
  const ultimoPag = new Map();
  for (const v of lista) {
    const k = chaveDe(v);
    const datas = [];
    for (const r of (Array.isArray(v.recebimentos) ? v.recebimentos : [])) if (r && r.data) datas.push(String(r.data).slice(0, 10));
    if (v.pagoEm) datas.push(String(v.pagoEm).slice(0, 10));
    for (const d of datas) if (!ultimoPag.has(k) || d > ultimoPag.get(k)) ultimoPag.set(k, d);
  }

  const balde = new Map();   // id da venda -> 'agora' | 'proximo'
  const atrasada = new Map(); // id -> é de mês passado? (só pra detalhar na tela)
  for (const v of lista) {
    balde.set(v.id, naCobranca.has(chaveDe(v)) ? 'agora' : 'proximo');
    atrasada.set(v.id, ymDe(v) < ymAtual);
  }
  return { balde, atrasada, naCobranca, ultimoPag, chaveDe };
}

// Quantidade (kg, L, unidades) é outra história do dinheiro: no teclado do
// celular e do iPad a tecla é PONTO, então quem digita 12.992 quer dizer 12 kg
// e 992 g — nunca doze mil. Aqui o último ponto (ou a vírgula) é sempre o
// decimal; pontos anteriores são separador de milhar.
// Quantidade pra LER: três casas bastam. (O saldo guarda cinco, pra gota de óleo
// de cada porção não se perder no arredondamento.)
export const qtd3 = (v) => { const n = Number(v) || 0; const r = Math.round(n * 1000) / 1000; return r || Math.round(n * 100000) / 100000; };

// NÚMERO PRA DENTRO DE UM CAMPO (ou de um pedido que o servidor lê com num()).
//
// String(11.445) dá "11.445" — e num() lê ponto com três casas como MILHAR:
// 11.445 virava R$ 11.445,00. Foi assim que a maionese de R$ 11,45 o pacote
// passou a custar R$ 1.716,75 numa porção de 30 g. Com vírgula, os dois
// leitores (num e numQtd) entendem decimal, sempre.
export const paraCampo = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? String(v).replace('.', ',') : '') : (v == null ? '' : String(v)));

export const numQtd = (v) => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (v == null) return 0;
  const s = String(v).trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  let limpo;
  if (s.includes(',')) {
    // Com vírgula, ela manda: o resto é milhar.
    limpo = s.replace(/\./g, '').replace(',', '.');
  } else {
    const partes = s.split('.');
    limpo = partes.length > 1 ? partes.slice(0, -1).join('') + '.' + partes[partes.length - 1] : s;
  }
  const n = parseFloat(limpo);
  return isNaN(n) ? 0 : n;
};

// QUANTO CUSTOU UMA LINHA DE COMPRA — e por que isto é uma função só.
//
// Aqui morava um defeito caro, e ele era invisível porque a mesma tela mostrava
// as duas respostas certas de dois jeitos diferentes. Quantidade entrava no
// ESTOQUE lida por numQtd ("3.190" = 3 kg e 190 g, que é o que o teclado do
// celular escreve) e entrava no DINHEIRO lida por num(), que trata três casas
// como separador de milhar e devolvia 3190. A linha verde dizia "+3.19 kg" e o
// subtotal cobrava R$ 34.420,10 por R$ 34,42 de limão.
//
// E não parava na tela: esse total vira a despesa, a conta a pagar, o rateio
// das parcelas, o DRE, o custo do fornecedor e o CMV. Um ponto digitado no
// lugar da vírgula multiplicava o mês por mil, calado.
//
// Então a regra é uma: quantidade é quantidade em TODO lugar. Quem precisa do
// total de uma compra chama isto, e não refaz a conta à mão — duas contas que
// precisam concordar sempre acabam discordando.
export const totalCompra = (c) => numQtd(c && c.quantidade) * num(c && c.valorUnit);

// BALCÃO NÃO É MESA.
//
// Quem entra, pede uma cerveja no balcão e vai embora é uma venda de verdade:
// entra no caixa, sai do estoque, pode ficar no fiado. Mas não ocupou mesa, e
// contar como mesa estraga em silêncio as duas medidas que ela mais olha:
//
//   - "ticket médio por comanda" passa a misturar uma long neck com uma mesa de
//     cinco pessoas, e o número continua parecendo um número;
//   - o Darci tem um aviso que dispara quando dá exatamente uma pessoa por
//     mesa ("acho que o pessoal não marcou quantos eram"). Numa noite de muito
//     balcão esse aviso passaria a mentir, e um aviso que mente à toa é um
//     aviso que se aprende a ignorar.
//
// Gente continua contando: quem passou pelo bar, passou. O que não conta é mesa.
export const ehBalcao = (v) => !!(v && v.balcao);
export const soMesas = (vendas) => (Array.isArray(vendas) ? vendas : []).filter((v) => !ehBalcao(v));

// Quanto de uma venda do salão está no fiado. Vendas novas guardam v.fiado;
// as antigas (só uma forma) eram fiado no total todo quando pagamento='Fiado'.
export const fiadoDaVenda = (v) => {
  if (!v) return 0;
  if (v.fiado != null) return Number(v.fiado) || 0;
  return v.pagamento === 'Fiado' ? (Number(v.total) || 0) : 0;
};
// Quanto AINDA falta receber de uma venda no fiado: o fiado menos o que já foi
// abatido em pagamentos parciais. Se está marcada como paga, é zero. Use este
// em todo lugar que soma "o que o cliente ainda deve".
export const abertoDaVenda = (v) => {
  if (!v || v.pago) return 0;
  const falta = fiadoDaVenda(v) - (Number(v.abatido) || 0);
  return falta > 0 ? falta : 0;
};
// Data de HOJE no fuso do Brasil (America/Sao_Paulo). Usar toISOString() aqui
// dava bug: à noite (a partir das 21h no horário de Brasília) o UTC já virava o
// dia seguinte e o sistema jogava tudo pra amanhã. en-CA formata YYYY-MM-DD.
export const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
// "Dia operacional" do bar: a MADRUGADA (antes das HORA_VIRADA) conta como o dia
// ANTERIOR — a noite que começou ontem. Assim uma venda fechada 1h da manhã cai
// no dia de ontem, batendo com a cabeça de quem trabalha virando a noite.
export const HORA_VIRADA = 6;
export const diaOperacional = (d = new Date()) => {
  const dt = (d instanceof Date) ? d : new Date(d);
  const horaBR = parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(dt), 10) || 0;
  const base = horaBR < HORA_VIRADA ? new Date(dt.getTime() - 24 * 3600 * 1000) : dt;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(base);
};
export const ymOf = (iso) => (iso || '').slice(0, 7);
export const weekday = (iso) => { try { return DIAS[new Date(iso + 'T12:00:00').getDay()]; } catch { return ''; } };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Normaliza nomes (fornecedor, produto): tira espaços das pontas e junta
// espaços repetidos. Assim "Copal" e "Copal " deixam de ser coisas diferentes.
export const limparNome = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
export const fmtDate = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
export const addDays = (iso, d) => { const dt = new Date(iso + 'T12:00:00'); dt.setDate(dt.getDate() + Number(d || 0)); return dt.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => { if (!a || !b) return 0; const d1 = new Date(a + 'T12:00:00'), d2 = new Date(b + 'T12:00:00'); return Math.max(0, Math.round((d2 - d1) / 86400000)); };
export const mesLabel = (ym) => `${MESES[parseInt(ym.slice(5)) - 1]}/${ym.slice(0, 4)}`;

// Gera as linhas de parcela: divide o total em N partes (ajustando os
// centavos na última) e espaça os vencimentos de 7 em 7 dias a partir de
// dataBase. Preserva datas/valores já digitados quando possível.
export function montarParcelas(n, total, dataBase, prev = []) {
  n = Math.max(1, Math.min(36, parseInt(n, 10) || 1));
  const base = dataBase || todayISO();
  const t = num(total);
  const valorBase = Math.floor((t / n) * 100) / 100;
  const linhas = [];
  for (let i = 0; i < n; i++) {
    const valorNum = i === n - 1 ? +(t - valorBase * (n - 1)).toFixed(2) : valorBase;
    linhas.push({
      vencimento: prev[i]?.vencimento || addDays(base, 7 * i),
      valor: t > 0 ? valorNum.toFixed(2).replace('.', ',') : (prev[i]?.valor || ''),
    });
  }
  return linhas;
}

// Reparte o dinheiro de uma compra entre as parcelas do boleto.
//
// A ideia que faz isso funcionar sem mexer em nenhuma outra conta do sistema:
// a compra parcelada vira uma linha POR ITEM E POR PARCELA, e cada linha leva
// só a fatia de dinheiro daquela parcela. Assim toda soma que já existe
// (fornecedor, DRE, previsão, contas a pagar) continua batendo sozinha — o
// total das linhas é o total da nota, nem um centavo a mais.
//
// O que tem que fechar EXATO é a coluna: a soma dos itens dentro de uma parcela
// tem que dar o valor do boleto daquela parcela, porque é isso que ela paga.
// Centavo que sobra do arredondamento vai pro item de maior valor, que é onde
// menos se nota — é a regra do "maior resto".
//
// `totais`: quanto cada item custa na compra inteira (em reais).
// `valores`: quanto vale cada parcela (em reais).
// Devolve uma matriz [parcela][item] com o dinheiro de cada linha.
export function ratearParcelas(totais, valores) {
  const t = (totais || []).map((x) => Math.round(num(x) * 100));
  const somaT = t.reduce((s, x) => s + x, 0);
  return (valores || []).map((v) => {
    const alvo = Math.round(num(v) * 100);
    if (somaT <= 0) {
      // Compra sem valor: reparte igual, só pra não dividir por zero.
      const base = Math.floor(alvo / Math.max(1, t.length));
      const linha = t.map(() => base);
      if (linha.length) linha[linha.length - 1] += alvo - base * linha.length;
      return linha.map((c) => c / 100);
    }
    const bruto = t.map((x) => (x * alvo) / somaT);
    const linha = bruto.map((x) => Math.floor(x));
    let falta = alvo - linha.reduce((s, x) => s + x, 0);
    // Os centavos que sobraram vão pros maiores restos, um a um.
    const ordem = bruto
      .map((x, i) => ({ i, resto: x - Math.floor(x), peso: t[i] }))
      .sort((a, b) => b.resto - a.resto || b.peso - a.peso);
    for (let k = 0; falta > 0 && ordem.length; k++, falta--) linha[ordem[k % ordem.length].i] += 1;
    return linha.map((c) => c / 100);
  });
}

// QUANTO FOI DE JUROS, num boleto atrasado.
//
// O campo pedia "Juros e multa" e ela pôs o que saiu da conta: R$ 482 num
// boleto de R$ 478. Três boletos assim num dia só, e o mês ficou com mais de mil
// reais de despesa que não existiu. O comprovante mostra o TOTAL, então é
// o total que a tela pede — e quem digitar só os juros também é entendido, porque
// juros do tamanho do boleto não existe.
export function separarJuros(digitado, boleto) {
  const v = Math.round(num(digitado) * 100) / 100;
  const b = Math.round(num(boleto) * 100) / 100;
  if (!(v > 0)) return 0;
  return v >= b ? Math.round((v - b) * 100) / 100 : v;
}

// Agrupa as contas em aberto: itens que compartilham a mesma nota/boleto (mesmo
// fornecedor) viram um único grupo; itens sem nota ficam individuais. Cada grupo
// traz o total e o vencimento mais próximo. Usado tanto na aba Contas a Pagar
// quanto nos avisos da tela Hoje, pra os dois contarem "boletos" do mesmo jeito.
export function agruparContasAbertas(abertas) {
  const map = new Map();
  // ITEM SEM VENCIMENTO ACOMPANHA A NOTA DELE. Editar a conta pede a data item
  // por item; ela pôs só no primeiro, os outros dois viraram outra conta, e
  // pagar o boleto deixou R$ 104,78 "em aberto" de uma nota já paga. Se a nota
  // tem mais de uma data (parcelada), não dá pra saber de qual é: fica à parte.
  const daNota = (d) => `${(d.nota || '').trim()}|${(d.fornecedor || '').trim().toLowerCase()}`;
  const datas = new Map();
  for (const d of abertas) {
    if (!(d.nota || '').trim() || !d.vencimento) continue;
    const k = daNota(d);
    if (!datas.has(k)) datas.set(k, new Set());
    datas.get(k).add(d.vencimento);
  }
  const vencDaNota = (d) => { const s = datas.get(daNota(d)); return d.vencimento || (s && s.size === 1 ? [...s][0] : ''); };
  for (const d of abertas) {
    const notaTrim = (d.nota || '').trim();
    // O VENCIMENTO entra na chave: uma nota parcelada é a mesma nota com três
    // boletos, e ela paga um de cada vez. Agrupando só por nota, as três
    // parcelas viravam um pagamento só e "marcar pago" quitava as três.
    const chave = notaTrim
      ? `n:${daNota(d)}|${vencDaNota(d)}`
      : `i:${d.id}`;
    let g = map.get(chave);
    if (!g) { g = { chave, nota: notaTrim, fornecedor: d.fornecedor, formaPagto: d.formaPagto, itens: [], total: 0, vencimento: '' }; map.set(chave, g); }
    g.itens.push(d);
    g.total += totalCompra(d);
    if (d.vencimento && (!g.vencimento || d.vencimento < g.vencimento)) g.vencimento = d.vencimento;
  }
  return [...map.values()].sort((a, b) => (a.vencimento || '9999').localeCompare(b.vencimento || '9999'));
}
