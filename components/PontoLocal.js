'use client';
import React, { useState, useMemo } from 'react';
import { C, Card, Btn } from './ui';
import { fmtDate } from '../lib/util';
import { RAIOS, TOLERANCIA_MIN, batidasPraOlhar, textoDoLocal, horarioTxt, distTxt, lerLocalDoCelular } from '../lib/localBar';

const horaBR = (iso) => { try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); } catch { return ''; } };
const corDoLocal = (st) => (st === 'fora' ? C.red : st === 'sem' ? C.amber : st === 'bar' ? C.green : C.faint);

// ONDE E QUANDO BATERAM — o cartão da dona no Ponto.
//
// Sem o local do bar marcado, é um convite: "estando no bar, toca aqui". Com
// ele marcado, é o resumo da folha: quantas batidas foram no bar, e a lista do
// que pede um olhar (fora do bar, sem localização, muito fora da escala).
// O horário funciona mesmo sem o local: depende só da jornada configurada.
export default function PontoLocal({ registros, jornadas, localBar, onLocalBar, folha }) {
  const [aberto, setAberto] = useState(false);   // opções do local (remarcar, raio, desligar)
  const [marcando, setMarcando] = useState(false);
  const [desligando, setDesligando] = useState(false);
  const [msg, setMsg] = useState('');
  const [todas, setTodas] = useState(false);

  const r = useMemo(() => batidasPraOlhar(registros, jornadas), [registros, jornadas]);
  const temEscala = Object.values(jornadas || {}).some((j) => j && Array.isArray(j.dias) && j.dias.length);

  const enviar = async (corpo) => {
    const res = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'local', ...corpo }) });
    return res.json();
  };

  const marcar = async () => {
    setMarcando(true); setMsg('');
    try {
      // Aqui vale esperar mais e pedir uma leitura nova: é o ponto de
      // referência de todas as batidas daqui pra frente.
      const l = await lerLocalDoCelular({ timeout: 15000, maximumAge: 0 });
      if (l.erro) {
        setMsg(l.erro === 'negado'
          ? 'O celular não deixou ler a localização. Libera a localização pro PicoOS no navegador (no cadeado ao lado do endereço) e tenta de novo.'
          : 'O celular não achou a localização agora. Chega perto da porta ou de uma janela e tenta de novo.');
        return;
      }
      const j = await enviar({ lat: l.lat, lng: l.lng, precisao: l.precisao, raio: localBar ? localBar.raio : undefined });
      if (!j.ok) { setMsg(j.erro || 'Não consegui marcar.'); return; }
      onLocalBar(j.localBar);
      setAberto(false);
      setMsg(l.precisao > 100
        ? `Marcado! Mas o sinal estava fraco (uns ${distTxt(l.precisao)} de folga). Se puder, marca de novo perto da porta pra ficar mais certinho.`
        : 'Marcado! Daqui pra frente, cada batida mostra se foi no bar.');
    } catch { setMsg('Sem conexão.'); }
    finally { setMarcando(false); }
  };

  const mudarRaio = async (raio) => {
    setMsg('');
    try {
      const j = await enviar({ raio });
      if (j.ok) onLocalBar(j.localBar); else setMsg(j.erro || 'Não consegui mudar.');
    } catch { setMsg('Sem conexão.'); }
  };

  const desligar = async () => {
    setMsg('');
    try {
      const j = await enviar({ desligar: true });
      if (j.ok) { onLocalBar(null); setDesligando(false); setAberto(false); setMsg('Desligado. O celular da equipe não pede mais a localização.'); }
      else setMsg(j.erro || 'Não consegui desligar.');
    } catch { setMsg('Sem conexão.'); }
  };

  const lista = todas ? r.itens : r.itens.slice(0, 6);
  const partes = [
    r.contagem.bar ? `${r.contagem.bar} no bar` : '',
    r.contagem.fora ? `${r.contagem.fora} fora do bar` : '',
    r.contagem.sem ? `${r.contagem.sem} sem localização` : '',
    r.contagem.incerto ? `${r.contagem.incerto} com sinal fraco` : '',
  ].filter(Boolean);

  return (
    <Card data-onde-bateram style={{ margin: '14px 0', borderColor: localBar ? (r.itens.length ? C.amber : C.cardBorder) : C.accent }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>📍 Onde e quando bateram{localBar && folha ? <span style={{ color: C.faint, fontWeight: 600, fontSize: 12 }}> · folha de {folha}</span> : null}</div>

      {!localBar ? (
        <div data-local-convite>
          <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginBottom: 10 }}>
            Pra saber se a equipe bate o ponto <b style={{ color: C.text }}>no bar</b>, marca uma vez onde ele fica — <b style={{ color: C.text }}>estando lá</b>, com este celular.
            Depois, cada batida mostra “no bar” ou “fora do bar (a 3,2 km)”. Fica guardada só a distância, nunca onde a pessoa estava, e ninguém é impedido de bater.
          </div>
          <Btn onClick={marcar} disabled={marcando}>{marcando ? 'Vendo a localização…' : 'Estou no bar — marcar este lugar'}</Btn>
        </div>
      ) : (
        <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginBottom: 6 }}>
          {r.comLocal ? <>Batidas com localização: <b data-local-contagem style={{ color: C.text }}>{partes.join(' · ')}</b>.</> : 'Ainda nenhuma batida com localização nesta folha.'}
        </div>
      )}

      {r.itens.length > 0 ? (
        <div style={{ marginTop: localBar ? 4 : 12 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: C.amber, marginBottom: 4 }}>Pra dar uma olhada ({r.itens.length})</div>
          {lista.map((it) => (
            <div key={it.id} data-batida-olhar={it.tipo} style={{ fontSize: 12.5, padding: '5px 0', borderTop: `1px solid ${C.line}`, lineHeight: 1.45 }}>
              <b>{it.nome}</b> <span style={{ color: C.faint }}>· {fmtDate(it.data).slice(0, 5)} · {it.tipo === 'folga' ? `entrou às ${horaBR(it.iso)}` : `${it.tipo === 'entrada' ? 'entrada' : 'saída'} às ${horaBR(it.iso)}`}</span>
              <span style={{ display: 'block' }}>
                {it.tipo === 'folga' && <span style={{ color: C.accent, fontWeight: 700 }}>dia de folga na escala</span>}
                {it.local && <span style={{ color: corDoLocal(it.local.status), fontWeight: 700 }}>{textoDoLocal(it.local)}</span>}
                {it.local && it.minutos ? <span style={{ color: C.faint }}> · </span> : null}
                {it.minutos ? <span style={{ color: C.amber, fontWeight: 700 }}>{horarioTxt(it.tipo, it.minutos, it.escalaEntrada, it.escalaSaida)}</span> : null}
              </span>
            </div>
          ))}
          {r.itens.length > 6 && (
            <button onClick={() => setTodas(!todas)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: '6px 0 0' }}>{todas ? 'Mostrar menos' : `Ver todas (${r.itens.length})`}</button>
          )}
        </div>
      ) : localBar && r.comLocal ? (
        <div data-tudo-certo style={{ fontSize: 12.5, color: C.green, fontWeight: 700 }}>Tudo certo nesta folha: as batidas foram no bar{temEscala ? ' e dentro do horário' : ''}.</div>
      ) : null}

      {!temEscala && localBar && (
        <div style={{ fontSize: 11.5, color: C.faint, marginTop: 6, lineHeight: 1.45 }}>Pra saber quem bate fora do horário, configura a jornada (os dias e o horário de cada setor).</div>
      )}
      {r.itens.length > 0 && (
        <div style={{ fontSize: 11, color: C.faint, marginTop: 6, lineHeight: 1.45 }}>
          “Sem localização” pode ser só o celular negando ou sem sinal — vale perguntar antes de concluir. O horário conta {TOLERANCIA_MIN} min de folga pra mais ou pra menos.
        </div>
      )}

      {localBar && (
        <div style={{ marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 8 }}>
          <button data-local-opcoes onClick={() => { setAberto(!aberto); setDesligando(false); }} style={{ background: 'none', border: 'none', color: C.muted, fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0, textAlign: 'left' }}>
            {aberto ? '▾' : '▸'} Local do bar marcado{localBar.em ? ` em ${fmtDate(String(localBar.em).slice(0, 10))}` : ''} · conta como “no bar” até {localBar.raio} m
          </button>
          {aberto && (
            <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 6 }}>Até quantos metros do bar conta como “no bar”</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {RAIOS.map((m) => {
                    const sel = Number(localBar.raio) === m;
                    return <button key={m} data-raio={m} onClick={() => mudarRaio(m)} style={{ border: `1px solid ${sel ? C.accent : C.line}`, background: sel ? C.accent : 'transparent', color: sel ? C.onAccent : C.muted, borderRadius: 999, padding: '6px 12px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer' }}>{m} m</button>;
                  })}
                </div>
                <div style={{ fontSize: 11, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>150 m cobre a calçada e o estacionamento. Aumenta se a equipe costuma aparecer como “fora” estando aí.</div>
              </div>
              <div>
                <Btn kind="ghost" onClick={marcar} disabled={marcando}>{marcando ? 'Vendo a localização…' : 'Estou no bar agora — marcar de novo'}</Btn>
                <div style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>Só marca de novo estando no bar: é a partir daqui que o app mede a distância.</div>
              </div>
              {!desligando ? (
                <button data-local-desligar onClick={() => setDesligando(true)} style={{ background: 'none', border: 'none', color: C.red, fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0, textAlign: 'left' }}>Desligar a localização no ponto</button>
              ) : (
                <div style={{ fontSize: 12.5, color: C.text }}>
                  O celular da equipe para de pedir a localização. As batidas antigas continuam mostrando onde foram.
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <Btn kind="danger" onClick={desligar}>Sim, desligar</Btn>
                    <Btn kind="ghost" onClick={() => setDesligando(false)}>Cancelar</Btn>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {msg && <div data-msg-local style={{ fontSize: 12.5, color: msg.startsWith('Marcado') || msg.startsWith('Desligado') ? C.green : C.red, marginTop: 8, lineHeight: 1.45 }}>{msg}</div>}
    </Card>
  );
}
