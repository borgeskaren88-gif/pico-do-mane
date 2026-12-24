'use client';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { C, Card, Btn, Field, NumInput, TextInput, Empty, PageTitle, SecTitle } from './ui';
import { brl, num, todayISO, addDays, fmtDate, mesLabel, uid } from '../lib/util';
import { saldoDoBar, historicoConferencias, porMes } from '../lib/saldo';
import { pontosPraConferir, receitaDoCaixa } from '../lib/conferirSaldo';
import LancarEsquecido from './LancarEsquecido';
import ConferirSaldo from './ConferirSaldo';
import TaxaMaquininha from './TaxaMaquininha';

const PARTES = [['gaveta', 'Gaveta'], ['maquininha', 'Maquininha'], ['banco', 'Banco']];
const VAZIO = { gaveta: '', maquininha: '', banco: '' };

// "NO FINAL DAS CONTAS EU NÃO SEI QUANTO EU DEVERIA TER EM CAIXA."
//
// O Dashboard conta o MÊS — e tem que contar: é como ela sabe se este mês está
// indo bem. Mas o dinheiro não zera na virada. Os R$ 300 que sobraram em
// outubro continuaram na gaveta no dia 1º de novembro.
//
// Esta tela é o número que atravessa os meses, e ela pediu assim: sem mexer no
// Dashboard.
export default function SaldoDoBar({ receitas = [], despesas = [], conferencias = [], onConferencias, onReceitas, onDespesas, saldoCfg = null, onSaldoCfg, onLancarCaixa, onCaixas, onTaxa, onCorrigido }) {
  const hoje = todayISO();
  const conta = useMemo(() => saldoDoBar({ receitas, despesas, conferencias, hoje }), [receitas, despesas, conferencias, hoje]);
  const historico = useMemo(() => historicoConferencias(conferencias), [conferencias]);
  const meses = useMemo(() => porMes({ receitas, despesas, conferencias, hoje }), [receitas, despesas, conferencias, hoje]);

  const [conferindo, setConferindo] = useState(false);
  // A CONTAGEM EM TRÊS PEDAÇOS. "Gaveta + banco" num campo só obrigava ela a
  // somar de cabeça — e a esquecer a maquininha, que guarda o dinheiro do cartão
  // até cair. Cada um no seu campo; quem soma é o app.
  const [partes, setPartes] = useState(VAZIO);
  const digitou = PARTES.some(([k]) => partes[k].trim());
  const contado = digitou ? Math.round(PARTES.reduce((s, [k]) => s + num(partes[k]), 0) * 100) / 100 : null;
  const [dataConf, setDataConf] = useState(hoje);
  const [recem, setRecem] = useState(null); // a conferência recém-salva, pra mostrar a diferença

  // A CONTAGEM ABRE NUMA JANELA, NO TOPO DA TELA.
  // Antes o formulário nascia no fim da página: no celular ficava fora da tela, e
  // com o teclado aberto o botão "Salvar" ficava ESCONDIDO ATRÁS DELE — ela
  // digitava o valor e não achava onde confirmar ("coloco pra contar e não vai").
  // Na janela, o campo e o botão ficam juntos, em cima, e o "ok" do teclado também salva.
  const [erroConf, setErroConf] = useState('');
  const janelaRef = useRef(null);
  const abrirConferencia = () => { setConferindo(true); setDataConf(hoje); setErroConf(''); };
  const fecharConferencia = () => { setConferindo(false); setPartes(VAZIO); setErroConf(''); };
  useEffect(() => {
    if (!conferindo) return;
    const t = setTimeout(() => { const el = janelaRef.current && janelaRef.current.querySelector('input'); if (el && el.focus) el.focus(); }, 60);
    return () => clearTimeout(t);
  }, [conferindo]);

  // "Esse dinheiro saiu DEPOIS de contar": conta no saldo SEM mexer na data do
  // lançamento (que continua valendo pro relatório do mês).
  const contarNoSaldo = (x) => {
    if (x.tipo === 'despesa' && onDespesas) onDespesas((Array.isArray(despesas) ? despesas : []).map((d) => (d && d.id === x.id ? { ...d, caixaEm: hoje } : d)));
    if (x.tipo === 'receita' && onReceitas) onReceitas((Array.isArray(receitas) ? receitas : []).map((d) => (d && d.id === x.id ? { ...d, caixaEm: hoje } : d)));
  };

  // O QUE O SISTEMA COMPARA SOZINHO: os caixas desde a última contagem, contra
  // o que está em Receitas e Despesas.
  const [dadosCaixa, setDadosCaixa] = useState(null);
  const desde = conta.ancora ? conta.ancora.data : addDays(hoje, -60);
  const carregarCaixas = async () => {
    try {
      const r = await fetch(`/api/caixa?saldo=${desde}`, { cache: 'no-store' });
      const j = await r.json();
      if (!j.ok) return;
      setDadosCaixa(j);
      if (onCaixas) onCaixas(j.caixas);
    } catch { /* sem internet: a conta aparece igual, só sem a conferência */ }
  };
  useEffect(() => { carregarCaixas(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pontos = useMemo(() => (dadosCaixa
    ? pontosPraConferir({ receitas, despesas, conferencias, caixas: dadosCaixa.caixas, abertos: dadosCaixa.abertos, repetidas: dadosCaixa.repetidas, cfg: saldoCfg, hoje })
    : null), [dadosCaixa, receitas, despesas, conferencias, saldoCfg, hoje]);
  const [pedido, setPedido] = useState(null);
  const anotar = (x) => { if (onSaldoCfg) onSaldoCfg({ ...(saldoCfg || {}), ...x }); };

  // Cancela a venda repetida pelo MESMO caminho da correção de venda: a dose
  // volta pro estoque, o caixa do dia é refeito e a receita desce junto.
  const cancelarVenda = async (v) => {
    try {
      const r = await fetch('/api/vendas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'corrigir', id: v.id, qtds: Array(v.n).fill(0), motivo: 'Mesma comanda fechada duas vezes' }) });
      const j = await r.json();
      if (!j.ok) return j.erro || 'Não consegui cancelar.';
      if (onCorrigido) await onCorrigido(j);
      await carregarCaixas();
      return '';
    } catch { return 'Sem conexão. Tenta de novo.'; }
  };

  const diferencaAgora = contado != null ? Math.round((contado - conta.esperado) * 100) / 100 : null;

  const salvar = () => {
    if (!onConferencias) return;
    if (contado == null || !Number.isFinite(contado)) { setErroConf('Digita quanto tu tem em cada lugar (o que não tem, deixa vazio).'); return; }
    // Foi assim que tudo começou: a única contagem salva era −R$ 92,15, o número
    // que o app mostrava. Partindo dele, a conta inteira nascia errada.
    if (contado < 0) { setErroConf('Dinheiro contado não fica negativo. Digita o que tu tem de verdade, e não o número do app.'); return; }
    const nova = {
      id: uid(),
      data: dataConf || hoje,
      valor: contado,
      partes: Object.fromEntries(PARTES.filter(([k]) => partes[k].trim()).map(([k]) => [k, num(partes[k])])),
      // Guarda o que o app esperava NAQUELE momento. Sem isso, o histórico
      // perde a diferença: recalcular depois daria outro número, porque a
      // âncora mudou.
      esperado: conta.esperado,
      criadoEm: new Date().toISOString(),
    };
    onConferencias([nova, ...(Array.isArray(conferencias) ? conferencias : [])]);
    setRecem({ ...nova, diferenca: Math.round((nova.valor - nova.esperado) * 100) / 100 });
    setConferindo(false);
    setPartes(VAZIO);
    setErroConf('');
    setDataConf(hoje);
  };

  const apagar = (id) => {
    if (!onConferencias) return;
    if (typeof window !== 'undefined' && !window.confirm('Apagar esta conferência? O saldo volta a contar da anterior.')) return;
    onConferencias((Array.isArray(conferencias) ? conferencias : []).filter((c) => c.id !== id));
    setRecem(null);
  };

  return (
    <div>
      <PageTitle sub="O dinheiro que atravessa os meses — a conta que o Dashboard zera toda virada">Quanto eu deveria ter</PageTitle>

      {/* O NÚMERO, antes de qualquer explicação. */}
      <Card style={{ marginBottom: 14, borderColor: conta.semAncora ? C.amber : C.accent }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.muted, fontWeight: 800 }}>
          Deveria ter hoje
        </div>
        <div style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.05, marginTop: 7, color: conta.esperado >= 0 ? C.green : C.red, fontVariantNumeric: 'tabular-nums' }}>
          {brl(conta.esperado)}
        </div>
        <div style={{ fontSize: 12.5, color: C.muted, marginTop: 8, lineHeight: 1.5 }}>
          Somando a gaveta, a maquininha <b style={{ color: C.text }}>e</b> o banco. Na hora de conferir, conta os três.
        </div>

        {/* DE ONDE VEM O NÚMERO. Ela já me disse uma vez que não confia em conta
            que não mostra o caminho — e tem razão. */}
        <div style={{ marginTop: 13, borderTop: `1px solid ${C.hair}`, paddingTop: 11 }}>
          {conta.ancora ? (
            <Linha rotulo={`Tu contou em ${fmtDate(conta.ancora.data)}`} valor={brl(conta.base)} />
          ) : (
            <Linha rotulo="Ponto de partida" valor="ainda não tem" cor={C.amber} />
          )}
          <Linha rotulo={conta.desde ? `Entrou depois de ${fmtDate(conta.desde)}` : 'Tudo que entrou, no app'} valor={`+ ${brl(conta.entrou)}`} cor={C.green} />
          <Linha rotulo={conta.desde ? `Saiu depois de ${fmtDate(conta.desde)}` : 'Tudo que saiu, no app'} valor={`− ${brl(conta.saiu)}`} cor={C.red} />
          <Linha rotulo="Deveria ter hoje" valor={brl(conta.esperado)} forte />
        </div>
      </Card>

      {/* Dinheiro não fica negativo na gaveta. */}
      {conta.ancoraNegativa && (
        <Card data-ancora-negativa style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: C.amber, marginBottom: 6 }}>A tua última contagem foi negativa</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55 }}>
            Em {fmtDate(conta.ancora.data)} a conferência ficou em <b style={{ color: C.text }}>{brl(conta.ancora.valor)}</b>. Gaveta e banco
            não ficam negativos — esse número provavelmente foi o que o app mostrava, e não o que tinha de verdade.
            Tudo o que vem depois parte dele e herda o erro. <b style={{ color: C.text }}>Conta o dinheiro de verdade</b> (gaveta + banco) e põe aqui.
          </div>
          <div style={{ marginTop: 10 }}><Btn small onClick={abrirConferencia}>Contar de verdade</Btn></div>
        </Card>
      )}

      {pontos && (
        <ConferirSaldo pontos={pontos} onLancar={(p) => setPedido({ ...p })} onCancelarVenda={cancelarVenda}
          onLancarCaixa={(c) => onLancarCaixa && onLancarCaixa(receitaDoCaixa(c, uid()), c)}
          onApagarDespesa={(id) => onDespesas && onDespesas((Array.isArray(despesas) ? despesas : []).filter((d) => d && d.id !== id))}
          onSaoDiferentes={(chave) => anotar({ diferentes: [...((saldoCfg && saldoCfg.diferentes) || []), chave].slice(-300) })}
          onServicoDoBar={() => anotar({ servicoDoBar: true })}
          onGuardado={(ids) => anotar({ gavetaOk: [...((saldoCfg && saldoCfg.gavetaOk) || []), ...ids].slice(-400) })} />
      )}

      {/* LANÇAR O QUE ESQUECI — antes de contar. Quem revê as notas lança o que
          faltou aqui mesmo e vê o número mudar; contar o dinheiro vem depois. */}
      <LancarEsquecido receitas={receitas} despesas={despesas} onReceitas={onReceitas} onDespesas={onDespesas} hoje={hoje} pedido={pedido} />

      {/* O QUE A CONTA IGNOROU: lançado depois de contar, mas com data até o dia
          da conferência. Antes isso sumia em silêncio — ela lançava a despesa e o
          número não mexia. */}
      {conta.ficaramDeFora.length > 0 && (
        <Card data-fora-da-conta style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: C.amber, marginBottom: 6 }}>
            {conta.ficaramDeFora.length === 1 ? '1 lançamento não entrou' : `${conta.ficaramDeFora.length} lançamentos não entraram`} nesta conta
          </div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginBottom: 8 }}>
            Tu lançou {conta.ficaramDeFora.length === 1 ? 'este' : 'estes'} <b style={{ color: C.text }}>depois</b> de contar o dinheiro
            ({conta.ancora ? fmtDate(conta.ancora.data) : ''}), mas com data <b style={{ color: C.text }}>de antes da contagem</b>. A conferência já
            contou o que aconteceu até lá, então a conta não soma de novo.
          </div>
          {conta.ficaramDeFora.slice(0, 8).map((x) => (
            <div key={x.id || `${x.data}-${x.valor}`} data-fora-linha style={{ padding: '5px 0' }}>
              <Linha rotulo={`${fmtDate(x.data)} · ${x.descricao || (x.tipo === 'despesa' ? 'despesa' : 'receita')}`} valor={`${x.tipo === 'despesa' ? '−' : '+'} ${brl(x.valor)}`} cor={x.tipo === 'despesa' ? C.red : C.green} />
              {(x.tipo === 'despesa' ? onDespesas : onReceitas) && (
                <button data-contar-no-saldo onClick={() => contarNoSaldo(x)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: '1px 0 3px' }}>
                  O dinheiro {x.tipo === 'despesa' ? 'saiu' : 'entrou'} depois de contar → contar no saldo
                </button>
              )}
            </div>
          ))}
          {conta.ficaramDeFora.length > 8 && <div style={{ fontSize: 12, color: C.faint, padding: '2px 0' }}>… e mais {conta.ficaramDeFora.length - 8}</div>}
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginTop: 8 }}>
            <b style={{ color: C.text }}>Esse dinheiro saiu depois de contar?</b> Toca em “contar no saldo” na linha dele — a data do lançamento não muda.
            Se não tem certeza, <b style={{ color: C.text }}>conta o dinheiro de novo hoje</b> — a conta passa a partir do que tem de verdade.
          </div>
          <div style={{ marginTop: 10 }}><Btn small onClick={abrirConferencia}>Contar o dinheiro agora</Btn></div>
        </Card>
      )}

      {conta.semAncora && (
        <Card style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: C.amber, marginBottom: 6 }}>Esse número ainda é um chute</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55 }}>
            Sem um ponto de partida, ele soma tudo o que está lançado no app desde sempre — e tudo o que ficou
            de fora, antes de tu começar a usar ou num dia de correria, está faltando aí.
            <br /><br />
            <b style={{ color: C.text }}>Conta hoje quanto tu tem</b> (gaveta, maquininha e banco) e toca em “Conferir agora”.
            A partir daí o número passa a ser de verdade, e cada conferência nova conserta o que tiver desandado.
          </div>
        </Card>
      )}

      {/* O RESULTADO DA ÚLTIMA CONFERÊNCIA, logo depois de salvar. */}
      {recem && (
        <Card style={{ marginBottom: 14, borderColor: Math.abs(recem.diferenca) < 0.005 ? C.green : C.amber }}>
          {Math.abs(recem.diferenca) < 0.005 ? (
            <div style={{ fontSize: 14, color: C.green, fontWeight: 800 }}>Bateu certinho. O app e a gaveta contam a mesma história.</div>
          ) : (
            <>
              <div style={{ fontSize: 14, fontWeight: 800, color: C.amber }}>
                {recem.diferenca < 0 ? `Faltam ${brl(Math.abs(recem.diferenca))}` : `Sobram ${brl(recem.diferenca)}`}
              </div>
              <div style={{ fontSize: 13, color: C.muted, marginTop: 6, lineHeight: 1.55 }}>
                {recem.diferenca < 0
                  ? 'Tem menos dinheiro do que o app esperava. Quase sempre é despesa paga e não lançada — ou compra feita no dinheiro da gaveta.'
                  : 'Tem mais dinheiro do que o app esperava. Quase sempre é venda recebida e não lançada.'}
                <br />A partir de agora a conta parte deste valor, então o erro não se arrasta.
              </div>
            </>
          )}
          <div style={{ marginTop: 10 }}><Btn kind="ghost" small onClick={() => setRecem(null)}>Entendi</Btn></div>
        </Card>
      )}

      {/* CONFERIR. */}
      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 5 }}>Contei o dinheiro</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 1.5 }}>
          Põe quanto tem na gaveta, na maquininha e no banco. O app soma, compara com o que esperava e te diz a diferença.
        </div>
        <Btn onClick={abrirConferencia}>Conferir agora</Btn>
      </Card>

      {conferindo && (
        <div ref={janelaRef} role="dialog" aria-modal="true" data-modal-conferir onClick={(e) => { if (e.target === e.currentTarget) fecharConferencia(); }}
          style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(2,8,20,0.62)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: 'calc(70px + env(safe-area-inset-top)) 14px 14px' }}>
          <form onSubmit={(e) => { e.preventDefault(); salvar(); }} style={{ width: '100%', maxWidth: 440 }}>
            <Card>
              <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Quanto tu tem de verdade?</div>
              <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 12, lineHeight: 1.45 }}>O app soma os três. Na maquininha, põe o saldo <b style={{ color: C.text }}>mais</b> o que está “a receber”.</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {PARTES.map(([k, rot]) => (
                  <Field key={k} label={rot}><NumInput value={partes[k]} onChange={(v) => { setPartes((p) => ({ ...p, [k]: v })); setErroConf(''); }} /></Field>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                <div style={{ width: 160 }}><TextInput type="date" value={dataConf} onChange={setDataConf} /></div>
                <div data-total-contado style={{ fontSize: 18, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{contado != null ? brl(contado) : ''}</div>
              </div>
              {diferencaAgora != null && (
                <div style={{ fontSize: 13.5, marginBottom: 12, color: Math.abs(diferencaAgora) < 0.005 ? C.green : C.amber, fontWeight: 700 }}>
                  {Math.abs(diferencaAgora) < 0.005
                    ? 'Bate com o que o app esperava.'
                    : `${diferencaAgora < 0 ? 'Faltam' : 'Sobram'} ${brl(Math.abs(diferencaAgora))} em relação aos ${brl(conta.esperado)} esperados.`}
                </div>
              )}
              {erroConf && <div data-erro-conferir style={{ fontSize: 13, color: C.red, fontWeight: 700, marginBottom: 10 }}>{erroConf}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn type="submit">Salvar a conferência</Btn>
                <Btn kind="ghost" onClick={fecharConferencia}>Cancelar</Btn>
              </div>
            </Card>
          </form>
        </div>
      )}

      {onTaxa && (
        <TaxaMaquininha cfg={saldoCfg} despesas={despesas} ancora={conta.ancora}
          onLigar={(t) => onTaxa({ ...t, ligada: true, desde }, { caixas: dadosCaixa && dadosCaixa.caixas })}
          onMudar={(t, aPartirDe) => onTaxa(t, { refazerDesde: aPartirDe })}
          onDesligar={() => onTaxa({ ligada: false })} />
      )}

      {/* A LINHA DO TEMPO QUE O DASHBOARD ZERA. */}
      {meses.length > 0 && (
        <>
          <SecTitle>Mês a mês, sem zerar</SecTitle>
          <Card style={{ marginBottom: 18, padding: 0, overflow: 'hidden' }}>
            {meses.map((m, i) => (
              <div key={m.mes} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 13px', borderTop: i ? `1px solid ${C.hair}` : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: C.text }}>{mesLabel(m.mes)}</div>
                  <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 700, marginTop: 2 }}>
                    entrou {brl(m.entrou)} · saiu {brl(m.saiu)}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: m.acumulado >= 0 ? C.text : C.red }}>{brl(m.acumulado)}</div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: m.doMes >= 0 ? C.green : C.red, marginTop: 2 }}>
                    {m.doMes >= 0 ? '+' : '−'} {brl(Math.abs(m.doMes))} no mês
                  </div>
                </div>
              </div>
            ))}
          </Card>
          <div style={{ fontSize: 11.5, color: C.faint, margin: '-10px 0 18px', lineHeight: 1.5 }}>
            O número da direita é o que sobrou ACUMULADO no fim de cada mês — é ele que o Dashboard zera na virada,
            e de propósito: lá tu quer saber como está ESTE mês.
          </div>
        </>
      )}

      <SecTitle>Conferências que tu já fez</SecTitle>
      {historico.length === 0 ? (
        <Empty>Nenhuma conferência ainda.<br /><span style={{ fontSize: 12.5 }}>A primeira é a que faz o número virar verdade.</span></Empty>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {historico.map((c, i) => (
            <div key={c.id || i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 13px', borderTop: i ? `1px solid ${C.hair}` : 'none' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{fmtDate(c.data)}</div>
                <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 700, marginTop: 2 }}>
                  contou {brl(c.valor)} · app esperava {brl(c.esperado)}
                </div>
                {c.partes && Object.keys(c.partes).length > 1 && (
                  <div style={{ fontSize: 11.5, color: C.faint, marginTop: 1 }}>
                    {PARTES.filter(([k]) => c.partes[k] != null).map(([k, rot]) => `${rot.toLowerCase()} ${brl(c.partes[k])}`).join(' · ')}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: Math.abs(c.diferenca) < 0.005 ? C.green : C.amber }}>
                  {Math.abs(c.diferenca) < 0.005 ? 'bateu' : `${c.diferenca < 0 ? 'faltou' : 'sobrou'} ${brl(Math.abs(c.diferenca))}`}
                </div>
                {onConferencias && (
                  <button onClick={() => apagar(c.id)} style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 11, fontWeight: 700, padding: '4px 0 0' }}>apagar</button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}

      <div style={{ fontSize: 11.5, color: C.faint, marginTop: 14, lineHeight: 1.6 }}>
        Aqui entra <b style={{ color: C.muted }}>tudo que mexeu no dinheiro</b> — inclusive empréstimo que entrou,
        equipamento comprado e lucro que tu tirou pra ti. É diferente do relatório, que mede só o resultado da
        operação. A pergunta aqui não é “o bar deu lucro?”, é “quanto tem na mão?”.
        <br />
        Venda no cartão conta no dia da venda, mas o dinheiro cai depois. Por isso, na hora de conferir, soma também o
        que está “a receber” na maquininha.
      </div>
    </div>
  );
}

function Linha({ rotulo, valor, cor, forte }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, padding: '5px 0' }}>
      <span style={{ fontSize: 13, color: forte ? C.text : C.muted, fontWeight: forte ? 800 : 400, minWidth: 0 }}>{rotulo}</span>
      <span style={{ fontSize: forte ? 15 : 13.5, fontWeight: 800, color: cor || C.text, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{valor}</span>
    </div>
  );
}
