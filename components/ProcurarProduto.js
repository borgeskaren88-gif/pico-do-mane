'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { C, Btn, Icone, NumInput, inputStyle, pageBg } from './ui';
import { brl, num, qtd3, todayISO } from '../lib/util';
import { analisarPrecos } from '../lib/inteligenciaCompras';
import { prepararBusca, procurarProduto, compararPreco, mercadosDela, cotacaoDoMercado } from '../lib/procurarProduto';

// A LUPA DO TOPO (lib/procurarProduto.js): de qualquer tela, um toque, escreve o
// nome e lê quanto tem e quanto custa — sem rolar nada.
//
// Cobre a tela inteira de propósito: no mercado o teclado come metade do
// celular, e o que sobra tem que ser só resposta. Tudo sai do que já está no
// aparelho, então procurar funciona sem sinal.

const ddmm = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const qtd = (v) => qtd3(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const LEMBRA = 'picoos-mercado-onde';

export default function ProcurarProduto({ estoque = [], compras = [], cotacoes = [], onCotacoes, onFechar }) {
  const [texto, setTexto] = useState('');
  const [analise, setAnalise] = useState(null);
  const [aberto, setAberto] = useState('');
  const [guardado, setGuardado] = useState('');
  const campo = useRef(null);

  // A conta dos preços lê centenas de notas: fica pra depois de a tela abrir,
  // senão o teclado demora a subir. A quantidade não espera por ela.
  useEffect(() => {
    const t = setTimeout(() => setAnalise(analisarPrecos({ compras, cotacoes, estoque })), 30);
    return () => clearTimeout(t);
  }, [compras, cotacoes, estoque]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onFechar(); };
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', esc);
    return () => { document.body.style.overflow = antes; window.removeEventListener('keydown', esc); };
  }, [onFechar]);

  const base = useMemo(() => prepararBusca({ estoque, compras, analise: analise || [] }), [estoque, compras, analise]);
  const achados = useMemo(() => procurarProduto(base, texto), [base, texto]);
  const mercados = useMemo(() => mercadosDela(compras, cotacoes), [compras, cotacoes]);
  const digitou = texto.trim().length >= 2;

  const guardar = (p, preco, onde) => {
    onCotacoes([cotacaoDoMercado({ ...p, preco, onde }), ...cotacoes]);
    try { localStorage.setItem(LEMBRA, JSON.stringify({ dia: todayISO(), onde })); } catch { /* sem memória */ }
    setAberto(''); setGuardado(p.chave);
  };
  const mudar = (v) => { setTexto(v); setAberto(''); setGuardado(''); };

  return (
    <div role="dialog" aria-modal="true" aria-label="Procurar produto" data-procurar
      style={{ position: 'fixed', inset: 0, zIndex: 120, background: pageBg, color: C.text, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: 'calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) 10px calc(12px + env(safe-area-inset-left))', borderBottom: `1px solid ${C.line}` }}>
        <div style={{ flex: 1, minWidth: 0, maxWidth: 680, margin: '0 auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            {/* 16px: menos que isso, o iPhone dá zoom sozinho ao tocar. */}
            <input ref={campo} data-procurar-campo autoFocus value={texto} onChange={(e) => mudar(e.target.value)} placeholder="Que produto? ex: coca"
              enterKeyHint="search" autoCorrect="off" autoCapitalize="none" spellCheck="false" onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              style={{ ...inputStyle, fontSize: 17, padding: '12px 44px 12px 14px' }} />
            {texto && (
              <button onClick={() => { mudar(''); campo.current?.focus(); }} aria-label="Apagar o que escrevi" data-procurar-limpar
                style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, background: 'none', border: 'none', color: C.muted, fontSize: 22, cursor: 'pointer' }}>×</button>
            )}
          </div>
          <button onClick={onFechar} data-procurar-fechar style={{ flexShrink: 0, minHeight: 44, background: 'none', border: 'none', color: C.accent, fontSize: 15, fontWeight: 700, cursor: 'pointer', padding: '0 6px' }}>Fechar</button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '0 calc(16px + env(safe-area-inset-right)) calc(40px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left))' }}>
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          {!digitou && <div style={{ fontSize: 14, color: C.muted, lineHeight: 1.5, padding: '18px 0' }}>Escreve o nome e eu mostro quanto tem no estoque e o preço em cada mercado.</div>}
          {achados.map((p) => (
            <Produto key={p.chave} p={p} calculando={!analise} aberto={aberto === p.chave} guardado={guardado === p.chave}
              onAbrir={() => { setAberto(aberto === p.chave ? '' : p.chave); setGuardado(''); }} mercados={mercados} onGuardar={guardar} />
          ))}
          {digitou && !achados.length && analise && (<>
            <div data-procurar-nada style={{ fontSize: 14, color: C.muted, lineHeight: 1.5, padding: '18px 0 4px' }}>Não achei “{texto.trim()}” no estoque nem nas tuas compras.</div>
            <Produto p={{ chave: 'novo', nome: texto.trim(), categoria: '', unidade: 'un', medida: 'un', noEstoque: false, novo: true, precos: [] }} aberto={aberto === 'novo'} guardado={guardado === 'novo'}
              onAbrir={() => { setAberto(aberto === 'novo' ? '' : 'novo'); setGuardado(''); }} mercados={mercados} onGuardar={guardar} />
          </>)}
        </div>
      </div>
    </div>
  );
}

