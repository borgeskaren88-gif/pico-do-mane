'use client';
import React, { useState, useEffect } from 'react';
import { C, Icone } from './ui';
import { brl, numQtd } from '../lib/util';
import { PREPARO_MAX } from '../lib/fichaCompleta';

// O PAINEL DA FICHA COMPLETA — a ficha técnica no formato das planilhas:
// ingrediente, quanto vai, custo da unidade, custo na receita e o peso de cada
// um no prato; embaixo, o custo total, o preço, o CMV contra a meta da
// categoria, o lucro e (com os parâmetros da Precificação) a sobra de verdade.
// Os números vêm de lib/fichaCompleta (a mesma régua da Precificação).

const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);
const qtdBonita = (q) => {
  const n = numQtd(q);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000).replace('.', ',');
};
const COR_CMV = { ok: 'green', atencao: 'amber', alto: 'red' };
const COR_SIT = { Ideal: 'green', 'Atenção': 'amber', Abaixo: 'red' };

export default function FichaCompleta({ fc, temParams, onSalvarPreparo }) {
  const [preparo, setPreparo] = useState(fc.preparo || '');
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => { setPreparo(fc.preparo || ''); }, [fc.id, fc.preparo]);
  const mudou = preparo.trim() !== (fc.preparo || '').trim();

  const salvar = async () => {
    if (salvando || !mudou) return;
    setSalvando(true); setSalvo(false);
    const j = await onSalvarPreparo(preparo);
    setSalvando(false);
    if (j && j.ok !== false) setSalvo(true);
  };

  const th = { textAlign: 'right', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em', color: C.faint, fontWeight: 700, padding: '0 0 6px 8px', whiteSpace: 'nowrap' };
  const td = { textAlign: 'right', padding: '6px 0 6px 8px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', borderTop: `1px solid ${C.hair}` };
  const linhaTotal = (rotulo, valor, extra = {}) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '4px 0', fontSize: 14, ...extra.estilo }} {...(extra.attr || {})}>
      <span style={{ flex: 1, minWidth: 0, color: extra.forte ? C.text : C.muted, fontWeight: extra.forte ? 800 : 400 }}>{rotulo}</span>
      <b style={{ fontVariantNumeric: 'tabular-nums', color: extra.cor ? C[extra.cor] : C.text, textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>{valor}</b>
    </div>
  );

  return (
    <div data-ficha-completa={fc.id} style={{ marginTop: 12, borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.accent, fontWeight: 800, marginBottom: 8 }}>
        Ficha técnica completa · {fc.categoria}
      </div>

      {fc.alertas.length > 0 && (
        <div data-alertas-ficha style={{ marginBottom: 10 }}>
          {fc.alertas.map((a, i) => (
            <div key={i} data-alerta={a.tipo} style={{ fontSize: 12.5, lineHeight: 1.45, color: a.tipo === 'absurdo' || a.tipo === 'removido' ? C.red : C.amber, fontWeight: 600, marginBottom: 4 }}>
              <Icone nome="alerta" style={{ marginRight: 5 }} />{a.texto}
            </div>
          ))}
        </div>
      )}

      {fc.linhas.length > 0 && (
        <div style={{ overflowX: 'auto', margin: '0 -2px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: 'left', paddingLeft: 0 }}>Ingrediente</th>
                <th style={th}>Qtd</th>
                <th style={th}>Custo un.</th>
                <th style={th}>Custo</th>
                <th style={th}>%</th>
              </tr>
            </thead>
            <tbody>
              {fc.linhas.map((l) => (
                <tr key={l.estoqueId} data-linha-ficha={l.nome}>
                  <td style={{ ...td, textAlign: 'left', paddingLeft: 0, whiteSpace: 'normal', color: l.absurdo || l.removido ? C.red : C.text, fontWeight: l.absurdo ? 700 : 400 }}>
                    {l.nome}{l.chute && !l.semCusto ? <span title="Unidade da receita não bate com a do estoque" style={{ color: C.amber }}> *</span> : null}
                  </td>
                  <td style={td}>{qtdBonita(l.qtd)} {l.unidade}</td>
                  <td style={{ ...td, color: C.muted, fontSize: 12.5 }}>{l.custoUnit == null ? '—' : `${brl(l.custoUnit)}/${l.porUnid}`}</td>
                  <td style={{ ...td, fontWeight: 700, color: l.semCusto ? C.amber : (l.absurdo ? C.red : C.text) }} data-custo-linha>{l.custo == null ? 'sem custo' : brl(l.custo)}</td>
                  <td style={{ ...td, color: C.faint, fontSize: 12.5 }}>{l.pct == null ? '—' : pct(l.pct)}</td>
                </tr>
              ))}
              {fc.sabores && (
                <tr data-linha-ficha="sabor">
                  <td style={{ ...td, textAlign: 'left', paddingLeft: 0, whiteSpace: 'normal' }}>Sabor <span style={{ color: C.faint, fontSize: 12 }}>(média de {fc.sabores.n}: {brl(fc.sabores.min)} a {brl(fc.sabores.max)})</span></td>
                  <td style={td}>1</td>
                  <td style={{ ...td, color: C.muted }}>—</td>
                  <td style={{ ...td, fontWeight: 700 }}>{brl(fc.sabores.medio)}</td>
                  <td style={{ ...td, color: C.faint, fontSize: 12.5 }}>{pct(fc.sabores.pct)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ marginTop: 10, background: C.panel2, borderRadius: 10, padding: '10px 12px' }}>
        {linhaTotal('Custo do prato (ingredientes)', fc.custo != null ? brl(fc.custo) : `${brl(fc.custoParcial)}+ (incompleto)`, { forte: true, cor: fc.custo != null ? null : 'amber', attr: { 'data-custo-prato': fc.custo ?? '' } })}
        {linhaTotal('Preço no cardápio', fc.preco > 0 ? brl(fc.preco) : 'sem preço', { attr: { 'data-preco-prato': fc.preco } })}
        {fc.cmvPct != null && linhaTotal(
          `CMV (custo ÷ preço)${fc.metaCmv != null ? ` · meta até ${pct(fc.metaCmv)}` : ''}`,
          pct(fc.cmvPct),
          { cor: COR_CMV[fc.cmvSituacao] || null, attr: { 'data-cmv-prato': fc.cmvSituacao || '' } },
        )}
        {fc.lucroBruto != null && linhaTotal('Lucro bruto (preço − ingredientes)', brl(fc.lucroBruto), { cor: fc.lucroBruto > 0 ? null : 'red' })}
        {fc.precoCmv != null && fc.cmvSituacao && fc.cmvSituacao !== 'ok' && linhaTotal(`Preço pra fechar a meta de CMV`, brl(fc.precoCmv), { attr: { 'data-preco-meta': fc.precoCmv } })}

        {fc.conta && fc.preco > 0 && (
          <div data-conta-verdade style={{ marginTop: 8, borderTop: `1px dashed ${C.line}`, paddingTop: 8 }}>
            <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.05em', color: C.faint, fontWeight: 700, marginBottom: 2 }}>A conta de verdade (parâmetros da Precificação)</div>
            {linhaTotal('Impostos', `− ${brl(fc.conta.impostos)}`)}
            {linhaTotal('Taxa do cartão', `− ${brl(fc.conta.cartao)}`)}
            {linhaTotal('Parte dos custos fixos e pró-labore', `− ${brl(fc.conta.rateio)}`)}
            {linhaTotal('Sobra de verdade por venda', `${brl(fc.conta.lucroUn)} (${pct(fc.conta.margem)})`, { forte: true, cor: COR_SIT[fc.conta.situacao], attr: { 'data-sobra': fc.conta.situacao } })}
            <div style={{ fontSize: 12.5, color: C.muted, marginTop: 4, lineHeight: 1.45 }}>
              {fc.conta.situacao === 'Ideal'
                ? <>Dentro da meta de margem da categoria ({pct(fc.conta.metaIdeal)}).</>
                : <>Meta de margem da categoria: {pct(fc.conta.metaIdeal)}.{fc.conta.precoSugerido != null && <> Preço sugerido: <b data-preco-sugerido style={{ color: C.text }}>{brl(fc.conta.precoSugerido)}</b>.</>}</>}
            </div>
          </div>
        )}
        {!temParams && fc.custo != null && fc.preco > 0 && (
          <div style={{ fontSize: 12, color: C.faint, marginTop: 6 }}>Imposto, cartão e custos fixos entram quando os parâmetros da Precificação carregarem.</div>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.muted, fontWeight: 700, marginBottom: 6 }}>Modo de preparo</div>
        <textarea data-preparo value={preparo} rows={4} maxLength={PREPARO_MAX}
          placeholder="Ex.: 1. Fritar a batata a 180 °C por 6 min. 2. Montar na tábua com a calabresa por cima. 3. Finalizar com cheiro-verde."
          onChange={(e) => { setPreparo(e.target.value); setSalvo(false); }}
          style={{ width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 10, padding: '10px 12px', fontSize: 14, lineHeight: 1.45, resize: 'vertical', fontFamily: 'inherit' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
          <button data-salvar-preparo onClick={salvar} disabled={!mudou || salvando}
            style={{ background: mudou ? C.accent : 'transparent', color: mudou ? C.onAccent : C.faint, border: mudou ? 'none' : `1px solid ${C.line}`, borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 800, cursor: mudou ? 'pointer' : 'default' }}>
            {salvando ? 'Salvando…' : 'Salvar modo de preparo'}
          </button>
          {salvo && !mudou && <span style={{ fontSize: 12.5, color: C.green, fontWeight: 700 }}>✓ Salvo</span>}
        </div>
      </div>
    </div>
  );
}
