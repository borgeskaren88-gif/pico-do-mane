'use client';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { C, Card, Btn, Field, NumInput, TextInput, Select } from './ui';
import { brl, num, uid, fmtDate, limparNome, CATEGORIAS_DESPESA, FONTES_RECEITA, paraCampo } from '../lib/util';

// LANÇAR O QUE ESQUECI — direto na tela do saldo.
//
// "Eu não quero contar antes de lançar o que não foi lançado, quero ter a opção
// de lançar algo que esqueci quando revejo minhas notas."
//
// A ordem natural é: rever as notas, lançar o que faltou, ver o número mudar
// e SÓ DEPOIS contar o dinheiro pra conferir. Antes, esta tela só oferecia
// contar — e lançar era ir até Finanças → Despesas, de onde não se via o saldo.
// Aqui o formulário fica aberto entre um lançamento e outro (quem revisa
// caderno lança vários seguidos) e o número lá em cima muda a cada um.
export default function LancarEsquecido({ receitas = [], despesas = [], onReceitas, onDespesas, hoje, pedido = null }) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState('despesa');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState('');
  const [data, setData] = useState(hoje);
  const [erro, setErro] = useState('');
  const [feitos, setFeitos] = useState([]);       // o que já lançou nesta sessão

  // Outra parte da tela pediu pra lançar algo ("Lançar o que repassei"): abre já
  // preenchido e traz o formulário pra frente dela.
  const caixaRef = useRef(null);
  useEffect(() => {
    if (!pedido) return;
    setAberto(true); setTipo(pedido.tipo || 'despesa'); setCategoria(''); setErro('');
    setValor(pedido.valor || ''); setDescricao(pedido.descricao || ''); setData(hoje);
    const t = setTimeout(() => { const el = caixaRef.current; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 80);
    return () => clearTimeout(t);
  }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  const ehDespesa = tipo === 'despesa';
  const lista = ehDespesa ? despesas : receitas;
  const aoMudar = ehDespesa ? onDespesas : onReceitas;
  const opcoes = ehDespesa ? CATEGORIAS_DESPESA : FONTES_RECEITA;
  const cor = ehDespesa ? C.red : C.green;

  // Mesmo dia + mesmo valor + mesma descrição: quase sempre é a mesma conta
  // lançada duas vezes (já aconteceu). Avisa — mas deixa lançar mesmo assim.
  const chave = (d) => `${d.data}|${num(d.valor).toFixed(2)}|${limparNome(d.descricao).toLowerCase()}`;
  const parecido = useMemo(() => {
    if (!data || !(num(valor) > 0) || !limparNome(descricao)) return null;
    const k = chave({ data, valor, descricao });
    return (Array.isArray(lista) ? lista : []).find((d) => d && chave(d) === k) || null;
  }, [data, valor, descricao, lista]);

  if (!aoMudar) return null;

  // O aviso de "já existe um igual" aparece AO VIVO, enquanto ela digita; quando
  // ele está na tela o botão diz "Lançar mesmo assim" — então tocar nele lança.
  const lancar = () => {
    if (!(num(valor) > 0)) { setErro('Digita o valor.'); return; }
    if (!categoria) { setErro(ehDespesa ? 'Escolhe a categoria da despesa.' : 'Escolhe a fonte da receita.'); return; }
    if (!data) { setErro('Escolhe a data.'); return; }
    const novo = { id: uid(), criadoEm: new Date().toISOString(), data, categoria, descricao: descricao.trim(), valor: paraCampo(valor).trim(), obs: '' };
    aoMudar([novo, ...(Array.isArray(lista) ? lista : [])]);
    setFeitos((f) => [{ id: novo.id, tipo, data, descricao: novo.descricao || categoria, valor: num(valor) }, ...f].slice(0, 5));
    // Fica aberto pra o próximo: limpa o que muda a cada lançamento, guarda o que se repete.
    setValor(''); setDescricao(''); setErro('');
  };

  if (!aberto) {
    return (
      <Card data-lancar-esquecido style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 5 }}>Esqueci de lançar algo</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 1.5 }}>
          Revendo as notas e achou uma despesa ou entrada que ficou de fora? Lança aqui — o número lá em cima já muda.
          <b style={{ color: C.text }}> Conta o dinheiro só depois</b>, quando tudo estiver lançado.
        </div>
        <Btn onClick={() => setAberto(true)}>+ Lançar o que esqueci</Btn>
      </Card>
    );
  }

  return (
    <Card data-lancar-esquecido style={{ marginBottom: 14, borderColor: cor }}>
      <form ref={caixaRef} onSubmit={(e) => { e.preventDefault(); lancar(); }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>Lançar o que esqueci</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          {[['despesa', 'Saiu dinheiro'], ['receita', 'Entrou dinheiro']].map(([v, rot]) => (
            <button key={v} type="button" data-tipo={v} onClick={() => { setTipo(v); setCategoria(''); setErro(''); }} style={{
              flex: 1, border: `1px solid ${tipo === v ? (v === 'despesa' ? C.red : C.green) : C.line}`, background: tipo === v ? (v === 'despesa' ? C.red : C.green) : 'transparent',
              color: tipo === v ? '#fff' : C.muted, borderRadius: 999, padding: '8px 10px', fontSize: 13, fontWeight: 800, cursor: 'pointer',
            }}>{rot}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Valor (R$)"><NumInput value={valor} onChange={(v) => { setValor(v); setErro(''); }} /></Field>
          <Field label="Data"><TextInput type="date" value={data} onChange={setData} /></Field>
        </div>
        <Field label={ehDespesa ? 'Categoria da despesa' : 'Fonte da receita'}><Select value={categoria} onChange={(v) => { setCategoria(v); setErro(''); }} options={opcoes} /></Field>
        <Field label="Descrição"><TextInput value={descricao} onChange={setDescricao} placeholder={ehDespesa ? 'Fornecedor / item…' : 'Sexta-feira, Sábado…'} /></Field>

        {parecido && (
          <div data-parecido style={{ background: C.raised, border: `1px solid ${C.amber}`, borderRadius: 10, padding: 11, marginBottom: 12 }}>
            <div style={{ fontSize: 12.5, color: C.amber, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>Já existe um igual</div>
            <div style={{ fontSize: 13, color: C.text }}>
              {fmtDate(parecido.data)} · {limparNome(parecido.descricao) || parecido.categoria} · <b style={{ color: cor }}>{brl(num(parecido.valor))}</b>
            </div>
            <div style={{ fontSize: 12, color: C.faint, marginTop: 3 }}>Se for outra conta igual, lança mesmo assim.</div>
          </div>
        )}
        {erro && <div data-erro-lancar style={{ fontSize: 13, color: C.red, fontWeight: 700, marginBottom: 10 }}>{erro}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn type="submit" kind="primary">{parecido ? 'Lançar mesmo assim' : 'Lançar'}</Btn>
          <Btn kind="ghost" onClick={() => { setAberto(false); setErro(''); }}>Fechar</Btn>
        </div>
      </form>

      {feitos.length > 0 && (
        <div data-lancados style={{ marginTop: 12, borderTop: `1px solid ${C.hair}`, paddingTop: 9 }}>
          <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>Lançado agora</div>
          {feitos.map((f) => (
            <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '2px 0', color: C.muted }}>
              <span style={{ minWidth: 0 }}>{fmtDate(f.data)} · {f.descricao}</span>
              <b style={{ color: f.tipo === 'despesa' ? C.red : C.green, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{f.tipo === 'despesa' ? '−' : '+'} {brl(f.valor)}</b>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
