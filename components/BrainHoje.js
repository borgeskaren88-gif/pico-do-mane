'use client';
import React, { useMemo, useState } from 'react';
import { C, Card, Icone } from './ui';
import { diasDoEvento } from '../lib/agendaSemana';
import { somarDias, nomeDoDia, textoRepete } from '../lib/entendeData';
import { agruparContasAbertas, brl, daysBetween } from '../lib/util';

// A ABA "HOJE" DO BRAIN — o "Today" do Things, com a agenda do Sunsama.
//
// O que ela abre o Brain pra saber é "o que eu tenho que fazer agora". Antes
// isso estava espalhado: o compromisso de hoje na agenda, a tarefa sem dia no
// Checklist fechado, a da gerente noutro calendário. E o que não foi riscado
// ontem SUMIA — o dia passava e o compromisso ficava pra trás, sem ninguém ver.
//
// Agora, numa tela só, nesta ordem:
//   1. Ficou pra trás — o que era dos últimos 7 dias e não foi riscado, com
//      "pra hoje" e o ✓ à mão;
//   2. Hoje — compromissos, mesas reservadas e a agenda do Google, na ordem
//      da hora, com a linha do "agora";
//   3. A fazer — o que não tem dia (o antigo Checklist, agora aberto);
//   4. Contas a pagar — vencida, de hoje e da semana (as mesmas da tela de
//      Contas a Pagar; pagar continua lá, onde se lança juros);
//   5. Próximos 7 dias e o que está com a gerente.
const JANELA_ATRASO = 7;
const JANELA_CONTAS = 7;

// O PicoOS manda boleto e tarefa com dia pro Google Tarefas ("Boleto: …",
// "Tarefa: …"). Voltando de lá, apareceriam duas vezes — a conta aqui no
// quadro das contas e de novo como "Google Agenda". Vale a nossa cópia.
const ehCopiaNossa = (g) => !!(g && g.tarefa && /^(?:Boleto|Tarefa):\s/.test(String(g.titulo || '')));

const horaDe = (ev) => (ev.diaTodo || !ev.inicio || String(ev.inicio).length < 16 ? '' : String(ev.inicio).slice(11, 16));

