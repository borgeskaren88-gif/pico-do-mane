'use client';
import React, { useMemo, useState } from 'react';
import { C, Card, Btn, Field, TextInput, NumInput, Select } from './ui';
import { brl, num, uid, todayISO, ymOf, fmtDate, mesLabel, limparNome, CATEGORIAS_DESPESA } from '../lib/util';
import { lerContasFixas, sugerirContasFixas, atualizarAbertas, vencimentoNoMes, mesSeguinte, totalPorMes, valorTxt as emTexto } from '../lib/contasFixas';

// A LISTA DAS CONTAS QUE VOLTAM TODO MÊS.
//
// Ela escreve uma vez; todo dia 1º o sistema põe cada uma em "Contas em aberto",
// logo ali embaixo. As que já se repetem nas despesas dela aparecem como
// sugestão, com valor e dia preenchidos — é conferir e tocar em criar. Nenhuma
// entra sem esse toque: a internet já foi R$ 149,90 e depois R$ 89,90, e só ela
// sabe qual é a certa.
const vazio = () => ({ id: '', nome: '', categoria: '', valor: '', dia: '10' });
const mudo = { background: 'none', border: 'none', color: C.muted, fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: '6px 4px' };

export default function ContasFixas({ config, compras = [], despesas = [], onSalvar }) {
  const hoje = todayISO();
  const ym = ymOf(hoje);
  const cfg = useMemo(() => lerContasFixas(config), [config]);
  const sugestoes = useMemo(() => sugerirContasFixas(despesas, config, hoje), [despesas, config, hoje]);
  const [aberto, setAberto] = useState(null); // null = o sistema decide
  const [form, setForm] = useState(null);
  const [mexidas, setMexidas] = useState({}); // o que ela mudou nas sugestões
  const mostra = aberto == null ? (sugestoes.length > 0 || !cfg.lista.length) : aberto;

  const primeiraDe = (dia) => {
    const deste = vencimentoNoMes(dia, ym);
    return deste >= hoje ? ym : mesSeguinte(ym);
  };
  const linhas = sugestoes.map((s) => ({ ...s, valorTxt: emTexto(s.valor), diaTxt: String(s.dia), marcada: true, ...(mexidas[s.chave] || {}) }));
  const mexer = (chave, campo, v) => setMexidas((m) => ({ ...m, [chave]: { ...(m[chave] || {}), [campo]: v } }));
  const boa = (l) => num(l.valorTxt) > 0 && Number(l.diaTxt) >= 1 && Number(l.diaTxt) <= 31;
  const escolhidas = linhas.filter((l) => l.marcada && boa(l));

  const criarEscolhidas = () => {
    if (!escolhidas.length) return;
    onSalvar({ ...cfg, lista: [...cfg.lista, ...escolhidas.map((l) => ({ id: uid(), nome: l.nome, categoria: l.categoria, valor: num(l.valorTxt), dia: Number(l.diaTxt), desde: l.desde }))] });
    setMexidas({}); setAberto(true);
  };
  const naoE = (chave) => onSalvar({ ...cfg, ignoradas: [...cfg.ignoradas, chave] });

  const pode = form && limparNome(form.nome) && form.categoria && num(form.valor) > 0 && Number(form.dia) >= 1 && Number(form.dia) <= 31;
  const salvar = () => {
    if (!pode) return;
    const dados = { nome: limparNome(form.nome), categoria: form.categoria, valor: num(form.valor), dia: Math.floor(Number(form.dia)) };
    if (form.id) {
      const lista = cfg.lista.map((f) => (f.id === form.id ? { ...f, ...dados } : f));
      const nova = lista.find((f) => f.id === form.id);
      onSalvar({ ...cfg, lista }, atualizarAbertas(compras, nova, hoje));
    } else {
      onSalvar({ ...cfg, lista: [...cfg.lista, { id: uid(), ...dados, desde: primeiraDe(dados.dia) }] });
    }
    setForm(null);
  };
  const tirar = (f) => {
    if (typeof window !== 'undefined' && !window.confirm(`Parar de criar "${f.nome}" todo mês?\n\nO que já foi criado continua em Contas a Pagar.`)) return;
    onSalvar({ ...cfg, lista: cfg.lista.filter((x) => x.id !== f.id) });
  };

  const formulario = form && (
    <div data-form-fixa style={{ borderTop: `1px solid ${C.hair}`, marginTop: 12, paddingTop: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>{form.id ? 'Mudar conta fixa' : 'Nova conta fixa'}</div>
      <Field label="Nome da conta"><TextInput value={form.nome} onChange={(v) => setForm((f) => ({ ...f, nome: v }))} placeholder="Internet, Aluguel, Salário…" /></Field>
      <Field label="Tipo de despesa"><Select value={form.categoria} onChange={(v) => setForm((f) => ({ ...f, categoria: v }))} options={CATEGORIAS_DESPESA} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Valor por mês (R$)"><NumInput value={form.valor} onChange={(v) => setForm((f) => ({ ...f, valor: v }))} /></Field>
        <Field label="Vence todo dia"><NumInput value={form.dia} placeholder="10" onChange={(v) => setForm((f) => ({ ...f, dia: v.replace(/\D/g, '').slice(0, 2) }))} /></Field>
      </div>
      <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginBottom: 12 }}>
        {form.id
          ? 'A conta deste mês muda junto, se ainda estiver em aberto. O que já foi pago não muda.'
          : pode ? <>A primeira vence em <b style={{ color: C.text }}>{fmtDate(vencimentoNoMes(Number(form.dia), primeiraDe(Number(form.dia))))}</b>.</> : 'Dia 31 em mês curto vence no último dia.'}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn small disabled={!pode} onClick={salvar}>Salvar</Btn>
        <Btn small kind="ghost" onClick={() => setForm(null)}>Cancelar</Btn>
      </div>
    </div>
  );

  return (
    <Card data-contas-fixas style={{ marginBottom: 14 }}>
      <button type="button" onClick={() => setAberto(!mostra)} aria-expanded={mostra}
        style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text, textAlign: 'left', fontFamily: 'inherit' }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 800 }}>Contas fixas</span>
          <span style={{ display: 'block', fontSize: 13, color: C.muted, marginTop: 3 }}>
            {cfg.lista.length ? `${cfg.lista.length} ${cfg.lista.length === 1 ? 'conta' : 'contas'} · ${brl(totalPorMes(config))} por mês` : 'As contas que voltam todo mês'}
          </span>
        </span>
        <span aria-hidden="true" style={{ color: C.muted, flexShrink: 0 }}>{mostra ? '▾' : '▸'}</span>
      </button>

      {mostra && (
        <>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginTop: 10 }}>
            Todo dia 1º o sistema cria estas contas em aberto, com o vencimento certo. Elas só entram em Despesas quando tu marcas como paga.
          </div>

          {cfg.lista.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {[...cfg.lista].sort((a, b) => a.dia - b.dia || a.nome.localeCompare(b.nome, 'pt-BR')).map((f) => (
                <div key={f.id} data-fixa={f.nome} style={{ borderTop: `1px solid ${C.hair}`, padding: '10px 0 4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{f.nome}</div>
                      <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>
                        Todo dia {f.dia}{f.desde > ym ? ` · começa em ${mesLabel(f.desde)}` : ''}
                      </div>
                    </div>
                    <div style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{brl(f.valor)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                    <button type="button" style={mudo} onClick={() => setForm({ id: f.id, nome: f.nome, categoria: f.categoria, valor: emTexto(f.valor), dia: String(f.dia) })}>Mudar</button>
                    <button type="button" style={mudo} onClick={() => tirar(f)}>Tirar</button>
                  </div>
                  {form && form.id === f.id && formulario}
                </div>
              ))}
            </div>
          )}

          {linhas.length > 0 && (
            <div data-sugestoes-fixas style={{ borderTop: `1px solid ${C.hair}`, marginTop: 10, paddingTop: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 800 }}>{linhas.length === 1 ? 'Achei 1 conta que se repete' : `Achei ${linhas.length} contas que se repetem`} nas tuas despesas</div>
              <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginTop: 3, marginBottom: 6 }}>O valor é o do último lançamento. Confere, muda o que precisar e desmarca o que não quiser agora.</div>
              {linhas.map((l) => (
                <div key={l.chave} data-sugestao={l.nome} style={{ borderTop: `1px solid ${C.hair}`, padding: '10px 0', opacity: l.marcada ? 1 : 0.55 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                      <input type="checkbox" checked={l.marcada} onChange={(e) => mexer(l.chave, 'marcada', e.target.checked)} style={{ width: 20, height: 20, flexShrink: 0, accentColor: C.accent }} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontWeight: 700, fontSize: 14.5 }}>{l.nome}</span>
                        <span style={{ display: 'block', fontSize: 12, color: C.muted }}>{l.categoria}</span>
                      </span>
                    </label>
                    <button type="button" style={{ ...mudo, flexShrink: 0 }} onClick={() => naoE(l.chave)}>Não é fixa</button>
                  </div>
                  {l.marcada && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
                      <label style={{ fontSize: 12, color: C.muted }}>Valor (R$)<NumInput value={l.valorTxt} onChange={(v) => mexer(l.chave, 'valorTxt', v)} /></label>
                      <label style={{ fontSize: 12, color: C.muted }}>Todo dia<NumInput value={l.diaTxt} placeholder="10" onChange={(v) => mexer(l.chave, 'diaTxt', v.replace(/\D/g, '').slice(0, 2))} /></label>
                    </div>
                  )}
                </div>
              ))}
              <Btn small disabled={!escolhidas.length} onClick={criarEscolhidas}>
                {escolhidas.length === 1 ? 'Criar esta conta fixa' : `Criar ${escolhidas.length} contas fixas · ${brl(escolhidas.reduce((s, l) => s + num(l.valorTxt), 0))}`}
              </Btn>
            </div>
          )}

          {form && !form.id ? formulario : (
            <div style={{ marginTop: 12 }}><Btn small kind="ghost" onClick={() => setForm(vazio())}>+ Outra conta fixa</Btn></div>
          )}
        </>
      )}
    </Card>
  );
}
