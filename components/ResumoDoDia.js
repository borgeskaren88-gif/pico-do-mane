'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { C, Card, Icone } from './ui';
import { alertas, analisarBar, faz, lerVisto, marcarVisto } from '../lib/darci';
import { todayISO, addDays } from '../lib/util';
import useReservas from '../lib/useReservas';

// O topo do Dashboard, num cartão só.
//
// Antes eram três blocos empilhados brigando entre si — mesas reservadas, os
// avisos do Darci e o "o que mudou" —, cada um com sua borda colorida, e o
// balão do Darci ainda abria por cima do título. Muita tinta pra ler antes de
// chegar no que ela veio ver.
//
// Aqui é um cartão, três faixas separadas por um fio fino, e uma informação por
// linha: bolinha da urgência, o assunto à esquerda, o número à direita. Detalhe
// só quando ela toca. O que não cabe vira "ver as outras N".
const QUANTAS = 3;

// As props do Darci chegam soltas (receitas, despesas, vendas…), não dentro de
// um objeto `dados` — é assim que o painel as passa. O `...dados` recolhe todas
// e deixa de fora só o que é função.
// `onIrPara` leva pra uma tela; não confundir com o `onAbrir` que o painel
// passa junto com os dados do Darci, que serve pra RECARREGAR vendas e
// estoque. Os dois chegavam aqui com o mesmo nome, e o último a entrar
// apagava o outro calado.
export default function ResumoDoDia({ onPerguntar, onIrPara, onAbrir, onAnotar, ocultar = false, ...dados }) {
  const reservas = useReservas();
  const [desdeMs, setDesdeMs] = useState(0);
  const [tudo, setTudo] = useState(false);
  const [abertoId, setAbertoId] = useState('');
  const [verMudou, setVerMudou] = useState(false);

  useEffect(() => { setDesdeMs(lerVisto()); }, []);

  const n = useMemo(
    () => analisarBar({ ...dados, reservas, desdeMs }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [desdeMs, reservas, dados.vendas, dados.estoque, dados.receitas, dados.despesas, dados.compras, dados.tarefas, dados.clientes, dados.fichas, dados.cardapio],
  );
  const avisos = useMemo(() => alertas(n), [n]);
  const novidades = n.novidades || [];

  const hoje = todayISO();
  const proximas = useMemo(
    () => reservas.filter((r) => r && r.data >= hoje).sort((a, b) => `${a.data} ${a.hora || ''}`.localeCompare(`${b.data} ${b.hora || ''}`)),
    [reservas, hoje],
  );
  const jaVi = () => { const agora = Date.now(); marcarVisto(agora); setDesdeMs(agora); };

  // O "Ocultar" do Dashboard vale aqui dentro também.
  //
  // Ela pediu: com o botão ligado, o aviso do topo não pode continuar dizendo
  // quanto ela deve. É a parte mais alta da tela — a que qualquer um do outro
  // lado do balcão lê de relance.
  //
  // Some o NÚMERO, fica o assunto: "2 contas vencidas" continua aparecendo,
  // porque é o que faz ela agir. O que não é da conta de ninguém é o valor.
  const semDinheiro = (t) => String(t == null ? '' : t).replace(/R\$\s?[\d.]+,\d{2}/g, 'R$ ••••');
  const valorDe = (av) => {
    if (!av.valor) return '';
    if (!ocultar) return av.valor;
    return /R\$/.test(av.valor) ? 'R$ ••••' : '••••';
  };

  if (!avisos.length && !proximas.length && !novidades.length) return null;

  const mostrados = tudo ? avisos : avisos.slice(0, QUANTAS);
  const sobram = avisos.length - mostrados.length;
  // Azul é cor de botão. Aviso só informativo fica cinza (a bolinha) e o valor
  // vem na cor do texto — vermelho e âmbar continuam querendo dizer alguma coisa.
  const corDe = (nivel) => (nivel === 'urgente' ? C.red : nivel === 'atencao' ? C.amber : C.faint);
  const urgentes = avisos.filter((a) => a.nivel === 'urgente').length;
  const quando = (r) => (r.data === hoje ? 'Hoje' : r.data === addDays(hoje, 1) ? 'Amanhã' : `${r.data.slice(8, 10)}/${r.data.slice(5, 7)}`);

  return (
    <Card style={{ padding: 0, overflow: 'hidden', marginBottom: 14 }}>
      {/* ---- o que precisa de atenção ---- */}
      {avisos.length > 0 && (
        <div style={{ padding: '10px 13px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 2 }}>
            <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.09em', color: C.faint }}>PRA OLHAR AGORA</span>
            {urgentes > 0 && (
              <span style={{ fontSize: 11, fontWeight: 900, color: C.red }}>
                {urgentes} {urgentes === 1 ? 'urgente' : 'urgentes'}
              </span>
            )}
          </div>

          {mostrados.map((av) => {
            const cor = corDe(av.nivel);
            const aberto = abertoId === av.id;
            // O AVISO LEVA PRA TELA DO ASSUNTO.
            //
            // "Poderia clicar na informação e ele me direcionar pra página
            // certa, né." Podia e não levava: o toque só abria um parágrafo
            // cinza. Ela lia "16 contas a pagar" e tinha que achar sozinha o
            // caminho até a lista — e o parágrafo não era o que ela queria,
            // era a lista.
            //
            // Agora a linha inteira vai pro lugar. O "por quê" continua a um
            // toque, no botãozinho do lado: quem quer entender abre, quem quer
            // resolver vai direto.
            const leva = !!(av.tela && onIrPara);
            return (
              <div key={av.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => (leva ? onIrPara(av.tela) : setAbertoId(aberto ? '' : av.id))}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, textAlign: 'left',
                    // Linhas mais justas: o cartão divide a linha com o relógio
                    // da meta, e o relógio acompanha a altura dele. Cada pixel a
                    // mais aqui vira dois na tela.
                    background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer',
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: cor, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: C.text, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {av.titulo}
                  </span>
                  {av.valor ? (
                    <span style={{ flexShrink: 0, fontSize: 13.5, fontWeight: 800, color: av.nivel === 'urgente' || av.nivel === 'atencao' ? cor : C.text, fontVariantNumeric: 'tabular-nums' }}>{valorDe(av)}</span>
                  ) : null}
                  {leva ? <span aria-hidden="true" style={{ flexShrink: 0, color: C.faint, fontSize: 16, fontWeight: 800, lineHeight: 1 }}>›</span> : null}
                </button>
                {leva ? (
                  <button
                    onClick={() => setAbertoId(aberto ? '' : av.id)}
                    aria-label={`Por que "${av.titulo}" apareceu`}
                    title="Por que isso apareceu"
                    style={{
                      flexShrink: 0, width: 22, height: 22, borderRadius: 999, cursor: 'pointer',
                      border: `1px solid ${aberto ? cor : C.line}`, background: 'none',
                      color: aberto ? cor : C.faint, fontSize: 11, fontWeight: 900, lineHeight: 1, padding: 0,
                    }}
                  >?</button>
                ) : null}
                </div>
                {aberto && (
                  <div style={{ paddingLeft: 17, paddingBottom: 10, marginTop: -4 }}>
                    <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5 }}>{ocultar ? semDinheiro(av.detalhe) : av.detalhe}</div>
                    {onPerguntar && (
                      <button onClick={() => onPerguntar(av.pergunta)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12, fontWeight: 800, padding: '6px 0 0', cursor: 'pointer' }}>
                        o Darci me explica
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {(sobram > 0 || tudo) && (
            <button onClick={() => setTudo((v) => !v)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12, fontWeight: 800, padding: '6px 0 0', cursor: 'pointer' }}>
              {tudo ? 'mostrar menos' : `ver ${sobram === 1 ? 'a outra' : `as outras ${sobram}`}`}
            </button>
          )}
        </div>
      )}

      {/* ---- mesa reservada ---- */}
      {proximas.length > 0 && (
        <div style={{ padding: '10px 14px', borderTop: `1px solid ${C.hair}`, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flexShrink: 0, color: C.muted, display: 'flex' }}><Icone nome="calendario" tam={15} /></span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.muted, lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <b style={{ color: C.text }}>{quando(proximas[0])}{proximas[0].hora ? ` ${proximas[0].hora}` : ''}</b>
            {' · '}{proximas[0].nome} · {Number(proximas[0].pessoas) || 1} {(Number(proximas[0].pessoas) || 1) === 1 ? 'pessoa' : 'pessoas'}
          </span>
          {proximas.length > 1 && (
            <span style={{ flexShrink: 0, fontSize: 11.5, color: C.faint, fontWeight: 700 }}>+{proximas.length - 1}</span>
          )}
        </div>
      )}

      {/* ---- o que mudou desde a última vez ---- */}
      {novidades.length > 0 && (
        <div style={{ borderTop: `1px solid ${C.hair}` }}>
          <button onClick={() => setVerMudou((v) => !v)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '10px 14px', cursor: 'pointer' }}>
            <span style={{ color: C.faint, fontSize: 11, fontWeight: 900 }}>{verMudou ? '▾' : '▸'}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: C.muted }}>O que mudou</span>
            <span style={{ flexShrink: 0, fontSize: 11.5, color: C.faint }}>desde {faz(desdeMs)}</span>
          </button>
          {verMudou && (
            <div style={{ padding: '0 14px 12px 31px' }}>
              {novidades.map((linha, i) => (
                <div key={i} style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginBottom: 4 }}>· {ocultar ? semDinheiro(linha) : linha}</div>
              ))}
              <button onClick={jaVi} style={{ background: 'none', border: 'none', color: C.faint, fontSize: 12, fontWeight: 800, padding: '4px 0 0', cursor: 'pointer' }}>já vi</button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
