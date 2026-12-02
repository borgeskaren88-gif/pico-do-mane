'use client';
import React, { useState } from 'react';
import { C, Card, Btn } from './ui';
import { num } from '../lib/util';

// O PAINEL "O QUE FAZER HOJE" — no topo do Abastecimento.
//
// "A lista de estoque zerado me confunde muito. Quero que seja inteligente a
// ponto de quem não entende, entender." A lista antiga mostrava tudo com o mesmo
// "0". Aqui cada item cai numa resposta só, com o motivo escrito em português:
//
//   Comprar agora  — acabou e faz falta (tem mínimo, saiu há pouco ou entra em prato)
//   Vai acabar logo — ainda tem, mas está no mínimo ou dura poucos dias
//   Zerado, mas parado — acabou e NADA depende dele: não precisa comprar, só esconder
//
// A ação de cada linha é a que a pessoa faria: pôr na lista de compras, ou
// esconder o que não usa mais.
const fmtQ = (v) => Number(Number(num(v)).toFixed(2)).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function Secao({ id, cor, titulo, subtitulo, itens, aberta, onAlternar, acaoGeral, children }) {
  if (!itens.length) return null;
  return (
    <div data-secao={id} style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 10, marginTop: 10 }}>
      <button data-secao-titulo={id} onClick={onAlternar} aria-expanded={aberta} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
        <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: 999, background: cor, flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{titulo} <span style={{ color: cor }}>({itens.length})</span></span>
          <span style={{ display: 'block', fontSize: 12, color: C.muted, marginTop: 1, lineHeight: 1.4 }}>{subtitulo}</span>
        </span>
        <span aria-hidden="true" style={{ color: C.faint, fontSize: 13 }}>{aberta ? '▾' : '▸'}</span>
      </button>
      {aberta && (
        <div style={{ marginTop: 8 }}>
          {acaoGeral}
          {children}
        </div>
      )}
    </div>
  );
}

