'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { C, Card, Btn, KPI, Field, NumInput, Empty, SecTitle, PageTitle } from './ui';
import { brl, num, uid, fmtDate } from '../lib/util';
import { padraoDasConferencias } from '../lib/fechamento';
import { ContarNoFechamento, ResultadoConferencia, PadraoConferencias } from './ConferenciaFechamento';
import { useNomeDoPapel } from './useNomeDoPapel';

const METODOS = ['Dinheiro', 'Pix', 'Crédito', 'Débito'];
const hora = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
// Dia no fuso do Brasil (YYYY-MM-DD). Cortar o ISO direto dava dia errado à
// noite, porque o ISO é UTC e depois das 21h já virou o dia seguinte.
const diaBR = (iso) => { if (!iso) return ''; try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch { return String(iso).slice(0, 10); } };
const dataHora = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };

// A conferência de estoque não depende mais de nada vindo daqui: quem cruza
// vendas, fichas e estoque é o servidor, e a lista do que contar vem pronta
// dele. Assim a noite em que quem fecha é o atendimento dá exatamente o mesmo
// resultado da noite em que quem fecha é a Karen.
export default function Caixa({ papel = 'dona', receitas = null, onReceitas = null }) {
  // Quem abriu o caixa aparece com o nome que a dona deu ao acesso ("CEO").
  const nomeDoPapel = useNomeDoPapel();
  const papelRot = (x) => (x === 'garcom' || x === 'dona' ? nomeDoPapel(x) : '');
  const [dados, setDados] = useState(null);
  const [carregado, setCarregado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [saldoInput, setSaldoInput] = useState('');
  const [contado, setContado] = useState('');
  const [fechando, setFechando] = useState(false);
  const [verHist, setVerHist] = useState(false);
  const [histAberto, setHistAberto] = useState(''); // id do caixa fechado com o detalhe aberto
  const [editSaldo, setEditSaldo] = useState(false);
  const [saldoEdit, setSaldoEdit] = useState('');
  const [contagens, setContagens] = useState({}); // o que foi contado na prateleira, pro servidor conferir
  const [fechadoAgora, setFechadoAgora] = useState(null); // o caixa que acabou de fechar, pra mostrar o resultado

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/caixa', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok) { setDados(j); setErro(''); } else setErro(j.erro || 'Erro ao carregar.');
    } catch { setErro('Sem conexão.'); }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    const t = setInterval(() => { if (!fechando) carregar(); }, 15000);
    return () => clearInterval(t);
  }, [carregar, fechando]);

  const acao = async (payload) => {
    setBusy(true);
    try {
      const r = await fetch('/api/caixa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || 'Erro.'); return null; }
      setErro('');
      await carregar();
      return j;
    } catch { setErro('Sem conexão.'); return null; }
    finally { setBusy(false); }
  };
  const abrir = async () => { const j = await acao({ acao: 'abrir', saldoInicial: saldoInput }); if (j) setSaldoInput(''); };
  const fechar = async () => {
    // Sem a janela de "tem certeza?": já são dois toques pra chegar aqui
    // (abrir o cartão e confirmar nele). O terceiro só ensinava a tocar em OK
    // sem ler.
    // Viajam só as CONTAGENS. Quem cruza com vendas, fichas e estoque é o
    // servidor — assim a conferência acontece mesmo quando quem fecha o caixa
    // é o atendimento, que era o caso real e por isso não aparecia nada.
    const j = await acao({ acao: 'fechar', id: dados.aberto.id, contado, contagens });
    if (j) {
      setContado(''); setFechando(false); setContagens({});
      // O resultado da conferência aparece AGORA, logo depois de fechar — é o
      // mesmo lugar tanto faz quem fechou, e é quando ainda dá pra perguntar
      // pro salão o que aconteceu.
      setFechadoAgora(j.caixa || null);
    }
  };
  const salvarSaldo = async () => { const j = await acao({ acao: 'ajustar', id: dados.aberto.id, saldoInicial: saldoEdit }); if (j) setEditSaldo(false); };
  // Puxa pro caixa as vendas de hoje que foram fechadas com o caixa fechado.
  const puxarSoltas = async () => { await acao({ acao: 'adotarSoltas' }); };

  const aberto = dados?.aberto || null;
  const entradas = dados?.entradas || {};
  const historico = dados?.historico || [];
  // O padrão das últimas noites. Só a dona vê — é a mesma regra da conferência
  // de cada caixa.
  const padrao = useMemo(() => (papel === 'dona' ? padraoDasConferencias(historico) : null), [papel, historico]);
  const soltas = dados?.soltas || { qtd: 0, total: 0 };
  // Há quanto tempo o caixa está aberto (pra avisar se passou de 24h).
  const horasAberto = aberto?.abertoEm ? (Date.now() - new Date(aberto.abertoEm).getTime()) / 3600000 : 0;
  const alerta24 = !!aberto && horasAberto >= 24;
  const quemAbriu = aberto ? (papelRot(aberto.abertoPor) || 'alguém') : '';

  return (
    <div>
      <PageTitle sub="Abertura e fechamento do caixa do turno">Caixa</PageTitle>
      {erro && <div style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{erro}</div>}

      {/* Venda fechada com o caixa fechado fica de fora do turno — e, como a
          receita do dia sai do fechamento, ficaria de fora do resultado também.
          Em vez de sumir calada, ela aparece aqui pra ser resgatada. */}
      {carregado && soltas.qtd > 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.amber, background: `color-mix(in srgb, ${C.amber} 8%, ${C.panel})` }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: C.amber }}>
            {soltas.qtd} venda(s) de hoje fora do caixa — {brl(soltas.total)}
          </div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 5, lineHeight: 1.5 }}>
            {aberto
              ? 'Foram fechadas antes de abrir o caixa, então não estão somando neste turno nem vão pra receita do dia. Toca no botão pra trazer pra cá.'
              : 'Foram fechadas com o caixa fechado. Abra o caixa e depois traga essas vendas pra cá — senão elas não entram na receita do dia.'}
          </div>
          {aberto && (
            <div style={{ marginTop: 10 }}>
              <Btn kind="ok" small onClick={puxarSoltas} disabled={busy}>Puxar {brl(soltas.total)} pro caixa</Btn>
            </div>
          )}
        </Card>
      )}

      {!carregado ? <Empty>Carregando…</Empty> : !aberto ? (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Abrir caixa</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>Informe o dinheiro que já está na gaveta (fundo de troco).</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 0 }}><Field label="Saldo inicial (R$)"><NumInput value={saldoInput} onChange={setSaldoInput} /></Field></div>
            <div style={{ marginBottom: 2 }}><Btn onClick={abrir} disabled={busy}>Abrir caixa</Btn></div>
          </div>
        </Card>
      ) : (
        <>
          {alerta24 && (
            <Card style={{ marginBottom: 12, borderColor: C.red }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: C.red }}>Caixa aberto há mais de 24h</div>
              <div style={{ fontSize: 13, color: C.muted, marginTop: 4, lineHeight: 1.5 }}>
                Aberto por <b style={{ color: C.text }}>{quemAbriu}</b> em <b style={{ color: C.text }}>{dataHora(aberto.abertoEm)}</b> — cerca de <b style={{ color: C.text }}>{Math.floor(horasAberto)}h</b> atrás. Confira e feche o caixa do turno.
              </div>
            </Card>
          )}
          <div style={{ fontSize: 13, color: C.faint, marginBottom: 12 }}>
            Aberto em <b style={{ color: C.muted }}>{dataHora(aberto.abertoEm)}</b> · por <b style={{ color: alerta24 ? C.red : C.muted }}>{quemAbriu}</b> · {dados.qtdVendas} venda(s)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <KPI titulo="Dinheiro na gaveta" valor={brl(dados.dinheiroFinal)} cor={C.green} sub="saldo inicial + dinheiro" />
            <KPI titulo="Total recebido (tudo)" valor={brl(dados.recebido)} cor={C.accent} sub="dinheiro + pix + cartões" />
          </div>

          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.muted, fontWeight: 700, marginBottom: 10 }}>Movimento do caixa</div>
            {!editSaldo ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', fontSize: 14 }}>
                <span style={{ color: C.muted }}>Saldo inicial</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button onClick={() => { setSaldoEdit(String(aberto.saldoInicial).replace('.', ',')); setEditSaldo(true); }} style={{ background: 'none', border: 'none', color: C.accent, cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: 0 }}>editar</button>
                  <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{brl(aberto.saldoInicial)}</span>
                </span>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0' }}>
                <span style={{ color: C.muted, fontSize: 14, flexShrink: 0 }}>Saldo inicial</span>
                <div style={{ flex: 1, minWidth: 0 }}><NumInput value={saldoEdit} onChange={setSaldoEdit} /></div>
                <Btn small onClick={salvarSaldo} disabled={busy}>Salvar</Btn>
                <Btn kind="ghost" small onClick={() => setEditSaldo(false)}>×</Btn>
              </div>
            )}
            {METODOS.map((m) => (
              <div key={m} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderTop: `1px solid ${C.line}`, fontSize: 14 }}>
                <span style={{ color: C.muted }}>Entrada · {m}</span>
                <span style={{ fontWeight: 700, color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(entradas[m] || 0)}</span>
              </div>
            ))}
            {(dados.fiadoRecebido?.total || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderTop: `1px solid ${C.line}`, fontSize: 14 }}>
                <span style={{ color: C.muted }}>Entrada · Fiado recebido</span>
                <span style={{ fontWeight: 700, color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(dados.fiadoRecebido.total)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', borderTop: `2px solid ${C.line}`, marginTop: 4 }}>
              <span style={{ fontWeight: 800, color: C.text }}>Dinheiro na gaveta (saldo final)</span>
              <span style={{ fontWeight: 800, color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(dados.dinheiroFinal)}</span>
            </div>
            {(entradas.Reserva || 0) > 0 && (
              <div data-reserva-caixa style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderTop: `1px solid ${C.line}`, fontSize: 13 }}>
                <span style={{ color: C.muted }}>Reserva abatida (sinal já recebido, não é caixa)</span>
                <span style={{ fontWeight: 700, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{brl(entradas.Reserva)}</span>
              </div>
            )}
            {(entradas.Fiado || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderTop: `1px solid ${C.line}`, fontSize: 13 }}>
                <span style={{ color: C.amber }}>Fiado gerado hoje (não é caixa)</span>
                <span style={{ fontWeight: 700, color: C.amber, fontVariantNumeric: 'tabular-nums' }}>{brl(entradas.Fiado)}</span>
              </div>
            )}
          </Card>

          {papel !== 'garcom' && (dados.servico || 0) > 0 && (
            <Card style={{ marginBottom: 14, padding: '12px 14px', borderColor: C.accent2 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: C.accent2 }}>Serviço (10%) do turno</div>
                  <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>Parte dos garçons — já está incluída no total acima.</div>
                </div>
                <div style={{ fontSize: 18, fontWeight: 900, color: C.accent2, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{brl(dados.servico)}</div>
              </div>
            </Card>
          )}

          {!fechando ? (
            <Btn kind="danger" onClick={() => setFechando(true)}>Fechar caixa</Btn>
          ) : (
            <Card style={{ padding: 14, borderColor: C.amber }}>
              {/* FECHAR EM DOIS PASSOS CURTOS: o dinheiro, e três coisas na
                  prateleira. Os dois continuam podendo ser pulados — fechar o
                  caixa não pode travar por causa de uma contagem — mas agora
                  cada um leva segundos e diz na hora no que deu. */}
              <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 10 }}>Fechar o caixa</div>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 2 }}>1. Conta o dinheiro da gaveta</div>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>Era pra ter <b style={{ color: C.green }}>{brl(dados.dinheiroFinal)}</b>.</div>
              <NumInput value={contado} onChange={setContado} placeholder="quanto tem" />
              {String(contado).trim() !== '' && (() => {
                const dif = Math.round((num(contado) - (Number(dados.dinheiroFinal) || 0)) * 100) / 100;
                const cor = Math.abs(dif) < 0.005 ? C.green : dif < 0 ? C.red : C.amber;
                return (
                  <div data-gaveta={Math.abs(dif) < 0.005 ? 'bateu' : dif < 0 ? 'falta' : 'sobra'} style={{ fontSize: 13.5, fontWeight: 800, color: cor, marginTop: 6 }}>
                    {Math.abs(dif) < 0.005 ? 'Bateu certinho.' : dif < 0 ? `Faltam ${brl(-dif)} na gaveta.` : `Sobram ${brl(dif)} na gaveta.`}
                  </div>
                );
              })()}
              <div style={{ height: 14 }} />
              <ContarNoFechamento itens={dados.paraContar || []} contagens={contagens} onContagens={setContagens} />
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <Btn kind="danger" onClick={fechar} disabled={busy}>{busy ? 'Fechando…' : 'Fechar o caixa'}</Btn>
                <Btn kind="ghost" onClick={() => { setFechando(false); setContado(''); }}>Voltar</Btn>
              </div>
            </Card>
          )}
        </>
      )}

      {papel === 'dona' && fechadoAgora && fechadoAgora.conferencia && (
        <div style={{ marginTop: 14 }}>
          <ResultadoConferencia conferencia={fechadoAgora.conferencia} conferidoPor={fechadoAgora.conferidoPor} />
          <button onClick={() => setFechadoAgora(null)} style={{ background: 'none', border: 'none', color: C.muted, fontSize: 12, cursor: 'pointer', padding: '8px 0 0' }}>
            ok, entendi
          </button>
        </div>
      )}

      {padrao && !padrao.poucasNoites && padrao.itens.length > 0 && (
        <PadraoConferencias padrao={padrao} />
      )}

      {historico.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <button onClick={() => setVerHist((x) => !x)} style={{ background: 'none', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 13, fontWeight: 700, padding: 0 }}>
            {verHist ? '▾' : '▸'} Caixas fechados ({historico.length})
          </button>
          {verHist && (
            <div style={{ marginTop: 10 }}>
              {historico.map((c) => {
                const ab = histAberto === c.id;
                const ent = c.entradas || {};
                // A conferência do estoque só a dona vê — e é ela que torna o
                // caixa fechado "abrível" mesmo sem entrada nenhuma.
                const conf = papel === 'dona' ? c.conferencia : null;
                const temDetalhe = METODOS.some((m) => (ent[m] || 0) > 0) || (c.fiadoRecebido?.total || 0) > 0 || !!conf;
                return (
                <Card key={c.id} style={{ marginBottom: 8, padding: '12px 14px' }}>
                  <button onClick={() => { if (temDetalhe) setHistAberto(ab ? '' : c.id); }} style={{ width: '100%', background: 'none', border: 'none', padding: 0, cursor: temDetalhe ? 'pointer' : 'default', textAlign: 'left', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>{temDetalhe ? (ab ? '▾ ' : '▸ ') : ''}{fmtDate(diaBR(c.abertoEm || c.fechadoEm))} · {hora(c.abertoEm)}–{hora(c.fechadoEm)}</div>
                      <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>Recebido {brl(c.recebido)} · gaveta {brl(c.dinheiroFinal)}{papel !== 'garcom' && (c.servico || 0) > 0 ? ` · serviço ${brl(c.servico)}` : ''}{c.contado != null ? ` · contado ${brl(c.contado)}` : ''}</div>
                    </div>
                    <div style={{ flexShrink: 0, textAlign: 'right' }}>
                      {c.diferenca != null && Math.abs(c.diferenca) > 0.005 && (
                        <div style={{ fontSize: 12, fontWeight: 800, color: c.diferenca < 0 ? C.red : C.amber }}>{c.diferenca > 0 ? '+' : ''}{brl(c.diferenca)}</div>
                      )}
                      {conf && conf.totais?.receitaPerdidaCerta > 0 && (
                        <div style={{ fontSize: 11, fontWeight: 800, color: C.red, marginTop: 2 }}>−{brl(conf.totais.receitaPerdidaCerta)} no estoque</div>
                      )}
                    </div>
                  </button>
                  {ab && conf && <ResultadoConferencia conferencia={conf} conferidoPor={c.conferidoPor} compacto />}
                  {ab && temDetalhe && (
                    <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${C.line}` }}>
                      {METODOS.map((m) => (
                        <div key={m} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                          <span style={{ color: C.muted }}>{m}</span>
                          <span style={{ fontWeight: 700, color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(ent[m] || 0)}</span>
                        </div>
                      ))}
                      {(ent.Fiado || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, borderTop: `1px solid ${C.line}`, marginTop: 2 }}>
                          <span style={{ color: C.amber }}>Fiado gerado (não é caixa)</span>
                          <span style={{ fontWeight: 700, color: C.amber, fontVariantNumeric: 'tabular-nums' }}>{brl(ent.Fiado)}</span>
                        </div>
                      )}
                      {(c.fiadoRecebido?.total || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, borderTop: `1px solid ${C.line}`, marginTop: 2 }}>
                          <span style={{ color: C.green }}>Fiado recebido</span>
                          <span style={{ fontWeight: 700, color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(c.fiadoRecebido.total)}</span>
                        </div>
                      )}
                      {/* Fechamento guiado: a venda do dia (recebido MENOS o fiado
                          recebido, que já entrou sozinho) vira receita num toque. */}
                      {papel !== 'garcom' && (() => {
                        const aLancar = Math.round(Math.max(0, num(c.recebido) - num(c.fiadoRecebido?.total)) * 100) / 100;
                        const lancado = Array.isArray(receitas) && receitas.find((r) => r && r.refCaixa === c.id);
                        return (
                          <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.line}` }}>
                            <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5 }}>
                              Venda do dia pra lançar em <b style={{ color: C.text }}>Receitas</b>:{' '}
                              <b style={{ color: C.green, fontVariantNumeric: 'tabular-nums' }}>{brl(aLancar)}</b>
                              {(c.fiadoRecebido?.total || 0) > 0 ? ' — o fiado recebido já entrou sozinho como Recebimento Atrasado.' : ''}
                            </div>
                            {lancado ? (
                              <div style={{ fontSize: 12.5, color: C.green, fontWeight: 700, marginTop: 7 }}>✓ Já lançado em Receitas.</div>
                            ) : onReceitas && aLancar > 0.005 ? (
                              <div style={{ marginTop: 9 }}>
                                <Btn kind="ok" small onClick={() => onReceitas([{
                                  id: uid(), data: diaBR(c.abertoEm || c.fechadoEm), categoria: 'Caixa',
                                  descricao: 'Fechamento do caixa', valor: aLancar, obs: '', refCaixa: c.id,
                                }, ...receitas])}>Lançar {brl(aLancar)} em Receitas</Btn>
                              </div>
                            ) : null}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
