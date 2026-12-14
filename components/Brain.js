'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { C, PageTitle, Abas } from './ui';
import { uid, todayISO } from '../lib/util';
import { nomeDoDia, textoRepete } from '../lib/entendeData';
import AgendaCalendario from './AgendaCalendario';
import AgendaMes from './AgendaMes';
import CalendarioTarefas from './CalendarioTarefas';
import BrainCaptura from './BrainCaptura';
import BrainHoje from './BrainHoje';
import BrainCaderno from './BrainCaderno';

// O BRAIN — a agenda, o que fazer e as ideias dela.
//
// "Gostaria de usar mais ele mas não tem sido muito funcional." Olhando o que
// ela de fato usava: a agenda virou a lista de tarefas (quase tudo com hora, e
// ela risca), o caderno guarda anotação com texto por dentro, e o Checklist
// morreu fechado. E o que não era riscado no dia sumia da tela.
//
// O desenho novo, tirado do Todoist, do Things, do Google Agenda, do Keep e do
// Sunsama:
//   - UMA linha pra anotar, no topo, que entende "amanhã 10h" e "todo dia 10";
//   - a aba HOJE junta tudo do dia e traz de volta o que ficou pra trás;
//   - a AGENDA continua o calendário de sempre (semana, mês, editar);
//   - o CADERNO ganha busca e "fixar".
const ABAS = [['hoje', 'Hoje'], ['agenda', 'Agenda'], ['caderno', 'Caderno']];
const CHAVE_ABA = 'picoos-brain-aba';
const agoraBR = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

const postar = async (url, corpo) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  let j = null; try { j = await r.json(); } catch { /* sem json */ }
  return j || { ok: false };
};