function Produto({ p, calculando, aberto, guardado, onAbrir, mercados, onGuardar }) {
  const pouco = p.noEstoque && (p.saldo <= 0 || (p.minimo > 0 && p.saldo <= p.minimo));
  const por = p.medida === 'un' ? '' : `/${p.medida}`;
  return (
    <div data-produto={p.nome} style={{ padding: '14px 0 6px', borderBottom: `1px solid ${C.line}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ fontSize: 16.5, fontWeight: 800, lineHeight: 1.3, minWidth: 0, overflowWrap: 'anywhere' }}>{p.nome}</div>
        {p.noEstoque && (
          <div data-tem style={{ flexShrink: 0, fontSize: 17, fontWeight: 900, color: p.saldo <= 0 ? C.red : pouco ? C.amber : C.text, fontVariantNumeric: 'tabular-nums' }}>
            {p.saldo <= 0 ? 'Não tem' : `Tem ${qtd(p.saldo)} ${p.unidade}`}
          </div>
        )}
      </div>
      {!p.noEstoque && !p.novo && <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>Não está no estoque</div>}

      {p.precos.slice(0, 4).map((f, i) => (
        <div key={f.fornecedor + f.data} data-preco={f.fornecedor} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14.5, paddingTop: 7 }}>
          <span style={{ minWidth: 0, color: C.muted }}>{f.fornecedor} <span style={{ color: C.faint, fontSize: 12.5 }}>{ddmm(f.data)}</span></span>
          <b style={{ flexShrink: 0, color: i === 0 && p.precos.length > 1 ? C.green : C.text, fontVariantNumeric: 'tabular-nums' }}>{brl(f.unit)}{por && <span style={{ color: C.faint, fontWeight: 400, fontSize: 12.5 }}>{por}</span>}</b>
        </div>
      ))}
      {!p.precos.length && !p.novo && (
        <div style={{ fontSize: 13.5, color: C.muted, paddingTop: 7 }}>
          {calculando ? 'Vendo os preços…' : p.custo > 0 ? `Sem preço recente. Da última vez saiu por ${brl(p.custo)}${por}.` : 'Ainda sem preço.'}
        </div>
      )}

      {aberto ? <PrecoVisto p={p} mercados={mercados} onGuardar={onGuardar} onCancelar={onAbrir} /> : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onAbrir} data-vi-preco style={{ minHeight: 44, background: 'none', border: 'none', color: C.accent, fontSize: 14, fontWeight: 700, padding: 0, cursor: 'pointer' }}>{p.novo ? 'Guardar um preço dele' : 'Comparar o preço daqui'}</button>
          {guardado && <span data-guardado style={{ fontSize: 13, color: C.green, fontWeight: 700 }}>✓ Guardei o preço</span>}
        </div>
      )}
    </div>
  );
}

// Dois campos em vez dos dez da tela de Cotações: o preço da prateleira e onde.
// A resposta (caro ou barato) sai enquanto ela digita, antes de guardar.
function PrecoVisto({ p, mercados, onGuardar, onCancelar }) {
  const [preco, setPreco] = useState('');
  const [onde, setOnde] = useState(() => {
    try { const g = JSON.parse(localStorage.getItem(LEMBRA) || 'null'); return g && g.dia === todayISO() ? g.onde : ''; } catch { return ''; }
  });
  const v = compararPreco(preco, p);
  const cor = v && { bom: C.green, caro: C.red, perto: C.amber, novo: C.muted }[v.nivel];
  const pronto = num(preco) > 0 && onde.trim();
  const un = p.medida === 'un' ? '1 unidade' : `1 ${p.medida}`;
  return (
    <div data-preco-visto style={{ margin: '12px 0 8px' }}>
      <label style={{ display: 'block', fontSize: 13.5, color: C.muted, marginBottom: 6 }}>Preço de {un} (R$)
        <span style={{ display: 'block', marginTop: 6 }}><NumInput value={preco} onChange={setPreco} /></span>
      </label>
      {v && <div data-veredito={v.nivel} style={{ fontSize: 14, fontWeight: 700, color: cor, lineHeight: 1.45, margin: '8px 0 4px' }}>{v.texto}</div>}
      <div style={{ fontSize: 13.5, color: C.muted, margin: '10px 0 6px' }}>Onde?</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {mercados.map((m) => (
          <button key={m} data-mercado={m} aria-pressed={onde === m} onClick={() => setOnde(m)}
            style={{ minHeight: 40, borderRadius: 999, padding: '8px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', border: `1px solid ${onde === m ? C.accent : C.line}`, background: onde === m ? C.accent : 'transparent', color: onde === m ? C.onAccent : C.text }}>{m}</button>
        ))}
      </div>
      <input data-onde value={onde} onChange={(e) => setOnde(e.target.value)} placeholder="ou escreve o nome do mercado" aria-label="Nome do mercado" style={{ ...inputStyle, fontSize: 16 }} />
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <Btn onClick={() => pronto && onGuardar(p, preco, onde.trim())} disabled={!pronto}>Guardar preço</Btn>
        <Btn kind="ghost" onClick={onCancelar}>Cancelar</Btn>
      </div>
    </div>
  );
}

// O mesmo atalho com cara de campo, no topo do Abastecimento.
export function CampoProcurar({ onAbrir }) {
  return (
    <button onClick={onAbrir} data-abrir-procurar="abastecimento"
      style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: 'pointer', color: C.muted, marginBottom: 12, minHeight: 46 }}>
      <Icone nome="busca" tam={18} /> Procurar produto: quanto tem e quanto custa
    </button>
  );
}
