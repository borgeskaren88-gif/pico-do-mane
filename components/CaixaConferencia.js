'use client';
import React, { useState } from 'react';
import { C, Card, Btn, NumInput } from './ui';
import { brl, num } from '../lib/util';

// AS PEÇAS DA CONFERÊNCIA DO CAIXA (a regra mora em lib/caixaConferencia.js).
//
// "Tem sempre fechado com mais e eu acabo não achando aonde está o erro."
// Cada peça aqui responde uma pergunta da caçada: em que forma está a
// diferença? onde olhar primeiro? e, linha por linha, o que o sistema registrou
// pra pôr do lado do relatório da maquininha e do extrato do banco.

const TAB = { fontVariantNumeric: 'tabular-nums' };
const corDif = (d) => (d == null ? C.faint : Math.abs(d) < 0.005 ? C.green : d < 0 ? C.red : C.amber);
const txtDif = (d) => (d == null ? '—' : Math.abs(d) < 0.005 ? 'bateu' : `${d > 0 ? '+' : '−'}${brl(Math.abs(d))}`);

// Uma forma de pagamento: o que o sistema diz, e o campo pro que a maquininha
// (ou o banco) diz. A diferença aparece na hora, como já era na gaveta.
// Às cegas (a equipe fechando), só o campo: nem o sistema, nem se bateu.
export function LinhaConferir({ forma, sistema, valor, onChange, dica, cego = false }) {
  const tem = !cego && String(valor ?? '').trim() !== '';
  const dif = tem ? Math.round((num(valor) - (Number(sistema) || 0)) * 100) / 100 : null;
  const estado = dif == null ? '' : Math.abs(dif) < 0.005 ? 'bateu' : dif < 0 ? 'falta' : 'sobra';
  return (
    <div data-conf-forma={forma} data-estado={estado || undefined} style={{ padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 800 }}>{forma}</div>
          {!cego && <div style={{ fontSize: 11.5, color: C.faint }}>no sistema: <b style={{ color: C.muted, ...TAB }}>{brl(sistema || 0)}</b></div>}
        </div>
        <div style={{ width: 130, flexShrink: 0 }}><NumInput value={valor} onChange={onChange} placeholder={dica} /></div>
      </div>
      {dif != null && (
        <div style={{ fontSize: 12.5, fontWeight: 800, color: corDif(dif), marginTop: 4, textAlign: 'right' }}>
          {estado === 'bateu' ? 'Bateu certinho.' : estado === 'falta' ? `Falta ${brl(-dif)}` : `Sobra ${brl(dif)}`}
        </div>
      )}
    </div>
  );
}

// CONTAR POR NOTA. Contar um bolo de notas misturadas é onde mais se erra
// sozinho; separar por valor e digitar quantas tem de cada é o que os
// sistemas de caixa fazem — e a conta da soma fica com o app.
const NOTAS = [200, 100, 50, 20, 10, 5, 2];
export function ContarCedulas({ cedulas, onCedulas }) {
  const total = Math.round((NOTAS.reduce((s, n) => s + n * (Number(cedulas[n]) || 0), 0) + num(cedulas.moedas)) * 100) / 100;
  const set = (k) => (v) => onCedulas({ ...cedulas, [k]: v });
  return (
    <div data-cedulas style={{ background: C.panel2, borderRadius: 12, padding: '10px 12px', marginTop: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 8 }}>
        {NOTAS.map((n) => (
          <label key={n} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: C.muted, minWidth: 0 }}>
            <span style={{ flexShrink: 0, fontWeight: 800, color: C.text, minWidth: 34 }}>R$ {n}</span>
            <input data-nota={n} inputMode="numeric" value={cedulas[n] ?? ''} onChange={(e) => set(n)(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="0"
              style={{ width: '100%', minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 8, color: C.text, padding: '6px 8px', fontSize: 14 }} />
          </label>
        ))}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: C.muted, minWidth: 0, gridColumn: 'span 2' }}>
          <span style={{ flexShrink: 0, fontWeight: 800, color: C.text }}>Moedas R$</span>
          <div style={{ flex: 1, minWidth: 0 }}><NumInput value={cedulas.moedas ?? ''} onChange={set('moedas')} placeholder="0,00" /></div>
        </label>
      </div>
      <div style={{ fontSize: 13, color: C.muted, marginTop: 8 }}>Somando: <b data-cedulas-total style={{ color: C.text, ...TAB }}>{brl(total)}</b></div>
    </div>
  );
}
export const totalCedulas = (cedulas) => Math.round((NOTAS.reduce((s, n) => s + n * (Number(cedulas[n]) || 0), 0) + num(cedulas.moedas)) * 100) / 100;

