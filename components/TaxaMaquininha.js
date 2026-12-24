'use client';
import React, { useState } from 'react';
import { C, Card, Btn, Field, NumInput, TextInput } from './ui';
import { brl, num, pctBR, fmtDate, todayISO } from '../lib/util';
import { lerTaxa, ehTaxa } from '../lib/taxaCartao';

const pc = (n) => pctBR(n, 2);
const paraTxt = (n) => String(n).replace('.', ',');

// A TAXA DA MAQUININHA, na tela do saldo: é aqui que ela sente a falta desse
// dinheiro, então é aqui que ela liga, muda a porcentagem ou desliga.
export default function TaxaMaquininha({ cfg, despesas = [], ancora = null, onLigar, onMudar, onDesligar }) {
  const taxa = lerTaxa(cfg);
  const [mudando, setMudando] = useState(false);
  const [debito, setDebito] = useState(paraTxt(taxa.debito));
  const [credito, setCredito] = useState(paraTxt(taxa.credito));
  const [desde, setDesde] = useState(`${todayISO().slice(0, 7)}-01`);
  const [erro, setErro] = useState('');

  const ler = () => {
    const d = num(debito); const c = num(credito);
    if (!debito.trim() || !credito.trim() || d < 0 || c < 0 || d > 30 || c > 30) { setErro('Escreve as duas taxas em %, tipo 1,37 e 3,15.'); return null; }
    setErro('');
    return { debito: d, credito: c };
  };
  const campos = (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Débito (%)"><NumInput value={debito} onChange={(v) => { setDebito(v); setErro(''); }} placeholder="1,37" /></Field>
      <Field label="Crédito (%)"><NumInput value={credito} onChange={(v) => { setCredito(v); setErro(''); }} placeholder="3,15" /></Field>
    </div>
  );
  const avisoErro = erro && <div data-erro-taxa style={{ fontSize: 13, color: C.red, fontWeight: 700, marginBottom: 10 }}>{erro}</div>;
  const titulo = <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 5 }}>Taxa da maquininha</div>;
  const txt = { fontSize: 13, color: C.muted, lineHeight: 1.5 };

  if (!taxa.ligada) {
    return (
      <Card data-taxa-maquininha style={{ marginBottom: 14 }}>
        {titulo}
        <div style={{ ...txt, marginBottom: 12 }}>
          A venda no cartão entra pelo valor cheio, mas a maquininha fica com uma parte antes de cair no banco.
          O sistema pode descontar <b style={{ color: C.text }}>sozinho</b>, em cada caixa.
        </div>
        {campos}{avisoErro}
        <Btn onClick={() => { const t = ler(); if (t) onLigar(t); }}>Descontar sozinho</Btn>
      </Card>
    );
  }

  const noPeriodo = (Array.isArray(despesas) ? despesas : []).filter((d) => ehTaxa(d) && (!ancora || d.data > ancora.data));
  const total = noPeriodo.reduce((s, d) => s + num(d.valor), 0);
  return (
    <Card data-taxa-maquininha style={{ marginBottom: 14 }}>
      {titulo}
      <div style={txt}>
        O sistema desconta sozinho em cada caixa: <b style={{ color: C.text }}>{pc(taxa.debito)}</b> no débito e{' '}
        <b style={{ color: C.text }}>{pc(taxa.credito)}</b> no crédito.
        {noPeriodo.length > 0 && <> Já descontou <b data-taxa-total style={{ color: C.red, fontVariantNumeric: 'tabular-nums' }}>{brl(total)}</b>{ancora ? <> desde {fmtDate(ancora.data)}</> : null}.</>}
      </div>
      {!mudando ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 11 }}>
          <Btn kind="ghost" small onClick={() => { setDebito(paraTxt(taxa.debito)); setCredito(paraTxt(taxa.credito)); setMudando(true); }}>Mudar a taxa</Btn>
          <Btn kind="ghost" small onClick={() => { if (typeof window === 'undefined' || window.confirm('Parar de descontar a taxa da maquininha? As que já foram descontadas ficam.')) onDesligar(); }}>Parar de descontar</Btn>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          {campos}
          <Field label="Vale a partir de"><TextInput type="date" value={desde} onChange={setDesde} /></Field>
          <div style={{ fontSize: 12, color: C.faint, margin: '-6px 0 12px', lineHeight: 1.5 }}>
            As taxas que já foram descontadas desse dia em diante são refeitas. As de antes ficam como estão.
          </div>
          {avisoErro}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn onClick={() => { const t = ler(); if (t) { onMudar(t, desde); setMudando(false); } }}>Salvar a taxa</Btn>
            <Btn kind="ghost" onClick={() => { setMudando(false); setErro(''); }}>Cancelar</Btn>
          </div>
        </div>
      )}
    </Card>
  );
}
