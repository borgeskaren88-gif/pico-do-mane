'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { C, Card, Icone } from './ui';
import { entender, textoRepete, nomeDoDia } from '../lib/entendeData';
import MicBtn from './MicBtn';

// A LINHA DE ANOTAR, NO TOPO DO BRAIN.
//
// Antes eram quatro caixas pra escrever — "+ Novo compromisso" (com data e
// hora em campos separados, lá embaixo), "Tarefa pra hoje…" da gerente, o
// Checklist (que ficava fechado) e o "Escreve aqui…" do caderno. Ela tinha que
// decidir ONDE antes de escrever, e o Checklist morreu escondido.
//
// Agora é uma linha só, como o "Quick Add" do Todoist: ela escreve do jeito
// que fala, e embaixo aparece o que o app entendeu — o dia, a hora, se
// repete — e pra onde vai. Se entendeu errado, ela troca com um toque antes
// de salvar. Nada é gravado sem ela ver.
const DESTINOS = [
  ['agenda', 'Agenda', 'calendario'],
  ['afazer', 'A fazer', 'lista'],
  ['caderno', 'Caderno', 'nota'],
  ['gerente', 'Gerente', 'pessoa'],
];
const DEST_PADRAO = 'picoos-brain-destino';

export default function BrainCaptura({ hoje, agora, temGerente, onSalvar, abaAtual = '' }) {
  const [texto, setTexto] = useState('');
  const [escolhido, setEscolhido] = useState(''); // o que ela tocou (vale até limpar o texto)
  const [semData, setSemData] = useState('caderno'); // pra onde vai o que não tem dia
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null); // { ok, texto }
  const campo = useRef(null);
  // O MICROFONE. No meio do movimento, falar "amanhã às 10 ligar pro
  // fornecedor" é mais fácil que digitar. O ditado só ESCREVE no campo: ela vê
  // o que o app entendeu e toca em Anotar, como se tivesse digitado.
  const [temDitado, setTemDitado] = useState(null);
  const [ouvindo, setOuvindo] = useState(false);
  const [recadoMic, setRecadoMic] = useState('');

  useEffect(() => { try { const v = localStorage.getItem(DEST_PADRAO); if (v === 'afazer' || v === 'caderno') setSemData(v); } catch { /* ignora */ } }, []);
  useEffect(() => { setTemDitado(!!(window.SpeechRecognition || window.webkitSpeechRecognition)); }, []);
  useEffect(() => { if (!texto) setEscolhido(''); }, [texto]);
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(null), 5000); return () => clearTimeout(t); }, [aviso]);

  const lido = useMemo(() => entender(texto, { hoje, agora }), [texto, hoje, agora]);
  const temQuando = !!(lido.data || lido.hora || lido.repete);
  // Sem dia: na aba do Caderno vai pro caderno; nas outras, pro último lugar
  // que ela escolheu pra coisa sem dia.
  const auto = lido.destino || (temQuando ? 'agenda' : (abaAtual === 'caderno' ? 'caderno' : semData));
  const destinos = DESTINOS.filter(([v]) => v !== 'gerente' || temGerente);
  const destino = destinos.some(([v]) => v === (escolhido || auto)) ? (escolhido || auto) : 'caderno';
  // No caderno a frase vai inteira (só sem o "ideia:"): "samba na quinta" é a
  // ideia, não um compromisso na quinta.
  const tituloFinal = destino === 'caderno' ? (lido.destino === 'caderno' ? lido.titulo : texto.trim().replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'))) : lido.titulo;
  const dataFinal = destino === 'agenda' ? (lido.data || hoje) : destino === 'gerente' ? (lido.data || hoje) : lido.data;

  const escolher = (v) => {
    setEscolhido(v);
    // Sem dia, o último lugar que ela escolheu vira o padrão deste aparelho.
    if (!temQuando && (v === 'afazer' || v === 'caderno')) { setSemData(v); try { localStorage.setItem(DEST_PADRAO, v); } catch { /* ignora */ } }
    if (campo.current) campo.current.focus();
  };

  const salvar = async () => {
    if (!texto.trim() || salvando || !tituloFinal) return;
    setSalvando(true);
    const r = await onSalvar({ destino, titulo: tituloFinal, data: dataFinal || '', hora: destino === 'agenda' ? lido.hora : '', repete: destino === 'agenda' ? lido.repete : null });
    setSalvando(false);
    if (r && r.ok) { setTexto(''); setAviso({ ok: true, texto: r.texto }); } else setAviso({ ok: false, texto: (r && r.erro) || 'Não consegui anotar. Tenta de novo.' });
    if (campo.current) campo.current.focus();
  };

  const quando = [];
  if (destino === 'agenda' || destino === 'gerente' || (destino === 'afazer' && lido.data)) {
    if (dataFinal) quando.push(['calendario', `${nomeDoDia(dataFinal, hoje)}${destino === 'agenda' && !lido.hora ? ' · dia todo' : ''}`]);
    if (destino === 'agenda' && lido.hora) quando.push(['relogio', lido.hora]);
    if (destino === 'agenda' && lido.repete) quando.push(['repetir', textoRepete(lido.repete)]);
  }

  return (
    <Card data-captura style={{ padding: 12, marginBottom: 14 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input ref={campo} data-captura-texto value={texto} onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') salvar(); }}
          placeholder="Anota aqui…" aria-label="Anotar no Brain"
          style={{ flex: 1, minWidth: 0, background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 11, padding: '12px 13px', fontSize: 15.5, outline: 'none' }} />
        {temDitado && (
          <span data-captura-mic style={{ flexShrink: 0, display: 'inline-flex' }}>
            <MicBtn value={texto} onChange={setTexto} onRecado={setRecadoMic} onOuvindo={setOuvindo} />
          </span>
        )}
        <button data-captura-salvar onClick={salvar} disabled={!texto.trim() || salvando}
          style={{ flexShrink: 0, background: C.accent, color: C.onAccent, border: 'none', borderRadius: 11, padding: '12px 16px', fontSize: 14.5, fontWeight: 800, cursor: texto.trim() ? 'pointer' : 'default', opacity: texto.trim() ? 1 : 0.55 }}>
          {salvando ? '…' : 'Anotar'}
        </button>
      </div>

      {(ouvindo || recadoMic) && (
        <div data-captura-ouvindo role="status" style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: ouvindo ? C.red : C.amber, lineHeight: 1.45 }}>
          {ouvindo ? 'Ouvindo… fala e toca no microfone de novo pra parar.' : recadoMic}
        </div>
      )}

      {texto.trim() ? (
        <div data-captura-previa style={{ marginTop: 10 }}>
          <div role="group" aria-label="Pra onde vai" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {destinos.map(([v, rot, ic]) => {
              const on = v === destino;
              return (
                <button key={v} data-destino={v} aria-pressed={on} onClick={() => escolher(v)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, borderRadius: 999, padding: '5px 11px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', border: `1px solid ${on ? C.accent : C.line}`, background: on ? `color-mix(in srgb, ${C.accent} 14%, transparent)` : 'transparent', color: on ? C.accent : C.muted }}>
                  <Icone nome={ic} tam={13} />{rot}
                </button>
              );
            })}
          </div>
          <div data-captura-entendi style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', marginTop: 8, fontSize: 13, color: C.muted }}>
            <span style={{ fontWeight: 800, color: C.text, minWidth: 0, overflowWrap: 'anywhere' }}>{tituloFinal || '…'}</span>
            {quando.map(([ic, t]) => (
              <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: C.accent, fontWeight: 800 }}><Icone nome={ic} tam={13} />{t}</span>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 8, fontSize: 12, color: C.faint, lineHeight: 1.5 }}>
          {temDitado ? 'Escreve ou fala no microfone' : 'Escreve do jeito que fala'}: <b style={{ color: C.muted }}>reunião sexta 15h</b> · <b style={{ color: C.muted }}>pagar aluguel todo dia 10</b> · <b style={{ color: C.muted }}>ideia: noite de samba</b>
          {temDitado === false && <span data-captura-sem-ditado> · Pra falar em vez de digitar, toca no microfone do teclado.</span>}
        </div>
      )}

      {aviso && (
        <div data-captura-aviso role="status" style={{ marginTop: 9, fontSize: 13, fontWeight: 700, color: aviso.ok ? C.green : C.red, display: 'flex', alignItems: 'center', gap: 6 }}>
          {aviso.ok && <Icone nome="check" tam={14} />}{aviso.texto}
        </div>
      )}
    </Card>
  );
}
