'use client';
import React, { useMemo, useState } from 'react';
import { C, Card, Btn, Icone, inputStyle } from './ui';
import { brl, num, numQtd, limparNome, diaOperacional } from '../lib/util';
import { ingredientesApagados, qtdNaUnidadeDoItem, conversaoDaReceita, sugerirItemEstoque } from '../lib/estoque';
import { vendidosNoPeriodo } from '../lib/naoSaiu';

// FICHA QUE PEDE UM INGREDIENTE QUE JÁ NÃO EXISTE.
//
// O gelo foi apagado do estoque e cadastrado de novo. Pro sistema, o novo é
// outro item: oito bebidas continuaram pedindo o gelo velho, que não existe.
// A venda não baixava gelo nenhum e o custo da bebida saía R$ 6 menor.
//
// Aqui ela vê os produtos afetados (é por eles que reconhece qual era o
// ingrediente), escolhe o item certo uma vez, e troca em todas as fichas.
const qtdTxt = (q) => String(Math.round(numQtd(q) * 1000) / 1000).replace('.', ',');

// O palpite. Do ingrediente apagado não sobrou nem o nome, mas quando um produto
// é SÓ ele ("Gelo - Pacote"), o nome do produto entrega. Só vale se a unidade da
// ficha conversa com a do item.
function palpite(g, estoque) {
  const u = g.usos.find((x) => x.sozinho);
  const s = u && sugerirItemEstoque(u.nome, estoque);
  return s && g.usos.every((x) => conversaoDaReceita(x.unidade, s.item).ok) ? s.item.id : '';
}

function Grupo({ g, estoque, vendidos, onAcao }) {
  const sugerido = useMemo(() => palpite(g, estoque), [g, estoque]);
  const [escolha, setPara] = useState(null);
  const para = escolha == null ? sugerido : escolha;
  const vendeu = g.usos.reduce((s, u) => s + (vendidos.get(u.cardapioId)?.qtd || 0), 0);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const item = estoque.find((e) => e.id === para);
  const n = g.usos.length;

  // Unidade que não conversa: "1000 g" de um item em "un" sem conteúdo baixaria
  // mil unidades. Melhor travar aqui do que descobrir no estoque.
  const semConversa = item ? g.usos.filter((u) => !conversaoDaReceita(u.unidade, item).ok) : [];

  const mandar = async (destino) => {
    if (busy) return;
    if (!destino && !window.confirm(`Tirar esse ingrediente ${n === 1 ? 'da ficha' : `das ${n} fichas`}?\n\nUsa isso só se ele não é mais usado.`)) return;
    setBusy(true); setErro('');
    const j = await onAcao({ acao: 'trocarIngrediente', de: g.estoqueId, para: destino });
    setBusy(false);
    if (!j || !j.ok) setErro((j && j.erro) || 'Não consegui trocar. Tenta de novo.');
  };

  return (
    <div data-ingrediente-apagado={g.estoqueId} style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 12, marginTop: 12 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: C.text }}>{n === 1 ? '1 produto pede' : `${n} produtos pedem`} o mesmo ingrediente apagado:</div>
      {vendeu > 0 && <div style={{ fontSize: 12.5, color: C.amber, fontWeight: 700, marginTop: 3 }}>{vendeu === 1 ? 'Vendeu 1' : `Vendeu ${Math.round(vendeu)}`} em 30 dias sem tirar esse ingrediente do estoque.</div>}
      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginTop: 4 }}>
        {g.usos.map((u) => {
          const conv = item && conversaoDaReceita(u.unidade, item).ok ? qtdNaUnidadeDoItem(u.qtd, u.unidade, item) : null;
          return (
            <div key={u.cardapioId} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ minWidth: 0 }}>{u.nome}</span>
              <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                {qtdTxt(u.qtd)} {u.unidade}
                {conv != null && num(item.custo) > 0 && <b style={{ color: C.text }}> = {brl(conv * num(item.custo))}</b>}
              </span>
            </div>
          );
        })}
      </div>
      <select value={para} aria-label="Ingrediente certo" onChange={(e) => { setPara(e.target.value); setErro(''); }} style={{ ...inputStyle, appearance: 'none', marginTop: 10 }}>
        <option value="">Qual item do estoque é esse?</option>
        {estoque.map((e) => <option key={e.id} value={e.id}>{limparNome(e.nome)} ({e.unidade})</option>)}
      </select>
      {sugerido && para === sugerido && <div style={{ fontSize: 12.5, color: C.muted, marginTop: 6 }}>Parece ser esse. Confere antes de trocar.</div>}
      {semConversa.length > 0 && (
        <div style={{ fontSize: 12.5, color: C.amber, marginTop: 8, lineHeight: 1.45 }}>
          A ficha está em <b>{semConversa[0].unidade}</b> e o estoque desse item está em <b>{item.unidade}</b>, sem dizer quanto vem em cada um. Preenche o conteúdo dele no Estoque antes, ou escolhe outro.
        </div>
      )}
      {erro && <div style={{ fontSize: 12.5, color: C.red, fontWeight: 700, marginTop: 8 }}>{erro}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <Btn small disabled={busy || !item || semConversa.length > 0} onClick={() => mandar(para)}>{busy ? 'Trocando…' : n === 1 ? 'Usar esse na ficha' : `Usar esse nas ${n} fichas`}</Btn>
        <Btn small kind="ghost" disabled={busy} onClick={() => mandar('')}>Não uso mais</Btn>
      </div>
    </div>
  );
}

export default function IngredientesApagados({ fichas = [], cardapio = [], estoque = [], vendas = [], onAcao }) {
  const vendidos = useMemo(() => vendidosNoPeriodo(vendas, diaOperacional()), [vendas]);
  const grupos = useMemo(() => ingredientesApagados(fichas, cardapio, estoque), [fichas, cardapio, estoque]);
  const ordenado = useMemo(
    () => [...estoque].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })),
    [estoque],
  );
  // Estoque ainda carregando chega vazio — e aí TODO ingrediente pareceria apagado.
  if (!estoque.length || !grupos.length) return null;
  const total = new Set(grupos.flatMap((g) => g.usos.map((u) => u.cardapioId))).size;
  return (
    <Card data-ingredientes-apagados style={{ marginBottom: 14, borderColor: C.amber }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: C.amber }}><Icone nome="alerta" style={{ marginRight: 6 }} />{total === 1 ? '1 ficha pede' : `${total} fichas pedem`} um ingrediente que saiu do estoque</div>
      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginTop: 4 }}>
        Quando esses produtos são vendidos, o ingrediente não baixa e o custo deles aparece menor do que é. Diz qual é o item certo e eu troco em todas as fichas.
      </div>
      {grupos.map((g) => <Grupo key={g.estoqueId} g={g} estoque={ordenado} vendidos={vendidos} onAcao={onAcao} />)}
    </Card>
  );
}