export default function BrainHoje({
  hoje, agora, carregado, comps = [], reservas = [], google = null,
  tarefas = [], onTarefas, tarefasGerente = [], temGerente,
  onConcluir, onMover, onApagar, onIrAgenda, onTarefaPraHoje,
  compras = [], onIrContas,
}) {
  const [aberto, setAberto] = useState(''); // o item com as ações abertas
  const [verFeitas, setVerFeitas] = useState(false);

  // O que veio do PicoOS pro Google chegaria duas vezes; vale a nossa cópia.
  const idsNoGoogle = useMemo(() => new Set([...comps, ...reservas].map((x) => x && x.googleId).filter(Boolean)), [comps, reservas]);

  const doDia = (d) => {
    const lista = [];
    for (const c of comps) {
      if (!c || !diasDoEvento(c).includes(d)) continue;
      lista.push({ tipo: 'comp', id: `c-${c.id}`, comp: c, titulo: c.titulo, hora: c.data === d ? (c.hora || '') : '', feito: !!c.concluida, repete: c.repete || null });
    }
    for (const r of reservas) {
      if (!r || r.data !== d) continue;
      const q = Number(r.pessoas) || 1;
      lista.push({ tipo: 'reserva', id: `r-${r.id}`, titulo: `${r.nome} · ${q} ${q === 1 ? 'pessoa' : 'pessoas'}${r.mesa ? ` · mesa ${r.mesa}` : ''}`, hora: r.hora || '', feito: false });
    }
    for (const g of (google || [])) {
      if (!g || idsNoGoogle.has(g.id) || ehCopiaNossa(g) || String(g.inicio || '').slice(0, 10) !== d) continue;
      lista.push({ tipo: 'google', id: `g-${g.id}`, titulo: g.titulo, hora: horaDe(g), feito: !!g.concluida });
    }
    // Dia todo em cima, depois pela hora; o que já foi feito desce pro fim.
    return lista.sort((a, b) => (a.feito - b.feito) || (a.hora || '').localeCompare(b.hora || ''));
  };

  const deHoje = doDia(hoje);
  const atrasados = comps
    .filter((c) => c && !c.concluida && c.data < hoje && c.data >= somarDias(hoje, -JANELA_ATRASO) && !(c.ate && c.ate >= hoje))
    .sort((a, b) => `${a.data} ${a.hora || ''}`.localeCompare(`${b.data} ${b.hora || ''}`));
  const proximos = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i + 1)).map((d) => [d, doDia(d).filter((x) => !x.feito)]).filter(([, l]) => l.length);
  const aFazer = tarefas.filter((t) => t && !t.feito).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  const feitas = tarefas.filter((t) => t && t.feito);
  const daGerente = temGerente ? tarefasGerente.filter((t) => t && t.data && t.data <= hoje && (!t.feito || t.data === hoje)) : [];
  // As contas: um boleto por linha (a nota com vários itens é um pagamento só),
  // da mais vencida pra mais longe, até uma semana pra frente.
  const contas = useMemo(() => agruparContasAbertas((compras || []).filter((c) => c && c.pago !== 'Sim' && c.vencimento))
    .filter((g) => g.vencimento && g.vencimento <= somarDias(hoje, JANELA_CONTAS)), [compras, hoje]);
  const contasUrgentes = contas.filter((g) => g.vencimento <= hoje);
  const totalUrgente = contasUrgentes.reduce((s, g) => s + g.total, 0);
  const totalSemana = contas.reduce((s, g) => s + g.total, 0);
  // Vermelho é conta vencida; a que vence hoje é amarelo, como no resto do app.
  const corContas = contas.some((g) => g.vencimento < hoje) ? C.red : contasUrgentes.length ? C.amber : null;

  // A linha do "agora" entra antes do primeiro compromisso com hora que ainda
  // não chegou — como no Google Agenda.
  const idxAgora = deHoje.findIndex((x) => !x.feito && x.hora && x.hora > agora);
  const temHoraHoje = deHoje.some((x) => x.hora && !x.feito);

  const toggleTarefa = (id) => onTarefas(tarefas.map((t) => (t.id === id ? { ...t, feito: !t.feito, feitoEm: !t.feito ? Date.now() : null } : t)));
  const apagarTarefa = (id) => onTarefas(tarefas.filter((t) => t.id !== id));

  const circulo = (feito, cor, onClick, rotulo) => (
    <button data-feito-btn onClick={onClick} aria-label={rotulo} title={rotulo}
      style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 999, border: `2px solid ${feito ? C.green : cor}`, background: feito ? C.green : 'transparent', color: '#06101F', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {feito && <Icone nome="check" tam={15} style={{ strokeWidth: 3 }} />}
    </button>
  );

  const linhaItem = (x) => {
    const ehComp = x.tipo === 'comp';
    const cor = x.tipo === 'reserva' ? C.green : x.tipo === 'google' ? C.accent2 : C.accent;
    const abriu = aberto === x.id;
    return (
      <div key={x.id} data-item-hoje={x.tipo} data-feito={x.feito ? '1' : undefined}
        style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderTop: `1px solid ${C.hair}`, opacity: x.feito ? 0.62 : 1 }}>
        {ehComp ? circulo(x.feito, C.line, () => onConcluir(x.comp, !x.feito), x.feito ? 'Desmarcar' : 'Marcar como feito')
          : <span style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: cor, background: `color-mix(in srgb, ${cor} 14%, transparent)` }}><Icone nome={x.tipo === 'reserva' ? 'mesas' : 'calendario'} tam={14} /></span>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <button onClick={() => ehComp && setAberto(abriu ? '' : x.id)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: ehComp ? 'pointer' : 'default', color: C.text }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.35, overflowWrap: 'anywhere', textDecoration: x.feito ? 'line-through' : 'none' }}>{x.titulo}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 8px', marginTop: 2, fontSize: 12, fontWeight: 700, color: C.faint }}>
              <span style={{ color: x.hora ? cor : C.faint, fontVariantNumeric: 'tabular-nums' }}>{x.hora || 'dia todo'}</span>
              {x.tipo === 'reserva' && <span>mesa reservada</span>}
              {x.tipo === 'google' && <span>Google Agenda</span>}
              {x.repete && <span data-repete style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><Icone nome="repetir" tam={12} />{textoRepete(x.repete)}</span>}
            </div>
          </button>
          {ehComp && abriu && (
            <div data-acoes-item style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              <button onClick={() => { setAberto(''); onMover(x.comp, somarDias(hoje, 1)); }} style={acao}>Pra amanhã</button>
              <button onClick={() => onIrAgenda(x.comp.data)} style={acao}>Editar</button>
              <button onClick={() => { setAberto(''); onApagar(x.comp); }} style={{ ...acao, color: C.red }}>Apagar</button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const titulo = (t, extra, attrs = {}) => (
    <div {...attrs} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
      <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '-.01em', color: C.text }}>{t}</div>
      {extra ? <div style={{ fontSize: 12, fontWeight: 700, color: C.faint, whiteSpace: 'nowrap' }}>{extra}</div> : null}
    </div>
  );

  return (
    <div className="brain-hoje">
      <style>{`
.brain-hoje{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
@media (min-width:1000px){.brain-hoje{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}}
.brain-col{display:flex;flex-direction:column;gap:14px;min-width:0}
`}</style>
      <div className="brain-col">
        {atrasados.length > 0 && (
          <Card data-atrasados style={{ padding: '14px 14px 6px', borderColor: C.amber }}>
            {titulo(<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: C.amber }}><Icone nome="alerta" tam={16} />Ficou pra trás</span>, `${atrasados.length} sem riscar`)}
            {atrasados.map((c) => (
              <div key={c.id} data-atrasado style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '9px 0', borderTop: `1px solid ${C.hair}` }}>
                {circulo(false, C.amber, () => onConcluir(c, true), 'Marcar como feito')}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: C.text, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{c.titulo}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.amber, marginTop: 2 }}>{nomeDoDia(c.data, hoje)}{c.hora ? ` · ${c.hora}` : ''}</div>
                </div>
                <button data-pra-hoje onClick={() => onMover(c, hoje)} style={{ ...acao, flexShrink: 0, color: C.accent, borderColor: C.accent }}>Pra hoje</button>
              </div>
            ))}
          </Card>
        )}

        <Card data-hoje style={{ padding: '14px 14px 6px' }}>
          {titulo(`Hoje · ${nomeDoDia(hoje, '').toLowerCase()}`, deHoje.length ? `${deHoje.filter((x) => !x.feito).length} pra fazer` : '', { 'data-titulo-hoje': '' })}
          {!carregado ? (
            <div style={{ padding: '14px 0 12px', color: C.faint, fontSize: 13 }}>Carregando…</div>
          ) : deHoje.length === 0 ? (
            <div style={{ padding: '12px 0 14px', color: C.faint, fontSize: 13, lineHeight: 1.5, borderTop: `1px solid ${C.hair}` }}>
              Nada marcado pra hoje. Anota lá em cima — ex.: <b style={{ color: C.muted }}>ligar fornecedor 15h</b>.
            </div>
          ) : deHoje.map((x, i) => (
            <React.Fragment key={x.id}>
              {temHoraHoje && i === idxAgora && (
                <div data-agora aria-label={`Agora, ${agora}`} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '2px 0', color: C.red, fontSize: 11, fontWeight: 800 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: C.red }} />agora · {agora}<span style={{ flex: 1, height: 2, background: C.red, opacity: 0.6, borderRadius: 2 }} />
                </div>
              )}
              {linhaItem(x)}
            </React.Fragment>
          ))}
        </Card>

        {contas.length > 0 && (
          <Card data-contas-hoje style={{ padding: '14px 14px 8px', ...(corContas ? { borderColor: corContas } : {}) }}>
            {titulo(
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: corContas || C.text }}><Icone nome="dinheiro" tam={16} />Contas a pagar</span>,
              contasUrgentes.length ? `${brl(totalUrgente)} pra pagar` : `${brl(totalSemana)} na semana`,
            )}
            {contas.map((g) => {
              const atraso = g.vencimento < hoje ? daysBetween(g.vencimento, hoje) : 0;
              const ehHoje = g.vencimento === hoje;
              const cor = atraso ? C.red : ehHoje ? C.amber : C.faint;
              const quando = atraso ? `venceu há ${atraso} ${atraso === 1 ? 'dia' : 'dias'}` : ehHoje ? 'vence hoje' : `vence ${nomeDoDia(g.vencimento, hoje).toLowerCase()}`;
              const nome = (g.fornecedor && String(g.fornecedor).trim()) || (g.itens[0] && g.itens[0].produto) || 'Conta';
              return (
                <button key={g.chave} data-conta={g.chave} data-conta-quando={atraso ? 'vencida' : ehHoje ? 'hoje' : 'semana'} onClick={() => onIrContas && onIrContas()}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', background: 'none', border: 'none', borderTop: `1px solid ${C.hair}`, padding: '9px 0', cursor: onIrContas ? 'pointer' : 'default', color: C.text }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{nome}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: cor, marginTop: 2 }}>
                      {quando}{g.nota ? ` · nota ${g.nota}` : ''}{g.itens.length > 1 ? ` · ${g.itens.length} itens` : ''}
                    </div>
                  </div>
                  <div style={{ flexShrink: 0, fontSize: 14.5, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: atraso ? C.red : C.text }}>{brl(g.total)}</div>
                </button>
              );
            })}
            {onIrContas && (
              <div style={{ borderTop: `1px solid ${C.hair}`, padding: '8px 0 4px' }}>
                <button data-ir-contas onClick={onIrContas} style={{ ...acao, color: C.accent, borderColor: C.accent }}>Pagar em Contas a Pagar</button>
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="brain-col">
        <Card data-afazer style={{ padding: '14px 14px 6px' }}>
          {titulo('A fazer', aFazer.length ? `${aFazer.length} sem dia marcado` : '')}
          {aFazer.length === 0 && (
            <div style={{ padding: '12px 0 14px', color: C.faint, fontSize: 13, lineHeight: 1.5, borderTop: `1px solid ${C.hair}` }}>
              Nada sem dia. O que não tem data certa vem pra cá — escolhe <b style={{ color: C.muted }}>A fazer</b> na hora de anotar.
            </div>
          )}
          {aFazer.map((t) => {
            const abriu = aberto === `t-${t.id}`;
            return (
              <div key={t.id} data-tarefa style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderTop: `1px solid ${C.hair}` }}>
                {circulo(false, C.line, () => toggleTarefa(t.id), 'Marcar como feito')}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <button onClick={() => setAberto(abriu ? '' : `t-${t.id}`)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{t.texto}</div>
                    {t.data && <div style={{ fontSize: 12, fontWeight: 700, color: t.data < hoje ? C.red : C.faint, marginTop: 2 }}>{nomeDoDia(t.data, hoje)}</div>}
                  </button>
                  {abriu && (
                    <div data-acoes-item style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      <button onClick={() => { setAberto(''); onTarefaPraHoje(t); }} style={{ ...acao, color: C.accent }}>Pôr na agenda de hoje</button>
                      <button onClick={() => apagarTarefa(t.id)} style={{ ...acao, color: C.red }}>Apagar</button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {feitas.length > 0 && (
            <div style={{ borderTop: `1px solid ${C.hair}`, padding: '8px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <button onClick={() => setVerFeitas((v) => !v)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.muted, fontSize: 12.5, fontWeight: 800 }}>{verFeitas ? '▾' : '▸'} Feitas ({feitas.length})</button>
                <button onClick={() => onTarefas(tarefas.filter((t) => !t.feito))} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.faint, fontSize: 11.5, fontWeight: 700 }}>limpar feitas</button>
              </div>
              {verFeitas && feitas.map((t) => (
                <div key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 0' }}>
                  {circulo(true, C.green, () => toggleTarefa(t.id), 'Reabrir')}
                  <div style={{ flex: 1, minWidth: 0, fontSize: 14, color: C.faint, textDecoration: 'line-through', overflowWrap: 'anywhere' }}>{t.texto}</div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card data-proximos style={{ padding: '14px 14px 8px' }}>
          {titulo('Próximos 7 dias', '')}
          {proximos.length === 0 ? (
            <div style={{ padding: '10px 0 10px', color: C.faint, fontSize: 13, borderTop: `1px solid ${C.hair}` }}>Nada marcado na semana que vem.</div>
          ) : proximos.map(([d, itens]) => (
            <div key={d} data-proximo-dia={d} style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: `1px solid ${C.hair}` }}>
              <button onClick={() => onIrAgenda(d)} style={{ flex: '0 0 74px', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text, fontSize: 13, fontWeight: 900 }}>{nomeDoDia(d, hoje)}</button>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {itens.map((x) => (
                  <div key={x.id} style={{ fontSize: 13.5, color: C.text, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                    {x.hora && <span style={{ color: C.faint, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{x.hora} </span>}
                    {x.titulo}
                    {x.repete && <Icone nome="repetir" tam={12} style={{ marginLeft: 5, color: C.faint }} />}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </Card>

        {temGerente && (
          <Card data-gerente-hoje style={{ padding: '14px 14px 8px' }}>
            {titulo('Com a gerente', daGerente.length ? `${daGerente.filter((t) => !t.feito).length} em aberto` : '')}
            {daGerente.length === 0 ? (
              <div style={{ padding: '10px 0', color: C.faint, fontSize: 13, lineHeight: 1.5, borderTop: `1px solid ${C.hair}` }}>
                Nada pra hoje. Pra passar uma tarefa, escolhe <b style={{ color: C.muted }}>Gerente</b> na hora de anotar.
              </div>
            ) : daGerente.map((t) => (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: `1px solid ${C.hair}` }}>
                <span style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: t.feito ? C.green : 'transparent', border: `2px solid ${t.feito ? C.green : t.data < hoje ? C.red : C.line}`, color: '#06101F' }}>{t.feito && <Icone nome="check" tam={13} style={{ strokeWidth: 3 }} />}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: t.feito ? C.faint : C.text, textDecoration: t.feito ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{t.texto}</span>
                <span style={{ flexShrink: 0, fontSize: 11.5, fontWeight: 800, color: t.feito ? C.green : t.data < hoje ? C.red : C.faint }}>{t.feito ? 'feita' : t.data < hoje ? 'atrasada' : 'hoje'}</span>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

const acao = { background: 'none', border: `1px solid ${C.line}`, color: C.muted, cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: '6px 11px', borderRadius: 8 };
