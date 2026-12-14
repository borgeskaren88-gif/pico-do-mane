'use client';
import React, { useState } from 'react';
import { C, Card, Btn, inputStyle, Icone } from './ui';

// O CADERNO — as anotações, com a cara que ela pediu ("deixa o caderno
// assim"): cartão com faixa colorida na lateral, etiqueta do estado, título
// em negrito, e o texto de dentro ESCONDIDO até ela tocar (é onde ela escreve
// sobre dinheiro e sobre gente, com o celular em cima do balcão).
//
// O que veio do Google Keep e do Notion:
//   - BUSCA: com 15, 30 anotações, rolar procurando deixa de funcionar;
//   - FIXAR: o que ela quer ver sempre fica em cima;
//   - ESCOLHER o estado direto, além do toque na etiqueta que anda um passo;
//   - VIRAR COMPROMISSO: a ideia ganha dia e hora e vai pra agenda.
//
// E a "revisão da semana" do GTD, em pequeno: IDEIA ESQUECIDA. O que está
// parado há mais de um mês (sem ninguém mexer) aparece num cantinho em cima,
// fechado, pra ela decidir de vez — pôr na agenda, já fiz, ainda quero ou
// apagar. Sem isso o caderno vira depósito: nove de dez ideias abertas dela
// estavam paradas há mais de 30 dias.
const ESQUECIDA_DIAS = 30;
const DIA_MS = 864e5;
const paradaDesde = (i) => Number(i && (i.mexidoEm || i.criadoEm)) || 0;
export const ehEsquecida = (i, agora = Date.now()) => !!i && (i.status === 'ideia' || i.status === 'executando') && !i.fixada
  && paradaDesde(i) > 0 && agora - paradaDesde(i) > ESQUECIDA_DIAS * DIA_MS;
