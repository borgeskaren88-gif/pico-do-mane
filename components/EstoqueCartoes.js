'use client';
import React, { useMemo, useState } from 'react';
import { C, TextInput, Icone } from './ui';
import MicBtn from './MicBtn';
import { num, CATEGORIAS_PRODUTO } from '../lib/util';
import { desenhoDoItem, desenhoDaCategoria } from '../lib/iconesEstoque';
import IlustracaoItem from './IlustracaoItem';

// Encolhe a foto pra um quadrado de 256px (JPEG): 130 itens com foto não podem
// pesar o app inteiro. Corta do centro, como app de mercado.
function encolherFoto(arquivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      try {
        const lado = Math.min(img.width, img.height);
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
        resolve(c.toDataURL('image/jpeg', 0.72));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem')); };
    img.src = url;
  });
}

// O ESTOQUE EM CARTÕES — a vitrine, como app de mercado.
//
// "E se fosse algo assim?" Cartões com ícone, o que falta em destaque e um botão
// de um toque ("+ lista") no lugar de abrir o item pra achar a ação. A urgência
// vem primeiro: o que acabou nunca fica atrás de um menu. A lista de baixo
// (visão "Lista") continua inteira, com entrada, saída, contagem e edição — tocar
// no cartão leva pra lá.
const fmtQ = (v) => Number(Number(num(v)).toFixed(2)).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const ORDEM = { comprar: 0, acabando: 1, ok: 2, parado: 3 };
const SELO = { comprar: ['COMPRAR', C.red], acabando: ['ACABANDO', C.amber], parado: ['PARADO', C.faint], ok: ['', C.green] };

