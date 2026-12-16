'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { C, Empty, PageTitle, Icone } from './ui';
import { diaOperacional, uid, fmtDate, addDays as addDias } from '../lib/util';
import useReservas from '../lib/useReservas';
import {
  montarSerie, preverDias, preverItens, preparoDosItens, quantidadeParaLista, DIA_CURTO, diaDaSemana,
  perfilHorario, ritmoDeHoje, esperadoDasComandas, datasPassadas, projecaoDoMes, acertosDoFaro, horaDoSlot,
} from '../lib/previsaoDemanda';
import { iconeDoTempo, efeitoDaChuva } from '../lib/clima';

// PREVISÃO DE MOVIMENTO.
//
// Antes: escolhia "Sáb" e via só quantas unidades de cada item deviam sair,
// pela média simples dos últimos 8 sábados — que ficava sempre pra trás num
// bar que dobrou o movimento em 7 meses (errava ~23% pra baixo). Sem R$, sem
// data, sem reserva, sem feriado, e sem dizer se dava pra confiar.
//
// Agora: os próximos 7 dias com data de verdade, quanto deve entrar e quantas
// pessoas vêm, a reserva e o feriado de cada dia, o que deve sair de cada
// item, o que falta pro preparo (com um toque pra pôr na Lista de Compras) e
// quanto a previsão tem acertado. A conta mora em lib/previsaoDemanda.js.
//
// E o que ela aprende (o "mais inteligente"):
//   - o RITMO DE HOJE: o que já fechou nas comandas + o que num dia normal
//     ainda falta. Às 21h erra ~32%, contra ~50% da previsão da manhã;
//   - QUANDO A CASA ENCHE: mesas abertas ao mesmo tempo, hora a hora;
//   - os FERIADOS E VÉSPERAS que o bar já viveu, com um toque pra usar;
//   - o TEU FARO: "+20%, tem jogo", "vou fechar" — e depois mostra quem chegou
//     mais perto, a conta ou o faro;
//   - o MÊS: como deve fechar, contra a meta;
//   - o TEMPO: a previsão do CPTEC em cada dia e, quando vem chuva, quanto a
//     chuva forte já tirou do movimento dela (lib/clima.js) — com "Usar isso".

const TAB = { fontVariantNumeric: 'tabular-nums' };
const reais = (v) => 'R$ ' + (Math.round((Number(v) || 0) / 10) * 10).toLocaleString('pt-BR');
const reaisCurto = (v) => {
  const n = Number(v) || 0;
  if (n >= 10000) return 'R$ ' + (Math.round(n / 100) / 10).toLocaleString('pt-BR') + ' mil';
  return reais(n);
};
const inteiro = (x) => String(Math.max(0, Math.round(Number(x) || 0)));
const umaCasa = (x) => { const r = Math.round((Number(x) || 0) * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ','); };
const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
const COR_FERIADO = { feriado: C.roxo, vespera: C.amber, data: C.accent, especial: C.roxo };
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FATORES = [[0.8, '−20%'], [1.2, '+20%'], [1.5, '+50%']];
const fatorTxt = (f) => `${f >= 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)}%`;
const horaTxt = (h) => `${h}h`;
const DIA_LONGO_DE = (iso) => ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][diaDaSemana(iso)];
const fimDeSemana = (d) => d === 'sábado' || d === 'domingo';
const noDia = (d) => `${fimDeSemana(d) ? 'no' : 'na'} ${d}`; // "no sábado", "na sexta"
const numDia = (d) => `${fimDeSemana(d) ? 'Num' : 'Numa'} ${d}`; // "Num sábado", "Numa sexta"
const osUltimos = (d) => `${fimDeSemana(d) ? 'os últimos' : 'as últimas'} ${d}s`; // "os últimos sábados"

