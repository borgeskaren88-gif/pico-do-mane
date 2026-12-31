'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { C } from './ui';
import { brl, pctBR } from '../lib/util';
import { compararVendas } from '../lib/vendasPeriodo';

const PERIODOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['mes', 'Este mês']];
const SEM_VENDA = { hoje: 'Ainda sem venda hoje', ontem: 'Ontem não teve venda', mes: 'Ainda sem venda neste mês' };
const LEMBRA = 'picoos-dash-vendas';

// O CARTÃO DE VENDAS, LOGO ACIMA DA META: quanto vendeu e se está subindo ou
// descendo. A conta (e com o que se compara) está em lib/vendasPeriodo.
export default function VendasPeriodo({ vendas = [], mostrar = true, onAbrir }) {
  const [periodo, setPeriodo] = useState('mes');
  useEffect(() => {
    try { const p = localStorage.getItem(LEMBRA); if (PERIODOS.some(([k]) => k === p)) setPeriodo(p); } catch { /* ignora */ }
  }, []);
  const escolher = (p) => { setPeriodo(p); try { localStorage.setItem(LEMBRA, p); } catch { /* ignora */ } };

  // A hora entra na conta ("até esta hora"), então ela refaz a cada minuto.
  const minuto = Math.floor(Date.now() / 60000);
  const r = useMemo(() => compararVendas({ vendas, periodo, agora: minuto * 60000 + 59999 }), [vendas, periodo, minuto]);

  return (
    <div data-card="vendas-periodo" style={{ background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 18, boxShadow: C.cardShadow, padding: 12, marginBottom: 12 }}>
      <div role="group" aria-label="Período das vendas" style={{ display: 'flex', gap: 4, background: C.panel2, borderRadius: 12, padding: 4 }}>
        {PERIODOS.map(([k, rot]) => {
          const on = k === periodo;
          return (
            <button key={k} data-periodo={k} aria-pressed={on} onClick={() => escolher(k)}
              style={{ flex: 1, minWidth: 0, minHeight: 40, border: 'none', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800, whiteSpace: 'nowrap', background: on ? C.accent : 'transparent', color: on ? C.onAccent : C.muted }}>
              {rot}
            </button>
          );
        })}
      </div>
      <button onClick={onAbrir} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '12px 4px 2px', cursor: 'pointer', color: C.text, fontFamily: 'inherit' }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>Vendas</div>
        <div data-vendas-total style={{ fontSize: 28, fontWeight: 900, marginTop: 2, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{mostrar ? brl(r.total) : 'R$ ••••'}</div>
        <div data-vendas-quando style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>
          {!mostrar ? '•• vendas' : r.qtd > 0 ? `${r.qtd} ${r.qtd === 1 ? 'venda' : 'vendas'}` : SEM_VENDA[periodo]} · {r.quando}
        </div>
        {r.qtd > 0 && r.comparacoes.map((c) => <Comparacao key={c.rotulo} c={c} total={r.total} />)}
        {r.qtd > 0 && !r.comparacoes.length && <div style={{ fontSize: 13, color: C.faint, marginTop: 6 }}>Ainda não tem período anterior pra comparar</div>}
      </button>
    </div>
  );
}

function Comparacao({ c, total }) {
  const dif = c.vs == null ? total - c.total : c.vs;
  const cor = dif > 0 ? C.green : dif < 0 ? C.red : C.muted;
  const texto = dif === 0 ? 'igual' : c.vs == null ? 'acima' : pctBR(Math.abs(c.vs));
  return (
    <div data-vendas-vs={dif > 0 ? 'subindo' : dif < 0 ? 'descendo' : 'igual'} style={{ fontSize: 13.5, color: C.muted, marginTop: 6, lineHeight: 1.4 }}>
      <b style={{ color: cor, fontWeight: 800 }}>
        {dif !== 0 && <span role="img" aria-label={dif > 0 ? 'subindo' : 'descendo'}>{dif > 0 ? '▲' : '▼'} </span>}{texto}
      </b>{' '}vs {c.rotulo}
    </div>
  );
}
