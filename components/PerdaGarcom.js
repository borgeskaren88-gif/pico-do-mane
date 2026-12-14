'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { C, Card, Btn, Field, TextInput, NumInput, Empty, QtdInput } from './ui';
import { num } from '../lib/util';
import QuemPegou from './QuemPegou';

// Baixas feitas pela linha de frente (garçom), SEM ver custos e sem tocar no
// caixa. Dois modos:
//  - Perda / Quebra: baixa um item do estoque cru (quebrou, congelou…).
//  - Cortesia: escolhe um produto do CARDÁPIO e o sistema baixa os ingredientes
//    da ficha técnica sozinho (igual a uma venda, só que de graça).
// O QUE FALTAVA AQUI.
//
// "Ela me falou que tem como pôr cortesia, quebrado ou estragado,
// desperdício — ela não consegue pôr consumo da casa."
//
// Estava certa. "Consumo da casa" só existia na outra aba, a do drink/prato
// pronto — que exige FICHA TÉCNICA pra saber o que baixar. Cerveja não tem
// ficha: ela é o próprio item do estoque. Então justamente o caso mais comum
// (a equipe pega uma long neck, uma água, um refri) não tinha onde ser
// lançado, e o jeito era não registrar — que é como a cerveja some do estoque
// sem explicação e o inventário nunca fecha.
//
// Consumo e cortesia entram aqui com cara diferente das perdas de propósito:
// não é a mesma coisa, e o resumo "Para onde foi o estoque" separa os dois.
const MOTIVOS = ['Quebrou', 'Congelou', 'Estragou', 'Venceu'];
const MOTIVOS_SAIU = [['Consumo da casa', 'Consumo da casa'], ['Cortesia', 'Cortesia']];
// O que houve com o produto PRONTO (drink, prato). 'Perda' é o que caiu no
// chão ou voltou: baixa o estoque igual, mas conta como perda, não cortesia.
const MOTIVOS_PRONTO = [['Cortesia', 'Cortesia'], ['Consumo da casa', 'Consumo da casa'], ['Perda', 'Perda / derrubou']];

