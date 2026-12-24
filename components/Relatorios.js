'use client';
import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart, Bar, AreaChart, Area as AreaRecharts, LineChart, Line, Legend, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell,
} from 'recharts';
import { C, Card, Btn, KPI, Field, TextInput, NumInput, Select, Area, Empty, Resumo, SecTitle, PageTitle, inputStyle, Label, Icone } from './ui';
import { previsao30, disponivelDeVerdade } from '../lib/previsao';
import RelatorioPonto from './RelatorioPonto';

// Medidor (gauge) semicircular de leque, em azul — usado na nota média do mês.
function Medidor({ valor = 0, max = 10 }) {
  const N = 34;
  const frac = Math.max(0, Math.min(1, valor / max));
  const cx = 100, cy = 96, r1 = 56, r2 = 84;
  const ticks = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const ang = Math.PI - t * Math.PI;
    const x1 = cx + r1 * Math.cos(ang), y1 = cy - r1 * Math.sin(ang);
    const x2 = cx + r2 * Math.cos(ang), y2 = cy - r2 * Math.sin(ang);
    const on = t <= frac + 1e-9;
    ticks.push(<line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? 'url(#medGrad)' : C.hair} strokeWidth={3.4} strokeLinecap="round" />);
  }
  return (
    <svg viewBox="0 0 200 116" width="100%" style={{ maxWidth: 250, display: 'block', margin: '0 auto' }} aria-hidden="true">
      <defs>
        <linearGradient id="medGrad" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="180" y2="0">
          <stop offset="0" stopColor={C.accent2} />
          <stop offset="1" stopColor={C.accent} />
        </linearGradient>
      </defs>
      {ticks}
      <text x="100" y="94" textAnchor="middle" fontSize="36" fontWeight="800" fill={C.text} fontFamily="system-ui, -apple-system, sans-serif">{valor.toFixed(1)}</text>
      <text x="100" y="111" textAnchor="middle" fontSize="12" fontWeight="600" fill={C.faint} fontFamily="system-ui, -apple-system, sans-serif">de {max}</text>
    </svg>
  );
}

const tooltipModerno = { background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 12, color: C.text, boxShadow: C.cardShadow, fontSize: 12, padding: '8px 12px' };
// Tons dos graficos: verde suave pra receita, dourado quente pra despesa.
const CHART_RECEITA = '#4FC79B';
const CHART_DESPESA = '#ECB24A';
// Paleta da pizza (rosca) de despesas: azuis, verde, dourado, tons modernos.
const PIZZA = ['#2F6BF0', '#4FC79B', '#ECB24A', '#7AA6F5', '#5BC8C2', '#C88BEA', '#F2A65A', '#9FB4D8'];

// Pilula de crescimento: seta + % comparando com o mês anterior.
function Delta({ atual, anterior, boaSubida = true }) {
  if (!(anterior > 0) && !(atual > 0)) return <span style={{ fontSize: 11, color: C.faint }}>—</span>;
  const pct = anterior > 0 ? ((atual - anterior) / anterior) * 100 : 100;
  const subiu = pct >= 0;
  const bom = subiu === boaSubida;
  const cor = Math.abs(pct) < 0.05 ? C.faint : bom ? C.green : C.red;
  return (
    <span style={{ fontSize: 11, fontWeight: 800, color: cor, whiteSpace: 'nowrap' }}>
      {subiu ? '▲' : '▼'} {Math.abs(pct).toFixed(0)}%
    </span>
  );
}
import { brl, num, totalCompra, todayISO, ymOf, limparNome, weekday, fmtDate, mesLabel, addDays, FONTES_RECEITA, FONTES_NAO_OPERACIONAL, CUSTO_VARIAVEL, DESPESA_OPERACIONAL, DESPESA_NAO_OPERACIONAL, CATEGORIAS_DESPESA, CATEGORIAS_PRODUTO, DIAS, MESES, pctBR } from '../lib/util';
import { cmvDoMes, lerCMV, evolucaoCMV, compararCMV, variacaoProdutos, estoqueNoMes } from '../lib/cmv';

