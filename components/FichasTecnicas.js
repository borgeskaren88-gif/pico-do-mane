'use client';
import React, { useState, useMemo, useEffect } from 'react';
import { C, Card, Btn, Field, Select, NumInput, Empty, SecTitle, PageTitle, inputStyle, Icone } from './ui';
import { num, uid, paraCampo, brl, todayISO, ymOf, qtd3 } from '../lib/util';
import { UNIDADES, detalheProducao } from '../lib/estoque';
import { estoqueNoMes } from '../lib/cmv';
import { fichaCompleta } from '../lib/fichaCompleta';
import FichaCompleta from './FichaCompleta';
import { CATEGORIAS_CARDAPIO } from './Cardapio';
import AjudanteFritadeira from './AjudanteFritadeira';
import AjudanteAcompanhamentos from './AjudanteAcompanhamentos';
import IngredientesApagados from './IngredientesApagados';

// Modelo de fichas do Pico do Mané (extraído da ficha técnica em PDF). Só os
// ingredientes com quantidade definida — itens "a gosto" (sal, páprica, orégano,
// queijo sem gramatura) ficam de fora do controle de estoque.
const MODELO_INGREDIENTES = [
  { nome: 'Carne em tiras', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Batata frita', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Onion rings', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Bacon', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Calabresa', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Pão de alho', categoria: 'Cozinha', unidade: 'un' },
  { nome: 'Ostras', categoria: 'Cozinha', unidade: 'un' },
  { nome: 'Polenta', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Açaí', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Isca de tilápia', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Camarão', categoria: 'Cozinha', unidade: 'kg' },
  { nome: 'Bife empanado', categoria: 'Cozinha', unidade: 'un' },
];
const MODELO_FICHAS = [
  { prato: 'A Favorita', itens: [{ ingrediente: 'Carne em tiras', qtd: 300, unidade: 'g' }, { ingrediente: 'Batata frita', qtd: 200, unidade: 'g' }, { ingrediente: 'Onion rings', qtd: 200, unidade: 'g' }] },
  { prato: 'Batata Supreme', itens: [{ ingrediente: 'Batata frita', qtd: 400, unidade: 'g' }, { ingrediente: 'Bacon', qtd: 80, unidade: 'g' }] },
  { prato: 'Batata Tradicional', itens: [{ ingrediente: 'Batata frita', qtd: 400, unidade: 'g' }] },
  { prato: 'Calabresa', itens: [{ ingrediente: 'Calabresa', qtd: 300, unidade: 'g' }] },
  { prato: 'Tábua Calabresa', itens: [{ ingrediente: 'Calabresa', qtd: 300, unidade: 'g' }, { ingrediente: 'Batata frita', qtd: 300, unidade: 'g' }, { ingrediente: 'Pão de alho', qtd: 1, unidade: 'un' }] },
  { prato: 'Sol e Mar Ostra Gratinada', itens: [{ ingrediente: 'Ostras', qtd: 6, unidade: 'un' }] },
  { prato: 'Pão de Alho', itens: [{ ingrediente: 'Pão de alho', qtd: 1, unidade: 'un' }] },
  { prato: 'Polenta Frita', itens: [{ ingrediente: 'Polenta', qtd: 300, unidade: 'g' }] },
  { prato: 'Polenta ao Queijo', itens: [{ ingrediente: 'Polenta', qtd: 300, unidade: 'g' }] },
  { prato: 'Cume Supremo', itens: [{ ingrediente: 'Açaí', qtd: 500, unidade: 'g' }] },
  { prato: 'Mirante', itens: [{ ingrediente: 'Açaí', qtd: 400, unidade: 'g' }] },
  { prato: 'Isca de Tilápia', itens: [{ ingrediente: 'Isca de tilápia', qtd: 400, unidade: 'g' }, { ingrediente: 'Batata frita', qtd: 200, unidade: 'g' }] },
  { prato: 'Camarão do Pico', itens: [{ ingrediente: 'Camarão', qtd: 500, unidade: 'g' }] },
  { prato: 'Camarão do Pico meia Porção', itens: [{ ingrediente: 'Camarão', qtd: 250, unidade: 'g' }] },
  { prato: 'Parmegiana', itens: [{ ingrediente: 'Bife empanado', qtd: 1, unidade: 'un' }] },
];

// Editor das fichas técnicas: liga cada item do CARDÁPIO aos ingredientes do
// ESTOQUE (com quantidade e unidade). É isso que faz a venda de um prato baixar
// os insumos sozinha. `fichas` é uma lista de { cardapioId, itens:[{estoqueId,
// qtd, unidade}] }.
export default function FichasTecnicas({ cardapio = [], estoque = [], fichas = [], vendas = [], compras = [], fritadeira, onFritadeira, onAcao }) {
  const [importando, setImportando] = useState(false);
  const [report, setReport] = useState(null);

  const importarModelo = async () => {
    if (importando) return;
    if (typeof window !== 'undefined' && !window.confirm('Importar o modelo de fichas do Pico do Mané?\n\nVou criar os ingredientes que faltam no estoque e montar as fichas dos pratos que já estiverem no seu cardápio.')) return;
    setImportando(true); setReport(null);
    const j = await onAcao({ acao: 'importarModelo', ingredientes: MODELO_INGREDIENTES, fichas: MODELO_FICHAS });
    setImportando(false);
    if (j && j.report) setReport(j.report);
    else setReport({ erro: true });
  };
  const [abertoId, setAbertoId] = useState(null); // cardapioId com a ficha em edição
  const [ing, setIng] = useState({ estoqueId: '', qtd: '', unidade: '' });

  const fichaDe = (cardapioId) => (fichas.find((f) => f.cardapioId === cardapioId)?.itens) || [];
  const preparoDe = (cardapioId) => String(fichas.find((f) => f.cardapioId === cardapioId)?.preparo || '');

  // OS PARÂMETROS DA PRECIFICAÇÃO (imposto, cartão, custos fixos, metas de
  // cada categoria). Sem eles a ficha mostra custo, CMV e lucro bruto; com
  // eles, também a sobra de verdade e o preço sugerido.
  const [params, setParams] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetch('/api/precificacao', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (vivo && j && j.ok && j.params) setParams(j.params); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  // O custo de cada insumo é o das notas de compra do mês — o mesmo da
  // Precificação e da Margem.
  const estoqueCusteado = useMemo(() => estoqueNoMes(estoque, compras, ymOf(todayISO())).estoque, [estoque, compras]);
  const completas = useMemo(() => {
    const m = new Map();
    for (const f of fichas || []) {
      if (!f || !f.cardapioId) continue;
      const item = cardapio.find((c) => c.id === f.cardapioId);
      if (!item) continue;
      if (!((f.itens || []).length || (f.preparo || '').trim())) continue;
      m.set(item.id, fichaCompleta({ item, ficha: f, estoque: estoqueCusteado, params }));
    }
    return m;
  }, [fichas, cardapio, estoqueCusteado, params]);
  const [completaId, setCompletaId] = useState(null);
  const estoqueById = useMemo(() => new Map(estoque.map((e) => [e.id, e])), [estoque]);
  // Lista de ingredientes em ordem alfabética, pra achar fácil no seletor da ficha.
  const estoqueOrdenado = useMemo(
    () => [...estoque].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })),
    [estoque],
  );

  // Salva a lista de ingredientes de um item do cardápio. Leva junto o que a
  // ficha já tinha (o modo de preparo): ficha sem ingrediente mas com modo de
  // preparo escrito continua existindo.
  const setFicha = (cardapioId, itens, extra = {}) => {
    const atual = fichas.find((f) => f.cardapioId === cardapioId) || {};
    const outras = fichas.filter((f) => f.cardapioId !== cardapioId);
    const ficha = { ...atual, ...extra, cardapioId, itens };
    const manter = itens.length > 0 || String(ficha.preparo || '').trim();
    return onAcao({ acao: 'fichas', fichas: manter ? [...outras, ficha] : outras });
  };
  const salvarPreparo = (cardapioId, texto) => setFicha(cardapioId, fichaDe(cardapioId), { preparo: texto });

  // A PLANILHA (Excel) com todas as fichas: resumo, ingredientes e preparo.
  const [planilha, setPlanilha] = useState({ busy: false, msg: '', ok: true });
  const baixarPlanilha = async () => {
    if (planilha.busy) return;
    setPlanilha({ busy: true, msg: '', ok: true });
    try {
      const r = await fetch('/api/fichas-planilha', { cache: 'no-store' });
      if (!r.ok) {
        let erro = 'Não consegui montar a planilha.';
        try { const j = await r.json(); if (j && j.erro) erro = j.erro; } catch { /* ignora */ }
        throw new Error(erro);
      }
      const disp = r.headers.get('content-disposition') || '';
      const nome = (/filename="([^"]+)"/.exec(disp) || [])[1] || 'fichas-tecnicas.xlsx';
      const blob = await r.blob();
      const arquivo = new File([blob], nome, { type: blob.type });
      const ua = navigator.userAgent || '';
      const celular = /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (celular && navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        try { await navigator.share({ files: [arquivo], title: 'Fichas técnicas' }); setPlanilha({ busy: false, msg: 'Pronto.', ok: true }); return; } catch (e) {
          if (e && e.name === 'AbortError') { setPlanilha({ busy: false, msg: '', ok: true }); return; }
        }
      }
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
      setPlanilha({ busy: false, msg: 'Pronto: a planilha foi baixada.', ok: true });
    } catch (e) {
      setPlanilha({ busy: false, msg: (e && e.message) || 'Não deu certo.', ok: false });
    }
  };

  const addIngrediente = (cardapioId) => {
    if (!ing.estoqueId || !(num(ing.qtd) > 0)) return;
    const it = estoqueById.get(ing.estoqueId);
    const unidade = ing.unidade || (it ? it.unidade : 'un');
    const atual = fichaDe(cardapioId);
    // Se o ingrediente já está na ficha, substitui a quantidade.
    const semEle = atual.filter((x) => x.estoqueId !== ing.estoqueId);
    setFicha(cardapioId, [...semEle, { estoqueId: ing.estoqueId, qtd: paraCampo(ing.qtd), unidade }]);
    setIng({ estoqueId: '', qtd: '', unidade: '' });
  };
  const removerIngrediente = (cardapioId, estoqueId) => {
    setFicha(cardapioId, fichaDe(cardapioId).filter((x) => x.estoqueId !== estoqueId));
  };

  const abrir = (id) => { setAbertoId(id === abertoId ? null : id); setIng({ estoqueId: '', qtd: '', unidade: '' }); };

  const comFicha = cardapio.filter((c) => fichaDe(c.id).length > 0).length;
  const opcoesEstoque = estoque.map((e) => e.nome);
  const nomeEstoquePorId = (id) => estoqueById.get(id)?.nome || '(item removido)';

  // Agrupa os itens do cardápio por categoria (mesma ordem do cardápio), pra
  // não virar uma lista gigante e confusa. Cada categoria abre/fecha.
  const [catAberta, setCatAberta] = useState({});
  const toggleCat = (cat) => setCatAberta((m) => ({ ...m, [cat]: !m[cat] }));
  const gruposCardapio = useMemo(() => {
    const ordem = [...CATEGORIAS_CARDAPIO, ''];
    const map = new Map();
    for (const c of cardapio) { const cat = c.categoria || ''; if (!map.has(cat)) map.set(cat, []); map.get(cat).push(c); }
    return [...map.entries()].sort((a, b) => ordem.indexOf(a[0]) - ordem.indexOf(b[0]))
      .map(([cat, itens]) => ({ cat: cat || 'Sem categoria', itens: itens.sort((x, y) => (x.nome || '').localeCompare(y.nome || '')) }));
  }, [cardapio]);

  return (
    <div>
      <PageTitle sub="A receita de cada prato — é isso que faz a venda baixar os insumos sozinha">Fichas Técnicas</PageTitle>

      <Card style={{ marginBottom: 14, background: C.panel2 }}>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
          Para cada item do cardápio, diga os ingredientes do <b style={{ color: C.text }}>estoque</b> e quanto usa (ex.: Favorita = 300 g de carne + 200 g de batata). Quando a comanda com esse item fechar, o estoque baixa automático. Compra em kg e receita em g? O app converte sozinho.
        </div>
      </Card>

      {/* Antes de tudo: ficha quebrada é custo errado agora. */}
      <IngredientesApagados fichas={fichas} cardapio={cardapio} estoque={estoque} vendas={vendas} onAcao={onAcao} />

      {/* O ÓLEO QUE FALTA EM TODA FICHA.
          Fica aqui em cima, antes do modelo: é o buraco de custo que ela tem
          hoje em TODOS os fritos, não um detalhe de um prato. */}
      <AjudanteFritadeira
        cardapio={cardapio} estoque={estoque} fichas={fichas} vendas={vendas} compras={compras}
        config={fritadeira} onConfig={onFritadeira} onAcao={onAcao}
      />

      {/* O QUE SAI JUNTO E SOME DA FICHA: ketchup, limão, molho. */}
      <AjudanteAcompanhamentos cardapio={cardapio} estoque={estoque} fichas={fichas} vendas={vendas} onAcao={onAcao} />

      {/* Importar o modelo pronto (fichas do PDF do Pico do Mané) */}
      <Card style={{ marginBottom: 14, borderColor: C.accent }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Importar fichas do Pico do Mané</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 10, lineHeight: 1.5 }}>
          Cria os ingredientes que faltam no estoque e monta as fichas dos pratos (A Favorita, Batata Supreme, Calabresa, Ostras, Polenta, Tábua, Camarão, Parmegiana…). Liga cada ficha ao prato com o mesmo nome no seu <b style={{ color: C.text }}>cardápio</b>. Itens “a gosto” (sal, páprica, queijo sem peso) não entram.
        </div>
        <Btn small onClick={importarModelo}>{importando ? 'Importando…' : 'Importar modelo agora'}</Btn>
        {report && (
          <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.5 }}>
            {report.erro ? (
              <div style={{ color: C.red, fontWeight: 700 }}>Não consegui importar. Tente de novo.</div>
            ) : (
              <>
                <div style={{ color: C.green, fontWeight: 700 }}>✓ {report.fichasCriadas} ficha(s) montada(s) · {report.criados} ingrediente(s) criado(s) no estoque.</div>
                {report.cardapioVazio && <div style={{ color: C.amber, marginTop: 6 }}>Seu cardápio está vazio — cadastre os pratos em Central de Operações → Cardápio e importe de novo.</div>}
                {report.naoEncontrados && report.naoEncontrados.length > 0 && (
                  <div style={{ color: C.amber, marginTop: 6 }}>
                    Não achei estes pratos no cardápio (cadastre com esse nome exato e reimporte, ou monte a ficha manualmente abaixo): <b>{report.naoEncontrados.join(', ')}</b>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Card>

      {estoque.length === 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 14, color: C.amber, fontWeight: 700 }}>Cadastre primeiro os ingredientes na aba Estoque</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>As fichas usam os itens do seu estoque (carne, batata, cebola…). Sem eles, não há o que escolher aqui.</div>
        </Card>
      )}

      <Card data-planilha-fichas style={{ marginBottom: 14, borderColor: C.accent }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Ficha técnica completa</div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 10 }}>
          Em cada prato, toca em <b style={{ color: C.text }}>Ficha completa</b>: custo de cada ingrediente (R$/kg e quanto vai na receita), o custo do prato, o preço, o <b style={{ color: C.text }}>CMV</b> contra a meta da categoria, o lucro e o modo de preparo. O custo é o das tuas notas de compra do mês.
        </div>
        <button data-baixar-fichas onClick={baixarPlanilha} disabled={planilha.busy}
          style={{ background: C.accent, color: C.onAccent, border: 'none', borderRadius: 10, padding: '9px 14px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
          {planilha.busy ? 'Montando a planilha…' : 'Baixar todas em Excel'}
        </button>
        {planilha.msg && <div style={{ marginTop: 8, fontSize: 13, color: planilha.ok ? C.green : C.red, fontWeight: 700 }}>{planilha.msg}</div>}
      </Card>

      <SecTitle>Itens do cardápio ({comFicha}/{cardapio.length} com ficha)</SecTitle>
      {cardapio.length === 0 ? (
        <Empty>Seu cardápio está vazio.<br />Cadastre os itens em Central de Operações → Cardápio primeiro.</Empty>
      ) : gruposCardapio.map((g) => {
        const abertaCat = !!catAberta[g.cat];
        const comFichaCat = g.itens.filter((c) => fichaDe(c.id).length > 0).length;
        return (
        <div key={g.cat} style={{ marginBottom: abertaCat ? 14 : 8 }}>
          <button onClick={() => toggleCat(g.cat)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '11px 14px', cursor: 'pointer', textAlign: 'left', boxShadow: C.cardShadow }}>
            <span style={{ color: C.accent, fontSize: 12, fontWeight: 800, width: 12, flexShrink: 0 }}>{abertaCat ? '▾' : '▸'}</span>
            <span style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.06em', color: C.accent, fontWeight: 800, flex: 1, minWidth: 0 }}>{g.cat}</span>
            <span style={{ fontSize: 12, color: comFichaCat === g.itens.length ? C.green : C.faint, flexShrink: 0 }}>{comFichaCat}/{g.itens.length} com ficha</span>
          </button>
          {abertaCat && <div style={{ marginTop: 8 }}>
          {g.itens.map((c) => {
            const itens = fichaDe(c.id);
            const aberto = abertoId === c.id;
            const prod = itens.length ? detalheProducao(itens, estoque) : null;
            const rende = prod ? prod.rende : null;
            const possivelPorId = new Map((prod ? prod.linhas : []).map((l) => [l.estoqueId, l]));
            const fc = completas.get(c.id);
            const vendoCompleta = completaId === c.id && fc;
            const corCmv = fc && fc.cmvSituacao === 'alto' ? C.red : fc && fc.cmvSituacao === 'atencao' ? C.amber : fc && fc.cmvSituacao === 'ok' ? C.green : C.muted;
            return (
          <Card key={c.id} style={{ marginBottom: 8, padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{c.nome}</div>
                <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>
                  {itens.length === 0 ? 'Sem ficha ainda' : `${itens.length} ingrediente(s)`}
                  {rende != null && itens.length > 0 && <span style={{ color: rende > 0 ? C.green : C.red }}> · rende ~{rende}</span>}
                </div>
                {fc && fc.linhas.length > 0 && (
                  <div data-resumo-custo={c.id} style={{ fontSize: 12.5, color: C.muted, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
                    {fc.custo != null ? <>Custo <b style={{ color: C.text }}>{brl(fc.custo)}</b></> : <span style={{ color: C.amber, fontWeight: 600 }}>Custo incompleto</span>}
                    {fc.preco > 0 && <> · Preço {brl(fc.preco)}</>}
                    {fc.cmvPct != null && <> · CMV <b style={{ color: corCmv }}>{(fc.cmvPct * 100).toFixed(0)}%</b></>}
                    {fc.alertas.some((a) => a.tipo === 'absurdo') && <span style={{ color: C.red, fontWeight: 700 }}> · <Icone nome="alerta" style={{ marginRight: 3 }} />custo estranho</span>}
                  </div>
                )}
                {prod && prod.gargalo && itens.length > 1 && (
                  <div style={{ fontSize: 12, color: rende > 0 ? C.amber : C.red, marginTop: 3, fontWeight: 600 }}>
                    {rende > 0 ? <><Icone nome="alerta" style={{ marginRight: 4 }} />trava no </> : '✗ falta '}<b>{prod.gargalo.nome}</b>
                    {prod.gargalo.saldo != null && (prod.gargalo.aSeparar > 0
                      ? ` (só dá pra ~${prod.gargalo.possivel}: ${prod.gargalo.prontos} prontos + ${prod.gargalo.aSeparar} pra separar)`
                      : ` (só dá pra ~${prod.gargalo.possivel}; tem ${qtd3(num(prod.gargalo.saldo))} ${prod.gargalo.unidade || ''})`)}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch', flexShrink: 0 }}>
                <Btn kind="ghost" small onClick={() => abrir(c.id)}>{aberto ? 'Fechar' : itens.length ? 'Editar' : 'Criar ficha'}</Btn>
                {fc && (
                  <button data-ver-ficha-completa={c.id} onClick={() => setCompletaId(vendoCompleta ? null : c.id)}
                    style={{ background: vendoCompleta ? C.accent : 'transparent', color: vendoCompleta ? C.onAccent : C.accent, border: `1px solid ${C.accent}`, borderRadius: 10, padding: '6px 10px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    {vendoCompleta ? 'Fechar ficha' : 'Ficha completa'}
                  </button>
                )}
              </div>
            </div>

            {/* Ingredientes já na ficha */}
            {itens.length > 0 && (
              <div style={{ marginTop: 10, borderTop: `1px solid ${C.hair}`, paddingTop: 8 }}>
                {itens.map((x) => {
                  const lin = possivelPorId.get(x.estoqueId);
                  const ehGargalo = prod && prod.gargalo && prod.gargalo.estoqueId === x.estoqueId && itens.length > 1;
                  // "dá ~22" é o teto. Quando parte dele ainda precisa ser
                  // pesada e ensacada, isso vem junto — senão o número promete
                  // ao salão uma comida que só existe depois de alguém trabalhar.
                  const capacidade = lin && !lin.aGosto && lin.possivel !== Infinity
                    ? `dá ~${lin.possivel}${lin.aSeparar > 0 ? ` (${lin.prontos} prontos)` : ''}`
                    : (lin && lin.aGosto ? 'a gosto' : null);
                  return (
                  <div key={x.estoqueId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 14 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      {ehGargalo && <span title="Ingrediente que trava a produção" style={{ color: C.amber }}><Icone nome="alerta" /></span>}
                      <span style={{ color: ehGargalo ? C.amber : C.text, fontWeight: ehGargalo ? 700 : 400 }}>{nomeEstoquePorId(x.estoqueId)}</span>
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {capacidade && <span style={{ fontSize: 12, color: ehGargalo ? C.amber : C.faint, fontVariantNumeric: 'tabular-nums' }}>{capacidade}</span>}
                      <b style={{ fontVariantNumeric: 'tabular-nums' }}>{num(x.qtd)} {x.unidade}</b>
                      {aberto && <button onClick={() => removerIngrediente(c.id, x.estoqueId)} title="Remover" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 4px' }}>×</button>}
                    </span>
                  </div>
                  );
                })}
              </div>
            )}

            {vendoCompleta && (
              <FichaCompleta fc={fc} temParams={!!params} onSalvarPreparo={(texto) => salvarPreparo(c.id, texto)} />
            )}

            {/* Adicionar ingrediente */}
            {aberto && estoque.length > 0 && (
              <div style={{ marginTop: 12, borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.muted, fontWeight: 700, marginBottom: 8 }}>Adicionar ingrediente</div>
                <Field label="Ingrediente (do estoque)">
                  <select value={ing.estoqueId} onChange={(e) => {
                    const it = estoque.find((x) => x.id === e.target.value);
                    setIng((f) => ({ ...f, estoqueId: e.target.value, unidade: f.unidade || (it ? it.unidade : '') }));
                  }} style={{ ...inputStyle, appearance: 'none' }}>
                    <option value="">Selecione…</option>
                    {estoqueOrdenado.map((e) => <option key={e.id} value={e.id}>{e.nome} ({e.unidade})</option>)}
                  </select>
                </Field>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Field label="Quantidade por unidade"><NumInput value={ing.qtd} onChange={(v) => setIng((f) => ({ ...f, qtd: v }))} /></Field>
                  <Field label="Unidade"><Select value={ing.unidade} onChange={(v) => setIng((f) => ({ ...f, unidade: v }))} options={UNIDADES} /></Field>
                </div>
                <Btn small onClick={() => addIngrediente(c.id)}>+ Adicionar à ficha</Btn>
              </div>
            )}
          </Card>
            );
          })}
          </div>}
        </div>
        );
      })}
    </div>
  );
}