export default function PerdaGarcom() {
  const [modo, setModo] = useState('perda'); // 'perda' | 'cortesia'
  const [itens, setItens] = useState([]);      // itens do estoque (perda)
  const [cardapio, setCardapio] = useState([]); // produtos do cardápio (cortesia)
  const [carregado, setCarregado] = useState(false);
  const [busca, setBusca] = useState('');
  const [selId, setSelId] = useState('');
  const [qtd, setQtd] = useState('');
  const [motivo, setMotivo] = useState('Quebrou');
  const [tipoSaida, setTipoSaida] = useState('perdeu'); // 'perdeu' | 'saiu' — no item do estoque
  const [motivoPronto, setMotivoPronto] = useState('Perda');
  const [sabor, setSabor] = useState('');
  const [quem, setQuem] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/comandas', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok) { setItens(Array.isArray(j.estoqueItens) ? j.estoqueItens : []); setCardapio(Array.isArray(j.cardapio) ? j.cardapio : []); }
    } catch { /* offline */ }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const trocarModo = (m) => { setModo(m); setSelId(''); setBusca(''); setErro(''); setMsg(''); setSabor(''); setQuem(''); setTipoSaida('perdeu'); setMotivo('Quebrou'); setQtd(m === 'cortesia' ? '1' : ''); };

  const lista = modo === 'perda' ? itens : cardapio;
  const filtro = busca.trim().toLowerCase();
  const filtrada = filtro ? lista.filter((i) => (i.nome || '').toLowerCase().includes(filtro)) : lista;
  const sel = lista.find((i) => i.id === selId) || null;

  // SE PERDEU ou SE ALGUÉM LEVOU — a pergunta vem antes do motivo, porque são
  // duas coisas diferentes e o resumo do estoque separa as duas. Misturar
  // "congelou" com "o Léo bebeu" numa lista só foi o que fez o consumo da casa
  // não existir aqui.
  const saiuPraAlguem = modo === 'perda' && tipoSaida === 'saiu';
  const precisaQuem = (saiuPraAlguem && motivo === 'Consumo da casa')
    || (modo !== 'perda' && motivoPronto === 'Consumo da casa');

  const registrar = async () => {
    if (!selId) { setErro(modo === 'perda' ? 'Escolha o item.' : 'Escolha o produto.'); return; }
    if (!(num(qtd) > 0)) { setErro('Diga a quantidade.'); return; }
    if (precisaQuem && !quem.trim()) { setErro('Diz quem pegou — é pra isso que serve o consumo da casa.'); return; }
    setBusy(true); setErro(''); setMsg('');
    try {
      const body = modo === 'perda'
        ? { acao: 'perda', itemId: selId, qtd: num(qtd), motivo, quem }
        : { acao: 'cortesia', cardapioId: selId, qtd: num(qtd), motivo: motivoPronto, sabor, quem };
      const r = await fetch('/api/comandas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || 'Não consegui registrar.'); }
      else {
        setMsg(modo === 'perda'
          ? `${motivo} registrado: ${num(qtd)} ${sel?.unidade || ''} de ${sel?.nome || ''}${quem.trim() ? ` — ${quem.trim()}` : ''}.`
          : `${motivoPronto} registrada: ${num(qtd)}× ${j.prato || sel?.nome || ''}${j.quem ? ` — ${j.quem}` : ''}. Ingredientes baixados do estoque.`);
        setSelId(''); setBusca(''); setSabor(''); setQuem(''); setQtd(modo === 'cortesia' ? '1' : '');
      }
    } catch { setErro('Sem conexão.'); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <div style={{ display: 'flex', background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 12, padding: 3, gap: 3, marginBottom: 14 }}>
        {[['perda', 'Item do estoque'], ['cortesia', 'Drink / prato pronto']].map(([v, rot]) => (
          <button key={v} onClick={() => trocarModo(v)} style={{
            flex: 1, border: 'none', cursor: 'pointer', borderRadius: 9, padding: '9px 8px', fontSize: 14, fontWeight: 700,
            background: modo === v ? C.accent : 'transparent', color: modo === v ? C.onAccent : C.muted,
          }}>{rot}</button>
        ))}
      </div>

      <Card style={{ marginBottom: 14, background: C.panel2 }}>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
          {modo === 'perda'
            ? 'Saiu do estoque sem ser vendido? Pode ter se perdido (quebrou, venceu) ou alguém ter levado (consumo da casa, cortesia). Baixa na hora — não mexe no caixa.'
            : 'Drink que caiu no chão, prato que voltou, cortesia liberada pela dona. Escolhe o produto do cardápio e o sistema baixa os ingredientes da ficha sozinho. Não mexe no caixa.'}
        </div>
      </Card>

      {msg && <Card style={{ marginBottom: 12, borderColor: C.green }}><div style={{ color: C.green, fontSize: 14, fontWeight: 700 }}>✓ {msg}</div></Card>}
      {erro && <div style={{ color: C.red, fontSize: 13, marginBottom: 12 }}>{erro}</div>}

      <Field label={modo === 'perda' ? 'Qual item?' : 'Qual produto?'}>
        <TextInput value={busca} onChange={setBusca} placeholder={modo === 'perda' ? 'Buscar (ex.: Heineken)' : 'Buscar (ex.: Narguilé)'} />
      </Field>
      {!carregado ? <Empty>Carregando…</Empty> : (
        <div style={{ maxHeight: 260, overflowY: 'auto', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtrada.length === 0 ? <Empty>Nenhum {modo === 'perda' ? 'item' : 'produto'} encontrado.</Empty> : filtrada.slice(0, 60).map((i) => (
            <button key={i.id} onClick={() => { setSelId(i.id); setSabor(''); setErro(''); }} style={{
              textAlign: 'left', border: `1px solid ${selId === i.id ? C.accent : C.line}`,
              background: selId === i.id ? C.accent : C.panel, color: selId === i.id ? C.onAccent : C.text,
              borderRadius: 10, padding: '10px 12px', cursor: 'pointer', fontSize: 14, fontWeight: 700,
              display: 'flex', justifyContent: 'space-between', gap: 8,
            }}>
              <span style={{ minWidth: 0 }}>{i.nome}</span>
              {modo === 'perda' && <span style={{ opacity: 0.7, fontSize: 12, flexShrink: 0 }}>{i.unidade}</span>}
            </button>
          ))}
        </div>
      )}

      {sel && (
        <Card style={{ borderColor: C.accent }}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>{sel.nome}</div>
          {modo === 'perda' ? (
            <>
              <Field label={`Quanto saiu? (em ${sel.unidade})`}><QtdInput value={qtd} onChange={setQtd} /></Field>

              {/* A PERGUNTA QUE FALTAVA.
                  Antes só havia a lista de perdas, e a cerveja que a equipe
                  bebe não cabia em nenhuma delas — então não era registrada. */}
              <Field label="O que houve com isso?">
                <div style={{ display: 'flex', gap: 6 }}>
                  {[['perdeu', 'Se perdeu'], ['saiu', 'Alguém levou']].map(([v, rot]) => (
                    <button key={v} onClick={() => { setTipoSaida(v); setMotivo(v === 'saiu' ? 'Consumo da casa' : 'Quebrou'); setQuem(''); setErro(''); }} style={{
                      flex: 1, border: `1px solid ${tipoSaida === v ? C.accent : C.line}`, background: tipoSaida === v ? C.accent : 'transparent',
                      color: tipoSaida === v ? C.onAccent : C.muted, borderRadius: 9, padding: '9px 8px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer',
                    }}>{rot}</button>
                  ))}
                </div>
              </Field>

              <Field label={saiuPraAlguem ? 'Foi pra quê?' : 'O que aconteceu?'}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(saiuPraAlguem ? MOTIVOS_SAIU.map(([v]) => v) : MOTIVOS).map((m) => (
                    <button key={m} onClick={() => { setMotivo(m); setErro(''); }} style={{
                      border: `1px solid ${motivo === m ? C.accent : C.line}`, background: motivo === m ? C.accent : 'transparent',
                      color: motivo === m ? C.onAccent : C.muted, borderRadius: 999, padding: '7px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                    }}>{m}</button>
                  ))}
                </div>
              </Field>

              {saiuPraAlguem && (
                <QuemPegou valor={quem} onChange={setQuem}
                  titulo={motivo === 'Consumo da casa' ? 'Quem pegou?' : 'Quem liberou?'}
                  aviso={motivo === 'Consumo da casa' ? '(precisa dizer)' : '(opcional)'} />
              )}

              <Btn kind={saiuPraAlguem ? 'primary' : 'danger'} onClick={registrar} disabled={busy || (precisaQuem && !quem.trim())}>
                {busy ? 'Registrando…' : saiuPraAlguem ? `Registrar ${motivo.toLowerCase()}` : 'Registrar baixa'}
              </Btn>
            </>
          ) : (
            <>
              <Field label="O que aconteceu?">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {MOTIVOS_PRONTO.map(([v, rot]) => (
                    <button key={v} onClick={() => setMotivoPronto(v)} style={{
                      border: `1px solid ${motivoPronto === v ? C.accent : C.line}`, background: motivoPronto === v ? C.accent : 'transparent',
                      color: motivoPronto === v ? C.onAccent : C.muted, borderRadius: 999, padding: '7px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                    }}>{rot}</button>
                  ))}
                </div>
              </Field>
              {/* A fruta do sabor não está na ficha (numa venda ela é um
                  "extra"): sem escolher aqui, o maracujá que foi pro copo
                  continuaria contado no estoque. */}
              {Array.isArray(sel.sabores) && sel.sabores.length > 0 && (
                <Field label="Qual sabor?">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {sel.sabores.map((sv) => {
                      const nome = sv.nome || '';
                      const on = sabor === nome;
                      return (
                        <button key={nome} onClick={() => setSabor(on ? '' : nome)} style={{
                          border: `1px solid ${on ? C.accent : C.line}`, background: on ? C.accent : 'transparent',
                          color: on ? C.onAccent : C.muted, borderRadius: 999, padding: '7px 13px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                        }}>{nome}</button>
                      );
                    })}
                  </div>
                </Field>
              )}
              <Field label="Quantas?"><NumInput value={qtd} onChange={setQtd} /></Field>
              {/* No consumo da casa o nome é obrigatório — é o motivo de a tela
                  existir. Na cortesia e na perda ele é bem-vindo, mas o drink
                  que caiu no chão às vezes não tem dono mesmo. */}
              {motivoPronto !== 'Perda' && (
                <QuemPegou valor={quem} onChange={setQuem}
                  titulo={motivoPronto === 'Consumo da casa' ? 'Quem pegou?' : 'Quem liberou?'}
                  aviso={motivoPronto === 'Consumo da casa' ? '(precisa dizer)' : '(opcional)'} />
              )}
              <Btn kind={motivoPronto === 'Perda' ? 'danger' : 'primary'} onClick={registrar}
                disabled={busy || (motivoPronto === 'Consumo da casa' && !quem.trim())}>
                {busy ? 'Registrando…' : `Registrar ${motivoPronto.toLowerCase()}`}
              </Btn>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
