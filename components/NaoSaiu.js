'use client';
import React, { useMemo, useState } from 'react';
import { C, Card, Btn, Icone, QtdInput, inputStyle } from './ui';
import { fmtDate, limparNome, num, numQtd, diaOperacional } from '../lib/util';
import { ehPorcionado, fatorEntre } from '../lib/estoque';
import { vendidosSemFicha, vendidosSemSaldo } from '../lib/naoSaiu';

// VENDEU E NÃO SAIU DO ESTOQUE — e o que fazer com cada um, ali mesmo.
const q = (v) => (Math.round((Number(v) || 0) * 1000) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const linha = { borderTop: `1px solid ${C.hair}`, paddingTop: 10, marginTop: 10 };
const titulo = { fontSize: 13.5, fontWeight: 700, color: C.text, overflowWrap: 'anywhere' };
const texto = { fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginTop: 2 };
const botoes = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 };

function SemFicha({ p, onAcao, fichas, onMontar }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const mandar = async (payload) => {
    if (busy) return;
    setBusy(true); setErro('');
    const j = await onAcao(payload);
    setBusy(false);
    if (!j || !j.ok) setErro((j && j.erro) || 'Não consegui salvar. Tenta de novo.');
  };
  const s = p.sugestao;
  return (
    <div data-sem-ficha={p.cardapioId} style={linha}>
      <div style={titulo}>{limparNome(p.nome)}</div>
      <div style={texto}>Vendeu {q(p.qtd)} em 30 dias e não tem ficha técnica, então não tira nada do estoque.</div>
      <div style={botoes}>
        {s && <Btn small disabled={busy} onClick={() => mandar({ acao: 'fichas', fichas: [...fichas.filter((f) => f.cardapioId !== p.cardapioId), { cardapioId: p.cardapioId, itens: [{ estoqueId: s.id, qtd: '1', unidade: s.unidade || 'un' }] }] })}>Tirar 1 {s.unidade || 'un'} de {limparNome(s.nome)}</Btn>}
        <Btn small kind={s ? 'ghost' : undefined} disabled={busy} onClick={onMontar}>Montar a ficha</Btn>
        <Btn small kind="ghost" disabled={busy} onClick={() => mandar({ acao: 'naoUsaEstoque', cardapioId: p.cardapioId })}>Não usa estoque</Btn>
      </div>
      {erro && <div style={{ ...texto, color: C.red, fontWeight: 700 }}>{erro}</div>}
    </div>
  );
}