export default function Relatorios({ diario, receitas, despesas, mes, setMes, vendas = [], compras = [], estoque = [], fichas = [], cardapio = [], negocio = '', contasFixas = null, saldoCfg = null }) {
  const [verDias, setVerDias] = useState(false); // abre o dia a dia da previsão
  const [verCMV, setVerCMV] = useState(false);   // abre a lista de produtos do CMV
  // O MIÚDO FICA DOBRADO.
  //
  // A página tinha 15 blocos abertos de uma vez e o resultado do mês era o
  // sétimo. No celular isso é meia dúzia de telas de rolagem até o número que
  // importa. Agora ela abre curta: veredito, a escada do dinheiro, o CMV e o
  // destino das despesas. O detalhe de cada coisa está a um toque, e quem
  // nunca tocar não perde nada de decisão.
  const [verCMVDetalhe, setVerCMVDetalhe] = useState(false);
  // Qual categoria de CMV está aberta. Média de categoria esconde as duas
  // pontas: long neck revendida a 53% junto de chopp de barril a 30% dá 44%,
  // e os dois pedem coisas opostas.
  const [catAberta, setCatAberta] = useState('');
  const [verHistorico, setVerHistorico] = useState(false);
  // "Estou tentando copiar o relatório de outubro e não está dando."
  //
  // Não estava mesmo: dava pra IMPRIMIR, não pra copiar. Pra mandar o mês no
  // WhatsApp do contador, ou jogar num assistente pra analisar, ela tentava
  // marcar a tela com o dedo — e o que ia junto era menu, aba e botão.
  const [copiado, setCopiado] = useState(false);
  const [textoNaTela, setTextoNaTela] = useState('');
  // "Mas nem baixar funcionou."
  //
  // O botão chamava window.print(), e no iPhone COM O APP INSTALADO NA TELA
  // INICIAL isso não faz nada. Não dá erro, não abre janela, não avisa: o dedo
  // toca e o mundo não muda. É limitação do iOS em app instalado, e a gente só
  // descobre caindo nela.
  //
  // Então o caminho de guardar o relatório não pode depender de imprimir.
  const [noApp, setNoApp] = useState(false);
  useEffect(() => {
    try {
      setNoApp(window.navigator.standalone === true
        || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
    } catch { /* navegador comum */ }
  }, []);
  const mesesDisp = [...new Set([...receitas, ...despesas].map((d) => ymOf(d.data)))].sort().reverse();
  // Com rótulo em português. O seletor mostrava "2026-09" enquanto a página
  // inteira escreve "Set/2026" — mesmo mês em duas línguas, e a crua logo no
  // campo que ela usa pra ESCOLHER.
  const opts = (mesesDisp.length ? mesesDisp : [ymOf(todayISO())]).map((m) => ({ value: m, label: mesLabel(m) }));
  const recMes = receitas.filter((r) => ymOf(r.data) === mes);
  const despMes = despesas.filter((d) => ymOf(d.data) === mes);
  // O lucro OPERACIONAL usa só a operação: exclui investimento, empréstimo/dívida
  // e aporte (movem caixa, mas não são resultado da operação). Dentro do
  // operacional, subtrai TODAS as despesas (inclusive categoria em branco).
  const recOp = recMes.filter((r) => !FONTES_NAO_OPERACIONAL.includes(r.categoria));
  const despOpAll = despMes.filter((d) => !DESPESA_NAO_OPERACIONAL.includes(d.categoria));
  const totalRec = recOp.reduce((s, r) => s + num(r.valor), 0);
  const custoVar = despOpAll.filter((d) => CUSTO_VARIAVEL.includes(d.categoria)).reduce((s, d) => s + num(d.valor), 0);
  const despOp = despOpAll.filter((d) => DESPESA_OPERACIONAL.includes(d.categoria)).reduce((s, d) => s + num(d.valor), 0);
  const totalDespMes = despOpAll.reduce((s, d) => s + num(d.valor), 0);
  const despOutras = Math.round((totalDespMes - custoVar - despOp) * 100) / 100;
  const lucro = totalRec - totalDespMes;
  // Fora do lucro (só movimenta o caixa): aporte/empréstimo recebido, investimento,
  // pagamento de dívida/empréstimo e distribuição de lucro pros sócios.
  const entradaNaoOp = recMes.filter((r) => FONTES_NAO_OPERACIONAL.includes(r.categoria)).reduce((s, r) => s + num(r.valor), 0);
  const investimento = despMes.filter((d) => d.categoria === 'Investimento').reduce((s, d) => s + num(d.valor), 0);
  const dividaPaga = despMes.filter((d) => d.categoria === 'Empréstimo/Dívida').reduce((s, d) => s + num(d.valor), 0);
  // DISTRIBUIÇÃO DE LUCROS — a linha que faltava, e que fazia o número mentir
  // pra MAIS.
  //
  // Ela é despesa não operacional: sai do lucro da operação, e certo. Só que
  // depois ninguém a descontava de volta aqui embaixo — então o dinheiro que a
  // sócia tirou pra si continuava aparecendo como "o que de fato sobrou no
  // caixa". Tirar R$ 3.000 não mudava o número em nada.
  //
  // Pior: o card "Quanto sobrou de verdade" soma TODAS as despesas do mês, com
  // essa dentro, e mostrava o valor certo. Dois números na mesma página
  // discordando, e o errado era justamente o que se dizia definitivo.
  const distribuicao = despMes.filter((d) => d.categoria === 'Distribuição de lucros').reduce((s, d) => s + num(d.valor), 0);
  // O que de fato sobrou no caixa depois de TUDO. Com a distribuição dentro,
  // isto fecha exatamente com "entrou − saiu" do mês (disp.noPapel) — as duas
  // contas percorrem caminhos diferentes e agora chegam no mesmo lugar.
  const resultadoFinal = Math.round((lucro + entradaNaoOp - investimento - dividaPaga - distribuicao) * 100) / 100;
  const margem = totalRec ? (lucro / totalRec) * 100 : 0;
  const temForaDaOperacao = entradaNaoOp > 0.005 || investimento > 0.005 || dividaPaga > 0.005 || distribuicao > 0.005;

  // CMV: quanto de ingrediente saiu pra produzir o que foi vendido no mês.
  // Fica num card separado, FORA da cascata do DRE, de propósito — veja a nota
  // grande no próprio card, logo no começo da página.
  //
  // O custo usado é o DA ÉPOCA, reconstruído pelas compras até o fim do mês
  // escolhido. Com o custo de hoje, dois meses diferentes dariam o mesmo
  // número e a evolução seria uma linha reta mentirosa.
  const estMes = useMemo(() => estoqueNoMes(estoque, compras, mes), [estoque, compras, mes]);
  const cmv = useMemo(() => cmvDoMes({ vendas, fichas, estoque: estMes.estoque, cardapio, mes }), [vendas, fichas, estMes, cardapio, mes]);
  const lidoCMV = useMemo(() => lerCMV(cmv), [cmv]);
  const corCMV = { bom: C.green, atencao: C.amber, ruim: C.red, 'sem-base': C.amber, 'sem-dados': C.faint }[lidoCMV.nivel];

  // Os últimos 6 meses, cada um com o custo da sua época.
  const evoCMV = useMemo(
    () => evolucaoCMV({ vendas, fichas, estoque, compras, cardapio, ateMes: mes, meses: 6 }),
    [vendas, fichas, estoque, compras, cardapio, mes],
  );
  const evoComDado = useMemo(() => evoCMV.filter((e) => e.pct != null), [evoCMV]);
  const cmvAntes = useMemo(() => {
    const i = evoCMV.findIndex((e) => e.mes === mes);
    return i > 0 ? evoCMV[i - 1] : null;
  }, [evoCMV, mes]);
  const comp = useMemo(
    () => compararCMV({ pct: cmv.pct, cmv: cmv.cmv, receita: cmv.receitaCoberta }, cmvAntes),
    [cmv, cmvAntes],
  );
  // Comparação produto a produto precisa do mês anterior inteiro, com o custo
  // DELE — por isso recalcula em vez de reaproveitar a evolução, que só guarda
  // os totais.
  const subiuCusto = useMemo(() => {
    if (!cmvAntes || cmvAntes.pct == null) return [];
    const antes = cmvDoMes({ vendas, fichas, estoque: estoqueNoMes(estoque, compras, cmvAntes.mes).estoque, cardapio, mes: cmvAntes.mes });
    return variacaoProdutos(cmv, antes);
  }, [cmv, cmvAntes, vendas, fichas, estoque, compras, cardapio]);

  // EVOLUÇÃO — só a OPERAÇÃO, igual ao resto da página.
  //
  // Antes isto somava tudo: empréstimo que entrou, equipamento comprado,
  // dívida paga. Todo o resto do relatório tira essas linhas. Resultado: no mês
  // em que ela pegasse um empréstimo, a barra do gráfico e o DRE logo abaixo
  // mostravam receitas diferentes pro MESMO mês — e não havia nada na tela
  // explicando por quê.
  const evolucao = useMemo(() => {
    const map = {};
    receitas.filter((r) => !FONTES_NAO_OPERACIONAL.includes(r.categoria))
      .forEach((r) => { const m = ymOf(r.data); (map[m] = map[m] || { rec: 0, desp: 0 }).rec += num(r.valor); });
    despesas.filter((d) => !DESPESA_NAO_OPERACIONAL.includes(d.categoria))
      .forEach((d) => { const m = ymOf(d.data); (map[m] = map[m] || { rec: 0, desp: 0 }).desp += num(d.valor); });
    return Object.entries(map).sort().slice(-6).map(([m, v]) => ({ mes: MESES[parseInt(m.slice(5)) - 1] || m, receita: v.rec, despesa: v.desp, lucro: v.rec - v.desp }));
  }, [receitas, despesas]);

  const porCategoria = useMemo(() => {
    const map = {};
    despMes.forEach((d) => { map[d.categoria] = (map[d.categoria] || 0) + num(d.valor); });
    return Object.entries(map).map(([cat, val]) => ({ cat, val })).sort((a, b) => b.val - a.val);
  }, [despMes]);

  const diarioMes = diario.filter((d) => ymOf(d.data) === mes);
  const notas = diarioMes.map((d) => num(d.nota)).filter((n) => n > 0);
  const notaMedia = notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length) : 0;
  const fiadoMes = diarioMes.reduce((s, d) => s + num(d.fiado), 0);
  const maxCat = porCategoria[0]?.val || 1;

  // Mês anterior, pra comparar crescimento.
  const prevMes = useMemo(() => {
    const y = parseInt(mes.slice(0, 4)), m = parseInt(mes.slice(5));
    const dt = new Date(y, m - 2, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }, [mes]);
  const resumoDe = (ym) => {
    const r = receitas.filter((x) => ymOf(x.data) === ym && !FONTES_NAO_OPERACIONAL.includes(x.categoria)).reduce((s, x) => s + num(x.valor), 0);
    const dd = despesas.filter((x) => ymOf(x.data) === ym && !DESPESA_NAO_OPERACIONAL.includes(x.categoria));
    const totalDD = dd.reduce((s, x) => s + num(x.valor), 0);
    return { rec: r, desp: totalDD, lucro: r - totalDD };
  };
  const prev = useMemo(() => resumoDe(prevMes), [prevMes, receitas, despesas]);

  // Padrão por dia da semana (Dom..Sáb): total de receita e despesa no mês.
  const porDiaSemana = useMemo(() => {
    const base = DIAS.map((d) => ({ dia: d, receita: 0, despesa: 0 }));
    recMes.forEach((r) => { const wd = new Date(r.data + 'T12:00:00').getDay(); if (base[wd]) base[wd].receita += num(r.valor); });
    despMes.forEach((d) => { const wd = new Date(d.data + 'T12:00:00').getDay(); if (base[wd]) base[wd].despesa += num(d.valor); });
    return base;
  }, [recMes, despMes]);
  const melhorDiaVenda = porDiaSemana.reduce((a, b) => (b.receita > a.receita ? b : a), porDiaSemana[0]);
  const temPadraoSemana = porDiaSemana.some((d) => d.receita > 0 || d.despesa > 0);

  // As duas contas que o DRE não responde: o que vem, e o que é dela de fato.
  const proximos30 = useMemo(() => previsao30({ despesas, compras, contasFixas, saldoCfg }, vendas), [despesas, compras, vendas, contasFixas, saldoCfg]);
  const disp = useMemo(() => disponivelDeVerdade({ receitas, despesas, compras, estoque }, vendas, mes), [receitas, despesas, compras, estoque, vendas, mes]);
  const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const piorDia = proximos30.linhas.length ? proximos30.linhas.reduce((p, l) => (l.saldo < p.saldo ? l : p), proximos30.linhas[0]) : null;

  // QUANTO DO MÊS FOI CORRERIA.
  //
  // A compra de emergência — acabou no meio do expediente e alguém correu no
  // mercado — costuma ser a mais cara que existe: sem cotação, sem barganha,
  // preço de varejo. Ninguém media, porque até agora não havia onde marcar.
  // Agora que a compra carrega a marca, o número aparece — e ele é acionável:
  // o que mais aparece aqui é o que está faltando no estoque mínimo.
  const emergencia = useMemo(() => {
    const doMes = compras.filter((c) => c && c.emergencia === 'Sim' && ymOf(c.data) === mes);
    const total = doMes.reduce((s, c) => s + totalCompra(c), 0);
    const todas = compras.filter((c) => c && !c.fixaId && ymOf(c.data) === mes)
      .reduce((s, c) => s + totalCompra(c), 0);
    const porProduto = {};
    for (const c of doMes) {
      const k = limparNome(c.produto) || '—';
      porProduto[k] = (porProduto[k] || 0) + totalCompra(c);
    }
    const ranking = Object.entries(porProduto).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { total, pct: todas > 0 ? (total / todas) * 100 : 0, vezes: doMes.length, ranking, todas };
  }, [compras, mes]);

  // Pizza de despesas por categoria (com %).
  const totalDesp = porCategoria.reduce((s, c) => s + c.val, 0);
  const pizza = porCategoria.map((c, i) => ({ ...c, cor: PIZZA[i % PIZZA.length], pct: totalDesp ? (c.val / totalDesp) * 100 : 0 }));

  // O RELATÓRIO EM TEXTO, pra colar em qualquer lugar.
  //
  // Sai dos MESMOS números que a tela desenha — não de uma segunda conta. Duas
  // contas pro mesmo mês acabam discordando, e aí ela tem dois relatórios e
  // nenhuma certeza.
  //
  // Texto puro, sem enfeite de formatação: serve pro WhatsApp do contador e
  // serve pra colar num assistente que vá analisar o mês. É pra ser lido por
  // gente e por máquina.
  const montarTexto = () => {
    const l = [];
    l.push(`${negocio || 'Relatório'} — ${mesLabel(mes)}`);
    l.push(`Relatório do mês, emitido em ${fmtDate(todayISO())} pelo PicoOS. Valores em reais.`);
    l.push('');
    l.push('RESULTADO DA OPERAÇÃO');
    l.push(`Lucro da operação: ${brl(lucro)}`);
    l.push(`Margem: ${pctBR(margem)}${totalRec > 0 ? ` (cada R$ 100 vendidos deixaram R$ ${margem.toFixed(0)})` : ''}`);
    if (prev.rec > 0 || prev.desp > 0) {
      const d = prev.lucro !== 0 ? ((lucro - prev.lucro) / Math.abs(prev.lucro)) * 100 : null;
      l.push(`Mês anterior (${mesLabel(prevMes)}): ${brl(prev.lucro)}${d == null ? '' : ` (${d >= 0 ? '+' : ''}${d.toFixed(0)}%)`}`);
    }
    l.push('');
    l.push('A ESCADA DO DINHEIRO');
    l.push(`Receita da operação: ${brl(totalRec)}`);
    l.push(`(-) Mercadoria, custo variável: ${brl(custoVar)}`);
    l.push(`(-) Despesa de casa, operacional: ${brl(despOp)}`);
    if (Math.abs(despOutras) > 0.005) l.push(`(-) Outras despesas: ${brl(despOutras)}`);
    l.push(`(=) Lucro da operação: ${brl(lucro)}`);
    l.push('');
    l.push('O CAIXA');
    l.push(`Entrou no mês: ${brl(disp.entrou)}`);
    l.push(`Saiu no mês: ${brl(disp.saiu)}`);
    l.push(`Contas em aberto a pagar: ${brl(disp.aPagar)} (${disp.nAPagar})`);
    l.push(`Fiado a receber: ${brl(disp.aReceber)}`);
    l.push(`Sobrou de verdade: ${brl(disp.disponivel)}`);
    l.push(disp.recado);
    if (temForaDaOperacao) {
      l.push('');
      l.push('FORA DA OPERAÇÃO (mexe no caixa, não no lucro)');
      if (entradaNaoOp > 0.005) l.push(`Aporte/empréstimo recebido: ${brl(entradaNaoOp)}`);
      if (investimento > 0.005) l.push(`Investimento: ${brl(investimento)}`);
      if (dividaPaga > 0.005) l.push(`Pagamento de empréstimo/dívida: ${brl(dividaPaga)}`);
      if (distribuicao > 0.005) l.push(`Distribuição de lucros: ${brl(distribuicao)}`);
      l.push(`Resultado final do mês: ${brl(resultadoFinal)}`);
    }
    l.push('');
    l.push('CMV (custo da mercadoria vendida)');
    l.push(`${lidoCMV.titulo}. ${lidoCMV.texto}`);
    if (porCategoria.length) {
      l.push('');
      l.push('ONDE O DINHEIRO SAIU');
      const soma = porCategoria.reduce((s, c) => s + c.val, 0) || 1;
      porCategoria.slice(0, 8).forEach((c, i) => {
        l.push(`${i + 1}. ${c.cat || 'Sem categoria'}: ${brl(c.val)} (${((c.val / soma) * 100).toFixed(0)}%)`);
      });
    }
    if (emergencia.total > 0.005) {
      l.push('');
      l.push(`COMPRA DE EMERGÊNCIA: ${brl(emergencia.total)} em ${emergencia.vezes} compra(s), ${emergencia.pct.toFixed(0)}% do que foi comprado no mês.`);
    }
    return l.join('\n');
  };

  // O RELATÓRIO COMO ARQUIVO, que é o que ela quis dizer com "baixar".
  //
  // HTML, não PDF: gerar PDF aqui dentro exigiria baixar um gerador inteiro pro
  // celular dela, e ainda seria um SEGUNDO desenho do mesmo mês, livre pra
  // discordar da tela. O arquivo abre em qualquer aparelho, imprime bonito e,
  // do Safari, vira PDF pelo próprio "Salvar em PDF".
  const arquivoHTML = () => {
    const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const titulo = `${negocio || 'Relatório'} — ${mesLabel(mes)}`;
    const corpo = montarTexto().split('\n').slice(2).join('\n').trim();
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">`
      + `<meta name="viewport" content="width=device-width,initial-scale=1">`
      + `<title>${esc(titulo)}</title><style>`
      + `body{font:14px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#10192b;background:#fff;margin:0;padding:26px 20px;max-width:720px}`
      + `h1{font-size:20px;margin:0 0 3px;letter-spacing:-.01em}`
      + `.sub{color:#43536B;font-size:12px;margin-bottom:18px}`
      + `pre{font:inherit;white-space:pre-wrap;word-wrap:break-word;margin:0}`
      + `@page{margin:14mm 12mm}`
      + `</style></head><body><h1>${esc(titulo)}</h1>`
      + `<div class="sub">Relatório do mês, emitido em ${esc(fmtDate(todayISO()))} pelo PicoOS</div>`
      + `<pre>${esc(corpo)}</pre></body></html>`;
  };

  const salvar = async () => {
    const html = arquivoHTML();
    const limpo = (negocio || 'relatorio').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
    const nome = `Relatorio-${limpo || 'bar'}-${mes}.html`;
    try {
      const arq = new File([html], nome, { type: 'text/html' });
      // A folha de compartilhar do iPhone: dali ela salva em Arquivos ou manda
      // direto pro contador. É o único caminho que funciona com o app
      // instalado na tela inicial.
      if (navigator.canShare && navigator.canShare({ files: [arq] })) {
        try {
          await navigator.share({ files: [arq], title: `${negocio || 'Relatório'} — ${mesLabel(mes)}` });
          return;
        } catch (e) {
          // Ela fechou a folha: não é erro, e baixar escondido por cima disso
          // seria o app fazendo o contrário do que ela mandou.
          if (e && e.name === 'AbortError') return;
        }
      }
    } catch { /* aparelho sem compartilhar: baixa */ }
    try {
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const a = document.createElement('a');
      a.href = url; a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { setTextoNaTela(montarTexto()); }
  };

  const copiar = () => {
    // O texto é montado ANTES de pedir a área de transferência. No iPhone, o
    // pedido só vale enquanto o toque dela ainda está "quente" — montar depois
    // de um await faz o Safari recusar calado.
    const t = montarTexto();
    const avisar = () => { setCopiado(true); setTextoNaTela(''); setTimeout(() => setCopiado(false), 2600); };
    const naMao = () => {
      // Último recurso: põe o texto na tela, já selecionado, pra ela copiar com
      // o dedo. Melhor que um "não deu" sem saída.
      setTextoNaTela(t);
      setCopiado(false);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(avisar, naMao);
        return;
      }
    } catch { /* cai no plano B */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const deu = document.execCommand('copy');
      document.body.removeChild(ta);
      if (deu) avisar(); else naMao();
    } catch { naMao(); }
  };

  return (
    <div className="imprimivel">
      <div className="nao-imprimir"><PageTitle sub="Resultado do mês">Relatórios</PageTitle></div>

      {/* LEVAR PRO CONTADOR.
          A planilha CSV (Configurações) entrega os lançamentos crus; o que
          faltava era o relatório MONTADO — o resultado, a escada do dinheiro,
          o CMV, a margem. Quem imprime é o navegador: "Imprimir" no iPad e no
          iPhone já oferece "Salvar em PDF", e assim o papel é a MESMA tela que
          ela conferiu. Gerador próprio de PDF seria mais um lugar pra conta
          discordar — e algumas centenas de KB baixadas no 4G do bar. */}
      <div className="nao-imprimir" style={{ display: 'flex', alignItems: 'flex-end', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <Label>Mês do relatório</Label>
          <Select value={mes} onChange={setMes} options={opts} />
        </div>
        <Btn onClick={salvar}>Salvar / enviar</Btn>
        <Btn kind={copiado ? 'ok' : 'ghost'} onClick={copiar}>
          {copiado ? 'Copiado!' : 'Copiar o relatório'}
        </Btn>
        <Btn kind="ghost" onClick={() => { if (typeof window !== 'undefined') window.print(); }}>
          Imprimir
        </Btn>
      </div>
      <div className="nao-imprimir" style={{ fontSize: 11.5, color: C.faint, margin: '-8px 0 14px', lineHeight: 1.5 }}>
        <b style={{ color: C.muted }}>Salvar / enviar</b> gera o arquivo do mês — o celular abre a folha de
        compartilhar, onde dá pra guardar em Arquivos ou mandar direto pro contador.
        {' '}<b style={{ color: C.muted }}>Copiar o relatório</b> põe o mês inteiro em texto, pronto pra colar no
        WhatsApp ou num assistente pra analisar.
        {noApp && (
          <>
            {' '}<b style={{ color: C.amber }}>Imprimir não funciona com o app instalado na tela inicial</b> — é
            limitação do iPhone, não do PicoOS. Usa <b style={{ color: C.muted }}>Salvar / enviar</b>; o arquivo
            abre no Safari e de lá dá pra escolher “Salvar em PDF”.
          </>
        )}
      </div>

      {/* O PLANO B, quando o aparelho não deixa copiar sozinho. Melhor que um
          "não deu" sem saída: o texto aparece aqui, já marcado, e ela copia
          com o dedo. */}
      {textoNaTela && (
        <Card className="nao-imprimir" style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 13, color: C.amber, fontWeight: 700, marginBottom: 8 }}>
            Este aparelho não deixou copiar sozinho. O relatório está aqui embaixo, já marcado — segura em cima e toca em “Copiar”.
          </div>
          <textarea
            readOnly
            value={textoNaTela}
            rows={12}
            onFocus={(e) => e.target.select()}
            ref={(el) => { if (el) { try { el.focus(); el.select(); } catch { /* ignora */ } } }}
            style={{ width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 10, padding: 11, fontSize: 12.5, lineHeight: 1.5, resize: 'vertical' }}
          />
          <div style={{ marginTop: 8 }}>
            <Btn kind="ghost" small onClick={() => setTextoNaTela('')}>Fechar</Btn>
          </div>
        </Card>
      )}

      {/* SÓ NO PAPEL. Folha sem nome e sem data em cima da mesa do contador é
          folha de ninguém: ele não sabe de qual bar é nem de que mês. */}
      <div className="so-impressao" style={{ marginBottom: 16, borderBottom: '1px solid #D7E0EC', paddingBottom: 10 }}>
        <div style={{ fontSize: 19, fontWeight: 800 }}>{negocio || 'Relatório'} — {mesLabel(mes)}</div>
        <div style={{ fontSize: 11.5, color: '#43536B', marginTop: 3 }}>
          Resultado do mês · emitido em {fmtDate(todayISO())} pelo PicoOS
        </div>
      </div>

      {/* ==================================================================
          O VEREDITO — a primeira coisa da página.
          Antes ela abria no seletor de mês e caía direto num card de dado
          bruto; o resultado do mês era o sétimo bloco. Relatório que se
          respeita começa pela conclusão e só depois mostra como chegou nela.
          ================================================================== */}
      <Card style={{ marginBottom: 14, borderColor: lucro >= 0 ? C.green : C.red }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.1em', color: C.muted, fontWeight: 800 }}>
          {mesLabel(mes)}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
          <span style={{ fontSize: 34, fontWeight: 900, lineHeight: 1, color: lucro >= 0 ? C.green : C.red, fontVariantNumeric: 'tabular-nums' }}>
            {brl(lucro)}
          </span>
          <Delta atual={lucro} anterior={prev.lucro} />
        </div>
        <div style={{ fontSize: 13, color: C.muted, marginTop: 7, lineHeight: 1.5 }}>
          de <b style={{ color: C.text }}>lucro da operação</b> · margem {pctBR(margem)}
          {totalRec > 0 && <> · cada R$ 100 vendidos deixaram <b style={{ color: C.text }}>R$ {margem.toFixed(0)}</b></>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))', gap: 8, marginTop: 13 }}>
          {[['Entrou', disp.entrou, C.green], ['Saiu', disp.saiu, C.amber], ['É teu agora', disp.disponivel, disp.disponivel >= 0 ? C.text : C.red]].map(([rot, v, cor]) => (
            <div key={rot} style={{ background: C.panel2, borderRadius: 11, padding: '9px 11px', minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>{rot}</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: cor, marginTop: 3, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{brl(v)}</div>
            </div>
          ))}
        </div>

        <div style={{ fontSize: 12.5, color: C.text, marginTop: 11, lineHeight: 1.55 }}>{disp.recado}</div>
      </Card>

      {/* ==================================================================
          A ESCADA DO DINHEIRO — um card no lugar de quatro.
          A página tinha "Sobrou no papel", "DISPONÍVEL DE VERDADE",
          "(=) Lucro operacional" e "Resultado do mês (o que sobrou)" em
          quatro cards espalhados, com nomes que se confundem. Cada um estava
          certo, mas lado a lado pareciam quatro respostas pra mesma pergunta.
          São DEGRAUS DE UMA CONTA SÓ: aqui aparecem na ordem, e dá pra
          acompanhar de cima até o último número com o dedo.
          ================================================================== */}
      <Card style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.1em', color: C.accent, fontWeight: 700 }}>
          Do que entrou ao que é teu
        </div>
        <div style={{ fontSize: 12, color: C.faint, margin: '5px 0 12px', lineHeight: 1.45 }}>
          A mesma conta do começo ao fim. Cada degrau tira ou põe uma coisa.
        </div>

        {[
          ['Receita bruta', totalRec, C.green, 0],
          ['(–) Custo variável', -custoVar, C.amber, 0],
          ['(–) Despesas operacionais', -despOp, C.amber, 0],
          ...(despOutras > 0.005 ? [['(–) Outras despesas', -despOutras, C.amber, 0]] : []),
          ['(=) Lucro da operação', lucro, lucro >= 0 ? C.green : C.red, 1],
          ...(entradaNaoOp > 0.005 ? [['(+) Empréstimo/aporte que entrou', entradaNaoOp, C.green, 0]] : []),
          ...(investimento > 0.005 ? [['(–) Investimento (equipamento/reforma)', -investimento, C.amber, 0]] : []),
          ...(dividaPaga > 0.005 ? [['(–) Empréstimo/dívida que tu pagou', -dividaPaga, C.amber, 0]] : []),
          ...(distribuicao > 0.005 ? [['(–) Distribuição de lucros (tua parte)', -distribuicao, C.amber, 0]] : []),
          // Este degrau vem do CAMINHO DE CIMA (lucro ± o que não é operação).
          // O "disponível" lá embaixo vem do caminho de baixo (entrou − saiu).
          // São duas contas independentes que têm que cair no mesmo lugar — e
          // o laboratório confere isso a cada rodada. Foi exatamente aí que a
          // distribuição de lucros se perdia.
          ...(temForaDaOperacao ? [['(=) Sobrou no caixa do mês', resultadoFinal, resultadoFinal >= 0 ? C.text : C.red, 1]] : []),
          ['(–) Contas em aberto', -disp.aPagar, C.red, 0],
          ['(+) Fiado a receber', disp.aReceber, C.green, 0],
        ].map(([nome, val, cor, marco]) => (
          <div key={nome} style={{
            display: 'flex', justifyContent: 'space-between', gap: 10,
            padding: marco ? '11px 0' : '7px 0',
            borderTop: marco ? `1px solid ${C.line}` : 'none',
          }}>
            <span style={{ fontSize: marco ? 14 : 13.5, fontWeight: marco ? 800 : 500, color: marco ? C.text : C.muted, minWidth: 0 }}>
              {nome}
              {marco === 1 && nome.includes('operação') && <span style={{ color: C.faint, fontWeight: 500 }}> · margem {pctBR(margem)}</span>}
              {nome.includes('Contas em aberto') && disp.nAPagar > 0 && <span style={{ color: C.faint }}> ({disp.nAPagar})</span>}
            </span>
            <span style={{ fontSize: marco ? 15 : 13.5, fontWeight: marco ? 800 : 600, color: cor, fontVariantNumeric: 'tabular-nums', flexShrink: 0, whiteSpace: 'nowrap' }}>
              {val < 0 ? '− ' : ''}{brl(Math.abs(val))}
            </span>
          </div>
        ))}

        {/* O ÚLTIMO DEGRAU, destacado: é o número com que ela decide. */}
        <div style={{
          marginTop: 10, borderRadius: 14, padding: '13px 14px',
          background: `color-mix(in srgb, ${disp.disponivel >= 0 ? C.green : C.red} 14%, transparent)`,
          border: `1px solid color-mix(in srgb, ${disp.disponivel >= 0 ? C.green : C.red} 45%, transparent)`,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, fontWeight: 900, letterSpacing: '.05em', color: disp.disponivel >= 0 ? C.green : C.red }}>DISPONÍVEL DE VERDADE</span>
            <span style={{ fontSize: 22, fontWeight: 900, color: disp.disponivel >= 0 ? C.green : C.red, fontVariantNumeric: 'tabular-nums' }}>{brl(disp.disponivel)}</span>
          </div>
          <div style={{ fontSize: 12.5, color: C.text, marginTop: 7, lineHeight: 1.55 }}>
            Lucro no papel não paga fornecedor. Este já conta o que tu <b>deve</b> e o que tem <b>pra receber</b>.
          </div>
        </div>

        {disp.emEstoque > 0.005 && (
          <div style={{ fontSize: 11.5, color: C.faint, marginTop: 10, lineHeight: 1.5 }}>
            Fora disso, tu tem <b style={{ color: C.muted }}>{brl(disp.emEstoque)}</b> parado em mercadoria — já é teu, mas
            só vira dinheiro quando vender.
          </div>
        )}

        <div style={{ fontSize: 11, color: C.faint, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.line}`, lineHeight: 1.5 }}>
          Aqui é <b style={{ color: C.text }}>dinheiro que saiu</b>: o custo variável é o que tu pagou de mercadoria no mês, tenha
          vendido ou não. Pra saber se o <b style={{ color: C.text }}>preço</b> está certo, olha o CMV logo abaixo.
        </div>
      </Card>

      {/* CMV — CUSTO DA MERCADORIA VENDIDA
          Card separado do DRE de propósito. O DRE daqui é de CAIXA: soma o que
          ela pagou no mês, e o lucro lá embaixo tem que continuar batendo com
          o banco. O CMV é de COMPETÊNCIA: o ingrediente do que foi vendido,
          tenha sido pago quando for. Trocar um pelo outro na mesma cascata
          daria dois números chamados "lucro" que discordam — e ela toma
          decisão de dinheiro em cima disso. Então são dois cards, cada um com
          a sua régua, e o confronto entre os dois escrito aqui dentro.

          Fica no TOPO da página porque ela não achou: estava depois da
          previsão de 30 dias e do crescimento, e no celular isso é meia dúzia
          de telas de rolagem. Número de decisão não pode depender de procurar. */}
      <Card style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.1em', color: C.accent, fontWeight: 700, marginBottom: 4 }}>CMV — {mesLabel(mes)}</div>
        <div style={{ fontSize: 12, color: C.faint, marginBottom: 12, lineHeight: 1.45 }}>
          O <b style={{ color: C.text }}>custo do ingrediente do que tu vendeu</b> neste mês. É o número que diz se o preço está certo.
        </div>

        {cmv.pct == null ? (
          <Empty>{lidoCMV.texto}</Empty>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, background: C.panel2, borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, color: corCMV, fontSize: 14 }}>{lidoCMV.titulo}</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 1.45 }}>{lidoCMV.texto}</div>
              </div>
              <div style={{ fontSize: 30, fontWeight: 900, color: corCMV, lineHeight: 1, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{cmv.pct.toFixed(0)}%</div>
            </div>

            {/* COMPARAÇÃO COM O MÊS ANTERIOR, em PONTOS percentuais.
                O CMV em reais cai quando se vende menos, não quando se fica
                mais eficiente: um mês fraco mostraria "−30%" e pareceria
                vitória. Por isso o número grande aqui é em pontos, e os reais
                vêm miúdos embaixo, como contexto. */}
            {comp && (
              <div style={{ background: C.panel2, borderRadius: 12, padding: '11px 14px', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 13, color: C.muted }}>
                    Contra {mesLabel(cmvAntes.mes)} <span style={{ color: C.faint }}>({cmvAntes.pct.toFixed(0)}%)</span>
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', color: comp.piorou ? C.red : comp.melhorou ? C.green : C.faint }}>
                    {comp.pontos > 0 ? '▲' : comp.pontos < 0 ? '▼' : '='} {Math.abs(comp.pontos).toFixed(1)} {Math.abs(comp.pontos) === 1 ? 'ponto' : 'pontos'}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: C.faint, marginTop: 6, lineHeight: 1.5 }}>
                  {comp.piorou ? <>Cada R$ 100 vendidos estão deixando <b style={{ color: C.text }}>R$ {Math.abs(comp.pontos).toFixed(1)} a menos</b> na tua mão.</>
                    : comp.melhorou ? <>Cada R$ 100 vendidos estão deixando <b style={{ color: C.text }}>R$ {Math.abs(comp.pontos).toFixed(1)} a mais</b> na tua mão.</>
                      : <>Praticamente igual ao mês passado.</>}
                  {comp.varReais != null && (
                    <> Em reais o CMV {comp.varReais >= 0 ? 'subiu' : 'caiu'} {Math.abs(comp.varReais).toFixed(0)}%, mas isso acompanha a venda ({comp.varReceita >= 0 ? '+' : '−'}{Math.abs(comp.varReceita || 0).toFixed(0)}%) — quem diz se melhorou são os pontos.</>
                  )}
                </div>
              </div>
            )}

            {[['Receita dos produtos', cmv.receitaCoberta, C.green, false],
              ['(–) CMV', cmv.cmv, C.amber, false],
              ['(=) Margem bruta', cmv.margemBruta, cmv.margemBruta >= 0 ? C.green : C.red, true]].map(([nome, val, cor, bold]) => (
              <div key={nome} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', borderTop: bold ? `1px solid ${C.line}` : 'none' }}>
                <span style={{ fontWeight: bold ? 800 : 500, color: bold ? C.text : C.muted }}>{nome}</span>
                <span style={{ fontWeight: bold ? 800 : 600, color: cor, fontVariantNumeric: 'tabular-nums' }}>{brl(val)}</span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 10, borderTop: `1px solid ${C.line}` }}>
              <span style={{ color: C.muted }}>Margem bruta</span>
              <span style={{ fontWeight: 800, color: cmv.margemBrutaPct >= 0 ? C.green : C.red }}>{pctBR(cmv.margemBrutaPct)}</span>
            </div>

            {/* O DETALHE DO CMV, DOBRADO.
                Daqui pra baixo é diagnóstico: por que o número é esse, como
                vem mudando, qual categoria puxa, o que encareceu. Tudo isso é
                bom — e nada disso é a resposta. A resposta é a porcentagem lá
                em cima. Quem quer saber o porquê toca e abre; quem só quer
                saber se o preço está certo já leu e segue a vida. */}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
              <Btn kind="ghost" small onClick={() => setVerCMVDetalhe((v) => !v)}>
                {verCMVDetalhe ? 'Esconder o detalhe' : 'Por que esse número? Ver detalhe'}
              </Btn>
            </div>

            {verCMVDetalhe && (<>
            {/* Por que esse número não é o "Custo variável" do DRE. */}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                <span style={{ color: C.muted }}>CMV (o que tu <b style={{ color: C.text }}>vendeu</b>)</span>
                <span style={{ fontWeight: 700, color: C.amber, fontVariantNumeric: 'tabular-nums' }}>{brl(cmv.cmv)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                <span style={{ color: C.muted }}>Custo variável (o que tu <b style={{ color: C.text }}>pagou</b>)</span>
                <span style={{ fontWeight: 700, color: C.amber, fontVariantNumeric: 'tabular-nums' }}>{brl(custoVar)}</span>
              </div>
              <div style={{ fontSize: 11, color: C.faint, marginTop: 8, lineHeight: 1.5 }}>
                {custoVar - cmv.cmv > 0.005
                  ? <>Tu <b style={{ color: C.text }}>pagou {brl(custoVar - cmv.cmv)} a mais</b> do que consumiu vendendo: esse dinheiro virou estoque, ainda está na prateleira.</>
                  : cmv.cmv - custoVar > 0.005
                    ? <>Tu <b style={{ color: C.text }}>consumiu {brl(cmv.cmv - custoVar)} a mais</b> do que comprou: saiu estoque velho sem repor. Em algum mês isso volta como compra grande.</>
                    : <>Comprou e consumiu quase o mesmo neste mês.</>}
              </div>
            </div>

            {/* EVOLUÇÃO — dois gráficos, nunca um com dois eixos.
                Reais e porcentagem têm escalas diferentes; empilhar as duas
                num eixo só faz a linha de baixo virar um risco no chão e
                deixa a comparação visual mentirosa. */}
            {evoComDado.length >= 2 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.muted, fontWeight: 700 }}>Como vem mudando</div>
                <div style={{ fontSize: 11.5, color: C.faint, margin: '4px 0 10px', lineHeight: 1.45 }}>
                  Cada mês com o <b style={{ color: C.text }}>custo que os insumos tinham na época</b>, não com o de hoje. É o que faz dar pra comparar.
                </div>

                <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, marginBottom: 2 }}>CMV em %</div>
                <div style={{ height: 150 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={evoComDado.map((e) => ({ mes: mesLabel(e.mes).split('/')[0], pct: e.pct }))} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid stroke={C.hair} vertical={false} />
                      <XAxis dataKey="mes" tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                      <Tooltip contentStyle={tooltipModerno} formatter={(v) => [pctBR(v), 'CMV']} />
                      <Line type="monotone" dataKey="pct" stroke={CHART_DESPESA} strokeWidth={2} dot={{ r: 4, fill: CHART_DESPESA, stroke: C.panel, strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, margin: '10px 0 2px' }}>CMV e venda, em R$</div>
                <div style={{ height: 160 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={evoComDado.map((e) => ({ mes: mesLabel(e.mes).split('/')[0], CMV: e.cmv, Venda: e.receita }))} margin={{ top: 8, right: 10, left: -4, bottom: 0 }}>
                      <CartesianGrid stroke={C.hair} vertical={false} />
                      <XAxis dataKey="mes" tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                      <Tooltip contentStyle={tooltipModerno} formatter={(v, n) => [brl(v), n]} />
                      <Legend wrapperStyle={{ fontSize: 11, color: C.faint }} iconType="plainline" />
                      <Line type="monotone" dataKey="Venda" stroke={CHART_RECEITA} strokeWidth={2} dot={{ r: 4, fill: CHART_RECEITA, stroke: C.panel, strokeWidth: 2 }} activeDot={{ r: 6 }} />
                      <Line type="monotone" dataKey="CMV" stroke={CHART_DESPESA} strokeWidth={2} dot={{ r: 4, fill: CHART_DESPESA, stroke: C.panel, strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* POR CATEGORIA — bebida e cozinha têm CMV muito diferente, e
                somados viram uma média que esconde as duas pontas. */}
            {cmv.categorias.length > 1 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.muted, fontWeight: 700 }}>Por categoria</div>
                <div style={{ fontSize: 11.5, color: C.faint, margin: '4px 0 10px', lineHeight: 1.45 }}>
                  Chopp e porção têm CMV bem diferente. Juntos, viram uma média que não serve pra decidir nada.
                </div>
                {/* E DÁ PRA ABRIR A CATEGORIA.
                    "Esses valores estão certos, tipo do chopp ali?" A conta
                    fechava — 552,59 ÷ 1.262,97 dá 44% mesmo — mas a tela não
                    tinha como responder a pergunta de verdade, que é O QUE
                    está dentro dos 44%.
                    Média de categoria esconde: uma long neck revendida a 53%
                    junto de um chopp de barril a 30% dá 44%, e os dois números
                    pedem coisas opostas. Ela sabe julgar o produto num
                    segundo; só precisava vê-lo. Mesmo remédio do "de onde vem
                    essa conta" da fritadeira. */}
                {cmv.categorias.map((g) => {
                  const dentro = (cmv.produtos || [])
                    .filter((p) => p.categoria === g.categoria)
                    .sort((a, b) => b.custo - a.custo);
                  const aberta = catAberta === g.categoria;
                  return (
                    <div key={g.categoria} style={{ borderTop: `1px solid ${C.line}` }}>
                      <button
                        onClick={() => setCatAberta(aberta ? '' : g.categoria)}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 0', width: '100%', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.categoria}</div>
                          <div style={{ fontSize: 11, color: C.faint }}>
                            {brl(g.custo)} de ingrediente em {brl(g.receita)}
                            {dentro.length > 0 && ` · ${dentro.length} ${dentro.length === 1 ? 'produto' : 'produtos'}`}
                          </div>
                        </div>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                          <span style={{ fontSize: 16, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: g.pct == null ? C.faint : g.pct >= 45 ? C.red : g.pct >= 35 ? C.amber : C.green }}>
                            {g.pct == null ? '—' : `${g.pct.toFixed(0)}%`}
                          </span>
                          {dentro.length > 0 && <span aria-hidden="true" style={{ color: C.faint, fontSize: 11, fontWeight: 900 }}>{aberta ? '▾' : '▸'}</span>}
                        </span>
                      </button>
                      {aberta && dentro.length > 0 && (
                        <div style={{ paddingBottom: 8 }}>
                          {dentro.map((p) => {
                            // O preço de venda MÉDIO do que saiu. É ele que
                            // denuncia a causa mais comum de CMV alto: preço
                            // velho de cardápio, ou desconto virando regra.
                            const precoMedio = p.qtd > 0 ? p.receita / p.qtd : null;
                            return (
                              <div key={p.nome} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 0 6px 12px', borderTop: `1px solid ${C.hair}` }}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 12.5, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</div>
                                  <div style={{ fontSize: 10.5, color: C.faint }}>
                                    saíram {p.qtd}
                                    {p.custoUnit != null && precoMedio != null && ` · custa ${brl(p.custoUnit)}, vende por ${brl(precoMedio)}`}
                                  </div>
                                </div>
                                <span style={{ fontSize: 13, fontWeight: 800, flexShrink: 0, fontVariantNumeric: 'tabular-nums', color: p.pct == null ? C.faint : p.pct >= 45 ? C.red : p.pct >= 35 ? C.amber : C.green }}>
                                  {p.pct == null ? '—' : `${p.pct.toFixed(0)}%`}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* O QUE ENCARECEU — custo de UMA unidade contra o mês passado.
                É o que pega o fornecedor subindo o preço sem avisar. */}
            {subiuCusto.length > 0 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.muted, fontWeight: 700 }}>Mudou de custo desde {mesLabel(cmvAntes.mes)}</div>
                <div style={{ fontSize: 11.5, color: C.faint, margin: '4px 0 10px', lineHeight: 1.45 }}>
                  Quanto custa fazer <b style={{ color: C.text }}>uma unidade</b> hoje contra o mês passado. Quem subiu está comendo tua margem calado.
                </div>
                {subiuCusto.slice(0, 8).map((p) => (
                  <div key={p.nome} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</div>
                      <div style={{ fontSize: 11, color: C.faint }}>{brl(p.custoUnitAntes)} → {brl(p.custoUnit)} por unidade · saiu {p.qtd}</div>
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 800, flexShrink: 0, whiteSpace: 'nowrap', color: p.variacao > 0 ? C.red : C.green }}>
                      {p.variacao > 0 ? '▲' : '▼'} {Math.abs(p.variacao).toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            )}

            </>)}

            {/* FICHA QUEBRADA — fica SEMPRE À VISTA, fora do que se dobra.
                Enquanto existir, é a única coisa que importa: o número lá em
                cima saiu sem esses produtos, e eles foram vendidos. Alarme
                não se guarda atrás de botão. */}
            {cmv.impossiveis.length > 0 && (
              <div style={{ marginTop: 14, border: `1px solid ${C.red}`, borderRadius: 12, padding: '11px 13px' }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: C.red }}>
                  Ficha técnica com erro ({cmv.impossiveis.length})
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5, lineHeight: 1.5 }}>
                  O ingrediente destes custa <b style={{ color: C.text }}>muitas vezes o preço de venda</b> — isso não é prejuízo, é erro de cadastro.
                  Ficaram <b style={{ color: C.text }}>fora do CMV acima</b>: com eles dentro, um produto só enverga o número do mês inteiro.
                </div>
                {cmv.impossiveis.slice(0, 6).map((p) => (
                  <div key={p.nome} style={{ padding: '8px 0', borderTop: `1px solid ${C.line}`, marginTop: 8 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{p.nome}</div>
                    <div style={{ fontSize: 11.5, color: C.faint, marginTop: 3 }}>
                      saiu {p.qtd} · vendeu {brl(p.receita)} e a ficha diz que custou <b style={{ color: C.red }}>{brl(p.custo)}</b> ({p.pct.toFixed(0)}%)
                    </div>
                  </div>
                ))}
                <div style={{ fontSize: 11.5, color: C.faint, marginTop: 8, lineHeight: 1.5 }}>
                  Abre a ficha técnica de cada um e confere a <b style={{ color: C.muted }}>quantidade e a unidade</b> de cada ingrediente.
                  {' '}Vários produtos com o mesmo valor errado costumam compartilhar um ingrediente só — arruma um e os outros vêm junto.
                </div>
              </div>
            )}

            {/* Os dois buracos que fazem o CMV mentir pra melhor. */}
            {(cmv.semFicha.length > 0 || cmv.insumosSemCusto.length > 0) && (
              <div style={{ marginTop: 12, background: C.panel2, borderRadius: 12, padding: '11px 14px' }}>
                {cmv.semFicha.length > 0 && (
                  <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
                    <b style={{ color: C.amber }}>Ficou de fora:</b> {cmv.semFicha.length} produto(s) sem ficha técnica, {brl(cmv.receitaSemFicha)} vendidos ({cmv.cobertura.toFixed(0)}% do que saiu entrou na conta). Maiores: {cmv.semFicha.slice(0, 4).map((s) => s.nome).join(', ')}.
                  </div>
                )}
                {cmv.insumosSemCusto.length > 0 && (
                  <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5, marginTop: cmv.semFicha.length > 0 ? 8 : 0 }}>
                    <b style={{ color: C.amber }}>Sem custo cadastrado:</b> {cmv.insumosSemCusto.slice(0, 6).join(', ')}. Enquanto esses ficarem sem preço, o CMV sai <b style={{ color: C.text }}>menor do que é de verdade</b>.
                  </div>
                )}
              </div>
            )}

            {cmv.produtos.length > 0 && (
              <>
                <div style={{ marginTop: 12 }}>
                  <Btn kind="ghost" small onClick={() => setVerCMV((v) => !v)}>{verCMV ? 'Esconder os produtos' : `Ver produto por produto (${cmv.produtos.length})`}</Btn>
                </div>
                {verCMV && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 11, color: C.faint, marginBottom: 8, lineHeight: 1.45 }}>
                      Os <b style={{ color: C.text }}>piores primeiro</b> — quem come mais percentual da própria venda. A coluna em reais é o que ele pesou no teu CMV do mês.
                    </div>
                    {cmv.produtos.slice(0, 20).map((p) => (
                      <div key={p.nome} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</div>
                          <div style={{ fontSize: 11, color: C.faint }}>saiu {p.qtd} · custou {brl(p.custo)}</div>
                        </div>
                        <span style={{ fontSize: 15, fontWeight: 800, flexShrink: 0, fontVariantNumeric: 'tabular-nums', color: p.pct == null ? C.faint : p.pct >= 45 ? C.red : p.pct >= 35 ? C.amber : C.green }}>
                          {p.pct == null ? '—' : `${p.pct.toFixed(0)}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Para onde foi o dinheiro</div>
        {pizza.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
            <div style={{ position: 'relative', width: 172, height: 172, flexShrink: 0, margin: '0 auto' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pizza} dataKey="val" nameKey="cat" cx="50%" cy="50%" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="none">
                    {pizza.map((p) => <Cell key={p.cat} fill={p.cor} />)}
                  </Pie>
                  <Tooltip formatter={(v) => brl(v)} contentStyle={tooltipModerno} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ fontSize: 11, color: C.faint, fontWeight: 600 }}>Total</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{brl(totalDesp)}</div>
              </div>
            </div>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              {pizza.map((p) => (
                <div key={p.cat} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: p.cor, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: C.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.cat}</span>
                  <span style={{ fontSize: 12, color: C.muted, fontWeight: 700 }}>{p.pct.toFixed(0)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {porCategoria.length === 0 ? <Empty>Sem despesas neste mês.</Empty> :
          porCategoria.map(({ cat, val }) => (
            <div key={cat} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span style={{ color: C.text }}>{cat}</span>
                <span style={{ color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{brl(val)}</span>
              </div>
              <div style={{ height: 7, background: C.panel2, borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: (val / maxCat * 100) + '%', height: '100%', background: CUSTO_VARIAVEL.includes(cat) ? C.amber : C.accent, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 12, color: C.muted }}>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: C.amber, borderRadius: 3, marginRight: 5 }} />Custo variável</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: C.accent, borderRadius: 3, marginRight: 5 }} />Despesa operacional</span>
        </div>
      </Card>

      {/* ------------------------------------------------------------------
          PREVISÃO DOS PRÓXIMOS 30 DIAS
          ------------------------------------------------------------------ */}
      <SecTitle>Previsão dos próximos 30 dias</SecTitle>
      <Card style={{ marginBottom: 14 }}>
        {!proximos30.confiavel ? (
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55 }}>
            Ainda não dá pra prever com honestidade. Preciso de algumas semanas de comanda fechada (pra saber quanto cada
            dia da semana rende) e de pelo menos um mês fechado de despesas (pra saber tuas contas fixas).
            {proximos30.diasComBase > 0 && <> Por enquanto tenho {proximos30.diasComBase} dia(s) da semana com histórico.</>}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 1.5 }}>
              Entrada estimada pela média de cada dia da semana (últimas 8 semanas, só o que cai no caixa).
              {proximos30.fixasCadastradas > 0
                ? <>Saída = contas em aberto + as tuas contas fixas que vencem no período{proximos30.fixas > 0.5 ? <> + a média do que ainda não está nas contas fixas ({brl(proximos30.fixas)} por mês)</> : null}.</>
                : <>Saída = contas já lançadas com vencimento + a média das tuas contas fixas ({proximos30.mesesDeFixas} mês(es)).</>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
              <KPI titulo="Deve entrar" valor={brl(proximos30.entra)} cor={C.green} sub="vendas + fiado do dia 10" />
              <KPI titulo="Deve sair" valor={brl(proximos30.sai)} cor={C.amber} sub="contas + fixas" />
              <KPI titulo="Sobra prevista" valor={brl(proximos30.sobra)} cor={proximos30.sobra >= 0 ? C.green : C.red} sub="nos 30 dias" />
            </div>

            {proximos30.nVencidas > 0 && (
              <div style={{ fontSize: 12.5, color: C.red, marginBottom: 10, lineHeight: 1.5 }}>
                <Icone nome="alerta" style={{ marginRight: 5 }} />{proximos30.nVencidas} conta(s) já vencida(s), somando {brl(proximos30.vencidas)}. Isso está contado na saída — e é o
                que tu paga primeiro.
              </div>
            )}

            {piorDia && piorDia.saldo < 0 && (
              <div style={{ fontSize: 12.5, color: C.text, lineHeight: 1.55, background: `color-mix(in srgb, ${C.amber} 14%, transparent)`, border: `1px solid color-mix(in srgb, ${C.amber} 45%, transparent)`, borderRadius: 12, padding: '10px 12px', marginBottom: 10 }}>
                <b style={{ color: C.amber }}>Aperto à vista: </b>
                por volta de <b>{ddmm(piorDia.data)}</b> o caixa fica negativo em {brl(Math.abs(piorDia.saldo))}, se nada mudar.
                Dá pra adiantar cobrança de fiado ou negociar o vencimento de alguma conta.
              </div>
            )}

            <button onClick={() => setVerDias((v) => !v)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12.5, fontWeight: 800, padding: '4px 0', cursor: 'pointer' }}>
              {verDias ? 'esconder o dia a dia' : 'ver dia a dia'}
            </button>

            {verDias && (
              <div style={{ marginTop: 8, maxHeight: 340, overflowY: 'auto' }}>
                {proximos30.linhas.map((l) => (
                  <div key={l.data} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, borderTop: `1px solid ${C.hair}`, padding: '5px 0', fontSize: 12.5 }}>
                    <span style={{ width: 48, flexShrink: 0, color: C.faint, fontVariantNumeric: 'tabular-nums' }}>{ddmm(l.data)}</span>
                    <span style={{ flex: 1, minWidth: 0, color: C.faint, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {l.fiado > 0 ? 'fiado do ciclo' : ''}{l.fiado > 0 && l.contas.length ? ' · ' : ''}{l.contas.map((c) => c.nome).join(', ')}
                    </span>
                    <span style={{ flexShrink: 0, color: C.green, fontVariantNumeric: 'tabular-nums' }}>+{brl(l.entra)}</span>
                    <span style={{ flexShrink: 0, color: C.amber, fontVariantNumeric: 'tabular-nums' }}>−{brl(l.sai)}</span>
                    <span style={{ width: 86, flexShrink: 0, textAlign: 'right', fontWeight: 800, color: l.saldo >= 0 ? C.text : C.red, fontVariantNumeric: 'tabular-nums' }}>{brl(l.saldo)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>

      {/* ==================================================================
          O HISTÓRICO, DOBRADO.
          Aqui embaixo é "como vinha sendo" — olhar de vez em quando, não de
          decidir hoje. Ficava aberto no meio do caminho e empurrava o resto
          pra longe. Saiu daqui também o gráfico "Lucro por mês": era a mesma
          meia dúzia de meses do gráfico de barras, desenhada de novo em
          outro formato. Dois desenhos da mesma coisa não contam duas
          histórias, só fazem rolar mais.
          ================================================================== */}
      <Card style={{ marginBottom: 14 }}>
        <button onClick={() => setVerHistorico((v) => !v)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
          <span style={{ color: C.accent, fontSize: 12, fontWeight: 800, width: 12, flexShrink: 0 }}>{verHistorico ? '▾' : '▸'}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 15, fontWeight: 800 }}>Como vinha sendo</span>
            <span style={{ fontSize: 12, color: C.muted, display: 'block', marginTop: 1 }}>
              Últimos meses, comparação com {mesLabel(prevMes)} e o padrão da semana
            </span>
          </span>
        </button>

        {verHistorico && (<>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.hair}` }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.muted, fontWeight: 700, marginBottom: 2 }}>Contra {mesLabel(prevMes)}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {[['Receita', totalRec, prev.rec, C.green, true], ['Despesa', totalDespMes, prev.desp, C.amber, false], ['Lucro', lucro, prev.lucro, lucro >= 0 ? C.green : C.red, true]].map(([nome, atual, ant, cor, boa]) => (
              <div key={nome} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: C.panel2, borderRadius: 12, padding: '11px 14px' }}>
                <span style={{ fontSize: 13, color: C.muted, fontWeight: 600, flexShrink: 0 }}>{nome}</span>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, minWidth: 0 }}>
                  <span style={{ fontSize: 16, fontWeight: 800, color: cor, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{brl(atual)}</span>
                  <span style={{ minWidth: 48, textAlign: 'right', flexShrink: 0 }}><Delta atual={atual} anterior={ant} boaSubida={boa} /></span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontWeight: 700, margin: '18px 0 12px' }}>Evolução (receita × despesa)</div>
        {evolucao.length === 0 ? <Empty>Sem dados suficientes.</Empty> : (
          <>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={evolucao} margin={{ top: 8, right: 4, left: -14, bottom: 0 }} barGap={5} barCategoryGap="26%">
                <defs>
                  <linearGradient id="gRec" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_RECEITA} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CHART_RECEITA} stopOpacity={0.5} />
                  </linearGradient>
                  <linearGradient id="gDesp" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_DESPESA} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CHART_DESPESA} stopOpacity={0.5} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 7" stroke={C.hair} vertical={false} />
                <XAxis dataKey="mes" tick={{ fill: C.muted, fontSize: 12 }} axisLine={false} tickLine={false} dy={6} />
                <YAxis tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} width={46} tickFormatter={(v) => 'R$' + (v / 1000).toFixed(0) + 'k'} />
                <Tooltip cursor={{ fill: 'rgba(120,150,200,0.10)', radius: 8 }} formatter={(v) => brl(v)} contentStyle={tooltipModerno} labelStyle={{ color: C.muted, fontWeight: 700, marginBottom: 2 }} />
                <Bar dataKey="receita" fill="url(#gRec)" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="despesa" fill="url(#gDesp)" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', gap: 18, marginTop: 10, fontSize: 12, color: C.muted }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: CHART_RECEITA }} />Receita</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: CHART_DESPESA }} />Despesa</span>
          </div>
          </>
        )}

      {temPadraoSemana && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontWeight: 700, marginBottom: 2 }}>Padrão por dia da semana</div>
          <div style={{ fontSize: 12, color: C.faint, marginBottom: 12 }}>Total de {mesLabel(mes)} — que dia vende e gasta mais</div>
          <div style={{ height: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={porDiaSemana} margin={{ top: 8, right: 4, left: -14, bottom: 0 }} barGap={3} barCategoryGap="22%">
                <defs>
                  <linearGradient id="gRecDia" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_RECEITA} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CHART_RECEITA} stopOpacity={0.5} />
                  </linearGradient>
                  <linearGradient id="gDespDia" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_DESPESA} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CHART_DESPESA} stopOpacity={0.5} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 7" stroke={C.hair} vertical={false} />
                <XAxis dataKey="dia" tick={{ fill: C.muted, fontSize: 12 }} axisLine={false} tickLine={false} dy={6} />
                <YAxis tick={{ fill: C.faint, fontSize: 11 }} axisLine={false} tickLine={false} width={46} tickFormatter={(v) => 'R$' + (v / 1000).toFixed(0) + 'k'} />
                <Tooltip cursor={{ fill: 'rgba(120,150,200,0.10)', radius: 8 }} formatter={(v) => brl(v)} contentStyle={tooltipModerno} labelStyle={{ color: C.muted, fontWeight: 700, marginBottom: 2 }} />
                <Bar dataKey="receita" fill="url(#gRecDia)" radius={[6, 6, 0, 0]} maxBarSize={22} />
                <Bar dataKey="despesa" fill="url(#gDespDia)" radius={[6, 6, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', gap: 18, marginTop: 10, fontSize: 12, color: C.muted, flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: CHART_RECEITA }} />Receita</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: CHART_DESPESA }} />Despesa</span>
          </div>
          {melhorDiaVenda && melhorDiaVenda.receita > 0 && (
            <div style={{ fontSize: 13, color: C.text, marginTop: 12, background: C.panel2, borderRadius: 10, padding: '10px 12px' }}>
              Seu melhor dia de venda é <b style={{ color: C.green }}>{melhorDiaVenda.dia}</b> — {brl(melhorDiaVenda.receita)} no mês.
            </div>
          )}
        </div>
      )}
        </>)}
      </Card>

      {/* O QUE FOI CORRERIA.
          Desceu pro fim: é detalhe de operação, não resultado do mês. Estava
          em primeiro lugar na página, antes do próprio DRE. Só aparece quando
          houve — um card de zero todo mês vira paisagem e deixa de ser lido.
          E o ranking é a parte útil: o produto que mais aparece aqui é o que
          está com o mínimo do estoque errado. */}
      {emergencia.total > 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.1em', color: C.amber, fontWeight: 700, marginBottom: 4 }}>
            Compra de emergência — {mesLabel(mes)}
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{brl(emergencia.total)}</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 2, lineHeight: 1.5 }}>
            {emergencia.pct.toFixed(0)}% de tudo que tu compraste no mês, em{' '}
            {emergencia.vezes} {emergencia.vezes === 1 ? 'vez' : 'vezes'}.
          </div>
          {emergencia.ranking.length > 0 && (
            <div style={{ marginTop: 12, borderTop: `1px solid ${C.hair}`, paddingTop: 10 }}>
              <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.07em', color: C.muted, fontWeight: 700, marginBottom: 7 }}>
                O que mais fez correr
              </div>
              {emergencia.ranking.map(([nome, val]) => (
                <div key={nome} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13.5, padding: '3px 0' }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nome}</span>
                  <b style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{brl(val)}</b>
                </div>
              ))}
            </div>
          )}
          <div style={{ fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.5 }}>
            Compra de correria sai mais cara: sem cotação, sem barganha, preço de varejo. O que mais
            aparece nessa lista é o que está com o <b style={{ color: C.text }}>mínimo do estoque errado</b> —
            subir o mínimo desses itens é o conserto.
          </div>
        </Card>
      )}

      {diarioMes.length > 0 && (
        <>
          {notas.length > 0 && (
            <Card style={{ marginBottom: 10, textAlign: 'center' }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.muted, fontWeight: 700, marginBottom: 6 }}>Nota média do mês</div>
              <Medidor valor={notaMedia} />
              <div style={{ fontSize: 14, fontWeight: 700, color: C.accent, marginTop: 2 }}>
                {notaMedia >= 8 ? 'Ótima' : notaMedia >= 6 ? 'Boa' : notaMedia >= 4 ? 'Regular' : 'Precisa melhorar'}
                <span style={{ color: C.faint, fontWeight: 500 }}> · {notas.length} dia(s) avaliado(s)</span>
              </div>
            </Card>
          )}
          <KPI titulo="Pedidos fiados no mês" valor={fiadoMes} cor={C.accent2} />
        </>
      )}

      {/* Ponto por funcionário, mês a mês — com histórico próprio, que o ponto
          pode ter mês que as Finanças ainda não têm (e vice-versa). */}
      <RelatorioPonto mesInicial={mes} negocio={negocio} />
    </div>
  );
}

