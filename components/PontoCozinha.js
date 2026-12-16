'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { C, Card, Btn, Field, TextInput, Empty, SecTitle, KPI } from './ui';
import { mesLabel, fmtDate } from '../lib/util';
import { lerLocalDoCelular } from '../lib/localBar';
import { saldoDaPessoa, recadoDoSaldo, horasDoTurno, fmtHoras, periodoDaData, rotuloDoPeriodo, fechamentoValido, turnoEsquecido } from '../lib/ponto';

const norm = (s) => (s || '').trim().toLowerCase();
const horaBR = (iso) => { try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); } catch { return ''; } };
const hojeBR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// Ponto da cozinha (por pessoa): escreve o nome, bate Entrada ao chegar e Saída
// ao sair. A dona vê as horas no painel dela.
export default function PontoCozinha() {
  const [registros, setRegistros] = useState([]);
  const [jornadas, setJornadas] = useState({});
  const [fech, setFech] = useState(1); // dia em que a folha fecha (1 = mês do calendário)
  const [papel, setPapel] = useState('');
  const [nome, setNome] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [carregado, setCarregado] = useState(false);
  const [verTurnos, setVerTurnos] = useState({});
  const [localLigado, setLocalLigado] = useState(false);
  const [lendoLocal, setLendoLocal] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/ponto', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok) { setRegistros(Array.isArray(j.registros) ? j.registros : []); setJornadas(j.jornadas && typeof j.jornadas === 'object' ? j.jornadas : {}); setPapel(j.papel || ''); setFech(fechamentoValido(j.config && j.config.fechamentoDia)); setLocalLigado(!!(j.config && j.config.localLigado)); }
    } catch { /* offline */ }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  // Se o setor já tem UM nome conhecido, preenche sozinho (uma vez) — a pessoa
  // só toca em Entrada/Saída, sem redigitar e sem risco de escrever diferente.
  const preencheu = useRef(false);
  useEffect(() => {
    if (preencheu.current || !carregado) return;
    const nomes = [...new Set(registros.map((r) => r.nome).filter(Boolean))];
    if (nomes.length === 1) { setNome(nomes[0]); preencheu.current = true; }
  }, [carregado, registros]);

  const hoje = hojeBR();
  const doDia = registros.filter((r) => r.data === hoje);
  // Nome fixo do setor (a dona cadastra) — quando existe, a pessoa não digita nada.
  const nomeFixo = (jornadas[papel] && jornadas[papel].nome) ? jornadas[papel].nome : '';
  const nomeAtivo = nomeFixo || nome.trim();
  // Só vale como "em trabalho" um turno de HOJE. O que ficou aberto de outro dia
  // é esquecimento: a tela pede a ENTRADA de hoje em vez de oferecer uma saída
  // que fecharia o turno velho (foi o que virou um turno de três dias).
  const abertoDoNome = nomeAtivo ? registros.find((r) => !r.saida && !turnoEsquecido(r) && norm(r.nome) === norm(nomeAtivo)) : null;
  const esquecidoDoNome = nomeAtivo && !abertoDoNome ? registros.find((r) => turnoEsquecido(r) && norm(r.nome) === norm(nomeAtivo)) : null;
  const trabalhandoAgora = registros.filter((r) => !r.saida && !turnoEsquecido(r));
  // Junta grafias diferentes do mesmo nome (FRANCINE/Francine) num botão só.
  const nomesRecentes = useMemo(() => {
    const vis = new Map();
    for (const r of registros) {
      const n = (r.nome || '').trim(); if (!n) continue;
      const k = norm(n);
      if (!vis.has(k)) vis.set(k, n.replace(/\s+/g, ' ').replace(/(^|\s)([\p{L}])/gu, (m, sp, c) => sp + c.toUpperCase()));
    }
    return [...vis.values()].slice(0, 6);
  }, [registros]);

  // Folha do mês: horas por pessoa neste mês + saldo contra a jornada do setor.
  // A API já manda só o ponto deste setor.
  //
  // O saldo sai da MESMA função da tela da dona (saldoDaPessoa), turno a
  // turno. Aqui era outra conta: somava as horas do mês inteiro e comparava
  // com o total de dias de escala. Com isso, quem sai cedo todo dia e trabalha
  // um dia a mais aparecia POSITIVO — foi o caso da Taiane. Pior: a pessoa via
  // um número na tela dela e a dona via outro pro mesmo mês, o que vira
  // discussão no fim do mês em vez de conversa.
  //
  // Dinheiro NÃO entra aqui de propósito: quanto cada um ganha é assunto da
  // dona, e a lib só devolve reais quando alguém pede (emReais), que esta tela
  // nunca chama.
  const ym = periodoDaData(hoje, fech);
  const jornada = jornadas[papel] || null;
  const pessoasMes = useMemo(() => {
    const map = new Map();
    for (const r of registros.filter((r) => periodoDaData(r.data, fech) === ym)) {
      const k = norm(r.nome);
      if (!map.has(k)) map.set(k, { nome: r.nome, turnos: [] });
      map.get(k).turnos.push(r);
    }
    const saida = [];
    for (const g of map.values()) {
      g.turnos.sort((a, b) => (b.entrada || '').localeCompare(a.entrada || ''));
      const s = saldoDaPessoa(g.turnos, jornada, ym, hoje, fech);
      saida.push({ ...g, horas: s.trabalhado, s });
    }
    return saida.sort((a, b) => b.horas - a.horas);
  }, [registros, ym, jornada, hoje, fech]);
  const totalMes = pessoasMes.reduce((s, p) => s + p.horas, 0);
  const temEscala = pessoasMes.some((p) => p.s.temEscala);

  const Saldo = ({ s }) => {
    if (!s || !s.temEscala) return null;
    const emDia = Math.abs(s.saldo) < 0.05;
    const cor = emDia ? C.muted : s.saldo > 0 ? C.green : C.red;
    const rot = emDia ? 'em dia' : s.saldo > 0 ? `+${fmtHoras(s.saldo)} em haver` : `−${fmtHoras(s.saldo)} devendo`;
    const recado = recadoDoSaldo(s);
    return (
      <>
        <div style={{ fontSize: 12, fontWeight: 800, color: cor, marginTop: 2 }}>
          {rot} <span style={{ color: C.faint, fontWeight: 500 }}>· esperado {fmtHoras(s.esperado)}</span>
        </div>
        {/* O saldo sozinho esconde o porquê: 8h em dois turnos de 4 não é a
            mesma coisa que 8h num turno só. */}
        {recado && <div style={{ fontSize: 11, color: C.faint, marginTop: 3, lineHeight: 1.4, whiteSpace: 'normal' }}>{recado}</div>}
      </>
    );
  };

  const bater = async (acao) => {
    const n = nomeFixo || nome.trim();
    if (!n) { setErro('Escreva seu nome primeiro.'); return; }
    setBusy(true); setErro(''); setMsg('');
    try {
      let local;
      // Nunca segura a batida: se a pessoa nega, o celular demora ou não tem
      // GPS, o ponto vai assim mesmo, marcado "sem localização" pra dona.
      if (localLigado) { setLendoLocal(true); local = await lerLocalDoCelular(); setLendoLocal(false); }
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(local ? { acao, nome: n, local } : { acao, nome: n }) });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || 'Não consegui registrar.'); }
      else {
        const dd = (j.esqueceuAntes && j.esqueceuAntes[0] && j.esqueceuAntes[0].data) ? `${j.esqueceuAntes[0].data.slice(8, 10)}/${j.esqueceuAntes[0].data.slice(5, 7)}` : '';
        // A pessoa vê o mesmo que a dona vai ver — sem surpresa depois.
        const st = j.local && j.local.status;
        const onde = st === 'bar' ? ' 📍 No bar.' : st === 'fora' ? ' 📍 Pela localização, você não estava no bar — a dona vai ver assim.' : st === 'incerto' ? ' 📍 O sinal do celular estava fraco; a localização ficou incerta.' : st === 'sem' ? ' 📍 Foi sem localização — a dona vai ver assim. Se puder, deixa o celular mostrar a localização na próxima.' : '';
        setMsg((acao === 'entrada' ? `Entrada registrada — bom trabalho, ${n}! 👋${dd ? ` O turno de ${dd} ficou sem saída: avisa a dona pra corrigir.` : ''}` : `Saída registrada. Até logo, ${n}! 👋`) + onde);
        setNome(''); await carregar();
      }
    } catch { setErro('Sem conexão.'); }
    finally { setBusy(false); setLendoLocal(false); }
  };

  return (
    <div>
      <Card style={{ marginBottom: 14, background: C.panel2 }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Ponto</div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>Ao chegar, escreva seu nome e toque em <b style={{ color: C.text }}>Entrada</b>. Ao ir embora, toque em <b style={{ color: C.text }}>Saída</b>.</div>
        {/* Transparência: quem bate precisa saber que a localização é lida, quando
            e o que fica guardado. */}
        {localLigado && (
          <div data-aviso-local style={{ fontSize: 12, color: C.faint, lineHeight: 1.5, marginTop: 8 }}>
            📍 Na hora de bater, o celular mostra a localização <b>uma vez</b>, só pra saber se você está no bar. Fica guardado só “no bar” ou a distância até o bar — nunca o lugar onde você estava. Se não quiser mostrar, o ponto vale do mesmo jeito.
          </div>
        )}
      </Card>

      {msg && <Card style={{ marginBottom: 12, borderColor: C.green }}><div style={{ color: C.green, fontSize: 14, fontWeight: 700 }}>{msg}</div></Card>}
      {erro && <div style={{ color: C.red, fontSize: 13, marginBottom: 12 }}>{erro}</div>}

      <Card style={{ marginBottom: 14 }}>
        {nomeFixo ? (
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 12 }}>Olá, {nomeFixo} 👋</div>
        ) : (
        <><Field label="Seu nome"><TextInput value={nome} onChange={setNome} placeholder="Ex.: Maria" /></Field>
        {nomesRecentes.length > 0 && (
          <>
            <div style={{ fontSize: 12, color: C.faint, marginBottom: 6 }}>Toque no seu nome (evita escrever diferente):</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {nomesRecentes.map((n) => {
                const sel = norm(n) === norm(nome);
                return (
                  <button key={n} onClick={() => { setNome(n); setErro(''); }} style={{ border: `1px solid ${sel ? C.accent : C.line}`, background: sel ? C.accent : 'transparent', color: sel ? C.onAccent : C.muted, borderRadius: 999, padding: '7px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{n}</button>
                );
              })}
            </div>
          </>
        )}
        </>
        )}
        {esquecidoDoNome && (
          <div data-turno-esquecido style={{ fontSize: 12.5, color: C.amber, fontWeight: 700, marginBottom: 8, lineHeight: 1.45 }}>
            O turno de {fmtDate(esquecidoDoNome.data)} ficou sem saída. Registra a ENTRADA de hoje — a dona corrige a saída daquele dia.
          </div>
        )}
        {abertoDoNome ? (
          <>
            <div style={{ fontSize: 13, color: C.amber, fontWeight: 700, marginBottom: 8 }}>Entrada às {horaBR(abertoDoNome.entrada)} — em trabalho.</div>
            <Btn kind="danger" onClick={() => bater('saida')} disabled={busy}>{busy ? (lendoLocal ? 'Vendo a localização…' : '…') : 'Registrar Saída'}</Btn>
          </>
        ) : (
          <Btn kind="ok" onClick={() => bater('entrada')} disabled={busy}>{busy ? (lendoLocal ? 'Vendo a localização…' : '…') : 'Registrar Entrada'}</Btn>
        )}
      </Card>

      {trabalhandoAgora.length > 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.green }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>Trabalhando agora ({trabalhandoAgora.length})</div>
          {trabalhandoAgora.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, padding: '4px 0' }}>
              <span style={{ fontWeight: 700 }}>{r.nome}</span>
              <span style={{ color: C.muted }}>desde {horaBR(r.entrada)}</span>
            </div>
          ))}
        </Card>
      )}

      {/* Minha folha do mês: cada setor vê só a sua (a API já filtra). */}
      {carregado && pessoasMes.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <SecTitle>Minha folha · {mesLabel(ym)}{rotuloDoPeriodo(ym, fech) ? ` (${rotuloDoPeriodo(ym, fech)})` : ''}</SecTitle>
          <div style={{ marginBottom: 10 }}>
            <KPI titulo="Horas no mês" valor={fmtHoras(totalMes)} sub={`${pessoasMes.reduce((s, p) => s + p.turnos.length, 0)} turno(s)`} />
          </div>
          {pessoasMes.map((p) => {
            const ab = !!verTurnos[norm(p.nome)];
            return (
              <div key={p.nome} style={{ marginBottom: 8 }}>
                <button onClick={() => setVerTurnos((m) => ({ ...m, [norm(p.nome)]: !m[norm(p.nome)] }))} style={{ width: '100%', textAlign: 'left', background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '12px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: C.accent, fontSize: 12, fontWeight: 800, width: 12, flexShrink: 0 }}>{ab ? '▾' : '▸'}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 800 }}>{p.nome}</span>
                    <span style={{ fontSize: 12, color: C.faint, display: 'block' }}>{p.turnos.length} turno(s)</span>
                    <Saldo s={p.s} />
                  </span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: C.accent, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{fmtHoras(p.horas)}</span>
                </button>
                {ab && (
                  <div style={{ marginTop: 6 }}>
                    {p.turnos.map((r) => (
                      <Card key={r.id} style={{ marginBottom: 6, padding: '9px 14px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 }}>
                          <span><b>{fmtDate(r.data)}</b> · {horaBR(r.entrada)} → {r.saida ? horaBR(r.saida) : 'em trabalho'}</span>
                          <b style={{ color: C.muted, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{r.saida ? fmtHoras(horasDoTurno(r)) : '—'}</b>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {!temEscala && <div style={{ fontSize: 12, color: C.faint }}>A saldo (em haver/devendo) aparece quando a dona configurar a jornada do setor.</div>}
        </div>
      )}

      <SecTitle>Pontos de hoje ({doDia.length})</SecTitle>
      {!carregado ? <Empty>Carregando…</Empty> : doDia.length === 0 ? <Empty>Nenhum ponto batido hoje ainda.</Empty> : doDia.map((r) => (
        <Card key={r.id} style={{ marginBottom: 8, padding: '10px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 700 }}>{r.nome}</span>
            <span style={{ fontSize: 13, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{horaBR(r.entrada)} → {r.saida ? horaBR(r.saida) : 'em trabalho'}</span>
          </div>
        </Card>
      ))}
    </div>
  );
}
