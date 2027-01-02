'use client';
import React, { useState, useMemo, useEffect } from 'react';
import { BarChart, Bar, XAxis, CartesianGrid, ResponsiveContainer, Tooltip } from 'recharts';
import { C, Card, Btn, KPI, Empty } from './ui';
import MetaMes from './MetaMes';
import VendasPeriodo from './VendasPeriodo';
import { brl, num, totalCompra, todayISO, ymOf, weekday, fmtDate, mesLabel, addDays, agruparContasAbertas, FONTES_NAO_OPERACIONAL, DESPESA_NAO_OPERACIONAL, diaOperacional, pctBR } from '../lib/util';
import { saiuSemVender } from '../lib/fechamento';
import { ehContaFixa } from '../lib/contasFixas';

const TAB = { fontVariantNumeric: 'tabular-nums' };

export default function Hoje({ diario, receitas, despesas, compras, garrafas, tarefas = [], estoque = [], vendas = [], setTab, darci = null, resumo = null, metas = null, onMetas, dona = '', fotoDona = '' }) {
  const [mostrarValores, setMostrarValores] = useState(true);
  const oculto = (texto) => (mostrarValores ? texto : 'R$ ••••');
  const [caixaAberto, setCaixaAberto] = useState(null);
  useEffect(() => {
    const carregar = async () => {
      // "leve": o Dashboard só quer saber SE tem caixa aberto. A resposta
      // completa varre todas as vendas já feitas no bar pra montar o fechamento.
      try { const r = await fetch('/api/caixa?leve=1', { cache: 'no-store' }); const j = await r.json(); setCaixaAberto(j.ok && j.aberto ? j.aberto : null); } catch { /* ignora */ }
    };
    carregar(); const t = setInterval(carregar, 60000); return () => clearInterval(t);
  }, []);
  const papelRot = (x) => (x === 'garcom' ? 'Atendimento' : x === 'dona' ? (dona || 'a dona') : 'alguém');
  const dataHoraBR = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const caixaHoras = caixaAberto?.abertoEm ? (Date.now() - new Date(caixaAberto.abertoEm).getTime()) / 3600000 : 0;
  const caixaAlerta = !!caixaAberto && caixaHoras >= 24;

  const [salaoAgora, setSalaoAgora] = useState({ mesas: 0, pessoas: 0 });
  useEffect(() => {
    const carregar = async () => {
      // "leve": o Dashboard só quer dois números (mesas e pessoas). Sem o leve,
      // cada uma destas perguntas puxava o painel inteiro do banco junto.
      try { const r = await fetch('/api/comandas?leve=1', { cache: 'no-store' }); const j = await r.json(); if (j.ok) { const cs = j.comandas || []; setSalaoAgora({ mesas: cs.length, pessoas: cs.reduce((s, c) => s + (Number(c.pessoas) || 0), 0) }); } } catch { /* ignora */ }
    };
    carregar(); const t = setInterval(carregar, 20000); return () => clearInterval(t);
  }, []);

  const hoje = todayISO();
  const mes = ymOf(hoje);
  const rec = receitas.filter((r) => ymOf(r.data) === mes && !FONTES_NAO_OPERACIONAL.includes(r.categoria)).reduce((s, r) => s + num(r.valor), 0);
  const desp = despesas.filter((d) => ymOf(d.data) === mes && !DESPESA_NAO_OPERACIONAL.includes(d.categoria)).reduce((s, d) => s + num(d.valor), 0);
  const lucro = rec - desp;
  const entradaNaoOp = receitas.filter((r) => ymOf(r.data) === mes && FONTES_NAO_OPERACIONAL.includes(r.categoria)).reduce((s, r) => s + num(r.valor), 0);
  const investimento = despesas.filter((d) => ymOf(d.data) === mes && d.categoria === 'Investimento').reduce((s, d) => s + num(d.valor), 0);
  const dividaPaga = despesas.filter((d) => ymOf(d.data) === mes && d.categoria === 'Empréstimo/Dívida').reduce((s, d) => s + num(d.valor), 0);
  const resultadoFinal = Math.round((lucro + entradaNaoOp - investimento - dividaPaga) * 100) / 100;
  const temForaOperacao = entradaNaoOp > 0.005 || investimento > 0.005 || dividaPaga > 0.005;
  const margem = rec ? (lucro / rec) * 100 : 0;
  const jaTem = diario.some((d) => d.data === hoje);
  const abertas = compras.filter((c) => c.pago !== 'Sim');
  const totalPagar = abertas.reduce((s, c) => s + totalCompra(c), 0);
  // As contas fixas do mês entram todas no dia 1º: sem separar, o cartão pula
  // de mil pra onze mil e parece dívida com fornecedor.
  const fixasPagar = abertas.filter(ehContaFixa).reduce((s, c) => s + totalCompra(c), 0);
  const gruposAbertos = agruparContasAbertas(abertas);
  const vencidas = gruposAbertos.filter((g) => g.vencimento && g.vencimento < hoje);

  const horaAgora = new Date().getHours();
  const saudacao = (horaAgora >= 5 && horaAgora < 12) ? 'Bom dia' : (horaAgora >= 12 && horaAgora < 18) ? 'Boa tarde' : 'Boa noite';

  const boletosHoje = gruposAbertos.filter((g) => g.vencimento === hoje);
  const totalBoletosHoje = boletosHoje.reduce((s, g) => s + g.total, 0);
  const totalVencidas = vencidas.reduce((s, g) => s + g.total, 0);
  const tarefasHoje = tarefas.filter((t) => !t.feito && t.data === hoje);
  const tarefasAtrasadas = tarefas.filter((t) => !t.feito && t.data && t.data < hoje);
  const estoqueBaixo = (estoque || []).filter((it) => { const min = num(it.minimo); return min > 0 && num(it.saldo) <= min; });
  const temAviso = boletosHoje.length || vencidas.length || tarefasHoje.length || tarefasAtrasadas.length || estoqueBaixo.length;
  const avisoUrgente = boletosHoje.length || vencidas.length;

  // Série receita × despesa dos últimos 8 dias (operacional).
  const serie = useMemo(() => {
    const dias = []; for (let i = 7; i >= 0; i--) dias.push(addDays(hoje, -i));
    const r = {}, d = {};
    for (const x of receitas) if (!FONTES_NAO_OPERACIONAL.includes(x.categoria)) r[x.data] = (r[x.data] || 0) + num(x.valor);
    for (const x of despesas) if (!DESPESA_NAO_OPERACIONAL.includes(x.categoria)) d[x.data] = (d[x.data] || 0) + num(x.valor);
    return dias.map((dia) => ({ dia: dia.slice(8, 10) + '/' + dia.slice(5, 7), rec: Math.round(r[dia] || 0), desp: Math.round(d[dia] || 0) }));
  }, [receitas, despesas, hoje]);
  const temSerie = serie.some((x) => x.rec > 0 || x.desp > 0);

  // Top produtos (últimos 7 dias) pelo que foi vendido nas comandas.
  const topProdutos = useMemo(() => {
    const lim = addDays(hoje, -7);
    const m = new Map();
    for (const v of vendas) { if (!v.data || v.data < lim) continue; for (const it of (v.itens || [])) { const nome = it.nome || '?'; m.set(nome, (m.get(nome) || 0) + (num(it.qtd) || 0)); } }
    return [...m.entries()].map(([nome, qtd]) => ({ nome, qtd })).sort((a, b) => b.qtd - a.qtd).slice(0, 5);
  }, [vendas, hoje]);
  const maxTop = topProdutos[0]?.qtd || 1;

  // O PLACAR DO "SAIU SEM VENDER" NA TELA INICIAL.
  // "Queria visualizar de forma simples o consumo da casa, a perda, o quebrado,
  // o congelado." Era uma aba dentro do Estoque; agora bate o olho aqui.
  const semVender = useMemo(() => saiuSemVender(estoque, { mes: ymOf(todayISO()), hoje: diaOperacional() }), [estoque]);
  const lbl = { fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: C.faint, margin: '0 2px 10px' };

  // O que já fechou HOJE no salão (o dia do bar vira de madrugada, não à
  // meia-noite — por isso o diaOperacional, e não a data do relógio).
  const vendidoHoje = useMemo(() => {
    const dia = diaOperacional();
    return Math.round(vendas.filter((v) => v && v.data === dia).reduce((s, v) => s + (Number(v.total) || 0), 0) * 100) / 100;
  }, [vendas]);

  const [detalhes, setDetalhes] = useState(false);
  useEffect(() => { try { setDetalhes(localStorage.getItem('picoos-dash-detalhes') === '1'); } catch { /* ignora */ } }, []);
  const guardarDetalhes = (aberto) => {
    setDetalhes(aberto);
    try { localStorage.setItem('picoos-dash-detalhes', aberto ? '1' : '0'); } catch { /* ignora */ }
  };

  const meta = onMetas ? <MetaMes canto metas={metas} receitas={receitas} realizado={rec} oculto={oculto} onSalvar={onMetas} /> : null;

  return (
    <div>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
        <div style={{ minWidth: 0 }}>
          {/* A FOTO EM CIMA, NÃO AO LADO.
              Ao lado ela espremia o texto: no celular em pé a linha do
              bom-dia já quebra em duas, e um círculo roubando 58px da largura
              fazia quebrar em três. Em cima ela não disputa espaço com nada.

              E só aparece quando existe: sem foto o cabeçalho fica exatamente
              como sempre foi, sem círculo vazio pedindo pra ser preenchido. */}
          {fotoDona && (
            <img src={fotoDona} alt=""
              style={{ display: 'block', width: 52, height: 52, borderRadius: 999, objectFit: 'cover', border: `1px solid ${C.line}`, marginBottom: 9 }} />
          )}
          <div style={{ fontSize: 12, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em' }}>{weekday(hoje)}, {fmtDate(hoje)}</div>
          <div style={{ fontSize: 26, fontWeight: 900, marginTop: 2 }}>Dashboard</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>{saudacao}{dona ? `, ${dona}` : ''} · resumo de {mesLabel(mes)}</div>
        </div>
        {/* O Darci fica aqui, do lado do Ocultar: os dois no mesmo formato. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {darci}
          <button onClick={() => setMostrarValores((v) => !v)} title={mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
            style={{ flexShrink: 0, background: 'transparent', border: `1px solid ${C.line}`, color: C.muted, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            {mostrarValores ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
      </div>

      {/* O RESUMO E O RELÓGIO, LADO A LADO.
          Soltos, sobrava um vão no meio da tela e eram duas coisas falando ao
          mesmo tempo em lugares diferentes. Juntos viram um bloco só: "o que
          olhar agora" e "onde o mês está".

          QUANDO NÃO CABEM OS DOIS, O RELÓGIO OCUPA A LINHA INTEIRA.
          Em celular estreito (o dela tem menos de 400px) os dois lado a lado
          cortariam os avisos no meio — "25 itens zerados no es…". Então ele
          desce. Mas descer e ficar com 104px deixava um buraco à direita, que
          é o mesmo desalinho de antes, só que embaixo.

          O truque é o 999: dividindo a mesma linha, o resumo engole toda a
          folga e o relógio fica no tamanho dele; sozinho na linha, ele cresce e
          ocupa tudo. Um valor só resolve os dois casos, sem perguntar a
          largura da tela pra ninguém. */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap', marginBottom: 2 }}>
        {/* O "Ocultar" vale pro Pra olhar agora também.
            O resumo chega pronto do painel, então a ordem de esconder entra
            nele aqui. Sem isso, ela tocava em Ocultar, os cartões ficavam com
            bolinha — e o aviso do topo continuava mostrando quanto ela deve,
            bem na parte mais alta da tela, que é a que o salão enxerga. */}
        <div style={{ flex: '999 1 260px', minWidth: 0 }}>
          {resumo && React.isValidElement(resumo) ? React.cloneElement(resumo, { ocultar: !mostrarValores }) : resumo}
        </div>
        {/* AS VENDAS EM CIMA DA META, no mesmo bloco: "quero que acima da meta
            eu consiga ver as vendas, se está subindo ou descendo". Casa sem
            venda nenhuma (o app de contas) continua só com o relógio. */}
        {vendas.length > 0 ? (
          <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <VendasPeriodo vendas={vendas} mostrar={mostrarValores} onAbrir={() => setTab('vendas')} />
            {meta}
          </div>
        ) : meta}
      </div>

      {/* EM CAMADAS: HOJE, DEPOIS O MÊS, DEPOIS O RESTO.
          Era uma pilha de onze blocos do mesmo peso, e o que importa no meio
          do serviço (quanto vendi hoje, quantas mesas) ficava no terceiro
          rolar. Agora a primeira camada é o dia; a segunda é o mês; gráfico e
          ranking ficam recolhidos pra quem quiser abrir. No computador as duas
          camadas ficam lado a lado em vez de uma coluna estreita no meio de
          um monte de espaço vazio. */}
      <style>{`
.hj-camadas{display:grid;grid-template-columns:minmax(0,1fr);gap:0 18px;align-items:start}
@media (min-width:1150px){.hj-camadas{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.hj-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}
.hj-tiles>[data-tile=vendido]{grid-column:1/-1}
@media (min-width:1150px){.hj-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}.hj-tiles>[data-tile=vendido]{grid-column:auto}}
.hj-det>summary{list-style:none;cursor:pointer}
.hj-det>summary::-webkit-details-marker{display:none}
`}</style>
      <div className="hj-camadas">
        <section data-camada="hoje">
          <div style={lbl}>Hoje</div>
          <div className="hj-tiles">
            <Tile rotulo="Vendido hoje" onClick={() => setTab('vendas')} data-tile="vendido">
              <span style={{ ...TAB }}>{oculto(brl(vendidoHoje))}</span>
            </Tile>
            <Tile rotulo="Mesas abertas" onClick={() => setTab('comandas')} data-tile="mesas">
              <span style={{ ...TAB }}>{salaoAgora.mesas}</span>
              {salaoAgora.pessoas > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: C.muted }}> · {salaoAgora.pessoas} pess.</span>}
            </Tile>
            <Tile rotulo="Caixa" onClick={() => setTab('caixa')} data-tile="caixa">
              <span style={{ color: caixaAberto ? (caixaAlerta ? C.red : C.green) : C.muted }}>{caixaAberto ? 'Aberto' : 'Fechado'}</span>
            </Tile>
          </div>

          {caixaAlerta && (
            <Card style={{ marginBottom: 12, borderColor: C.red }}>
              <Leva onClick={() => setTab('caixa')}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.red, fontWeight: 700 }}>Caixa aberto há +24h</div>
                  <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.4 }}>Aberto por <b>{papelRot(caixaAberto.abertoPor)}</b> em <b>{dataHoraBR(caixaAberto.abertoEm)}</b> ({Math.floor(caixaHoras)}h atrás)</div>
                </div>
              </Leva>
            </Card>
          )}

          {/* Avisos consolidados */}
          {temAviso ? (
            <Card style={{ marginBottom: 12, borderColor: avisoUrgente ? C.red : C.amber, background: C.raised }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: avisoUrgente ? C.red : C.amber, fontWeight: 700, marginBottom: 8 }}>Avisos de hoje</div>
              {boletosHoje.length > 0 && (
                <Leva onClick={() => setTab('pagar')} style={{ padding: '5px 0' }}>
                  <div style={{ fontSize: 14 }}><b>{boletosHoje.length} boleto{boletosHoje.length > 1 ? 's' : ''}</b> vence{boletosHoje.length > 1 ? 'm' : ''} hoje — <b style={{ color: C.red, ...TAB }}>{oculto(brl(totalBoletosHoje))}</b></div>
                </Leva>
              )}
              {vencidas.length > 0 && (
                <Leva onClick={() => setTab('pagar')} style={{ padding: '5px 0' }}>
                  <div style={{ fontSize: 14 }}><b>{vencidas.length} conta{vencidas.length > 1 ? 's' : ''}</b> vencida{vencidas.length > 1 ? 's' : ''} — <b style={{ color: C.red, ...TAB }}>{oculto(brl(totalVencidas))}</b></div>
                </Leva>
              )}
              {estoqueBaixo.length > 0 && (
                <Leva onClick={() => setTab('abastecimento')} style={{ padding: '5px 0' }}>
                  <div style={{ fontSize: 14, minWidth: 0 }}><b>{estoqueBaixo.length} {estoqueBaixo.length === 1 ? 'item' : 'itens'}</b> no estoque mínimo <span style={{ color: C.muted }}>· {estoqueBaixo.slice(0, 3).map((it) => it.nome).join(', ')}{estoqueBaixo.length > 3 ? '…' : ''}</span></div>
                </Leva>
              )}
              {tarefasHoje.length > 0 && (
                <Leva onClick={() => setTab('diario')} style={{ padding: '5px 0' }}>
                  <div style={{ fontSize: 14 }}><b>{tarefasHoje.length} tarefa{tarefasHoje.length > 1 ? 's' : ''}</b> para hoje</div>
                </Leva>
              )}
              {tarefasAtrasadas.length > 0 && (
                <Leva onClick={() => setTab('diario')} style={{ padding: '5px 0' }}>
                  <div style={{ fontSize: 14 }}><b>{tarefasAtrasadas.length} tarefa{tarefasAtrasadas.length > 1 ? 's' : ''}</b> atrasada{tarefasAtrasadas.length > 1 ? 's' : ''}</div>
                </Leva>
              )}
            </Card>
          ) : null}

          <Card style={{ marginBottom: 14, padding: '14px 16px', background: jaTem ? C.panel : C.raised, borderColor: jaTem ? C.cardBorder : C.accent }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{jaTem ? 'Log de hoje registrado' : 'Você ainda não fechou o dia de hoje'}</div>
                <div style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{jaTem ? 'Dá pra editar quando quiser no Log Operacional.' : 'Registre o caixa, o clima, o que funcionou e a prioridade de amanhã.'}</div>
              </div>
              <Btn kind={jaTem ? 'ghost' : 'primary'} small onClick={() => setTab('diario')}>{jaTem ? 'Ver log' : 'Registrar o dia'}</Btn>
            </div>
          </Card>
        </section>

        <section data-camada="mes">
          <div style={lbl}>{mesLabel(mes)}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            <KPI titulo="Receita do mês" valor={oculto(brl(rec))} cor={C.green} />
            <KPI titulo="Despesas do mês" valor={oculto(brl(desp))} cor={C.red} />
            <KPI titulo="Lucro operacional" valor={oculto(brl(lucro))} cor={lucro >= 0 ? C.green : C.red} />
            {/* Sem venda no mês não existe margem: "0,0%" em verde, ao lado de um prejuízo, mentia. */}
            <KPI titulo="Margem" valor={!mostrarValores ? '••••' : rec > 0 ? pctBR(margem) : '—'} cor={rec > 0 ? (margem >= 0 ? C.green : C.red) : C.muted} />
          </div>
          {/* O SALDO FINAL SÓ QUANDO DIZ ALGO NOVO.
              Sem empréstimo, aporte ou investimento no mês ele é exatamente o
              lucro de cima, com o rótulo "igual ao lucro operacional" — um
              cartão inteiro pra repetir um número. */}
          {temForaOperacao && (
            <div style={{ marginBottom: 10 }}>
              <KPI titulo="Saldo Final" valor={oculto(brl(resultadoFinal))} cor={resultadoFinal >= 0 ? C.green : C.red} sub="lucro − investimento/dívida + aportes" />
            </div>
          )}
          <div style={{ height: 4 }} />

          {abertas.length > 0 && (
            <Card style={{ marginBottom: 12, borderColor: vencidas.length ? C.red : C.cardBorder }}>
              <Leva onClick={() => setTab('pagar')}>
                <div>
                  <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>Contas a pagar em aberto</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: C.red, marginTop: 6, ...TAB }}>{oculto(brl(totalPagar))}</div>
                  <div style={{ fontSize: 12, color: vencidas.length ? C.red : C.faint, marginTop: 2 }}>{gruposAbertos.length} conta(s){vencidas.length ? ` · ${vencidas.length} vencida(s)` : ''}</div>
                  {fixasPagar > 0.005 && totalPagar - fixasPagar > 0.005 && (
                    <div data-pagar-partes style={{ fontSize: 13, color: C.muted, marginTop: 8, lineHeight: 1.6, ...TAB }}>
                      Contas fixas do mês: <b style={{ color: C.text }}>{oculto(brl(fixasPagar))}</b><br />
                      Fornecedores: <b style={{ color: C.text }}>{oculto(brl(totalPagar - fixasPagar))}</b>
                    </div>
                  )}
                </div>
              </Leva>
            </Card>
          )}

          {/* "SAIU SEM VENDER" SÓ QUANDO SAIU ALGUMA COISA.
              Com tudo em R$ 0,00 era um cartão de cinco zeros. A aba completa
              continua no Estoque, e o cartão volta sozinho no primeiro
              registro. */}
          {(estoque || []).length > 0 && (semVender.mes.total > 0 || semVender.hoje.total > 0) && (
            <Card data-card="saiu-sem-vender" style={{ marginBottom: 12 }}>
              <Leva onClick={() => setTab('saiu-sem-vender')}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>Saiu sem vender · {mesLabel(ymOf(todayISO()))}</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: C.red, marginTop: 4, ...TAB }}>{oculto(brl(semVender.mes.total))}</div>
                  <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>a preço de custo · hoje: <b style={{ color: semVender.hoje.total > 0 ? C.text : C.faint }}>{oculto(brl(semVender.hoje.total))}</b></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 8, marginTop: 10 }}>
                    {[['consumo', 'Consumo da casa', C.amber], ['quebra', 'Quebrou', C.red], ['congelou', 'Congelou', C.red], ['perdaSo', 'Perda', C.red], ['cortesia', 'Cortesia', C.amber]].map(([k, rot, cor]) => (
                      <div key={k} data-balde={k} style={{ background: C.panel2, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, lineHeight: 1.2 }}>{rot}</div>
                        <div style={{ fontSize: 15, fontWeight: 900, color: semVender.mes[k] > 0 ? cor : C.faint, ...TAB }}>{oculto(brl(semVender.mes[k]))}</div>
                        <div style={{ fontSize: 10.5, color: C.faint }}>{semVender.mes.vezes[k]} {semVender.mes.vezes[k] === 1 ? 'vez' : 'vezes'}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </Leva>
            </Card>
          )}

          {/* O RESTO, RECOLHIDO. Gráfico e ranking são pra quando dá tempo de
              olhar com calma; abertos o tempo todo empurravam o resto pra
              baixo. O app lembra se ela deixou aberto. */}
          {(temSerie || topProdutos.length > 0) && (
            <details className="hj-det" data-detalhes-mes open={detalhes} onToggle={(e) => guardarDetalhes(e.currentTarget.open)}
              style={{ background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 16, boxShadow: C.cardShadow, marginBottom: 14, overflow: 'hidden' }}>
              <summary style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 16px', fontSize: 14, fontWeight: 800 }}>
                <span>{[temSerie && 'Receita × despesa', topProdutos.length > 0 && 'mais vendidos'].filter(Boolean).join(' e ').replace(/^./, (c) => c.toUpperCase())}</span>
                <span aria-hidden="true" style={{ color: C.faint, fontSize: 12, fontWeight: 800 }}>{detalhes ? 'fechar' : 'abrir'}</span>
              </summary>
              {detalhes && (
                <div style={{ padding: '0 16px 14px' }}>
                  {temSerie && (
                    <div style={{ marginBottom: topProdutos.length > 0 ? 16 : 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, fontSize: 11, color: C.faint, marginBottom: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: C.green, display: 'inline-block' }} />receita</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: C.red, display: 'inline-block' }} />despesa</span>
                      </div>
                      <div style={{ width: '100%', height: 170 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={serie} margin={{ top: 6, right: 4, left: 4, bottom: 2 }} barGap={2}>
                            <CartesianGrid vertical={false} stroke={C.hair} />
                            <XAxis dataKey="dia" tick={{ fontSize: 9.5, fill: C.faint }} tickLine={false} axisLine={{ stroke: C.hair }} interval={0} />
                            <Tooltip cursor={{ fill: C.hair }} contentStyle={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 10, fontSize: 12 }} formatter={(v, n) => [brl(v), n === 'rec' ? 'Receita' : 'Despesa']} labelStyle={{ color: C.muted }} />
                            <Bar dataKey="rec" fill={C.green} radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
                            <Bar dataKey="desp" fill={C.red} radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}
                  {topProdutos.length > 0 && (
                    <div data-mais-vendidos>
                      <div style={{ ...lbl, margin: '0 0 6px' }}>Mais vendidos · 7 dias</div>
                      {topProdutos.map((p) => (
                        <div key={p.nome} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0' }}>
                          <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</span>
                          <span style={{ flex: '0 0 90px', height: 5, borderRadius: 999, background: C.hair, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: Math.max(6, (p.qtd / maxTop) * 100) + '%', background: C.muted, borderRadius: 999 }} /></span>
                          <b style={{ flex: '0 0 34px', textAlign: 'right', fontSize: 15, fontWeight: 800, ...TAB }}>{p.qtd}</b>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </details>
          )}
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Btn kind="ghost" onClick={() => setTab('receitas')}>+ Receita</Btn>
        <Btn kind="ghost" onClick={() => setTab('compras')}>+ Compra</Btn>
      </div>
    </div>
  );
}

// UM QUADRADINHO DO "HOJE": rótulo pequeno em cima, número grande embaixo, e
// o quadradinho inteiro leva pra tela do assunto.
function Tile({ rotulo, onClick, children, ...resto }) {
  return (
    <button onClick={onClick} {...resto}
      style={{ textAlign: 'left', background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 14, boxShadow: C.cardShadow, padding: '11px 12px', cursor: 'pointer', color: C.text, fontFamily: 'inherit', minWidth: 0 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: C.faint, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rotulo}</div>
      <div style={{ fontSize: 17, fontWeight: 800, marginTop: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</div>
    </button>
  );
}

// A INFORMAÇÃO É O BOTÃO.
//
// "Poderia clicar na informação e ele me direcionar pra página certa, né."
//
// Tinha um "Ver" miúdo no canto direito, e ela tocava no número — que era
// texto morto. Dizer "o botão é aquele ali" seria ensinar a pessoa a usar um
// desenho errado: o alvo óbvio num celular é a informação grande, não a
// palavra pequena do lado.
//
// Agora a linha inteira leva pra tela, e o "›" só serve pra avisar que leva.
// Vale também como alvo de dedo: a linha toda tem a largura do cartão, contra
// os poucos milímetros do "Ver".
function Leva({ onClick, children, style }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        width: '100%', background: 'none', border: 'none', margin: 0, padding: 0,
        textAlign: 'left', cursor: 'pointer', color: 'inherit', fontFamily: 'inherit',
        ...style,
      }}
    >
      {children}
      <span aria-hidden="true" style={{ flexShrink: 0, color: C.faint, fontSize: 19, fontWeight: 800, lineHeight: 1 }}>›</span>
    </button>
  );
}
