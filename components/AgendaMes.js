'use client';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { C, Card, Btn, TextInput, inputStyle, Icone } from './ui';
import { todayISO, addDays, weekday, fmtDate, ymOf } from '../lib/util';
import { SEM_ABREV, semanaSegunda, posNaSemana, LETRAS_SEMANA_SEG, diasDoEvento, agruparSemana, bolinhas, faixasDaSemana, iconeDoEvento } from '../lib/agendaSemana';
import IconeAgenda from './IconeAgenda';
import { textoRepete, NOMES_DIA } from '../lib/entendeData';

const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const LETRAS_SEMANA = LETRAS_SEMANA_SEG; // a semana começa na segunda
const SEM_CURTO = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

const diaDaSemana = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
// Os 7 dias da semana (segunda a domingo) em que o dia escolhido cai.
const semanaDe = semanaSegunda;

// Calendário do mês: a faixa da semana pra bater o olho no dia, e o mês inteiro
// quando quiser a visão larga. Self-contained — busca os próprios compromissos.
//
// O que ela marca aqui fica guardado no PicoOS. O Google Agenda é só um extra
// em cima disso: quando está conectado, o mesmo compromisso também aparece no
// celular. Se não estiver, marcar continua funcionando igual — antes não ia.
export default function AgendaMes({ diaInicial = '', onMudou } = {}) {
  const hoje = todayISO();
  const [agenda, setAgenda] = useState(null); // null = Google não conectado
  const [compromissos, setCompromissos] = useState([]); // o que ela marca aqui
  const [reservas, setReservas] = useState([]); // mesas reservadas (da Mari)
  const [diaSel, setDiaSel] = useState(/^\d{4}-\d{2}-\d{2}$/.test(diaInicial) ? diaInicial : hoje);
  const [mesAberto, setMesAberto] = useState(false); // o quadradão do mês inteiro
  const [novoAberto, setNovoAberto] = useState(false);
  // Qual compromisso está sendo editado (null = estou criando um novo). O
  // formulário é o MESMO nos dois casos: é a mesma pergunta — o quê, quando, a
  // que horas — e duas telas parecidas pra isso seriam duas pra manter erradas.
  const [editId, setEditId] = useState(null);
  const formRef = useRef(null);
  const [evTitulo, setEvTitulo] = useState('');
  const [evData, setEvData] = useState(hoje);
  const [evHora, setEvHora] = useState('19:00');
  // Último dia, quando o compromisso dura vários dias (vazio = um dia só).
  const [evAte, setEvAte] = useState('');
  // Como ela quer ver a semana: 'grupos' (por período, como na foto) ou 'lista'
  // (dia a dia). Fica lembrado neste aparelho.
  const [visao, setVisao] = useState('grupos');
  useEffect(() => { try { const v = localStorage.getItem('picoos-agenda-visao'); if (v === 'lista' || v === 'grupos') setVisao(v); } catch { /* ignora */ } }, []);
  // Esconder / mostrar cada bloco (a semana e o dia). Lembrado neste aparelho.
  const [semanaAberta, setSemanaAberta] = useState(true);
  const [diaAberto, setDiaAberto] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('picoos-agenda-semana-aberta') === '0') setSemanaAberta(false);
      if (localStorage.getItem('picoos-agenda-dia-aberto') === '0') setDiaAberto(false);
    } catch { /* ignora */ }
  }, []);
  const alternarSemana = () => setSemanaAberta((v) => { try { localStorage.setItem('picoos-agenda-semana-aberta', v ? '0' : '1'); } catch { /* ignora */ } return !v; });
  const alternarDia = () => setDiaAberto((v) => { try { localStorage.setItem('picoos-agenda-dia-aberto', v ? '0' : '1'); } catch { /* ignora */ } return !v; });
  const escolherVisao = (v) => { setVisao(v); try { localStorage.setItem('picoos-agenda-visao', v); } catch { /* ignora */ } };
  const [evDiaTodo, setEvDiaTodo] = useState(false);
  // Repete: '' (não), 'diario', 'semanal' (no dia da semana da data), 'mensal' (no dia do mês).
  const [evRepete, setEvRepete] = useState('');
  const [salvandoEv, setSalvandoEv] = useState(false);
  const [evErro, setEvErro] = useState('');

  const [concluindo, setConcluindo] = useState('');
  const [apagando, setApagando] = useState('');

  const carregarAgenda = async () => {
    try {
      const r = await fetch('/api/google/eventos', { cache: 'no-store' });
      const j = await r.json();
      setAgenda(j.ok && j.conectado ? (j.eventos || []) : null);
    } catch { setAgenda(null); }
  };
  // As mesas reservadas vêm do PicoOS, não do Google — então aparecem no
  // calendário mesmo que a agenda do Google não esteja conectada.
  const carregarReservas = async () => {
    try {
      const r = await fetch('/api/reservas', { cache: 'no-store' });
      const j = await r.json();
      setReservas(j.ok && Array.isArray(j.reservas) ? j.reservas : []);
    } catch { setReservas([]); }
  };
  // Os compromissos que ela marca aqui — esses são do PicoOS e nunca dependem
  // do Google.
  const carregarCompromissos = async () => {
    try {
      const r = await fetch('/api/agenda', { cache: 'no-store' });
      const j = await r.json();
      setCompromissos(j.ok && Array.isArray(j.compromissos) ? j.compromissos : []);
    } catch { setCompromissos([]); }
  };
  useEffect(() => { carregarAgenda(); carregarReservas(); carregarCompromissos(); }, []);

  // "Dar ok": risca (marca como feito) ou desmarca. O compromisso dela é riscado
  // aqui; a tarefa que veio do Google é riscada lá. Nos dois casos ela continua
  // na lista, só riscada — como num calendário digital.
  const alternarTarefaAg = async (ev) => {
    if (concluindo) return;
    setConcluindo(ev.id);
    const novo = !ev.concluida;
    try {
      if (ev.proprio) {
        const r = await fetch('/api/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'concluir', id: ev.compId, concluida: novo }) });
        const j = await r.json();
        // O que repete volta do servidor já na próxima data (e sem risco).
        if (j.ok) { setCompromissos((cs) => cs.map((c) => (c.id === ev.compId ? (j.compromisso || { ...c, concluida: novo }) : c))); if (onMudou) onMudou(); }
      } else {
        const r = await fetch('/api/google/concluir-tarefa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ev.id, concluida: novo }) });
        const j = await r.json();
        if (j.ok) setAgenda((a) => (a || []).map((x) => (x.id === ev.id ? { ...x, concluida: novo } : x)));
      }
    } catch { /* ignora */ }
    setConcluindo('');
  };

  const apagarCompromisso = async (ev) => {
    if (apagando) return;
    if (typeof window !== 'undefined' && !window.confirm(`Apagar “${ev.titulo}” da agenda?`)) return;
    setApagando(ev.id);
    try {
      const r = await fetch('/api/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'excluir', id: ev.compId }) });
      const j = await r.json();
      if (j.ok) { setCompromissos((cs) => cs.filter((c) => c.id !== ev.compId)); if (onMudou) onMudou(); }
    } catch { /* ignora */ }
    setApagando('');
  };

  // UMA entrada por compromisso (com o primeiro e o último dia) — é daqui que
  // sai a lista agrupada da semana. `porDia` espalha cada um pelos dias que
  // ele ocupa.
  const unicos = useMemo(() => {
    const lista = [];
    // O que o PicoOS mandou pro Google chegaria duas vezes (uma por aqui, outra
    // pela agenda do Google). Fica valendo a nossa cópia, que sabe se é mesa
    // reservada, quantas pessoas são e traz a observação.
    const idsNoGoogle = new Set(
      [...reservas, ...compromissos].map((r) => r && r.googleId).filter(Boolean),
    );
    for (const ev of (agenda || [])) {
      const d = (ev.inicio || '').slice(0, 10);
      if (!d || idsNoGoogle.has(ev.id)) continue;
      lista.push({ ...ev, data: d, ate: ev.fim || '' });
    }
    for (const c of compromissos) {
      if (!c || !c.data) continue;
      lista.push({
        id: 'comp-' + c.id,
        compId: c.id,
        titulo: c.titulo,
        data: c.data,
        ate: c.ate || '',
        inicio: c.hora ? `${c.data}T${c.hora}:00` : c.data,
        diaTodo: !c.hora,
        tarefa: false,
        proprio: true,
        concluida: !!c.concluida,
        repete: c.repete || null,
      });
    }
    for (const r of reservas) {
      if (!r || !r.data) continue;
      const q = Number(r.pessoas) || 1;
      lista.push({
        id: 'reserva-' + r.id,
        titulo: `${r.nome} · ${q} ${q === 1 ? 'pessoa' : 'pessoas'}`,
        data: r.data,
        ate: '',
        inicio: r.hora ? `${r.data}T${r.hora}:00` : r.data,
        diaTodo: !r.hora,
        tarefa: false,
        reserva: true,
        obs: r.obs || '',
      });
    }
    return lista;
  }, [agenda, reservas, compromissos]);

  const porDia = useMemo(() => {
    const m = new Map();
    for (const ev of unicos) {
      const dias = diasDoEvento(ev);
      dias.forEach((d, i) => {
        if (!m.has(d)) m.set(d, []);
        // Cada dia ganha a sua cópia (chave própria na tela), dizendo "dia 2 de 3".
        m.get(d).push(dias.length > 1 ? { ...ev, idDia: `${ev.id}#${d}`, periodo: { i: i + 1, n: dias.length }, inicio: i === 0 ? ev.inicio : d } : ev);
      });
    }
    for (const evs of m.values()) evs.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    return m;
  }, [unicos]);
  const diasComEvento = useMemo(() => new Set(porDia.keys()), [porDia]);
  const diasComReserva = useMemo(() => new Set(reservas.map((r) => r && r.data).filter(Boolean)), [reservas]);

  const mes = ymOf(diaSel);
  const cabMes = (() => { const [y, m] = diaSel.split('-'); return `${MESES_LONGOS[Number(m) - 1]}, ${y}`; })();
  const semana = useMemo(() => semanaDe(diaSel), [diaSel]);
  const gruposDaSemana = useMemo(() => agruparSemana(semana, unicos), [semana, unicos]);
  const faixas = useMemo(() => faixasDaSemana(semana, unicos), [semana, unicos]);

  const celulasMes = useMemo(() => {
    const [ano, mn] = mes.split('-').map(Number);
    const offset = posNaSemana(`${mes}-01`);
    const total = new Date(ano, mn, 0).getDate();
    const cs = [];
    for (let i = 0; i < offset; i++) cs.push(null);
    for (let d = 1; d <= total; d++) cs.push(`${mes}-${String(d).padStart(2, '0')}`);
    return cs;
  }, [mes]);

  const ehBoleto = (ev) => ev.tarefa && /^\s*boleto/i.test(ev.titulo || '');
  const corEvento = (ev) => (ev.reserva ? C.green : ehBoleto(ev) ? C.amber : ev.tarefa ? C.roxo : ev.diaTodo ? C.accent2 : C.accent);
  const etiquetaEvento = (ev) => (ev.periodo ? `dia ${ev.periodo.i} de ${ev.periodo.n}` : ev.reserva ? 'Mesa reservada' : ehBoleto(ev) ? 'A pagar' : ev.tarefa ? 'Tarefa' : ev.diaTodo ? 'Dia todo' : ev.proprio ? 'Compromisso' : ev.inicio.slice(11, 16));
  const horaEvento = (ev) => (ev.diaTodo || !ev.inicio || ev.inicio.length < 16 ? '' : ev.inicio.slice(11, 16));

  // A lista do dia, COMPACTA: um cartão baixo por compromisso, com o "feito"
  // num botão redondo à esquerda e o editar/apagar miúdo à direita. Antes cada
  // um ocupava três linhas (etiqueta, título, botões) e um dia com cinco coisas
  // virava uma tela inteira de rolagem.
  const listaDoDia = (dia) => {
    const evs = porDia.get(dia) || [];
    if (!evs.length) {
      return (
        <div style={{ textAlign: 'center', padding: '14px 10px', border: `1px dashed ${C.line}`, borderRadius: 12, color: C.faint, fontSize: 13, lineHeight: 1.5 }}>
          Nada marcado {dia === hoje ? 'pra hoje' : 'nesse dia'}.
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {evs.map((ev) => {
          const cor = corEvento(ev);
          const hora = horaEvento(ev);
          const etiqueta = etiquetaEvento(ev);
          const podeOk = (ev.tarefa && !ehBoleto(ev)) || ev.proprio;
          return (
            <div key={ev.idDia || ev.id} data-cartao-dia style={{
              display: 'flex', gap: 10, alignItems: 'center', borderRadius: 12, padding: '8px 10px 8px 11px',
              background: `color-mix(in srgb, ${cor} 11%, transparent)`, borderLeft: `3px solid ${cor}`, opacity: ev.concluida ? 0.7 : 1,
            }}>
              {podeOk && (
                <button onClick={() => alternarTarefaAg(ev)} disabled={concluindo === ev.id} aria-label={ev.concluida ? 'Desmarcar' : 'Marcar como feito'} title={ev.concluida ? 'Desmarcar' : 'Marcar como feito'}
                  style={{ flexShrink: 0, width: 28, height: 28, borderRadius: 999, border: `2px solid ${cor}`, background: ev.concluida ? cor : 'transparent', color: '#fff', fontSize: 14, fontWeight: 900, lineHeight: 1, cursor: 'pointer', padding: 0 }}>
                  {concluindo === ev.id ? '…' : ev.concluida ? '✓' : ''}
                </button>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: cor, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconeAgenda nome={iconeDoEvento(ev)} size={13} />
                  {hora || etiqueta}{hora && etiqueta && etiqueta !== hora ? <span style={{ opacity: 0.8 }}> · {etiqueta}</span> : null}
                  {ev.repete && <span data-repete style={{ display: 'inline-flex', alignItems: 'center', gap: 3, opacity: 0.9 }}> · <Icone nome="repetir" tam={12} />{textoRepete(ev.repete)}</span>}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 800, color: C.text, lineHeight: 1.3, marginTop: 1, textDecoration: ev.concluida ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>
                  {ev.titulo}
                  {ev.obs ? <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: C.faint, marginTop: 2, lineHeight: 1.4 }}>{ev.obs}</span> : null}
                </div>
              </div>
              {/* Mudar o que ficou errado — antes só dava pra apagar e marcar
                  de novo, e remarcar do zero cria outro evento no Google. */}
              {ev.proprio && (
                <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
                  <button onClick={() => abrirEditar(ev)} style={{ border: 'none', background: 'none', color: C.accent, fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: '3px 2px' }}>editar</button>
                  <button onClick={() => apagarCompromisso(ev)} disabled={apagando === ev.id} style={{ border: 'none', background: 'none', color: C.faint, fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: '3px 2px' }}>{apagando === ev.id ? '…' : 'apagar'}</button>
                </div>
              )}
              {/* Mesa reservada não se edita aqui: ela é da tela de Reservas. */}
              {ev.reserva && <span style={{ flexShrink: 0, fontSize: 10.5, color: C.faint, maxWidth: 70, textAlign: 'right', lineHeight: 1.25 }}>muda em Reservas</span>}
            </div>
          );
        })}
      </div>
    );
  };

  // Leva ela ATÉ o formulário. Ele fica DEPOIS da lista do dia, então abrir sem
  // rolar deixa o compromisso em edição fora da tela — e o toque parece não ter
  // feito nada.
  const irAoFormulario = () => {
    if (typeof window === 'undefined') return;
    const ir = () => { if (formRef.current && formRef.current.scrollIntoView) formRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(ir); else ir();
  };

  const abrirNovo = () => {
    setEditId(null); setEvTitulo(''); setEvData(diaSel); setEvAte(''); setEvHora('19:00'); setEvDiaTodo(false); setEvRepete('');
    setEvErro(''); setNovoAberto(true); irAoFormulario();
  };

  // Editar um compromisso que já existe. Os dados vêm da lista de compromissos
  // (a fonte), não do cartão desenhado na tela — o cartão é um resumo.
  const abrirEditar = (ev) => {
    const c = compromissos.find((x) => x && x.id === ev.compId);
    if (!c) return;
    setEditId(c.id);
    setEvTitulo(c.titulo || '');
    setEvData(c.data || diaSel);
    setEvAte(c.ate || '');
    setEvHora(c.hora || '19:00');
    setEvDiaTodo(!c.hora);
    setEvRepete(c.repete && c.repete.tipo ? c.repete.tipo : '');
    setEvErro(''); setNovoAberto(true); irAoFormulario();
  };

  const fecharForm = () => { setNovoAberto(false); setEditId(null); setEvErro(''); };
  const salvarEvento = async () => {
    if (!evTitulo.trim()) { setEvErro('Escreve o que é o compromisso.'); return; }
    if (salvandoEv) return;
    setSalvandoEv(true); setEvErro('');
    try {
      // Com `id`, o servidor ATUALIZA o que já existe (e atualiza junto no
      // Google Agenda, quando está conectado) em vez de criar outro.
      const repete = evRepete === 'diario' ? { tipo: 'diario' }
        : evRepete === 'semanal' ? { tipo: 'semanal', dia: new Date(`${evData}T12:00:00Z`).getUTCDay() }
          : evRepete === 'mensal' ? { tipo: 'mensal', dia: Number(evData.slice(8)) } : null;
      const corpo = { titulo: evTitulo.trim(), data: evData, hora: evHora, diaTodo: evDiaTodo, ate: !repete && evAte && evAte > evData ? evAte : '', repete };
      if (editId) corpo.id = editId;
      const r = await fetch('/api/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json();
      if (j.ok) {
        fecharForm(); setEvTitulo(''); setEvDiaTodo(false); setEvAte('');
        // Vai pro dia onde o compromisso foi parar — se ela mudou a data, é lá
        // que ele está agora, e ficar no dia velho pareceria que sumiu.
        setDiaSel(evData);
        await carregarCompromissos(); await carregarAgenda();
        if (onMudou) onMudou();
      } else setEvErro(j.erro || 'Não consegui salvar o compromisso.');
    } catch { setEvErro('Não consegui marcar — parece que está sem internet.'); }
    setSalvandoEv(false);
  };

  // O calendário aparece sempre. Antes ele sumia quando o Google não estava
  // conectado — e o que ela marcasse não ia pra lugar nenhum.

  const temPeriodo = !!evAte && evAte > evData;
  const tituloDoDia = diaSel === hoje ? 'Hoje' : diaSel === addDays(hoje, 1) ? 'Amanhã' : diaSel === addDays(hoje, -1) ? 'Ontem' : `${weekday(diaSel)}, ${fmtDate(diaSel)}`;
  const quantosNoDia = (porDia.get(diaSel) || []).length;

  return (
    <Card style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }}>
      {/* Cabeçalho colorido: o mês, a semana e o dia escolhido */}
      <div style={{ background: `linear-gradient(135deg, ${C.accent} 0%, ${C.roxo} 100%)`, padding: '16px 14px 26px', color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <button onClick={() => setDiaSel(addDays(diaSel, -7))} aria-label="Semana anterior" style={setaTopo}>‹</button>
          <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
            <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cabMes}</div>
          </div>
          <button onClick={() => setDiaSel(addDays(diaSel, 7))} aria-label="Próxima semana" style={setaTopo}>›</button>
        </div>

        {/* Faixa da semana: cada dia é uma pastilha; a escolhida fica branca */}
        {/* A SEMANA: o número de cada dia num círculo (o escolhido enche de
            branco, hoje ganha um anel), as bolinhas embaixo dizem quantos
            compromissos tem, e o compromisso de vários dias é CIRCULADO por uma
            cápsula que liga os dias do período — como na foto que ela mandou. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 }}>
          {semana.map((d) => {
            const sel = d === diaSel, ehHoje = d === hoje;
            const nEv = bolinhas((porDia.get(d) || []).length);
            const fx = faixas[d];
            const abre = fx === 'ini' || fx === 'um';
            const fecha = fx === 'fim' || fx === 'um';
            const linha = '1.5px solid rgba(255,255,255,0.9)';
            return (
              <button key={d} data-dia={d} onClick={() => setDiaSel(d)} style={{
                border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: '#fff', minWidth: 0,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
              }}>
                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', opacity: sel || ehHoje ? 1 : 0.78 }}>{SEM_CURTO[diaDaSemana(d)]}</span>
                {/* a cápsula do período: estica pelo vão entre os dias */}
                <span {...(fx ? { 'data-faixa': fx } : {})} style={{
                  alignSelf: 'stretch', height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
                  marginLeft: fx && !abre ? -3 : 0, marginRight: fx && !fecha ? -3 : 0,
                  borderTop: fx ? linha : 'none', borderBottom: fx ? linha : 'none',
                  borderLeft: fx && abre ? linha : 'none', borderRight: fx && fecha ? linha : 'none',
                  borderRadius: `${fx && abre ? 999 : 0}px ${fx && fecha ? 999 : 0}px ${fx && fecha ? 999 : 0}px ${fx && abre ? 999 : 0}px`,
                }}>
                  <span style={{
                    width: 32, height: 32, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: sel ? '#fff' : 'transparent', color: sel ? C.accent : '#fff',
                    boxShadow: !sel && ehHoje ? 'inset 0 0 0 1.5px rgba(255,255,255,0.9)' : 'none',
                    fontSize: 15, fontWeight: 900, fontVariantNumeric: 'tabular-nums',
                  }}>{Number(d.slice(8))}</span>
                </span>
                {/* Uma bolinha por compromisso, no máximo três: dá pra ver o
                    dia cheio ou vazio sem abrir. */}
                <span data-bolinhas={nEv} style={{ display: 'flex', gap: 3, height: 5, alignItems: 'center' }}>
                  {Array.from({ length: nEv }).map((_, k) => <i key={k} style={{ width: 5, height: 5, borderRadius: 999, background: '#fff', opacity: 0.95, display: 'block' }} />)}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'center' }}>
          <button onClick={() => setDiaSel(hoje)} style={pilulaTopo(diaSel === hoje)}>hoje</button>
          <button onClick={() => setMesAberto((v) => !v)} style={pilulaTopo(mesAberto)}>{mesAberto ? 'fechar o mês' : 'ver o mês inteiro'}</button>
        </div>
      </div>

      {/* Folha branca por cima do cabeçalho, como um bloco de anotações */}
      <div style={{ background: C.panel, borderRadius: '20px 20px 0 0', marginTop: -16, position: 'relative', padding: 14 }}>
        {mesAberto && (
          <div style={{ marginBottom: 14, paddingBottom: 14, borderBottom: `1px solid ${C.line}` }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
              {LETRAS_SEMANA.map((w, i) => (
                <div key={'h' + i} style={{ textAlign: 'center', fontSize: 10, fontWeight: 800, color: C.faint, paddingBottom: 4 }}>{w}</div>
              ))}
              {celulasMes.map((d, i) => {
                if (!d) return <div key={'c' + i} />;
                const sel = d === diaSel, ehHoje = d === hoje, passado = d < hoje, temEv = diasComEvento.has(d);
                return (
                  <button key={'c' + i} onClick={() => setDiaSel(d)} style={{
                    border: 'none', cursor: 'pointer', position: 'relative', height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 11,
                    background: sel ? C.accent : 'transparent', color: sel ? '#fff' : (passado ? C.faint : C.text),
                    boxShadow: !sel && ehHoje ? `inset 0 0 0 1.5px ${C.accent}` : 'none',
                    fontSize: 13, fontWeight: sel || ehHoje ? 800 : 600, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {Number(d.slice(8))}
                    {temEv && !sel && <span style={{ position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: '50%', background: diasComReserva.has(d) ? C.green : C.accent }} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* A SEMANA AGRUPADA POR PERÍODO — "Seg–Qua (2–4)" com a lista ao lado,
            "Qui (4)" com a viagem. É a visão de relance; o dia escolhido
            continua logo abaixo, com os botões de ok, editar e apagar. */}
        {(gruposDaSemana.length > 0 || visao === 'lista') && (
          <div data-semana-grupos={visao} style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
              <button data-colapsar="semana" onClick={alternarSemana} aria-expanded={semanaAberta} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer', color: C.faint, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em' }}>
                <span aria-hidden="true" style={{ color: C.accent, width: 10 }}>{semanaAberta ? '▾' : '▸'}</span>
                Esta semana
                {!semanaAberta && <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 700 }}> · {gruposDaSemana.reduce((n, g) => n + g.itens.length, 0)} compromisso(s)</span>}
              </button>
              {semanaAberta && <div role="group" aria-label="Como ver a semana" style={{ display: 'flex', background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 999, padding: 2, gap: 2 }}>
                {[['grupos', 'Períodos'], ['lista', 'Lista']].map(([v, rot]) => (
                  <button key={v} data-visao={v} onClick={() => escolherVisao(v)} aria-pressed={visao === v} style={{
                    border: 'none', cursor: 'pointer', borderRadius: 999, padding: '4px 12px', fontSize: 11.5, fontWeight: 800,
                    background: visao === v ? C.accent : 'transparent', color: visao === v ? C.onAccent : C.muted,
                  }}>{rot}</button>
                ))}
              </div>}
            </div>

            {/* A CAIXA COM ROLAGEM: a semana cheia não empurra o resto da tela
                pra baixo — rola aqui dentro. E, se ela quiser, esconde tudo
                tocando no título. */}
            {semanaAberta && (
            <div data-rolagem="semana" style={{ maxHeight: 300, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', border: `1px solid ${C.line}`, borderRadius: 14, padding: '10px 12px', background: C.panel2 }}>
            {visao === 'grupos' && gruposDaSemana.map((g, gi) => (
              <div key={g.chave} data-grupo={g.chave} style={{ display: 'flex', gap: 11, alignItems: 'stretch', marginTop: gi ? 10 : 0, paddingTop: gi ? 10 : 0, borderTop: gi ? `1px solid ${C.hair}` : 'none' }}>
                <button onClick={() => setDiaSel(g.ini)} style={{ flex: '0 0 66px', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text, alignSelf: 'center' }}>
                  <div data-grupo-rotulo style={{ fontSize: 14, fontWeight: 900, lineHeight: 1.2, letterSpacing: '-.01em' }}>{g.dias}</div>
                  <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 700, marginTop: 1 }}>{g.datas}</div>
                </button>
                <div style={{ width: 2, borderRadius: 2, background: C.accent, opacity: 0.55, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {g.itens.map((ev) => (
                    <button key={ev.id} data-item-grupo onClick={() => setDiaSel(g.ini)} style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: ev.concluida ? C.faint : C.text, minWidth: 0 }}>
                      <span style={{ color: ev.concluida ? C.faint : C.accent, display: 'inline-flex', width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', background: `color-mix(in srgb, ${C.accent} 12%, transparent)`, flexShrink: 0 }}><IconeAgenda nome={iconeDoEvento(ev)} size={14} /></span>
                      <span style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere', textDecoration: ev.concluida ? 'line-through' : 'none' }}>
                        {ev.titulo}
                        {horaEvento(ev) && g.ini === g.fim ? <span style={{ color: C.faint, fontWeight: 700 }}> · {horaEvento(ev)}</span> : null}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {/* A SEMANA EM LISTA, dia a dia: o número do dia à esquerda e, ao
                lado, o que tem nele — uma linha por compromisso. Dia livre
                ocupa uma linha só, pra a semana inteira caber numa olhada. */}
            {visao === 'lista' && semana.map((d, i) => {
              const evs = porDia.get(d) || [];
              const ehH = d === hoje; const sel = d === diaSel;
              // Compromisso de vários dias não se repete linha por linha: no
              // primeiro dia aparece inteiro ("até Qua"), nos seguintes vira UMA
              // linha ("continuam 4 do período"). Senão 4 compromissos × 3 dias
              // eram 12 linhas dizendo a mesma coisa.
              const continuam = evs.filter((e) => e.periodo && e.periodo.i > 1);
              const colapsa = continuam.length >= 2;
              const linhas = colapsa ? evs.filter((e) => !(e.periodo && e.periodo.i > 1)) : evs;
              return (
                <div key={d} data-lista-dia={d} style={{
                  display: 'flex', gap: 11, alignItems: evs.length ? 'flex-start' : 'center', padding: evs.length ? '8px 6px' : '5px 6px',
                  borderTop: i ? `1px solid ${C.hair}` : 'none', borderRadius: 10, background: sel ? C.panel2 : 'transparent',
                }}>
                  <button onClick={() => setDiaSel(d)} aria-label={`Abrir ${weekday(d)} ${Number(d.slice(8))}`} style={{ flex: '0 0 38px', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'center', color: C.text }}>
                    <div style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '.08em', color: ehH ? C.accent : C.faint }}>{SEM_CURTO[diaDaSemana(d)]}</div>
                    <div style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', ...(ehH ? { color: '#fff', background: C.accent, borderRadius: 999, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '1px auto 0' } : {}) }}>{Number(d.slice(8))}</div>
                  </button>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {evs.length === 0 && <span style={{ fontSize: 12, color: C.faint }}>livre</span>}
                    {linhas.map((ev) => (
                      <button key={ev.idDia || ev.id} data-linha-lista onClick={() => setDiaSel(d)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: ev.concluida ? C.faint : C.text, minWidth: 0 }}>
                        <span style={{ color: ev.concluida ? C.faint : corEvento(ev), display: 'inline-flex' }}><IconeAgenda nome={iconeDoEvento(ev)} size={14} /></span>
                        <span style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere', textDecoration: ev.concluida ? 'line-through' : 'none' }}>
                          {ev.titulo}
                          {horaEvento(ev) ? <span style={{ color: C.faint, fontWeight: 700 }}> · {horaEvento(ev)}</span> : null}
                          {ev.periodo ? <span style={{ color: C.faint, fontWeight: 600, fontSize: 12 }}> · {ev.periodo.i === 1 && ev.ate ? `até ${SEM_ABREV[diaDaSemana(ev.ate)]}` : `dia ${ev.periodo.i}/${ev.periodo.n}`}</span> : null}
                        </span>
                      </button>
                    ))}
                    {colapsa && (
                      <button data-linha-lista onClick={() => setDiaSel(d)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: C.faint, minWidth: 0 }}>
                        <span style={{ display: 'inline-flex', width: 14, justifyContent: 'center', fontSize: 14, lineHeight: 1 }}>↳</span>
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>continuam {continuam.length} do período · dia {continuam[0].periodo.i}/{continuam[0].periodo.n}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
            )}
          </div>
        )}

        <button data-colapsar="dia" onClick={alternarDia} aria-expanded={diaAberto} style={{ width: '100%', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
          <span style={{ fontSize: 16, fontWeight: 900, color: C.text, letterSpacing: '-.01em' }}>
            <span aria-hidden="true" style={{ color: C.accent, fontSize: 12, marginRight: 7 }}>{diaAberto ? '▾' : '▸'}</span>{tituloDoDia}
          </span>
          <span style={{ fontSize: 12, color: C.faint, fontWeight: 700, whiteSpace: 'nowrap' }}>
            {quantosNoDia > 0 ? `${quantosNoDia} compromisso(s)` : 'dia livre'}
          </span>
        </button>

        {diaAberto && (
          <div className="agenda-dia-lista" data-rolagem="dia" style={{ maxHeight: 340, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', paddingRight: 2 }}>{listaDoDia(diaSel)}</div>
        )}

        {!novoAberto ? (
          <>
            <button onClick={abrirNovo} style={{ marginTop: 14, width: '100%', background: 'transparent', border: `1px dashed ${C.line}`, color: C.accent, borderRadius: 12, padding: '11px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>+ Novo compromisso</button>
            {agenda === null && (
              <div style={{ fontSize: 11.5, color: C.faint, textAlign: 'center', marginTop: 8, lineHeight: 1.45 }}>
                O que você marcar fica salvo aqui. Pra aparecer também no celular,
                conecte o Google Agenda lá embaixo.
              </div>
            )}
          </>
        ) : (
          <div ref={formRef} style={{ marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 14, scrollMarginTop: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>{editId ? 'Editar compromisso' : 'Novo compromisso'}</div>
            <div style={{ marginBottom: 10 }}><TextInput value={evTitulo} onChange={setEvTitulo} placeholder="Ex.: Reserva aniversário — 20 pessoas" /></div>
            <div style={{ display: 'grid', gridTemplateColumns: (evDiaTodo || temPeriodo) ? '1fr' : '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <input type="date" value={evData} onChange={(e) => setEvData(e.target.value)} style={inputStyle} />
              {!evDiaTodo && !temPeriodo && <input type="time" value={evHora} onChange={(e) => setEvHora(e.target.value)} style={inputStyle} />}
            </div>
            {/* SE REPETE: todo dia, toda semana (no dia da semana da data), todo
                mês (no dia do mês). Riscou, ele pula pra próxima vez. */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Repete?</div>
              <select data-campo-repete value={evRepete} onChange={(e) => setEvRepete(e.target.value)} style={inputStyle}>
                <option value="">Não repete</option>
                <option value="diario">Todo dia</option>
                <option value="semanal">{`Toda semana (${NOMES_DIA[new Date(`${evData}T12:00:00Z`).getUTCDay()] || ''})`}</option>
                <option value="mensal">{`Todo mês (dia ${Number(String(evData).slice(8)) || ''})`}</option>
              </select>
              {evRepete && <div style={{ fontSize: 11.5, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>Quando tu riscar, ele pula pra próxima vez.</div>}
            </div>
            {/* COMPROMISSO DE VÁRIOS DIAS: do primeiro dia até este. Vazio = um dia só. */}
            <div style={{ marginBottom: 10, display: evRepete ? 'none' : 'block' }}>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Dura vários dias? Até que dia (opcional)</div>
              <input data-campo-ate type="date" value={evAte} min={evData} onChange={(e) => setEvAte(e.target.value)} style={inputStyle} />
              {temPeriodo && <div style={{ fontSize: 11.5, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>Vai aparecer em todos os dias, do primeiro ao último, como “dia todo”.</div>}
            </div>
            <label style={{ display: temPeriodo ? 'none' : 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: C.muted, marginBottom: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={evDiaTodo} onChange={(e) => setEvDiaTodo(e.target.checked)} /> Dia todo
            </label>
            {evErro && <div style={{ color: C.red, fontSize: 12, marginBottom: 10 }}>{evErro}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn small onClick={salvarEvento}>{salvandoEv ? 'Salvando…' : (editId ? 'Salvar' : 'Adicionar')}</Btn>
              <Btn kind="ghost" small onClick={fecharForm}>Cancelar</Btn>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

const setaTopo = {
  width: 30, height: 30, borderRadius: 10, flexShrink: 0, cursor: 'pointer',
  background: 'rgba(255,255,255,0.18)', border: 'none', color: '#fff', fontSize: 17, fontWeight: 900, lineHeight: 1,
};
const pilulaTopo = (ativo) => ({
  border: 'none', cursor: 'pointer', borderRadius: 999, padding: '5px 13px', fontSize: 11.5, fontWeight: 800,
  background: ativo ? '#fff' : 'rgba(255,255,255,0.18)', color: ativo ? C.accent : '#fff',
});