// A TABELA: forma | sistema | conferido | diferença. É o "Esperado × Conferido"
// dos fechamentos por forma de pagamento.
export function TabelaConferencia({ linhas = [] }) {
  const conferidas = linhas.filter((l) => l && l.dif != null);
  if (!conferidas.length) return null;
  const total = Math.round(conferidas.reduce((s, l) => s + l.dif, 0) * 100) / 100;
  const cel = { padding: '6px 0', fontSize: 13, ...TAB };
  return (
    <div data-tabela-conf style={{ marginTop: 4 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)', gap: '0 8px', fontSize: 10.5, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 800, paddingBottom: 4 }}>
        <span>Forma</span><span style={{ textAlign: 'right' }}>Sistema</span><span style={{ textAlign: 'right' }}>Conferido</span><span style={{ textAlign: 'right' }}>Diferença</span>
      </div>
      {/* Forma sem venda e sem conferência ("Crédito R$ 0,00 · não conferiu") é só ruído. */}
      {linhas.filter((l) => l && (l.dif != null || Number(l.sistema) > 0.005)).map((l) => (
        <div key={l.forma} data-linha-conf={l.forma} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)', gap: '0 8px', borderTop: `1px solid ${C.line}` }}>
          <span style={{ ...cel, fontWeight: 700 }}>{l.forma}</span>
          <span style={{ ...cel, textAlign: 'right', color: C.muted }}>{brl(l.sistema)}</span>
          <span style={{ ...cel, textAlign: 'right', color: l.conferido == null ? C.faint : C.text }}>{l.conferido == null ? 'não conferiu' : brl(l.conferido)}</span>
          <span style={{ ...cel, textAlign: 'right', fontWeight: 800, color: corDif(l.dif) }}>{txtDif(l.dif)}</span>
        </div>
      ))}
      <div data-conf-total style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${C.line}`, padding: '7px 0 0', fontSize: 13.5, fontWeight: 900 }}>
        <span>{Math.abs(total) < 0.005 ? 'No total, bateu' : total > 0 ? 'No total, sobrou' : 'No total, faltou'}</span>
        <span style={{ color: corDif(total), ...TAB }}>{Math.abs(total) < 0.005 ? '✓' : brl(Math.abs(total))}</span>
      </div>
    </div>
  );
}

// ONDE OLHAR PRIMEIRO. As pistas fortes (um valor que bate exatamente com
// alguma coisa) vêm antes; as gerais ficam num tom mais baixo.
export function Pistas({ pistas = [], titulo = 'Onde pode estar a diferença' }) {
  if (!pistas.length) return null;
  return (
    <div data-pistas style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.09em', color: C.faint, textTransform: 'uppercase', marginBottom: 6 }}>{titulo}</div>
      {pistas.map((p, i) => (
        <div key={p.id || i} data-pista={p.tipo} style={{ borderLeft: `3px solid ${p.forte ? C.amber : C.line}`, padding: '6px 0 6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, lineHeight: 1.35, color: p.forte ? C.text : C.muted }}>{p.titulo}</div>
          <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.45, marginTop: 2 }}>{p.detalhe}</div>
          {(p.itens || []).length > 0 && (
            <div style={{ marginTop: 4 }}>
              {p.itens.map((it, j) => (
                <div key={j} data-pista-item style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '3px 0' }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b>{it.rotulo}</b>{it.hora ? <span style={{ color: C.faint }}> · {it.hora}</span> : null}</span>
                  <span style={{ flexShrink: 0, color: C.muted, ...TAB }}>{it.forma ? `${it.forma} ` : ''}{brl(it.valor)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// O EXTRATO: tudo o que mexeu no caixa, na ordem do relógio, com filtro por
// forma. É pra pôr do lado do relatório da maquininha e ir riscando.
export function Extrato({ linhas = [], onApagar = null }) {
  const [filtro, setFiltro] = useState('Todos');
  const formas = ['Todos', 'Dinheiro', 'Pix', 'Crédito', 'Débito', 'Fiado'].filter((f) => f === 'Todos' || linhas.some((l) => (l.formas || []).some((x) => x.forma === f)));
  const visiveis = filtro === 'Todos' ? linhas : linhas.filter((l) => (l.formas || []).some((x) => x.forma === filtro));
  const soma = Math.round(visiveis.reduce((s, l) => s + (l.formas || []).filter((x) => filtro === 'Todos' || x.forma === filtro).reduce((t, x) => t + (Number(x.valor) || 0), 0), 0) * 100) / 100;
  return (
    <div data-extrato>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {formas.map((f) => (
          <button key={f} data-extrato-filtro={f} onClick={() => setFiltro(f)} aria-pressed={filtro === f}
            style={{ border: `1px solid ${filtro === f ? C.accent : C.line}`, background: filtro === f ? `color-mix(in srgb, ${C.accent} 16%, transparent)` : 'transparent', color: filtro === f ? C.text : C.muted, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{f}</button>
        ))}
      </div>
      {visiveis.length === 0 ? <div style={{ fontSize: 13, color: C.faint }}>Nada nessa forma.</div> : visiveis.map((l, i) => (
        <div key={i} data-extrato-linha={l.tipo} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', borderTop: i ? `1px solid ${C.hair}` : 'none', fontSize: 13 }}>
          <span style={{ width: 40, flexShrink: 0, color: C.faint, ...TAB }}>{l.hora || '—'}</span>
          <span style={{ flex: 1, minWidth: 0, color: l.tipo === 'sangria' ? C.red : l.tipo === 'suprimento' || l.tipo === 'abertura' ? C.muted : C.text }}>
            {l.rotulo}
            {onApagar && l.id && (l.tipo === 'sangria' || l.tipo === 'suprimento' || l.tipo === 'troca') && (
              <button onClick={() => onApagar(l.id)} title="Apagar este registro" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 12, padding: '0 0 0 6px' }}>apagar</button>
            )}
          </span>
          <span style={{ flexShrink: 0, textAlign: 'right' }}>
            {(l.formas || []).filter((x) => filtro === 'Todos' || x.forma === filtro).map((x, j) => (
              <div key={j} style={{ ...TAB, color: x.valor < 0 ? C.red : C.text, fontWeight: 700 }}>
                <span style={{ color: C.faint, fontWeight: 600, fontSize: 11.5 }}>{x.forma}{x.parcial ? ' (parcial)' : ''} </span>{x.valor < 0 ? '−' : ''}{brl(Math.abs(x.valor))}
              </div>
            ))}
          </span>
        </div>
      ))}
      {filtro !== 'Todos' && (
        <div data-extrato-soma style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${C.line}`, marginTop: 4, paddingTop: 6, fontSize: 13, fontWeight: 900 }}>
          <span>Soma no {filtro}</span><span style={TAB}>{brl(soma)}</span>
        </div>
      )}
    </div>
  );
}