const tempoParada = (i) => {
  const d = Math.floor((Date.now() - paradaDesde(i)) / DIA_MS);
  return d < 60 ? `${d} dias` : `${Math.floor(d / 30)} meses`;
};
export const COLS_CADERNO = [
  ['ideia', 'Ideia', C.accent2],
  ['executando', 'Fazendo', C.accent],
  ['delegado', 'Passei pra alguém', C.amber],
  ['feito', 'Feito', C.green],
];
const ORDEM = COLS_CADERNO.map((c) => c[0]);
const infoCol = (status) => COLS_CADERNO.find(([k]) => k === status) || COLS_CADERNO[0];
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function BrainCaderno({ ideias = [], onIdeias, hoje, onAgendar }) {
  const [filtro, setFiltro] = useState('todos');
  const [busca, setBusca] = useState('');
  const [editId, setEditId] = useState(null);
  const [editTexto, setEditTexto] = useState('');
  const [editNota, setEditNota] = useState('');
  const [notaAberta, setNotaAberta] = useState({});
  const [agendando, setAgendando] = useState(null); // { id, onde, data, hora }
  const [verEsquecidas, setVerEsquecidas] = useState(false);

  // Qualquer mexida conta como "ela olhou pra isso": a anotação sai da lista
  // das esquecidas por mais um mês.
  const mudar = (id, campos) => onIdeias(ideias.map((i) => (i.id === id ? { ...i, ...campos, mexidoEm: Date.now() } : i)));
  const avancar = (i) => { const idx = ORDEM.indexOf(i.status); mudar(i.id, { status: ORDEM[(idx + 1) % ORDEM.length] }); };
  const excluir = (i) => { if (typeof window !== 'undefined' && !window.confirm(`Apagar “${i.texto}”?`)) return; onIdeias(ideias.filter((x) => x.id !== i.id)); };
  const limparFeitos = () => { if (typeof window !== 'undefined' && !window.confirm('Apagar todas as anotações já marcadas como feitas?')) return; onIdeias(ideias.filter((i) => i.status !== 'feito')); };
  const abrirEdit = (i) => { setEditId(i.id); setEditTexto(i.texto || ''); setEditNota(i.nota || ''); setNotaAberta((m) => ({ ...m, [i.id]: true })); };
  const salvarEdit = () => { onIdeias(ideias.map((x) => (x.id === editId ? { ...x, texto: editTexto.trim() || x.texto, nota: editNota.trim(), mexidoEm: Date.now() } : x))); setEditId(null); };
  const esquecidas = ideias.filter((i) => ehEsquecida(i)).sort((a, b) => paradaDesde(a) - paradaDesde(b));

  // O "pôr na agenda" — no cartão aberto e na lista das esquecidas.
  const abrirAgendar = (i, onde) => setAgendando(agendando && agendando.id === i.id && agendando.onde === onde ? null : { id: i.id, onde, data: hoje, hora: '' });
  const formAgendar = (i, ag) => (
    <div data-agendar-form style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9, alignItems: 'center' }}>
      <input type="date" value={ag.data} min={hoje} onChange={(e) => setAgendando({ ...ag, data: e.target.value })} style={{ ...inputStyle, flex: '1 1 140px', width: 'auto', padding: '8px 10px', fontSize: 14 }} />
      <input type="time" value={ag.hora} onChange={(e) => setAgendando({ ...ag, hora: e.target.value })} style={{ ...inputStyle, flex: '1 1 100px', width: 'auto', padding: '8px 10px', fontSize: 14 }} />
      <Btn small onClick={async () => { const ok = await onAgendar({ titulo: i.texto, data: ag.data || hoje, hora: ag.hora }); if (ok) { setAgendando(null); mudar(i.id, i.status === 'ideia' ? { status: 'executando' } : {}); } }}>Marcar</Btn>
    </div>
  );

  const contaDe = (status) => ideias.filter((i) => i.status === status).length;
  const q = semAcento(busca.trim());
  const visiveis = ideias
    .filter((i) => filtro === 'todos' || i.status === filtro)
    .filter((i) => !q || semAcento(i.texto).includes(q) || semAcento(i.nota).includes(q))
    .slice()
    .sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  const fixadas = visiveis.filter((i) => i.fixada);
  const outras = visiveis.filter((i) => !i.fixada);
  // "Passei pra alguém" só aparece na peneira quando tem alguma — sem uso, era
  // um botão a mais pra ler toda vez.
  const peneiras = COLS_CADERNO.filter(([s]) => s !== 'delegado' || contaDe('delegado') > 0 || filtro === 'delegado');

  const cartao = (i) => {
    const [, rot, cor] = infoCol(i.status);
    const editando = editId === i.id;
    const aberta = !!notaAberta[i.id];
    const feita = i.status === 'feito';
    const ag = agendando && agendando.id === i.id && agendando.onde === 'cartao' ? agendando : null;
    return (
      // A estrutura é a que o teste do caderno conhece: o primeiro filho é a
      // faixa de 4px; o primeiro botão é a etiqueta; o segundo, o título.
      <div key={i.id} data-nota={i.id} style={{ display: 'flex', background: C.panel2, border: `1px solid ${i.fixada ? C.line : C.hair}`, borderRadius: 13, overflow: 'hidden', minWidth: 0 }}>
        <div aria-hidden="true" style={{ width: 4, flexShrink: 0, background: cor }} />
        <div style={{ flex: 1, minWidth: 0, padding: '10px 12px 11px' }}>
          {editando ? (
            <div>
              <input value={editTexto} onChange={(e) => setEditTexto(e.target.value)} placeholder="A anotação" style={{ ...inputStyle, fontSize: 14, fontWeight: 700, padding: '9px 11px', marginBottom: 8 }} />
              <textarea value={editNota} onChange={(e) => setEditNota(e.target.value)} rows={5} placeholder="O texto de dentro… (fica escondido até você tocar na linha)" style={{ ...inputStyle, fontSize: 13.5, padding: '9px 11px', marginBottom: 8, resize: 'vertical', lineHeight: 1.5 }} />
              <div style={{ display: 'flex', gap: 6 }}>
                <Btn small onClick={salvarEdit}>Salvar</Btn>
                <Btn kind="ghost" small onClick={() => setEditId(null)}>Cancelar</Btn>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button onClick={() => avancar(i)} title={`${rot} — toque pra mudar`} style={etiqueta(cor)}>{feita ? `✓ ${rot}` : rot}</button>
                {i.fixada && <span data-fixada title="Fixada" style={{ color: C.muted, display: 'inline-flex' }}><Icone nome="pino" tam={14} /></span>}
                <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 11, fontWeight: 700, color: C.faint }}>{quandoFoi(i.criadoEm)}</span>
              </div>
              <button onClick={() => setNotaAberta((m) => ({ ...m, [i.id]: !m[i.id] }))} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', marginTop: 7 }}>
                <div style={{ fontSize: 15, color: feita ? C.faint : C.text, lineHeight: 1.35, fontWeight: 800, letterSpacing: '-.01em', overflowWrap: 'anywhere', textDecoration: feita ? 'line-through' : 'none' }}>{i.texto}</div>
                {i.nota && !aberta && <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 700, marginTop: 4 }}>tem recado escondido — toca pra ver</div>}
              </button>
              {aberta && (
                <div style={{ marginTop: 9 }}>
                  {i.nota
                    ? <div style={{ fontSize: 13.5, color: C.muted, lineHeight: 1.55, whiteSpace: 'pre-wrap', borderLeft: `2px solid ${C.line}`, paddingLeft: 10, overflowWrap: 'anywhere' }}>{i.nota}</div>
                    : <div style={{ fontSize: 12.5, color: C.faint }}>Sem texto por dentro. Toque em “escrever”.</div>}
                  {/* O estado, escolhido direto — sem precisar dar a volta. */}
                  <div role="group" aria-label="Estado" style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
                    {COLS_CADERNO.filter(([s]) => s !== 'delegado' || i.status === 'delegado').map(([s, r, c]) => (
                      <button key={s} data-estado={s} aria-pressed={i.status === s} onClick={() => mudar(i.id, { status: s })}
                        style={{ border: `1px solid ${i.status === s ? c : C.line}`, background: i.status === s ? `color-mix(in srgb, ${c} 16%, transparent)` : 'transparent', color: i.status === s ? c : C.muted, borderRadius: 999, padding: '4px 10px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}>{r}</button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 9, flexWrap: 'wrap' }}>
                    <button onClick={() => abrirEdit(i)} style={acaoBtn}>{i.nota ? 'editar' : 'escrever'}</button>
                    <button data-fixar onClick={() => mudar(i.id, { fixada: !i.fixada })} style={acaoBtn}>{i.fixada ? 'desafixar' : 'fixar no topo'}</button>
                    {onAgendar && <button data-agendar onClick={() => abrirAgendar(i, 'cartao')} style={acaoBtn}>pôr na agenda</button>}
                    <button onClick={() => excluir(i)} style={{ ...acaoBtn, marginLeft: 'auto', color: C.red }}>apagar</button>
                  </div>
                  {ag && formAgendar(i, ag)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const grade = (lista) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 8, alignItems: 'start' }}>{lista.map(cartao)}</div>
  );

  return (
    <>
    {esquecidas.length > 0 && !q && (
      <Card data-esquecidas style={{ padding: '12px 14px', marginBottom: 12, borderColor: C.amber }}>
        <button data-esquecidas-abrir aria-expanded={verEsquecidas} onClick={() => setVerEsquecidas((v) => !v)}
          style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text, textAlign: 'left' }}>
          <span style={{ flexShrink: 0, color: C.amber, display: 'inline-flex' }}><Icone nome="relogio" tam={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 900, lineHeight: 1.3 }}>{esquecidas.length} {esquecidas.length === 1 ? 'ideia parada' : 'ideias paradas'} há mais de um mês</span>
            <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.faint, marginTop: 2, lineHeight: 1.4 }}>Decide uma por uma: pôr na agenda, já fiz, ainda quero ou apagar.</span>
          </span>
          <span style={{ flexShrink: 0, fontSize: 12.5, fontWeight: 800, color: C.accent }}>{verEsquecidas ? 'fechar' : 'decidir'}</span>
        </button>
        {verEsquecidas && esquecidas.map((i) => {
          const ag = agendando && agendando.id === i.id && agendando.onde === 'esq' ? agendando : null;
          return (
            <div key={i.id} data-esquecida={i.id} style={{ borderTop: `1px solid ${C.hair}`, padding: '10px 0 6px', marginTop: 10 }}>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: C.text, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{i.texto}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.faint, marginTop: 2 }}>{infoCol(i.status)[1]} · parada há {tempoParada(i)}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {onAgendar && <button data-esq-agendar onClick={() => abrirAgendar(i, 'esq')} style={{ ...acaoBtn, color: C.accent, borderColor: C.accent }}>pôr na agenda</button>}
                <button data-esq-feito onClick={() => mudar(i.id, { status: 'feito' })} style={acaoBtn}>já fiz</button>
                <button data-esq-quero onClick={() => mudar(i.id, {})} style={acaoBtn}>ainda quero</button>
                <button data-esq-apagar onClick={() => excluir(i)} style={{ ...acaoBtn, color: C.red }}>apagar</button>
              </div>
              {ag && formAgendar(i, ag)}
            </div>
          );
        })}
      </Card>
    )}
    <Card data-caderno style={{ padding: 14 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <label style={{ flex: '1 1 100%', minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 11, padding: '0 12px', color: C.faint }}>
          <Icone nome="busca" tam={16} />
          <input data-busca-caderno value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar no caderno…" aria-label="Procurar no caderno"
            style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', color: C.text, padding: '11px 0', fontSize: 14.5, outline: 'none' }} />
          {busca && <button onClick={() => setBusca('')} aria-label="Limpar busca" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 17, padding: 0 }}>×</button>}
        </label>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
        <button onClick={() => setFiltro('todos')} style={chip(filtro === 'todos', C.text)}>Tudo <span style={{ opacity: 0.6 }}>{ideias.length}</span></button>
        {peneiras.map(([status, rot, cor]) => (
          <button key={status} onClick={() => setFiltro(filtro === status ? 'todos' : status)} style={chip(filtro === status, cor)}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: cor, display: 'inline-block' }} />
            {rot} <span style={{ opacity: 0.6 }}>{contaDe(status)}</span>
          </button>
        ))}
        {contaDe('feito') > 0 && (
          <button onClick={limparFeitos} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 11.5, fontWeight: 700 }}>limpar feitas</button>
        )}
      </div>

      {visiveis.length === 0 ? (
        <div style={{ textAlign: 'center', color: C.faint, fontSize: 13, lineHeight: 1.6, padding: '26px 10px 18px' }}>
          {ideias.length === 0
            ? <>O caderno está em branco.<br /><span style={{ fontSize: 12 }}>Escreve o que veio na cabeça — nem que seja meia frase.</span></>
            : q ? `Nada com “${busca.trim()}”.` : 'Nada nesse estado.'}
        </div>
      ) : (
        <>
          {fixadas.length > 0 && (
            <div data-fixadas style={{ marginBottom: 12 }}>
              <div style={secao}><Icone nome="pino" tam={12} /> Fixadas</div>
              {grade(fixadas)}
            </div>
          )}
          {outras.length > 0 && (
            <div>
              {fixadas.length > 0 && <div style={secao}>Outras</div>}
              {grade(outras)}
            </div>
          )}
        </>
      )}
    </Card>
    </>
  );
}

const secao = { display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 800, color: C.faint, textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 7 };
const chip = (ativo, cor) => ({
  border: `1px solid ${ativo ? cor : C.line}`, cursor: 'pointer', borderRadius: 999,
  background: ativo ? `color-mix(in srgb, ${cor} 16%, transparent)` : 'transparent',
  color: ativo ? cor : C.muted, padding: '5px 11px', fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap',
  display: 'inline-flex', alignItems: 'center', gap: 5,
});
const acaoBtn = {
  background: 'none', border: `1px solid ${C.line}`, color: C.muted, cursor: 'pointer',
  fontSize: 11.5, fontWeight: 700, padding: '5px 11px', borderRadius: 8,
};
const etiqueta = (cor) => ({
  flexShrink: 0, border: 'none', cursor: 'pointer', borderRadius: 7,
  background: `color-mix(in srgb, ${cor} 18%, transparent)`, color: cor,
  padding: '4px 9px', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap',
});
// "há 4 min", "ontem", "12/10" — tempo de gente, não data de computador.
const quandoFoi = (ms) => {
  if (!ms) return '';
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return 'agora';
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ontem';
  if (d < 7) return `há ${d} dias`;
  try { return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); } catch { return ''; }
};