export default function Brain({ tarefas = [], onTarefas, ideias = [], onIdeias, tarefasGerente = null, onTarefasGerente, compras = [], onIrContas }) {
  const hoje = todayISO();
  // A hora só no navegador (a do servidor pode estar um minuto atrás e a tela
  // reclamar que o desenho não bate).
  const [agora, setAgora] = useState('');
  useEffect(() => { setAgora(agoraBR()); const t = setInterval(() => setAgora(agoraBR()), 60000); return () => clearInterval(t); }, []);

  const [aba, setAbaState] = useState('hoje');
  const [diaAgenda, setDiaAgenda] = useState('');
  useEffect(() => { try { const v = localStorage.getItem(CHAVE_ABA); if (ABAS.some(([k]) => k === v)) setAbaState(v); } catch { /* ignora */ } }, []);
  const setAba = (v) => { setAbaState(v); try { localStorage.setItem(CHAVE_ABA, v); } catch { /* ignora */ } };
  const irAgenda = (dia) => { setDiaAgenda(dia || ''); setAba('agenda'); if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const temGerente = Array.isArray(tarefasGerente) && !!onTarefasGerente;

  // O que a aba Hoje precisa: os compromissos dela, as mesas reservadas e,
  // quando está conectado, o Google Agenda.
  const [comps, setComps] = useState([]);
  const [reservas, setReservas] = useState([]);
  const [google, setGoogle] = useState(null);
  const [carregado, setCarregado] = useState(false);
  const carregar = useCallback(async () => {
    const ler = async (url) => { try { const r = await fetch(url, { cache: 'no-store' }); return await r.json(); } catch { return null; } };
    const [a, r, g] = await Promise.all([ler('/api/agenda'), ler('/api/reservas'), ler('/api/google/eventos')]);
    if (a && a.ok) setComps(Array.isArray(a.compromissos) ? a.compromissos : []);
    if (r && r.ok) setReservas(Array.isArray(r.reservas) ? r.reservas : []);
    setGoogle(g && g.ok && g.conectado ? (g.eventos || []) : null);
    setCarregado(true);
  }, []);
  // Volta pra aba Hoje = lê de novo (ela pode ter mexido na Agenda).
  useEffect(() => { if (aba === 'hoje') carregar(); }, [aba, carregar]);

  const [aviso, setAviso] = useState('');
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 4500); return () => clearTimeout(t); }, [aviso]);

  const trocarComp = (c) => setComps((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c]));

  const salvarComp = async ({ titulo, data, hora, repete, id }) => {
    const corpo = { titulo, data, hora: hora || '', diaTodo: !hora, ate: '', repete: repete || null };
    if (id) corpo.id = id;
    const j = await postar('/api/agenda', corpo);
    if (j.ok && j.compromisso) trocarComp(j.compromisso);
    return j;
  };

  // A linha de anotar manda pra cá; cada destino grava no lugar de sempre.
  const salvarCaptura = async ({ destino, titulo, data, hora, repete }) => {
    if (destino === 'agenda') {
      const j = await salvarComp({ titulo, data: data || hoje, hora, repete });
      if (!j.ok) return { ok: false, erro: j.erro };
      const quando = `${nomeDoDia(data || hoje, hoje)}${hora ? ` ${hora}` : ''}${repete ? ` · ${textoRepete(repete)}` : ''}`;
      return { ok: true, texto: `Na agenda: ${quando}` };
    }
    if (destino === 'afazer') {
      onTarefas([{ id: uid(), texto: titulo, data: data || '', feito: false, criadoEm: Date.now() }, ...tarefas]);
      return { ok: true, texto: 'Anotado em A fazer' };
    }
    if (destino === 'gerente' && temGerente) {
      onTarefasGerente([{ id: uid(), texto: titulo, data: data || hoje, feito: false, criadoEm: Date.now() }, ...tarefasGerente]);
      return { ok: true, texto: `Passado pra gerente: ${nomeDoDia(data || hoje, hoje)}` };
    }
    onIdeias([{ id: uid(), texto: titulo, status: 'ideia', criadoEm: Date.now() }, ...ideias]);
    return { ok: true, texto: 'Anotado no caderno' };
  };

  const concluir = async (c, feito) => {
    // Some da lista na hora; se o servidor disser não, volta.
    trocarComp({ ...c, concluida: feito });
    const j = await postar('/api/agenda', { acao: 'concluir', id: c.id, concluida: feito });
    if (!j.ok) { trocarComp(c); setAviso('Não consegui marcar — sem internet?'); return; }
    if (j.compromisso) trocarComp(j.compromisso);
    if (j.pulouPara) setAviso(`Feito! Volta ${nomeDoDia(j.pulouPara, hoje).toLowerCase()}.`);
  };
  const mover = async (c, novaData) => {
    const j = await salvarComp({ id: c.id, titulo: c.titulo, data: novaData, hora: c.hora || '', repete: c.repete || null });
    setAviso(j.ok ? `Passou pra ${nomeDoDia(novaData, hoje).toLowerCase()}.` : 'Não consegui mudar o dia.');
  };
  const apagar = async (c) => {
    if (typeof window !== 'undefined' && !window.confirm(`Apagar “${c.titulo}” da agenda?`)) return;
    const j = await postar('/api/agenda', { acao: 'excluir', id: c.id });
    if (j.ok) setComps((cs) => cs.filter((x) => x.id !== c.id)); else setAviso('Não consegui apagar.');
  };
  // Tarefa sem dia → compromisso de hoje (sai do A fazer só depois que a
  // agenda confirmou, pra não sumir com ela se a internet cair no meio).
  const tarefaPraHoje = async (t) => {
    const j = await salvarComp({ titulo: t.texto, data: hoje, hora: '' });
    if (j.ok) { onTarefas(tarefas.filter((x) => x.id !== t.id)); setAviso('Foi pra agenda de hoje.'); } else setAviso('Não consegui pôr na agenda.');
  };
  const agendarNota = async ({ titulo, data, hora }) => {
    const j = await salvarComp({ titulo, data, hora });
    setAviso(j.ok ? `Na agenda: ${nomeDoDia(data, hoje)}${hora ? ` ${hora}` : ''}.` : 'Não consegui pôr na agenda.');
    return !!j.ok;
  };

  return (
    <div>
      <PageTitle sub="Agenda, o que fazer e as ideias — escreve do jeito que fala">Brain</PageTitle>

      <BrainCaptura hoje={hoje} agora={agora} temGerente={temGerente} onSalvar={salvarCaptura} abaAtual={aba} />

      <Abas itens={ABAS} valor={aba} onEscolher={setAba} />

      {aviso && (
        <div data-brain-aviso role="status" style={{ margin: '-4px 0 12px', fontSize: 13, fontWeight: 700, color: C.muted }}>{aviso}</div>
      )}

      {aba === 'hoje' && (
        <BrainHoje
          hoje={hoje} agora={agora} carregado={carregado} comps={comps} reservas={reservas} google={google}
          tarefas={tarefas} onTarefas={onTarefas} tarefasGerente={tarefasGerente || []} temGerente={temGerente}
          onConcluir={concluir} onMover={mover} onApagar={apagar} onIrAgenda={irAgenda} onTarefaPraHoje={tarefaPraHoje}
          compras={compras} onIrContas={onIrContas}
        />
      )}

      {aba === 'agenda' && (
        <div className="brain-agenda">
          <style>{`
.brain-agenda{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
@media (min-width:1000px){.brain-agenda{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}}
`}</style>
          <AgendaMes diaInicial={diaAgenda} onMudou={carregar} />
          {temGerente && (
            <CalendarioTarefas
              modo="dona"
              titulo="Tarefas da gerente"
              tarefas={tarefasGerente}
              onAdicionar={(texto, data) => onTarefasGerente([{ id: uid(), texto, data, feito: false, criadoEm: Date.now() }, ...tarefasGerente])}
              onRemover={(id) => onTarefasGerente(tarefasGerente.filter((t) => t.id !== id))}
            />
          )}
          <details style={{ gridColumn: '1 / -1' }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, color: C.muted, fontWeight: 700, padding: '4px 0' }}>Configurar / conectar o Google Agenda</summary>
            <div style={{ marginTop: 8 }}><AgendaCalendario /></div>
          </details>
        </div>
      )}

      {aba === 'caderno' && (
        <BrainCaderno ideias={ideias} onIdeias={onIdeias} hoje={hoje} onAgendar={agendarNota} />
      )}
    </div>
  );
}