// TIRAR / PÔR DINHEIRO NA GAVETA (sangria e suprimento) — e a TROCA: o
// cliente manda Pix (ou passa o cartão) e leva em dinheiro. "Cria o botão de
// troca": antes ela virava "Tirar dinheiro" e o Pix sobrava no fim da noite.
const FORMAS_DA_TROCA = ['Pix', 'Crédito', 'Débito'];
export function MovimentoGaveta({ onSalvar, busy }) {
  const [tipo, setTipo] = useState('');
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [forma, setForma] = useState('Pix');
  const salvar = async () => {
    const ok = await onSalvar({ tipo, valor, motivo, ...(tipo === 'troca' ? { forma } : {}) });
    if (ok) { setTipo(''); setValor(''); setMotivo(''); setForma('Pix'); }
  };
  if (!tipo) {
    return (
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <span data-mov-botao="sangria"><Btn kind="ghost" small onClick={() => setTipo('sangria')}>− Tirar dinheiro</Btn></span>
        <span data-mov-botao="suprimento"><Btn kind="ghost" small onClick={() => setTipo('suprimento')}>+ Pôr troco</Btn></span>
        <span data-mov-botao="troca"><Btn kind="ghost" small onClick={() => setTipo('troca')}>⇄ Troca por Pix/cartão</Btn></span>
      </div>
    );
  }
  const troca = tipo === 'troca';
  return (
    <div data-mov-form={tipo} style={{ marginTop: 10, background: C.panel2, borderRadius: 12, padding: '10px 12px' }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: troca ? 2 : 6 }}>{troca ? 'Troca: dinheiro por Pix ou cartão' : tipo === 'sangria' ? 'Tirar dinheiro da gaveta' : 'Pôr troco na gaveta'}</div>
      {troca && (
        <>
          <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.45, marginBottom: 8 }}>O cliente paga no Pix (ou no cartão) e leva o valor em dinheiro. Sai da gaveta e entra no {forma}: não vira sobra nem falta.</div>
          <div data-troca-forma style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {FORMAS_DA_TROCA.map((f) => (
              <button key={f} data-troca-opcao={f} onClick={() => setForma(f)} aria-pressed={forma === f}
                style={{ border: `1px solid ${forma === f ? C.accent : C.line}`, background: forma === f ? `color-mix(in srgb, ${C.accent} 16%, transparent)` : 'transparent', color: forma === f ? C.text : C.muted, borderRadius: 999, padding: '6px 13px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{f}</button>
            ))}
          </div>
        </>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ width: 120 }}><NumInput value={valor} onChange={setValor} placeholder="valor" /></div>
        <input data-mov-motivo value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, 60))} placeholder={troca ? 'quem? (opcional)' : tipo === 'sangria' ? 'pra quê? (gelo, motoboy…)' : 'de onde veio?'}
          style={{ flex: '1 1 160px', minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 10, color: C.text, padding: '9px 10px', fontSize: 14 }} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <Btn small onClick={salvar} disabled={busy}>Registrar</Btn>
        <Btn kind="ghost" small onClick={() => setTipo('')}>Cancelar</Btn>
      </div>
    </div>
  );
}