function SemSaldo({ x, estoque, onAcao }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  // O MESMO PRODUTO COM DOIS NOMES: um vende e está zerado, o outro tem saldo e
  // nunca sai ("Onion rings" e "Anéis de Cebola"). O nome não denuncia; ela sabe.
  const [outro, setOutro] = useState(null); // null = fechado
  const un = x.item.unidade || 'un';
  const comSaldo = useMemo(
    () => estoque.filter((e) => e.id !== x.item.id && !ehPorcionado(e) && num(e.saldo) > 0 && fatorEntre(un, e.unidade || 'un') != null)
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })),
    [estoque, x.item.id, un],
  );
  const juntar = async () => {
    const alvo = comSaldo.find((e) => e.id === outro);
    if (busy || !alvo) return;
    if (!window.confirm(`Juntar "${limparNome(x.item.nome)}" em "${limparNome(alvo.nome)}"?\n\nFica só "${limparNome(alvo.nome)}", e as fichas passam a tirar dele. Isso não tem desfazer.`)) return;
    setBusy(true); setErro('');
    const j = await onAcao({ acao: 'fundir', principalId: alvo.id, absorvidos: [x.item.id] });
    setBusy(false);
    if (!j || !j.ok || !j.fundidos) setErro((j && j.erro) || 'Não consegui juntar. Tenta de novo.');
  };
  const contar = async () => {
    if (busy || String(v).trim() === '') return;
    setBusy(true); setErro('');
    const j = await onAcao({ acao: 'mov', id: x.item.id, tipo: 'contagem', qtd: numQtd(v) });
    setBusy(false);
    if (!j || !j.ok) setErro((j && j.erro) || 'Não consegui salvar. Tenta de novo.');
  };
  return (
    <div data-sem-saldo={x.item.id} style={linha}>
      <div style={titulo}>{limparNome(x.item.nome)}</div>
      <div style={texto}>
        Vendeu {q(x.qtd)} {un} desde {fmtDate(x.desde)} com o estoque em zero. Conta quanto tem agora, ou lança a compra que faltou (com a data certa, o que já vendeu desconta sozinho).
      </div>
      {ehPorcionado(x.item) ? <div style={texto}>Conta os sacos em <b style={{ color: C.text }}>Contei</b>, no cartão dele aqui embaixo.</div> : (
        <div style={botoes}>
          <div style={{ width: 120 }}><QtdInput value={v} onChange={setV} placeholder="0" /></div>
          <Btn small disabled={busy || String(v).trim() === ''} onClick={contar}>{busy ? 'Salvando…' : `Tem isso (${un})`}</Btn>
          {outro == null && comSaldo.length > 0 && <Btn small kind="ghost" disabled={busy} onClick={() => setOutro('')}>Tenho com outro nome</Btn>}
        </div>
      )}
      {outro != null && (
        <div style={{ marginTop: 8 }}>
          <select value={outro} aria-label="O outro nome" onChange={(e) => setOutro(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
            <option value="">Qual é o mesmo produto?</option>
            {comSaldo.map((e) => <option key={e.id} value={e.id}>{limparNome(e.nome)} (tem {q(num(e.saldo))} {e.unidade})</option>)}
          </select>
          <div style={botoes}>
            <Btn small disabled={busy || !outro} onClick={juntar}>{busy ? 'Juntando…' : 'Juntar os dois'}</Btn>
            <Btn small kind="ghost" disabled={busy} onClick={() => setOutro(null)}>Cancelar</Btn>
          </div>
        </div>
      )}
      {erro && <div style={{ ...texto, color: C.red, fontWeight: 700 }}>{erro}</div>}
    </div>
  );
}

const PRIMEIROS = 4;

export default function NaoSaiu({ vendas = [], fichas = [], cardapio = [], estoque = [], naoUsam = [], onAcao, onMontarFicha }) {
  const [tudo, setTudo] = useState(false);
  const semFicha = useMemo(
    () => vendidosSemFicha({ vendas, fichas, cardapio, estoque, naoUsam, hoje: diaOperacional() }),
    [vendas, fichas, cardapio, estoque, naoUsam],
  );
  const semSaldo = useMemo(() => vendidosSemSaldo(estoque), [estoque]);
  const total = semFicha.length + semSaldo.length;
  // Estoque ou fichas ainda carregando chegam vazios: aí tudo pareceria sem ficha.
  if (!estoque.length || !fichas.length || !total) return null;
  const linhas = [
    ...semSaldo.map((x) => <SemSaldo key={`s${x.item.id}`} x={x} estoque={estoque} onAcao={onAcao} />),
    ...semFicha.map((p) => <SemFicha key={`f${p.cardapioId}`} p={p} fichas={fichas} onAcao={onAcao} onMontar={onMontarFicha} />),
  ];
  return (
    <Card data-nao-saiu style={{ marginBottom: 12, borderColor: C.amber }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: C.amber }}><Icone nome="alerta" style={{ marginRight: 6 }} />Vendeu e não saiu do estoque ({total})</div>
      {tudo ? linhas : linhas.slice(0, PRIMEIROS)}
      {total > PRIMEIROS && <div style={{ marginTop: 12 }}><Btn small kind="ghost" onClick={() => setTudo(!tudo)}>{tudo ? 'Mostrar menos' : `Ver os outros ${total - PRIMEIROS}`}</Btn></div>}
    </Card>
  );
}