function Linha({ x, cor, acoes }) {
  return (
    <div data-item-painel={x.id} style={{ padding: '8px 0', borderTop: `1px solid ${C.hair}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
        <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{x.nome}</span>
        <span style={{ fontSize: 12.5, color: cor, fontWeight: 800, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{fmtQ(x.saldo)} {x.unidade}</span>
      </div>
      <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.45, marginTop: 2 }}>
        <b style={{ color: C.text }}>{x.motivo}.</b> {x.detalhe}
      </div>
      <div style={{ display: 'flex', gap: 14, marginTop: 4 }}>{acoes}</div>
    </div>
  );
}

const Mini = ({ onClick, children, cor, ...resto }) => (
  <button onClick={onClick} {...resto} style={{ background: 'none', border: 'none', padding: '3px 0', cursor: 'pointer', fontSize: 12.5, fontWeight: 800, color: cor || C.accent }}>{children}</button>
);

export default function PainelAbastecimento({ analise, onPorNaLista, onEsconder, ocupado }) {
  const [abertas, setAbertas] = useState({ comprar: true, acabando: true, parado: false });
  const [verEscondidos, setVerEscondidos] = useState(false);
  const alternar = (k) => setAbertas((a) => ({ ...a, [k]: !a[k] }));
  const { comprar, acabando, parado, escondido, total } = analise;
  const tudoCerto = !comprar.length && !acabando.length && !parado.length;

  const esconderTodos = () => {
    if (typeof window !== 'undefined' && !window.confirm(`Esconder ${parado.length} item(ns) parado(s)?\n\nEles continuam guardados e voltam quando tu quiseres (botão "Escondidos"). Só saem da lista e dos avisos.`)) return;
    onEsconder(parado.map((x) => x.id), true);
  };

  return (
    <Card data-painel-abastecimento style={{ marginBottom: 14, borderColor: comprar.length ? C.red : C.accent }}>
      <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 3 }}>O que fazer hoje</div>
      <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5 }}>
        {tudoCerto
          ? `Tudo certo: nenhum dos ${total - escondido.length} itens precisa de compra agora.`
          : <>
            {comprar.length > 0 && <><b style={{ color: C.red }}>{comprar.length}</b> pra comprar agora</>}
            {comprar.length > 0 && (acabando.length > 0 || parado.length > 0) && ' · '}
            {acabando.length > 0 && <><b style={{ color: C.amber }}>{acabando.length}</b> acabando</>}
            {acabando.length > 0 && parado.length > 0 && ' · '}
            {parado.length > 0 && <><b style={{ color: C.faint }}>{parado.length}</b> zerados parados (não precisa comprar)</>}
          </>}
      </div>

      <Secao id="comprar" cor={C.red} titulo="Comprar agora" subtitulo="Acabou e faz falta: vende, entra em prato ou tem mínimo." itens={comprar} aberta={abertas.comprar} onAlternar={() => alternar('comprar')}
        acaoGeral={onPorNaLista ? <div data-por-todos style={{ marginBottom: 4 }}><Btn small onClick={() => onPorNaLista(comprar)} disabled={ocupado}>Pôr os {comprar.length} na lista de compras</Btn></div> : null}>
        {comprar.map((x) => (
          <Linha key={x.id} x={x} cor={C.red} acoes={<>
            {onPorNaLista && <Mini data-por-lista onClick={() => onPorNaLista([x])}>+ lista de compras</Mini>}
            <Mini cor={C.faint} data-esconder onClick={() => onEsconder([x.id], true)}>não uso mais</Mini>
          </>} />
        ))}
      </Secao>

      <Secao id="acabando" cor={C.amber} titulo="Vai acabar logo" subtitulo="Ainda tem, mas está no mínimo ou dura poucos dias." itens={acabando} aberta={abertas.acabando} onAlternar={() => alternar('acabando')}
        acaoGeral={onPorNaLista ? <div style={{ marginBottom: 4 }}><Btn small kind="ghost" onClick={() => onPorNaLista(acabando)} disabled={ocupado}>Pôr os {acabando.length} na lista</Btn></div> : null}>
        {acabando.map((x) => (
          <Linha key={x.id} x={x} cor={C.amber} acoes={onPorNaLista ? <Mini data-por-lista onClick={() => onPorNaLista([x])}>+ lista de compras</Mini> : null} />
        ))}
      </Secao>

      <Secao id="parado" cor={C.faint} titulo="Zerado, mas parado" subtitulo="Acabaram, mas nada usa estes itens. Não precisa comprar — só esconder da lista." itens={parado} aberta={abertas.parado} onAlternar={() => alternar('parado')}
        acaoGeral={<div data-esconder-todos style={{ marginBottom: 4 }}><Btn small kind="ghost" onClick={esconderTodos} disabled={ocupado}>Esconder os {parado.length} parados</Btn></div>}>
        {parado.map((x) => (
          <Linha key={x.id} x={x} cor={C.faint} acoes={<Mini cor={C.muted} data-esconder onClick={() => onEsconder([x.id], true)}>esconder</Mini>} />
        ))}
      </Secao>

      {escondido.length > 0 && (
        <div style={{ borderTop: `1px solid ${C.hair}`, marginTop: 10, paddingTop: 8 }}>
          <Mini cor={C.muted} data-ver-escondidos onClick={() => setVerEscondidos((v) => !v)}>{verEscondidos ? 'Fechar' : 'Ver'} escondidos ({escondido.length})</Mini>
          {verEscondidos && escondido.map((x) => (
            <div key={x.id} data-escondido={x.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: `1px solid ${C.hair}`, fontSize: 13 }}>
              <span style={{ minWidth: 0, color: C.muted }}>{x.nome} <span style={{ color: C.faint }}>· {fmtQ(x.saldo)} {x.unidade}</span></span>
              <Mini data-mostrar onClick={() => onEsconder([x.id], false)}>mostrar de novo</Mini>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