export default function EstoqueCartoes({ itens = [], analise, naLista = new Set(), pendentesNaLista = 0, onPorNaLista, onVerLista, onAbrir, onFoto }) {
  const [categoria, setCategoria] = useState('');
  const [status, setStatus] = useState('');
  const [busca, setBusca] = useState('');
  const [enviando, setEnviando] = useState('');
  const escolherFoto = async (it, arquivo) => {
    if (!arquivo || !onFoto) return;
    setEnviando(it.id);
    try { await onFoto(it, await encolherFoto(arquivo)); } catch { /* ignora: fica como estava */ } finally { setEnviando(''); }
  };

  const ativos = useMemo(() => itens.filter((it) => it && !it.arquivado).map((it) => {
    const a = analise.nivelDe.get(it.id);
    return { it, nivel: a ? a.nivel : 'ok', info: a || null };
  }), [itens, analise]);

  const categorias = useMemo(() => {
    const m = new Map();
    for (const { it, nivel } of ativos) {
      const c = it.categoria || 'Outros';
      if (!m.has(c)) m.set(c, { nome: c, n: 0, urg: 0 });
      const x = m.get(c); x.n += 1; if (nivel === 'comprar') x.urg += 1;
    }
    return [...m.values()].sort((a, b) => (CATEGORIAS_PRODUTO.indexOf(a.nome) + 99 * (CATEGORIAS_PRODUTO.includes(a.nome) ? 0 : 1)) - (CATEGORIAS_PRODUTO.indexOf(b.nome) + 99 * (CATEGORIAS_PRODUTO.includes(b.nome) ? 0 : 1)));
  }, [ativos]);

  const contagem = useMemo(() => {
    const c = { comprar: 0, acabando: 0, parado: 0 };
    for (const { nivel } of ativos) if (c[nivel] != null) c[nivel] += 1;
    return c;
  }, [ativos]);

  const visiveis = useMemo(() => {
    const f = busca.trim().toLowerCase();
    return ativos
      .filter(({ it, nivel }) => (!categoria || (it.categoria || 'Outros') === categoria) && (!status || nivel === status) && (!f || (it.nome || '').toLowerCase().includes(f)))
      .sort((a, b) => (ORDEM[a.nivel] - ORDEM[b.nivel]) || (a.it.nome || '').localeCompare(b.it.nome || '', 'pt-BR'));
  }, [ativos, categoria, status, busca]);

  return (
    <div data-cartoes>
      {/* A BUSCA, com microfone, e o carrinho (a Lista de Compras) sempre à vista. */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}><TextInput value={busca} onChange={setBusca} placeholder="Procurar produto…" /></div>
        <MicBtn value={busca} onChange={setBusca} />
        {onVerLista && (
          <button data-carrinho onClick={onVerLista} aria-label="Abrir a Lista de Compras" style={{ flexShrink: 0, border: `1px solid ${C.line}`, background: C.panel, color: C.text, borderRadius: 12, padding: '9px 12px', fontSize: 14, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <Icone nome="carrinho" style={{ marginRight: 4 }} /><span data-carrinho-n style={{ color: pendentesNaLista > 0 ? C.accent : C.faint }}>{pendentesNaLista}</span>
          </button>
        )}
      </div>

      {/* QUANTOS DE CADA: um toque filtra. */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 12, paddingBottom: 2 }}>
        {[['', 'Tudo', ativos.length, C.accent], ['comprar', 'Comprar', contagem.comprar, C.red], ['acabando', 'Acabando', contagem.acabando, C.amber], ['parado', 'Parados', contagem.parado, C.faint]]
          .filter(([v, , n]) => v === '' || n > 0 || status === v)
          .map(([v, rot, n, cor]) => (
            <button key={v || 'tudo'} data-status={v || 'tudo'} onClick={() => setStatus(v)} aria-pressed={status === v} style={{ flexShrink: 0, border: `1px solid ${status === v ? cor : C.line}`, background: status === v ? cor : 'transparent', color: status === v ? (cor === C.amber || cor === C.green ? '#06101F' : C.onAccent) : C.muted, borderRadius: 999, padding: '6px 13px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>{rot} <span style={{ opacity: 0.8 }}>{n}</span></button>
          ))}
      </div>

      {/* AS CATEGORIAS, em quadradinhos com ícone. */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 14, paddingBottom: 4 }}>
        {[{ nome: '', n: ativos.length, urg: contagem.comprar }, ...categorias].map((c) => {
          const sel = categoria === c.nome;
          return (
            <button key={c.nome || 'todas'} data-categoria={c.nome || 'todas'} onClick={() => setCategoria(c.nome)} aria-pressed={sel} style={{ flex: '0 0 auto', width: 84, border: `1px solid ${sel ? C.accent : C.cardBorder}`, background: sel ? `color-mix(in srgb, ${C.accent} 14%, transparent)` : C.panel, borderRadius: 14, padding: '10px 6px 8px', cursor: 'pointer', textAlign: 'center', position: 'relative', boxShadow: C.cardShadow }}>
              <div style={{ display: 'flex', justifyContent: 'center' }}><IlustracaoItem chave={c.nome ? desenhoDaCategoria(c.nome) : 'cesta'} tamanho={44} raio={12} /></div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: sel ? C.accent : C.text, marginTop: 3, overflowWrap: 'anywhere', lineHeight: 1.2 }}>{c.nome || 'Tudo'}</div>
              <div style={{ fontSize: 10.5, color: C.faint }}>{c.n}</div>
              {c.urg > 0 && <span title="Tem item pra comprar" style={{ position: 'absolute', top: 6, right: 7, width: 9, height: 9, borderRadius: 999, background: C.red }} />}
            </button>
          );
        })}
      </div>

      {visiveis.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '26px 10px', border: `1px dashed ${C.line}`, borderRadius: 14, color: C.faint, fontSize: 13 }}>Nenhum item com esses filtros.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {visiveis.map(({ it, nivel, info }) => {
            const [rotSelo, corSelo] = SELO[nivel];
            const jaNaLista = naLista.has(String(it.nome || '').trim().toLowerCase());
            const destaque = nivel === 'comprar' || nivel === 'acabando';
            return (
              <div key={it.id} data-cartao={it.id} data-nivel={nivel} style={{ background: C.panel, border: `1px solid ${nivel === 'comprar' ? C.red : nivel === 'acabando' ? C.amber : C.cardBorder}`, borderRadius: 16, padding: 11, boxShadow: C.cardShadow, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <div style={{ position: 'relative' }}>
                  <div onClick={() => onAbrir && onAbrir(it)} style={{ cursor: 'pointer' }}>
                    {it.foto
                      ? <img data-foto={it.id} src={it.foto} alt={it.nome} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 12, display: 'block' }} />
                      : <span data-icone={desenhoDoItem(it)} style={{ display: 'block' }}><IlustracaoItem chave={desenhoDoItem(it)} largo raio={12} /></span>}
                  </div>
                  {rotSelo && <span data-selo-cartao={nivel} style={{ position: 'absolute', top: 6, left: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: '.05em', color: '#fff', background: corSelo, borderRadius: 999, padding: '2px 8px', pointerEvents: 'none' }}>{rotSelo}</span>}
                  {onFoto && (
                    <label title={it.foto ? 'Trocar a foto' : 'Pôr a minha foto'} data-foto-btn={it.id} style={{ position: 'absolute', right: 6, bottom: 6, width: 30, height: 30, borderRadius: 999, background: 'rgba(255,255,255,.92)', border: '1px solid rgba(0,0,0,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,.2)' }}>
                      {enviando === it.id ? '…' : <Icone nome="camera" tam={18} />}
                      <input type="file" accept="image/*" data-foto-input={it.id} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; escolherFoto(it, f); }} style={{ display: 'none' }} />
                    </label>
                  )}
                  {onFoto && it.foto && (
                    <button data-foto-tirar={it.id} title="Voltar pro desenho" onClick={() => onFoto(it, '')} style={{ position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 999, background: 'rgba(255,255,255,.92)', border: '1px solid rgba(0,0,0,.12)', fontSize: 12, fontWeight: 800, cursor: 'pointer', color: '#444', padding: 0 }}>✕</button>
                  )}
                </div>
                <button onClick={() => onAbrir && onAbrir(it)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: 34 }}>{it.nome}</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                    <span style={{ fontSize: 22, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: nivel === 'comprar' ? C.red : nivel === 'acabando' ? C.amber : C.text, lineHeight: 1 }}>{fmtQ(it.saldo)}</span>
                    <span style={{ fontSize: 11.5, color: C.faint }}>{it.unidade}{num(it.minimo) > 0 ? ` · mín. ${fmtQ(it.minimo)}` : ''}</span>
                  </div>
                  {info && info.motivo && nivel !== 'ok' && <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.35 }}>{info.motivo}</div>}
                </button>
                {onPorNaLista && (
                  <div style={{ marginTop: 'auto' }}>
                    <button data-mais-lista={it.id} disabled={jaNaLista} onClick={() => onPorNaLista([it])} style={{ width: '100%', border: jaNaLista ? `1px solid ${C.line}` : 'none', background: jaNaLista ? 'transparent' : (destaque ? C.accent : C.panel2), color: jaNaLista ? C.green : (destaque ? C.onAccent : C.text), borderRadius: 10, padding: '8px 6px', fontSize: 13, fontWeight: 800, cursor: jaNaLista ? 'default' : 'pointer' }}>
                      {jaNaLista ? '✓ na lista' : '+ lista'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