// O PADRÃO: nas últimas noites conferidas, a diferença mora sempre na mesma
// forma? Se o Pix sobra toda noite, a caçada começa pelo Pix.
export function PadraoDiferencas({ padrao }) {
  if (!padrao || padrao.noites < 2) return null;
  const p = padrao.principal;
  const bateram = padrao.noites - padrao.sobras - padrao.faltas;
  const noitesTxt = (n) => `${n} ${n === 1 ? 'noite' : 'noites'}`;
  return (
    <Card data-padrao-caixa style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>As últimas {padrao.noites} noites conferidas</div>
      <div style={{ fontSize: 14, marginTop: 6, lineHeight: 1.5 }}>
        {padrao.sobras ? <>Em <b style={{ color: C.amber }}>{noitesTxt(padrao.sobras)}</b> sobrou ({brl(padrao.somaSobra)} no total)</> : 'Em nenhuma sobrou'}
        {' · '}
        {padrao.faltas ? <>em <b style={{ color: C.red }}>{noitesTxt(padrao.faltas)}</b> faltou ({brl(-padrao.somaFalta)})</> : 'em nenhuma faltou'}
        {bateram > 0 ? <> · em {noitesTxt(bateram)} o total bateu</> : null}.
      </div>
      {p && (
        <div style={{ fontSize: 13, color: C.muted, marginTop: 4, lineHeight: 1.5 }}>
          Onde a diferença mais aparece: <b style={{ color: C.text }}>{p.forma}</b> — {[p.sobras ? `sobrou em ${p.sobras}` : '', p.faltas ? `faltou em ${p.faltas}` : ''].filter(Boolean).join(' e ')} das {padrao.noites} noites{bateram > 0 && p.sobras + p.faltas > padrao.sobras + padrao.faltas ? ', mesmo quando o total bateu' : ''}. A caçada começa por ali.
        </div>
      )}
    </Card>
  );
}
