'use client';
import React, { useState } from 'react';
import { C, Card, Btn } from './ui';
import { brl, num, fmtDate } from '../lib/util';

const hora = (iso) => { const d = new Date(iso || ''); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); };
const diaMes = (iso) => fmtDate(iso).slice(0, 5);
const pergunta = (t) => typeof window === 'undefined' || window.confirm(t);

// "ACHO QUE TEM ALGO ERRADO, ALI DIZ QUE TEMOS MAIS DINHEIRO DO QUE DE FATO
//  TEMOS."
//
// Achar o motivo dava uma tarde de planilha. Aqui o sistema compara sozinho e
// mostra o que achou, com o botão que resolve do lado. Ele nunca decide por
// ela: nada é apagado nem lançado sem um toque.
//
// Em cima, o que tem conserto. Embaixo, o que só ela sabe responder (a gaveta
// e os 10%): não é erro, é pergunta.
export default function ConferirSaldo({ pontos, onLancarCaixa, onApagarDespesa, onSaoDiferentes, onCancelarVenda, onLancar, onServicoDoBar, onGuardado }) {
  const [verGaveta, setVerGaveta] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const [feito, setFeito] = useState('');
  const [erro, setErro] = useState('');
  const { caixasFora, iguais, dobro, gaveta, servico, repassado, resolver } = pontos;
  const falta = Math.round((servico - repassado) * 100) / 100;
  if (!resolver && !(gaveta.total > 0) && !(falta > 0.005) && !feito) return null;

  const item = { borderTop: `1px solid ${C.hair}`, padding: '11px 0' };
  const tit = { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, fontWeight: 800 };
  const valor = { fontVariantNumeric: 'tabular-nums', flexShrink: 0 };
  const txt = { fontSize: 12.5, color: C.muted, lineHeight: 1.5, margin: '3px 0 8px' };
  const botoes = { display: 'flex', gap: 8, flexWrap: 'wrap' };

  const cancelar = async (v) => {
    if (!pergunta(`Cancelar a venda repetida da mesa ${v.mesa} (${brl(v.total)})? A primeira continua valendo. O que baixou do estoque volta e o caixa daquele dia é refeito.`)) return;
    setOcupado(v.id); setErro('');
    const e = await onCancelarVenda(v);
    setOcupado('');
    if (e) setErro(e); else setFeito(`Pronto: a repetida da mesa ${v.mesa} foi cancelada.`);
  };

  return (
    <>
      {(resolver > 0 || feito || erro) && (
        <Card data-conferir-saldo style={{ marginBottom: 14, borderColor: resolver ? C.amber : C.green }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: resolver ? C.amber : C.green, marginBottom: 3 }}>
            {resolver ? (resolver === 1 ? 'Achei 1 coisa pra conferir' : `Achei ${resolver} coisas pra conferir`) : 'Lançamentos conferidos'}
          </div>
          {resolver > 0 && <div style={{ ...txt, marginBottom: 10 }}>Pode ser isto que está deixando o número errado. Nada muda sem tu tocar.</div>}
          {feito && <div data-feito style={{ fontSize: 13, color: C.green, fontWeight: 700, margin: '4px 0 8px' }}>{feito}</div>}
          {erro && <div style={{ fontSize: 13, color: C.red, fontWeight: 700, margin: '4px 0 8px' }}>{erro}</div>}

          {caixasFora.map((c) => (
            <div key={c.id} data-caixa-fora={c.id} style={item}>
              <div style={tit}><span>Caixa de {fmtDate(c.dia)} não foi lançado</span><span style={{ ...valor, color: C.green }}>+ {brl(c.aLancar)}</span></div>
              <div style={txt}>A venda desse dia ainda não está em Receitas.</div>
              <Btn small onClick={() => { onLancarCaixa(c); setFeito(`Pronto: o caixa de ${fmtDate(c.dia)} foi pra Receitas.`); }}>Lançar em Receitas</Btn>
            </div>
          ))}

          {dobro.map((v) => (
            <div key={v.id} data-venda-dobro={v.id} style={item}>
              <div style={tit}><span>{v.pulseira ? 'Pulseira' : 'Mesa'} {v.mesa} fechada duas vezes em {fmtDate(v.data)}</span><span style={{ ...valor, color: C.red }}>− {brl(v.total)}</span></div>
              <div style={txt}>
                É a mesma comanda: fechou às {hora(v.primeiraEm)} e de novo às {hora(v.fechadaEm)}, com os mesmos itens.
                {v.formas.length > 0 && <> Na dúvida, olha se entrou um {[...new Set(v.formas)].join(' e ')} só de {brl(v.total)}.</>}
              </div>
              <Btn small disabled={!!ocupado} onClick={() => cancelar(v)}>{ocupado === v.id ? 'Cancelando…' : 'Cancelar a repetida'}</Btn>
            </div>
          ))}

          {iguais.map((g) => (
            <div key={g.chave} data-despesas-iguais={g.chave} style={item}>
              <div style={tit}><span>Duas despesas iguais em {fmtDate(g.data)}</span><span style={valor}>{brl(g.valor)}</span></div>
              <div style={{ ...txt, marginBottom: 4 }}>É a mesma conta lançada duas vezes? Apaga uma.</div>
              {g.itens.map((d) => (
                <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                  <span style={{ fontSize: 13, minWidth: 0 }}><b>{d.nome}</b><span style={{ display: 'block', fontSize: 12, color: C.faint }}>{d.categoria}</span></span>
                  {d.ligada
                    ? <span style={{ fontSize: 12, color: C.faint, flexShrink: 0 }}>veio de uma conta paga</span>
                    : <Btn kind="danger" small style={{ flexShrink: 0 }} onClick={() => { if (pergunta(`Apagar a despesa ${d.nome}, ${brl(g.valor)}, de ${fmtDate(g.data)}? A outra fica.`)) { onApagarDespesa(d.id); setFeito(`Pronto: ${d.nome} de ${fmtDate(g.data)} foi apagada.`); } }}>Apagar esta</Btn>}
                </div>
              ))}
              <div style={{ ...botoes, marginTop: 5 }}><Btn kind="ghost" small onClick={() => onSaoDiferentes(g.chave)}>São duas contas mesmo</Btn></div>
            </div>
          ))}
        </Card>
      )}

      {(gaveta.total > 0 || falta > 0.005) && (
        <Card data-so-tu-sabe style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 3 }}>Só tu sabe responder</div>
          <div style={{ ...txt, marginBottom: 10 }}>O app conta com este dinheiro. Se ele já foi gasto, lança o que pagou.</div>

          {falta > 0.005 && (
            <div data-servico style={item}>
              <div style={tit}><span>10% dos garçons</span><span style={valor}>{brl(falta)}</span></div>
              <div style={txt}>
                Entrou junto com as vendas{repassado > 0 ? <> (já tirei {brl(repassado)} que tu lançou)</> : ''}. Se tu repassa pra eles, falta lançar o que já pagou.
              </div>
              <div style={botoes}>
                <Btn kind="ghost" small onClick={() => onLancar({ tipo: 'despesa', descricao: '10% dos garçons' })}>Lançar o que repassei</Btn>
                <Btn kind="ghost" small onClick={onServicoDoBar}>Os 10% ficam pro bar</Btn>
              </div>
            </div>
          )}

          {gaveta.total > 0 && (
            <div data-gaveta style={item}>
              <div style={tit}><span>Saiu da gaveta entre um caixa e outro</span><span style={valor}>{brl(gaveta.total)}</span></div>
              <div style={txt}>Foi pro banco ou tá guardado? Então não muda nada. Pagou alguma coisa com ele? Lança.</div>
              <div style={botoes}>
                <Btn kind="ghost" small onClick={() => onLancar({ tipo: 'despesa' })}>Lançar o que paguei</Btn>
                <Btn kind="ghost" small onClick={() => onGuardado(gaveta.itens.map((g) => g.id))}>Tá guardado</Btn>
                <Btn kind="ghost" small onClick={() => setVerGaveta((x) => !x)}>{verGaveta ? 'Esconder os dias' : (gaveta.itens.length === 1 ? 'Ver o dia' : `Ver os ${gaveta.itens.length} dias`)}</Btn>
              </div>
              {verGaveta && gaveta.itens.map((g) => (
                <div key={g.id} data-gaveta-dia style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '6px 0 0', color: C.muted }}>
                  <span>{diaMes(g.de)} ficou {brl(g.ficou)}, {diaMes(g.ate)} abriu com {brl(g.abriu)}</span>
                  <b style={{ ...valor, color: C.text }}>{brl(num(g.saiu))}</b>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