export default function Previsao({ vendas = [], receitas = [], cardapio = [], fichas = [], estoque = [], metas = null, ajustes = {}, onAjustes, onRecarregar, onRepor, naLista, onVerLista }) {
  const reservas = useReservas();
  const hoje = useMemo(() => diaOperacional(), []);
  // O relógio do ritmo de hoje: de 2 em 2 minutos relê as comandas fechadas.
  const [agora, setAgora] = useState(() => Date.now());
  // A função de reler nasce de novo a cada desenho do painel: fica guardada
  // numa referência, senão o relógio recomeçava do zero e podia nunca tocar.
  const recarregar = useRef(onRecarregar);
  recarregar.current = onRecarregar;
  useEffect(() => {
    const t = setInterval(() => { setAgora(Date.now()); if (recarregar.current && !document.hidden) recarregar.current(); }, 120000);
    return () => clearInterval(t);
  }, []);
  const aj = ajustes && typeof ajustes === 'object' && !Array.isArray(ajustes) ? ajustes : {};
  const serie = useMemo(() => montarSerie({ receitas, vendas, cardapio }), [receitas, vendas, cardapio]);
  const prev = useMemo(() => preverDias({ serie, reservas, hoje, ajustes: aj }), [serie, reservas, hoje, aj]);
  const mes = useMemo(() => projecaoDoMes({ serie, receitas, metas, hoje, reservas, ajustes: aj }), [serie, receitas, metas, hoje, reservas, aj]);
  const faro = useMemo(() => acertosDoFaro(aj, serie.valor, hoje), [aj, serie, hoje]);
  const temHistorico = !!serie.primeiro;

  const primeiroAberto = (prev.dias.find((d) => d.abre !== false && d.esperado > 0) || prev.dias[0]).data;
  const [sel, setSel] = useState('');
  const dia = prev.dias.find((d) => d.data === sel) || prev.dias.find((d) => d.data === primeiroAberto);
  const [periodo, setPeriodo] = useState('dia'); // 'dia' | 'fds' | 'semana'
  const [todosItens, setTodosItens] = useState(false);
  const [recado, setRecado] = useState('');
  useEffect(() => { if (!recado) return undefined; const t = setTimeout(() => setRecado(''), 6000); return () => clearTimeout(t); }, [recado]);

  const diasAbertos = prev.dias.filter((d) => d.abre !== false && d.esperado > 0).map((d) => d.data);
  // Fim de semana: a próxima sexta, sábado e domingo (dos 7 dias), se abrirem.
  const diasFds = prev.dias.filter((d) => d.abre !== false && d.esperado > 0 && [5, 6, 0].includes(diaDaSemana(d.data))).map((d) => d.data);
  // Dia que ela marcou "vou fechar": nada sai, nada pra preparar.
  const fechadoPorEla = !!(dia.ajuste && dia.ajuste.fechado);
  const itensDoDia = useMemo(() => (fechadoPorEla ? [] : preverItens({ serie, hoje, datas: [dia.data], ajustes: aj })), [serie, hoje, dia.data, aj, fechadoPorEla]);
  const datasPeriodo = periodo === 'semana' ? diasAbertos : periodo === 'fds' ? diasFds : null;
  const itensDoPeriodo = useMemo(() => (datasPeriodo ? preverItens({ serie, hoje, datas: datasPeriodo, ajustes: aj }) : []), [serie, hoje, periodo, (datasPeriodo || []).join(','), aj]); // eslint-disable-line react-hooks/exhaustive-deps
  const preparo = useMemo(() => preparoDosItens(datasPeriodo ? itensDoPeriodo : itensDoDia, { fichas, estoque }), [datasPeriodo, itensDoPeriodo, itensDoDia, fichas, estoque]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando a casa enche (o dia escolhido) e o ritmo de hoje.
  const perfil = useMemo(() => perfilHorario({ serie, alvo: dia.data, hoje }), [serie, dia.data, hoje]);
  const perfilHoje = useMemo(() => perfilHorario({ serie, alvo: hoje, hoje }), [serie, hoje]);
  const ritmo = useMemo(() => ritmoDeHoje({ serie, hoje, agora, perfil: perfilHoje, esperadoComandas: esperadoDasComandas({ serie, hoje, alvo: hoje, ajustes: aj }) }), [serie, hoje, agora, perfilHoje, aj]);
  // Os feriados/vésperas desse tipo que o bar já viveu.
  const historico = useMemo(() => (dia.feriado ? datasPassadas({ serie, hoje, tipo: dia.feriado.tipo }) : null), [serie, hoje, dia.feriado]);

  // O tempo (CPTEC) e a chuva dos dias passados (NASA), pela /api/clima. Se
  // não vier, a Previsão fica como era.
  const [clima, setClima] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetch('/api/clima', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (vivo && j && j.ok) setClima(j); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const tempoDe = useMemo(() => new Map(((clima && clima.previsao && clima.previsao.dias) || []).map((t) => [t.data, t])), [clima]);
  const chuva = useMemo(() => (clima && clima.chuva && clima.chuva.dias ? efeitoDaChuva({ serie, hoje, chuva: clima.chuva.dias }) : null), [clima, serie, hoje]);
  const forte = chuva && chuva.faixas.forte && chuva.faixas.forte.mediana != null ? chuva.faixas.forte : null;
  const fraca = chuva && chuva.faixas.fraca && chuva.faixas.fraca.mediana != null ? chuva.faixas.fraca : null;
  const tempo = tempoDe.get(dia.data) || null;

  // O faro dela. Guarda o número da conta na hora (previstoAntes) pra depois
  // comparar quem chegou mais perto. Ajuste de mais de 4 meses atrás sai.
  const ajustar = (mudanca) => {
    if (!onAjustes) return;
    const limite = addDias(hoje, -120);
    const novo = {};
    for (const [d, a] of Object.entries(aj)) if (d >= limite) novo[d] = a;
    const antes = novo[dia.data] || {};
    const junto = { ...antes, ...mudanca, previstoAntes: Math.round(dia.conta), em: Date.now() };
    if (junto.fechado) { delete junto.abrir; delete junto.fator; }
    const neutro = !junto.fechado && !junto.abrir && !(Number(junto.fator) > 0 && Number(junto.fator) !== 1) && !String(junto.nota || '').trim();
    if (neutro) delete novo[dia.data]; else novo[dia.data] = junto;
    onAjustes(novo);
  };
  const [nota, setNota] = useState('');
  useEffect(() => { setNota((aj[dia.data] && aj[dia.data].nota) || ''); }, [dia.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const faltam = preparo.filter((x) => x.falta > 0.001);
  const jaNaLista = (nome) => !!(naLista && naLista.has(String(nome || '').trim().toLowerCase()));
  const faltamFora = faltam.filter((x) => !jaNaLista(x.nome));

  const porNaLista = () => {
    if (!onRepor || !faltamFora.length) return;
    const n = onRepor(faltamFora.map((x) => ({ id: uid(), nome: x.nome, quantidade: quantidadeParaLista(x.falta, x.unidade), categoria: x.categoria || '', comprado: false, criadoEm: Date.now() })));
    setRecado(n ? `${n} ${n === 1 ? 'item foi' : 'itens foram'} pra Lista de Compras, já com a quantidade.` : 'Já estava tudo na lista.');
  };

  const maxDia = Math.max(1, ...prev.dias.map((d) => d.esperado));
  const nomeDia = dia.rotulo === 'Hoje' || dia.rotulo === 'Amanhã' ? dia.rotulo.toLowerCase() : dia.diaSemana;
  const res = prev.resumo;
  const recentes = prev.acertos.slice(-10).reverse();
  const maxAcerto = Math.max(1, ...recentes.map((x) => Math.max(x.previsto, x.real)));

  return (
    <div>
      <style>{`
        .pv-faixa{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px}
        @media (max-width:720px){.pv-faixa{display:flex;overflow-x:auto;padding-bottom:6px;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity}.pv-faixa > button{flex:0 0 108px;scroll-snap-align:start}}
        .pv-dia{position:relative;text-align:left;border:1px solid ${C.cardBorder};background:${C.panel};color:${C.text};border-radius:13px;padding:10px 10px 9px;cursor:pointer;display:flex;flex-direction:column;gap:3px;min-height:132px;font:inherit}
        .pv-dia.on{border-color:${C.accent};box-shadow:0 0 0 1px ${C.accent} inset}
        .pv-dia.fecha{opacity:.55}
        .pv-barra{height:34px;display:flex;align-items:flex-end;margin-top:auto}
        .pv-barra > i{display:block;width:100%;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,${C.accent},color-mix(in srgb,${C.accent} 25%,transparent))}
        .pv-tag{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:800;border-radius:999px;padding:2px 7px;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
        .pv-card{background:${C.panel};border:1px solid ${C.cardBorder};border-radius:16px;padding:16px;margin-bottom:14px;box-shadow:${C.cardShadow}}
        .pv-row{display:flex;align-items:center;gap:12px;padding:10px 2px;border-top:1px solid ${C.hair}}
        .pv-lbl{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:${C.faint};margin:0 0 8px}
        .pv-mini{flex:0 0 56px;height:5px;border-radius:999px;background:color-mix(in srgb,${C.accent} 14%,transparent);overflow:hidden}
        .pv-mini > i{display:block;height:100%;border-radius:999px;background:${C.accent}}
        .pv-pill{border:1px solid ${C.line};background:transparent;color:${C.muted};border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}
        .pv-pill.on{background:${C.accent};color:${C.onAccent};border-color:${C.accent}}
        .pv-btn{border:none;background:${C.accent};color:${C.onAccent};border-radius:10px;padding:10px 14px;font-size:14px;font-weight:800;cursor:pointer}
        .pv-link{border:none;background:transparent;color:${C.accent};font-weight:700;font-size:13px;cursor:pointer;padding:6px 0}
      `}</style>

      <PageTitle sub="Quanto deve entrar e sair nos próximos dias, pelo teu histórico">Previsão</PageTitle>

      {!temHistorico ? (
        <Empty>Ainda não há histórico pra prever.<br />Conforme tu fores lançando o caixa e fechando comandas, a previsão vai aparecendo.</Empty>
      ) : (
        <>
          {/* ---------- O MÊS ---------- */}
          {mes.total > 0 && (
            <div className="pv-card" data-pv-mes>
              <div className="pv-lbl" style={{ marginBottom: 4 }}>{MESES_LONGOS[Number(mes.ym.slice(5)) - 1]}</div>
              <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.4 }}>
                Deve fechar em <b style={{ fontSize: 22, fontWeight: 800, ...TAB }} data-pv-mes-total>~{reaisCurto(mes.total)}</b>
              </div>
              <div style={{ fontSize: 12.5, color: C.muted, marginTop: 4, lineHeight: 1.5, ...TAB }}>
                Já entrou {reaisCurto(mes.realizado)}{mes.diasAbertos > 0 ? <> · faltam {mes.diasAbertos} {mes.diasAbertos === 1 ? 'dia aberto' : 'dias abertos'} (~{reaisCurto(mes.futuro)})</> : null}
              </div>
              {mes.meta > 0 && (
                <>
                  <div style={{ position: 'relative', height: 8, borderRadius: 999, background: C.panel2, marginTop: 10, overflow: 'hidden' }}>
                    <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: Math.min(100, (mes.realizado / mes.meta) * 100) + '%', background: C.accent, borderRadius: 999 }} />
                    <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: Math.min(100, (mes.total / mes.meta) * 100) + '%', background: `color-mix(in srgb, ${mes.total >= mes.meta ? C.green : C.amber} 40%, transparent)`, borderRadius: 999 }} />
                  </div>
                  <div data-pv-mes-meta={mes.total >= mes.meta ? 'bate' : 'falta'} style={{ fontSize: 13, marginTop: 7, lineHeight: 1.5, color: mes.total >= mes.meta ? C.green : C.amber, fontWeight: 700 }}>
                    {mes.total >= mes.meta
                      ? <>Meta de {reaisCurto(mes.meta)}: nesse ritmo, passa uns {reaisCurto(mes.sobra)}.</>
                      : <>Meta de {reaisCurto(mes.meta)}: nesse ritmo faltam uns {reaisCurto(mes.falta)}{mes.porDiaAMais > 0 ? <> — dá ~{reais(mes.porDiaAMais)} a mais em cada dia aberto</> : null}.</>}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ---------- OS PRÓXIMOS 7 DIAS ---------- */}
          <div className="pv-card" data-pv-semana>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div>
                <div className="pv-lbl" style={{ marginBottom: 4 }}>Próximos 7 dias</div>
                <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, ...TAB }} data-pv-total>~{reais(prev.total)}</div>
                <div style={{ fontSize: 12, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>
                  {prev.ultimos7 > 0 && <>Últimos 7 dias: <b style={{ color: C.muted, ...TAB }}>{reais(prev.ultimos7)}</b></>}
                  {res && res.erroSemana != null && <> · na soma da semana costuma errar uns {pct(res.erroSemana)}</>}
                </div>
              </div>
              {prev.tendencia.mudanca !== 0 && Math.abs(prev.tendencia.mudanca) >= 0.05 && (
                <div data-pv-tendencia style={{ fontSize: 12, fontWeight: 700, color: prev.tendencia.mudanca > 0 ? C.green : C.amber, background: `color-mix(in srgb, ${prev.tendencia.mudanca > 0 ? C.green : C.amber} 12%, transparent)`, borderRadius: 10, padding: '7px 10px', maxWidth: 260, lineHeight: 1.4 }}>
                  {prev.tendencia.mudanca > 0 ? 'Movimento subindo' : 'Movimento caindo'}: as últimas 4 semanas renderam {pct(prev.tendencia.mudanca)} {prev.tendencia.mudanca > 0 ? 'a mais' : 'a menos'} que as 4 de antes
                </div>
              )}
            </div>

            <div className="pv-faixa">
              {prev.dias.map((d) => {
                const fecha = d.abre === false;
                const on = d.data === dia.data;
                return (
                  <button key={d.data} type="button" data-pv-dia={d.data} className={`pv-dia${on ? ' on' : ''}${fecha ? ' fecha' : ''}`} onClick={() => { setSel(d.data); setTodosItens(false); }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: on ? C.accent : C.muted }}>{d.rotulo}</span>
                    {d.rotulo === 'Hoje' || d.rotulo === 'Amanhã' ? <span style={{ fontSize: 10.5, color: C.faint, marginTop: -2 }}>{DIA_CURTO[diaDaSemana(d.data)]} {fmtDate(d.data).slice(0, 5)}</span> : null}
                    {fecha ? (
                      <span style={{ fontSize: 12, color: C.faint, marginTop: 4 }} data-pv-fecha>{d.ajuste && d.ajuste.fechado ? 'vais fechar' : 'costuma fechar'}</span>
                    ) : d.esperado > 0 ? (
                      <>
                        <span style={{ fontSize: 15.5, fontWeight: 800, ...TAB }} data-pv-valor>{reaisCurto(d.esperado)}</span>
                        {d.pessoas >= 1 && <span style={{ fontSize: 11, color: C.faint, ...TAB }}>~{inteiro(d.pessoas)} pessoas</span>}
                        {d.data === hoje && ritmo && ritmo.projecao > 0 && <span data-pv-ritmo-faixa style={{ fontSize: 11, color: C.green, fontWeight: 700, ...TAB }}>ritmo: ~{reaisCurto(ritmo.projecao)}</span>}
                      </>
                    ) : (
                      <span style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>sem histórico</span>
                    )}
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                      {tempoDe.get(d.data) && (() => {
                        const t = tempoDe.get(d.data);
                        const cor = t.nivel >= 2 ? C.accent : C.muted;
                        return <span className="pv-tag" data-pv-tempo={t.codigo} title={t.desc} style={{ color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)` }}>{iconeDoTempo(t)} {t.nivel >= 2 ? 'chuva' : t.nivel === 1 ? 'pode chover' : t.max != null ? `${t.max}°` : t.desc}</span>;
                      })()}
                      {d.feriado && <span className="pv-tag" data-pv-feriado style={{ color: COR_FERIADO[d.feriado.tipo], background: `color-mix(in srgb, ${COR_FERIADO[d.feriado.tipo]} 14%, transparent)` }}>{d.feriado.nome}</span>}
                      {d.ajuste && !d.ajuste.fechado && d.ajuste.fator !== 1 && <span className="pv-tag" data-pv-faro-tag style={{ color: C.accent, background: `color-mix(in srgb, ${C.accent} 14%, transparent)` }}>teu faro {fatorTxt(d.ajuste.fator)}</span>}
                      {d.reservas.n > 0 && <span className="pv-tag" data-pv-reservas style={{ color: C.green, background: `color-mix(in srgb, ${C.green} 14%, transparent)` }}><Icone nome="calendario" tam="11px" />{d.reservas.n} {d.reservas.n === 1 ? 'reserva' : 'reservas'}</span>}
                    </span>
                    {!fecha && d.esperado > 0 && <span className="pv-barra"><i style={{ height: Math.max(8, (d.esperado / maxDia) * 100) + '%' }} /></span>}
                  </button>
                );
              })}
            </div>
            {clima && (clima.previsao || forte) && (
              <div data-pv-clima-rodape style={{ fontSize: 11.5, color: C.faint, marginTop: 10, lineHeight: 1.5 }}>
                {forte && <><span data-pv-chuva-resumo>☔ Nos teus dias de chuva forte ({forte.n}) entrou em geral {pct(forte.mediana - 1)} {forte.mediana >= 1 ? 'a mais' : 'a menos'}.</span>{' '}</>}
                {clima.previsao ? <>Tempo: CPTEC/INPE{clima.cidade ? `, ${clima.cidade}` : ''}{clima.previsao.em ? ` · buscado às ${new Date(clima.previsao.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}` : ''}. </> : null}
                {clima.chuva ? <>Chuva dos dias passados: NASA POWER{clima.ondeMede === 'cidade' ? ' (medida no centro da cidade — marcando o local do bar no Ponto, fica mais certinho)' : ''}.</> : null}
              </div>
            )}
          </div>

          {/* ---------- O DIA ESCOLHIDO ---------- */}
          <div className="pv-card" data-pv-detalhe={dia.data}>
            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 2 }}>
              {dia.rotulo === 'Hoje' || dia.rotulo === 'Amanhã' ? `${dia.rotulo}, ${dia.diaSemana}` : dia.diaSemana.charAt(0).toUpperCase() + dia.diaSemana.slice(1)} {fmtDate(dia.data).slice(0, 5)}
            </div>
            {tempo && (
              <div data-pv-tempo-dia style={{ fontSize: 13, color: C.muted, ...TAB }}>
                {iconeDoTempo(tempo)} {tempo.desc}{tempo.min != null && tempo.max != null ? ` · ${tempo.min}° a ${tempo.max}°` : ''}
              </div>
            )}
            {dia.abre === false && (
              <div style={{ fontSize: 13, color: C.muted, marginTop: 6, lineHeight: 1.5 }} data-pv-aviso-fecha>
                {dia.ajuste && dia.ajuste.fechado
                  ? 'Tu marcaste que vais fechar: esse dia não entra no total, no mês nem no preparo.'
                  : <>Nas últimas semanas o bar quase não abriu {noDia(dia.diaSemana)}. Se for abrir, toca em &quot;Vou abrir&quot; — a conta abaixo é do que costumava dar quando abria.</>}
              </div>
            )}
            {dia.esperado > 0 ? (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                  <span style={{ fontSize: 30, fontWeight: 800, color: C.accent, ...TAB }} data-pv-esperado>~{reais(dia.esperado)}</span>
                  <span style={{ fontSize: 13, color: C.muted, ...TAB }} data-pv-entre>normalmente entre {reais(dia.baixo)} e {reais(dia.alto)}</span>
                </div>
                {dia.ajuste && dia.ajuste.fator !== 1 && !dia.ajuste.fechado && (
                  <div data-pv-com-faro style={{ fontSize: 12.5, color: C.accent, marginTop: 2, ...TAB }}>já com o teu {fatorTxt(dia.ajuste.fator)}{dia.ajuste.nota ? ` (${dia.ajuste.nota})` : ''} — a conta sozinha dava ~{reais(dia.conta)}</div>
                )}
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: C.muted, marginTop: 6, ...TAB }}>
                  {dia.pessoas >= 1 && <span data-pv-pessoas><Icone nome="pessoa" tam="13px" /> ~{inteiro(dia.pessoas)} pessoas</span>}
                  {dia.mesas >= 1 && <span data-pv-mesas><Icone nome="mesas" tam="13px" /> ~{inteiro(dia.mesas)} mesas</span>}
                </div>
                {dia.data === hoje && ritmo && ritmo.feito > 0 && (
                  <div data-pv-ritmo style={{ marginTop: 12, fontSize: 13, lineHeight: 1.55, borderRadius: 10, padding: '10px 12px', background: `color-mix(in srgb, ${C.green} 10%, transparent)` }}>
                    <b>Ritmo de hoje.</b> Já fecharam <b style={TAB}>{reais(ritmo.feito)}</b> nas comandas.{' '}
                    {ritmo.projecao > 0
                      ? <>{numDia(dia.diaSemana)} normal, a essa hora já fechou uns {pct(ritmo.fatia)} do movimento. Juntando o que já entrou com o que costuma vir depois, as comandas de hoje devem fechar em <b style={{ ...TAB, color: C.green }} data-pv-ritmo-valor>~{reais(ritmo.projecao)}</b>.</>
                      : <>Ainda é cedo pra ler o ritmo — volta mais tarde, quando a casa já tiver girado.</>}
                  </div>
                )}
                {dia.base.length > 0 && (
                  <div style={{ marginTop: 12 }} data-pv-base>
                    <div style={{ fontSize: 12, color: C.faint, marginBottom: 6 }}>De onde vem: {osUltimos(dia.diaSemana)} (os mais recentes pesam mais){prev.tendencia.fator !== 1 ? `, ${prev.tendencia.fator > 1 ? 'com um ajuste pra cima' : 'com um ajuste pra baixo'} pela tendência` : ''}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {dia.base.slice(0, 5).map((b) => (
                        <span key={b.data} style={{ fontSize: 12, border: `1px solid ${C.hair}`, borderRadius: 8, padding: '4px 8px', color: C.muted, ...TAB }}>{fmtDate(b.data).slice(0, 5)} <b style={{ color: C.text }}>{reaisCurto(b.valor)}</b></span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : dia.abre !== false && (
              <div style={{ fontSize: 13, color: C.muted, marginTop: 6 }}>Ainda não tem histórico desse dia da semana.</div>
            )}

            {onAjustes && (
              <div data-pv-faro style={{ marginTop: 14, borderTop: `1px solid ${C.hair}`, paddingTop: 12 }}>
                <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 8 }}>Sabe de algo que a conta não sabe? Ajusta pelo teu faro:</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {dia.costuma === false && !(dia.ajuste && dia.ajuste.abrir) ? (
                    <button type="button" className="pv-pill" data-pv-faro-btn="abrir" onClick={() => ajustar({ abrir: true, fechado: false })}>Vou abrir</button>
                  ) : (
                    <button type="button" className={`pv-pill${dia.ajuste && dia.ajuste.fechado ? ' on' : ''}`} data-pv-faro-btn="fechar" onClick={() => ajustar(dia.ajuste && dia.ajuste.fechado ? { fechado: false } : { fechado: true })}>Vou fechar</button>
                  )}
                  {!(dia.ajuste && dia.ajuste.fechado) && FATORES.map(([f, rot]) => {
                    const on = dia.ajuste && Math.abs(dia.ajuste.fator - f) < 1e-9;
                    return <button key={f} type="button" className={`pv-pill${on ? ' on' : ''}`} data-pv-faro-btn={String(f)} onClick={() => ajustar({ fator: on ? 1 : f })}>{rot}</button>;
                  })}
                  {dia.ajuste && <button type="button" className="pv-link" data-pv-faro-btn="tirar" onClick={() => { setNota(''); ajustar({ fator: 1, fechado: false, abrir: false, nota: '' }); }}>Tirar ajuste</button>}
                </div>
                {dia.ajuste && (
                  <input
                    data-pv-faro-nota value={nota} maxLength={80} placeholder="Por quê? (jogo, show, chuva, evento…)"
                    onChange={(e) => setNota(e.target.value)}
                    onBlur={() => { if ((nota || '') !== ((aj[dia.data] && aj[dia.data].nota) || '')) ajustar({ nota }); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    style={{ marginTop: 8, width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 9, color: C.text, padding: '8px 10px', fontSize: 14, font: 'inherit' }}
                  />
                )}
              </div>
            )}

            {perfil && perfil.ocupacao && perfil.pico && dia.abre !== false && (() => {
              const oc = perfil.ocupacao;
              const max = perfil.pico.mesas;
              let a = oc.findIndex((x) => x >= 0.05 * max), b = 23 - [...oc].reverse().findIndex((x) => x >= 0.05 * max);
              a = Math.max(0, a); b = Math.min(23, Math.max(a, b));
              const slots = [];
              for (let i = a; i <= b; i++) slots.push(i);
              return (
                <div data-pv-horario style={{ marginTop: 14, borderTop: `1px solid ${C.hair}`, paddingTop: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 3 }}>Quando a casa enche</div>
                  <div data-pv-horario-txt style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginBottom: 10 }}>
                    Começa a encher às {horaTxt(perfil.comeca)}; o pico é das {horaTxt(perfil.janela.de)} às {horaTxt(perfil.janela.ate)}, com ~{inteiro(max)} {Math.round(max) === 1 ? 'mesa aberta' : 'mesas abertas'} ao mesmo tempo ({osUltimos(DIA_LONGO_DE(dia.data))}).
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 64 }}>
                    {slots.map((i) => (
                      <div key={i} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, height: '100%', justifyContent: 'flex-end' }}>
                        <span data-pv-hora={horaDoSlot(i)} style={{ width: '100%', borderRadius: '4px 4px 1px 1px', height: Math.max(2, (oc[i] / max) * 46) + 'px', background: i === perfil.pico.slot ? C.accent : `color-mix(in srgb, ${C.accent} 45%, transparent)` }} />
                        <span style={{ fontSize: 9.5, color: C.faint, ...TAB }}>{horaDoSlot(i)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {tempo && tempo.nivel >= 1 && dia.abre !== false && dia.esperado > 0 && (tempo.nivel >= 2 ? (forte || chuva) : fraca) && (
              <div data-pv-chuva style={{ marginTop: 12, fontSize: 13, lineHeight: 1.5, borderRadius: 10, padding: '9px 11px', background: `color-mix(in srgb, ${C.accent} 9%, transparent)`, color: C.text }}>
                {tempo.nivel >= 2 ? (
                  forte ? (
                    <>
                      <b>Previsão de {tempo.desc.toLowerCase()}.</b> Nos dias de <b>chuva forte</b> com o bar aberto ({forte.n}), entrou em geral <b data-pv-chuva-forte>{pct(forte.mediana - 1)} {forte.mediana >= 1 ? 'a mais' : 'a menos'}</b> que num dia normal{dia.conta > 0 ? <> — se vier forte, ~{reais(dia.conta * forte.mediana)}</> : null}.
                      {fraca && <> Chuva fraca {Math.abs(fraca.mediana - 1) < 0.1 ? 'quase não mudou o movimento' : <>deu {pct(fraca.mediana - 1)} {fraca.mediana >= 1 ? 'a mais' : 'a menos'}</>}.</>}
                      {' '}A previsão não diz se vai ser forte — vai pelo teu faro.
                      {onAjustes && dia.conta > 0 && Math.abs(forte.mediana - 1) >= 0.05 && !(dia.ajuste && Math.abs(dia.ajuste.fator - Math.round(forte.mediana * 100) / 100) < 1e-9) && (
                        <> <button type="button" className="pv-link" data-pv-usar-chuva onClick={() => ajustar({ fator: Math.round(forte.mediana * 100) / 100, fechado: false, nota: 'chuva forte' })}>Usar isso</button></>
                      )}
                    </>
                  ) : (
                    <><b>Previsão de {tempo.desc.toLowerCase()}.</b> Ainda não teve dias de chuva forte suficientes com o bar aberto pra dizer quanto ela mexe no teu movimento — vai pelo teu faro.</>
                  )
                ) : (
                  <><b>{tempo.desc}.</b> Nos dias de chuva fraca ({fraca.n}), o movimento {Math.abs(fraca.mediana - 1) < 0.1 ? 'ficou perto do normal' : <>deu {pct(fraca.mediana - 1)} {fraca.mediana >= 1 ? 'a mais' : 'a menos'}</>}.</>
                )}
              </div>
            )}

            {dia.feriado && (
              <div data-pv-feriado-aviso style={{ marginTop: 12, fontSize: 13, lineHeight: 1.5, borderRadius: 10, padding: '9px 11px', background: `color-mix(in srgb, ${COR_FERIADO[dia.feriado.tipo]} 10%, transparent)`, color: C.text }}>
                <b>{dia.feriado.nome}.</b> {dia.anoPassado && dia.anoPassado.valor > 0
                  ? <>No ano passado ({fmtDate(dia.anoPassado.data)}) entrou {reais(dia.anoPassado.valor)}. </>
                  : !(historico && historico.lista.length > 0) ? <>Ainda não tem histórico dessa data. </> : null}
                {dia.feriado.tipo === 'data' ? 'Data comercial pode mudar o movimento — ajusta pelo teu faro.' : dia.feriado.tipo === 'vespera' ? 'Véspera de feriado costuma fugir do normal — ajusta pelo teu faro.' : 'Feriado foge do normal — ajusta pelo teu faro.'}
                {historico && historico.lista.length > 0 && (
                  <div data-pv-historico style={{ marginTop: 8 }}>
                    {dia.feriado.tipo === 'feriado' && historico.emDiaDeAbrir > 0 && (
                      <div>Dos {historico.emDiaDeAbrir} {historico.emDiaDeAbrir === 1 ? 'feriado que caiu' : 'feriados que caíram'} em dia de abrir, o bar abriu em {historico.abriuEmDiaDeAbrir}.</div>
                    )}
                    {historico.mediana != null && (
                      <div data-pv-historico-mediana>
                        {dia.feriado.tipo === 'vespera' ? 'Nas últimas' : 'Nos últimos'} {historico.n} {dia.feriado.tipo === 'vespera' ? 'vésperas de feriado' : dia.feriado.tipo === 'feriado' ? 'feriados abertos' : 'datas assim'}, entrou em geral <b>{pct(historico.mediana - 1)} {historico.mediana >= 1 ? 'a mais' : 'a menos'}</b> que num dia normal{dia.conta > 0 ? <> — se repetir, ~{reais(dia.conta * historico.mediana)}</> : null}.
                        {onAjustes && dia.conta > 0 && Math.abs(historico.mediana - 1) >= 0.05 && !(dia.ajuste && Math.abs(dia.ajuste.fator - Math.round(historico.mediana * 100) / 100) < 1e-9) && (
                          <> <button type="button" className="pv-link" data-pv-usar-historico onClick={() => ajustar({ fator: Math.round(historico.mediana * 100) / 100, fechado: false, nota: dia.feriado.tipo === 'vespera' ? 'como nas últimas vésperas' : 'como nos últimos feriados' })}>Usar isso</button></>
                        )}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {historico.lista.slice(-5).reverse().map((x) => (
                        <span key={x.data} style={{ fontSize: 11.5, border: `1px solid ${C.hair}`, borderRadius: 8, padding: '3px 7px', color: C.muted, ...TAB }}>
                          {fmtDate(x.data).slice(0, 5)} {x.abriu ? <b style={{ color: C.text }}>{reaisCurto(x.valor)}</b> : 'fechado'}{x.abriu && x.normal > 0 ? ` (${(x.valor / x.normal).toFixed(1).replace('.', ',')}×)` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {dia.reservas.n > 0 && (
              <div style={{ marginTop: 12 }} data-pv-reservas-dia>
                <div className="pv-lbl" style={{ marginBottom: 4 }}>Reservas · {dia.reservas.pessoas} {dia.reservas.pessoas === 1 ? 'pessoa' : 'pessoas'}</div>
                {dia.reservas.lista.map((r) => (
                  <div key={r.id || `${r.hora}-${r.nome}`} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '5px 0', borderTop: `1px solid ${C.hair}` }}>
                    <span style={{ color: C.faint, minWidth: 42, ...TAB }}>{r.hora || '—'}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nome}{r.ocasiao ? <span style={{ color: C.faint }}> · {r.ocasiao}</span> : null}</span>
                    <span style={{ fontWeight: 700, ...TAB }}>{Number(r.pessoas) || 1}</span>
                  </div>
                ))}
                {dia.pessoas >= 1 && dia.reservas.pessoas >= dia.pessoas * 0.5 && (
                  <div data-pv-reserva-cheia style={{ fontSize: 12.5, color: C.amber, marginTop: 6, lineHeight: 1.45 }}>
                    As reservas já somam {dia.reservas.pessoas >= dia.pessoas ? 'mais que' : 'metade de'} um {dia.diaSemana} normal (~{inteiro(dia.pessoas)} pessoas) — pode encher mais que o previsto.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ---------- O QUE DEVE SAIR ---------- */}
          {itensDoDia.length > 0 && (
            <div className="pv-card" data-pv-itens style={{ paddingTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 2px 6px' }}>
                <span style={{ fontSize: 15, fontWeight: 800 }}>O que deve sair {nomeDia === 'hoje' || nomeDia === 'amanhã' ? nomeDia : noDia(nomeDia)}</span>
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: C.faint }}>Esperado · faixa</span>
              </div>
              {(todosItens ? itensDoDia : itensDoDia.slice(0, 12)).map((p) => (
                <div key={p.chave} className="pv-row" data-pv-item>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</span>
                  <span className="pv-mini"><i style={{ width: Math.max(6, (p.esperado / itensDoDia[0].esperado) * 100) + '%' }} /></span>
                  <span style={{ flexShrink: 0, textAlign: 'right', minWidth: 84 }}>
                    <b style={{ fontSize: 15, fontWeight: 800, ...TAB }}>{inteiro(p.esperado)}</b>
                    <span style={{ fontSize: 11, color: C.faint, ...TAB }}> {inteiro(p.baixo)}–{inteiro(p.alto)}</span>
                  </span>
                </div>
              ))}
              {itensDoDia.length > 12 && (
                <button type="button" className="pv-link" data-pv-todos onClick={() => setTodosItens((v) => !v)}>{todosItens ? 'Mostrar menos' : `Ver todos (${itensDoDia.length})`}</button>
              )}
            </div>
          )}

          {/* ---------- PREPARO E COMPRAS ---------- */}
          <div className="pv-card" data-pv-preparo>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <span style={{ fontSize: 15, fontWeight: 800 }}>Preparo e compras</span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" data-pv-periodo="dia" className={`pv-pill${periodo === 'dia' ? ' on' : ''}`} onClick={() => setPeriodo('dia')}>Só {dia.rotulo === 'Hoje' || dia.rotulo === 'Amanhã' ? dia.rotulo.toLowerCase() : DIA_CURTO[diaDaSemana(dia.data)].toLowerCase()}</button>
                {diasFds.length > 0 && <button type="button" data-pv-periodo="fds" className={`pv-pill${periodo === 'fds' ? ' on' : ''}`} onClick={() => setPeriodo('fds')}>Fim de semana</button>}
                <button type="button" data-pv-periodo="semana" className={`pv-pill${periodo === 'semana' ? ' on' : ''}`} onClick={() => setPeriodo('semana')}>Os 7 dias</button>
              </span>
            </div>
            {preparo.length === 0 ? (
              <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.5 }} data-pv-preparo-vazio>{!datasPeriodo && fechadoPorEla ? 'Tu marcaste que vais fechar nesse dia — nada pra preparar.' : 'Monta as fichas técnicas dos pratos e drinks pra ver aqui os ingredientes que vão ser usados.'}</div>
            ) : (
              <>
                <div style={{ fontSize: 13, color: faltam.length ? C.text : C.green, fontWeight: 700, marginBottom: 8 }} data-pv-faltam={faltam.length}>
                  {faltam.length ? `${faltam.length} ${faltam.length === 1 ? 'ingrediente pode faltar' : 'ingredientes podem faltar'}` : 'O estoque dá conta.'}
                </div>
                {faltam.length > 0 && onRepor && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                    {faltamFora.length > 0 ? (
                      <button type="button" className="pv-btn" data-pv-por-lista onClick={porNaLista}>
                        <Icone nome="carrinho" tam="15px" /> Pôr {faltamFora.length === 1 ? 'o que falta' : `os ${faltamFora.length} que faltam`} na Lista de Compras
                      </button>
                    ) : (
                      <span style={{ fontSize: 13, color: C.green, fontWeight: 700 }} data-pv-tudo-na-lista><Icone nome="check" tam="14px" /> Tudo que falta já está na Lista de Compras</span>
                    )}
                    {onVerLista && <button type="button" className="pv-link" data-pv-ver-lista onClick={onVerLista}>Ver a lista</button>}
                  </div>
                )}
                {recado && <div data-pv-recado style={{ fontSize: 13, color: C.green, fontWeight: 700, marginBottom: 10 }}>{recado}</div>}
                {preparo.slice(0, 30).map((x) => {
                  const falta = x.falta > 0.001;
                  const cobre = x.precisa > 0 ? Math.min(100, (x.saldo / x.precisa) * 100) : 100;
                  return (
                    <div key={x.id} className="pv-row" data-pv-ingrediente={falta ? 'falta' : 'ok'} style={{ flexWrap: 'wrap', rowGap: 4 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.nome}</span>
                        <span style={{ display: 'block', fontSize: 11.5, color: C.faint, ...TAB }}>precisa ~{umaCasa(x.precisa)} {x.unidade} · tem {umaCasa(x.saldo)} {x.unidade}</span>
                      </span>
                      <span style={{ flexShrink: 0, textAlign: 'right' }}>
                        <span style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: falta ? C.red : C.green, ...TAB }}>{falta ? `falta ${umaCasa(x.falta)} ${x.unidade}` : 'ok'}</span>
                        {falta && jaNaLista(x.nome) && <span style={{ display: 'block', fontSize: 11, color: C.faint }} data-pv-na-lista>já na lista</span>}
                      </span>
                      <span style={{ flexBasis: '100%', height: 4, borderRadius: 999, background: C.panel2, overflow: 'hidden' }}>
                        <span style={{ display: 'block', height: '100%', width: Math.max(3, cobre) + '%', background: falta ? C.red : C.green, borderRadius: 999 }} />
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>

          {/* ---------- COMO TEM ACERTADO ---------- */}
          {res && (
            <div className="pv-card" data-pv-acerto>
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Como a previsão tem acertado</div>
              <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginBottom: 10 }} data-pv-acerto-resumo>
                Nas últimas 4 semanas ({res.dias} dias abertos), comparando o previsto na véspera com o que entrou:
                {res.erroSemana != null && <> na <b style={{ color: C.text }}>soma da semana</b> errou uns <b style={{ color: C.text, ...TAB }}>{pct(res.erroSemana)}</b>;</>}
                {' '}num <b style={{ color: C.text }}>dia sozinho</b>{res.erroSemana != null && res.erroDia > res.erroSemana + 0.02 ? <> o erro é maior, uns <b style={{ color: C.text, ...TAB }}>{pct(res.erroDia)}</b> — chuva, jogo e evento mexem muito num dia só.</> : <>, uns <b style={{ color: C.text, ...TAB }}>{pct(res.erroDia)}</b>.</>}
                {Math.abs(res.vies) >= 0.05 && <> No geral tem ficado <b style={{ color: C.text }}>{pct(res.vies)} {res.vies < 0 ? 'abaixo' : 'acima'}</b> do real{res.vies < 0 && prev.tendencia.mudanca > 0 ? ' (o bar está crescendo mais rápido que a média acompanha)' : ''}.</>}
              </div>
              {faro.n > 0 && (
                <div data-pv-faro-acerto style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 10, borderRadius: 10, padding: '9px 11px', background: `color-mix(in srgb, ${C.accent} 10%, transparent)` }}>
                  <b>Teu faro:</b> nos {faro.n} {faro.n === 1 ? 'dia que tu ajustaste' : 'dias que tu ajustaste'}, chegou mais perto do real que a conta em <b>{faro.faroMelhor}</b>.
                  {' '}{faro.lista.slice(-3).reverse().map((x) => `${fmtDate(x.data).slice(0, 5)}: conta ${reaisCurto(x.conta)}, faro ${reaisCurto(x.faro)}, real ${reaisCurto(x.real)}`).join(' · ')}
                </div>
              )}
              {recentes.map((x) => {
                const dif = (x.real - x.previsto) / x.previsto;
                return (
                  <div key={x.data} className="pv-row" data-pv-acerto-dia style={{ gap: 10 }}>
                    <span style={{ width: 74, flexShrink: 0, fontSize: 12.5, color: C.muted, whiteSpace: 'nowrap', ...TAB }}>{DIA_CURTO[diaDaSemana(x.data)]} {fmtDate(x.data).slice(0, 5)}</span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ height: 5, borderRadius: 999, background: `color-mix(in srgb, ${C.faint} 45%, transparent)`, width: Math.max(4, (x.previsto / maxAcerto) * 100) + '%' }} title="previsto" />
                      <span style={{ height: 5, borderRadius: 999, background: C.accent, width: Math.max(4, (x.real / maxAcerto) * 100) + '%' }} title="real" />
                    </span>
                    <span style={{ flexShrink: 0, textAlign: 'right', fontSize: 12, ...TAB, minWidth: 118 }}>
                      <span style={{ color: C.faint }}>{reaisCurto(x.previsto)} → </span><b>{reaisCurto(x.real)}</b>
                      <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: Math.abs(dif) <= 0.2 ? C.green : C.amber }}>{dif >= 0 ? '+' : '−'}{pct(dif)}</span>
                    </span>
                  </div>
                );
              })}
              <div style={{ display: 'flex', gap: 14, fontSize: 11, color: C.faint, marginTop: 8 }}>
                <span><i style={{ display: 'inline-block', width: 10, height: 5, borderRadius: 9, background: `color-mix(in srgb, ${C.faint} 45%, transparent)`, marginRight: 5, verticalAlign: 'middle' }} />previsto</span>
                <span><i style={{ display: 'inline-block', width: 10, height: 5, borderRadius: 9, background: C.accent, marginRight: 5, verticalAlign: 'middle' }} />o que entrou</span>
              </div>
            </div>
          )}

          <div style={{ fontSize: 12, color: C.faint, marginTop: 4, lineHeight: 1.5 }}>
            A conta usa o caixa que tu lanças (sem recebimento atrasado) mais o fiado das comandas, o mesmo dia da semana nas últimas semanas — com mais peso pras recentes — e a tendência do mês. Chuva, jogo e evento fogem disso: usa como base e ajusta pelo teu faro.
          </div>
        </>
      )}
    </div>
  );
}
