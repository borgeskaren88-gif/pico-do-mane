'use client';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { C, Card, Btn, Empty, PageTitle, SecTitle, Resumo } from './ui';
import { brl, num } from '../lib/util';
import { lerContasFixas } from '../lib/contasFixas';
import {
  paramsValidos, taxaDeFixos, linhasDePrecificacao, resumoDaPrecificacao, resultadoPorCategoria,
  maisLucram, pioresMargens, simularPrecos, precoParaCardapio,
} from '../lib/precificacao';

// A PRECIFICAÇÃO — a planilha do Sebrae, dentro do PicoOS e sozinha.
//
// "Eu quero que nosso sistema funcione igual essa planilha, muito mais automatizado
// e fácil de acessar." A planilha pedia pra digitar custo, preço, quantidade e
// categoria de cada item. Aqui tudo isso já está no PicoOS (ficha técnica, cardápio,
// vendas); sobra só dizer as metas — que são as da planilha — e apertar "Aplicar"
// no preço sugerido. Quatro abas, como a planilha: Painel · Itens · Parâmetros ·
// Insumos sem custo.
const pct = (v, d = 1) => (v == null ? '—' : `${(v * 100).toFixed(d).replace('.', ',')}%`);
const COR = { Ideal: 'green', Atenção: 'amber', Abaixo: 'red', 'Sem custo': 'faint', 'Sem preço': 'faint' };
const corDe = (s) => C[COR[s] || 'faint'];
const ORDEM_SIT = { Abaixo: 0, Atenção: 1, 'Sem custo': 2, 'Sem preço': 3, Ideal: 4 };
const JANELAS = [30, 60, 90, 180];

const Chip = ({ ativo, onClick, children, cor, ...resto }) => (
  <button onClick={onClick} {...resto} style={{ flexShrink: 0, cursor: 'pointer', borderRadius: 999, padding: '6px 13px', fontSize: 12.5, fontWeight: 800, whiteSpace: 'nowrap', border: `1px solid ${ativo ? (cor || C.accent) : C.line}`, background: ativo ? (cor || C.accent) : 'transparent', color: ativo ? (cor === C.amber || cor === C.green ? '#06101F' : C.onAccent) : C.muted }}>{children}</button>
);

const Selo = ({ s }) => (
  <span data-situacao={s} style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase', color: corDe(s), border: `1px solid ${corDe(s)}`, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{s}</span>
);

export default function Precificacao({ cardapio = [], fichas = [], estoque = [], compras = [], vendas = [], onCardapio, onAcaoEstoque, contasFixas = null }) {
  const [aba, setAba] = useState('painel'); // painel | itens | parametros | insumos
  const [params, setParams] = useState(() => paramsValidos(null));
  const [carregado, setCarregado] = useState(false);
  const [filtroSit, setFiltroSit] = useState('');
  const [filtroCat, setFiltroCat] = useState('');
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState('');
  const [rascunho, setRascunho] = useState(null); // parâmetros em edição (textos)
  const [custos, setCustos] = useState({});       // insumo.id -> texto digitado
  const proLaboreFixo = useMemo(() => lerContasFixas(contasFixas).lista.filter((f) => f.categoria === 'Pró-labore (sócios)').reduce((t, f) => t + f.valor, 0), [contasFixas]);

  const carregarParams = useCallback(async () => {
    try {
      const j = await (await fetch('/api/precificacao', { cache: 'no-store' })).json();
      if (j.ok) setParams(paramsValidos(j.params));
    } catch { /* fica com os da planilha */ }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregarParams(); }, [carregarParams]);

  const dir = useMemo(() => linhasDePrecificacao({ cardapio, fichas, estoque, compras, vendas, params }), [cardapio, fichas, estoque, compras, vendas, params]);
  const { linhas, insumosSemCusto, janela } = dir;
  const resumo = useMemo(() => resumoDaPrecificacao(linhas), [linhas]);
  const porCat = useMemo(() => resultadoPorCategoria(linhas, params), [linhas, params]);
  const top = useMemo(() => maisLucram(linhas), [linhas]);
  const piores = useMemo(() => pioresMargens(linhas), [linhas]);
  const sim = useMemo(() => simularPrecos(linhas, params), [linhas, params]);

  const avisar = (t) => { setAviso(t); setTimeout(() => setAviso(''), 4500); };

  // ---------------------------------------------------------------- APLICAR PREÇO
  const aplicarPrecos = (lista) => {
    if (!onCardapio || !lista.length) return;
    const novos = new Map(lista.map((l) => [l.id, precoParaCardapio(l.precoSugerido)]));
    onCardapio((cardapio || []).map((c) => (novos.has(c.id) ? { ...c, preco: novos.get(c.id) } : c)));
    avisar(lista.length === 1 ? `${lista[0].nome}: preço agora é ${brl(lista[0].precoSugerido)}.` : `${lista.length} preços atualizados no cardápio.`);
  };
  const aplicarTodos = () => {
    if (!sim.quantos) return;
    if (!window.confirm(`Aplicar o preço sugerido nos ${sim.quantos} itens que estão abaixo da meta?\n\nIsso muda o preço no cardápio (comandas e caixa já vendem pelo novo). Dá pra ajustar item por item depois.`)) return;
    aplicarPrecos(sim.itens);
  };

  // ---------------------------------------------------------------- PARÂMETROS
  const abrirRascunho = () => {
    const p = params;
    setRascunho({
      faturamento: String(p.faturamento).replace('.', ','), fixas: String(p.fixas).replace('.', ','), proLabore: String(p.proLabore).replace('.', ','),
      cartao: String(+(p.cartao * 100).toFixed(2)).replace('.', ','), impostos: String(+(p.impostos * 100).toFixed(2)).replace('.', ','),
      janelaDias: p.janelaDias,
      categorias: p.categorias.map((c) => ({ nome: c.nome, cmv: String(+(c.cmv * 100).toFixed(1)).replace('.', ','), ideal: String(+(c.ideal * 100).toFixed(1)).replace('.', ','), minima: String(+(c.minima * 100).toFixed(1)).replace('.', ','), porque: c.porque || '' })),
    });
  };
  useEffect(() => { if (aba === 'parametros' && !rascunho && carregado) abrirRascunho(); }, [aba, carregado]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvarParams = async (corpo) => {
    try {
      const j = await (await fetch('/api/precificacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
      if (j.ok) { setParams(paramsValidos(j.params)); setRascunho(null); avisar(corpo.acao === 'padrao' ? 'Voltou aos valores da planilha.' : 'Parâmetros salvos. Os preços sugeridos já se ajustaram.'); return true; }
      avisar(j.erro || 'Não consegui salvar.');
    } catch { avisar('Sem conexão.'); }
    return false;
  };
  const salvarRascunho = () => {
    const r = rascunho;
    const f = (t) => num(t);
    salvarParams({
      acao: 'salvar',
      params: {
        faturamento: f(r.faturamento), fixas: f(r.fixas), proLabore: f(r.proLabore), cartao: f(r.cartao) / 100, impostos: f(r.impostos) / 100, janelaDias: r.janelaDias,
        categorias: r.categorias.map((c) => ({ nome: c.nome, cmv: f(c.cmv) / 100, ideal: f(c.ideal) / 100, minima: f(c.minima) / 100, porque: c.porque })),
      },
    });
  };
  const trocarJanela = (dias) => salvarParams({ acao: 'salvar', params: { ...params, janelaDias: dias } });

  // ---------------------------------------------------------------- INSUMOS
  const salvarCusto = async (ins) => {
    const v = num(custos[ins.id]);
    if (!(v > 0) || !onAcaoEstoque) return;
    const r = await onAcaoEstoque({ acao: 'edit', id: ins.id, campos: { custo: v } });
    if (!r || !r.ok) { avisar((r && r.erro) || 'Não consegui guardar o custo.'); return; }
    { setCustos((c) => { const n = { ...c }; delete n[ins.id]; return n; }); avisar(`${ins.nome}: custo de ${brl(v)} por ${ins.unidade || 'unidade'} guardado.`); }
  };

  // ---------------------------------------------------------------- ITENS (lista)
  const categoriasDasLinhas = useMemo(() => [...new Set(linhas.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [linhas]);
  const itens = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas
      .filter((l) => (!filtroSit || l.situacao === filtroSit) && (!filtroCat || l.categoria === filtroCat) && (!q || l.nome.toLowerCase().includes(q)))
      .sort((a, b) => (ORDEM_SIT[a.situacao] - ORDEM_SIT[b.situacao]) || ((b.lucroTotal || 0) - (a.lucroTotal || 0)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [linhas, filtroSit, filtroCat, busca]);

  const irParaItens = (sit, cat) => { setFiltroSit(sit || ''); setFiltroCat(cat || ''); setBusca(''); setAba('itens'); if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const th = { fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '.05em', color: C.faint, fontWeight: 800, textAlign: 'right', padding: '6px 8px', whiteSpace: 'nowrap' };
  const td = { fontSize: 12.5, padding: '8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', borderTop: `1px solid ${C.hair}` };

  const cartaoItem = (l) => {
    const podeAplicar = l.precoSugerido != null && l.situacao !== 'Ideal' && l.precoSugerido > l.preco + 0.004 && onCardapio;
    return (
      <Card key={l.id} data-item-preco={l.id} style={{ marginBottom: 9, padding: 13, borderColor: l.situacao === 'Abaixo' ? C.red : undefined }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{l.nome}</div>
            <div style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>{l.categoria} · {l.qtd} no período</div>
          </div>
          <Selo s={l.situacao} />
        </div>
        {l.custo == null ? (
          <div style={{ fontSize: 12.5, color: C.amber, marginTop: 8, lineHeight: 1.45 }}>
            {l.ficha}. <button onClick={() => setAba('insumos')} style={{ background: 'none', border: 'none', padding: 0, color: C.accent, fontWeight: 800, cursor: 'pointer', textDecoration: 'underline', fontSize: 12.5 }}>Ver o que falta</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 10 }}>
              {[['Preço', brl(l.preco)], ['Custo', brl(l.custo)], ['CMV', pct(l.cmvPct)]].map(([t, v]) => (
                <div key={t}><div style={{ fontSize: 10.5, color: C.faint, textTransform: 'uppercase', letterSpacing: '.05em' }}>{t}</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{v}</div></div>
              ))}
              <div><div style={{ fontSize: 10.5, color: C.faint, textTransform: 'uppercase', letterSpacing: '.05em' }}>Margem</div><div data-margem style={{ fontSize: 15, fontWeight: 800, color: corDe(l.situacao), fontVariantNumeric: 'tabular-nums' }}>{pct(l.margem)}</div><div style={{ fontSize: 10.5, color: C.faint }}>meta {pct(l.metaIdeal, 0)}</div></div>
              <div><div style={{ fontSize: 10.5, color: C.faint, textTransform: 'uppercase', letterSpacing: '.05em' }}>Lucro un.</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: l.lucroUn < 0 ? C.red : C.text }}>{brl(l.lucroUn)}</div></div>
              <div><div style={{ fontSize: 10.5, color: C.faint, textTransform: 'uppercase', letterSpacing: '.05em' }}>Lucro total</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{l.qtd > 0 ? brl(l.lucroTotal) : '—'}</div></div>
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 8, lineHeight: 1.45 }}>
              Preço ideal <b style={{ color: C.text }}>{l.precoIdeal == null ? '—' : brl(l.precoIdeal)}</b>
              {l.situacao === 'Ideal'
                ? <> · <b style={{ color: C.green }}>está no preço certo ✓</b></>
                : l.precoSugerido != null ? <> · sugerido <b data-sugerido style={{ color: C.accent }}>{brl(l.precoSugerido)}</b> ({l.ajuste >= 0 ? '+' : ''}{pct(l.ajuste, 0)})</> : <> · as taxas + a margem passam de 100%: confere os parâmetros</>}
            </div>
            {podeAplicar && (
              <div style={{ marginTop: 9 }}>
                <Btn small onClick={() => aplicarPrecos([l])} data-aplicar={l.id}>Aplicar {brl(l.precoSugerido)}</Btn>
              </div>
            )}
          </>
        )}
      </Card>
    );
  };

  const abas = [['painel', 'Painel'], ['itens', `Itens (${linhas.length})`], ['parametros', 'Parâmetros'], ['insumos', `Insumos sem custo (${insumosSemCusto.length})`]];

  return (
    <div data-precificacao>
      <PageTitle sub="O preço certo de cada item, com as metas da planilha do Sebrae — tudo calculado sozinho">Precificação</PageTitle>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {abas.map(([v, rot]) => <Chip key={v} data-aba={v} ativo={aba === v} onClick={() => setAba(v)}>{rot}</Chip>)}
      </div>
      {aviso && <div data-aviso-preco style={{ fontSize: 13, color: C.accent, fontWeight: 700, marginBottom: 10 }}>{aviso}</div>}

      {aba === 'painel' && (
        <div data-painel-preco>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <span style={{ fontSize: 12.5, color: C.muted }}>Vendas dos últimos</span>
            {JANELAS.map((d) => <Chip key={d} data-janela={d} ativo={params.janelaDias === d} onClick={() => params.janelaDias !== d && trocarJanela(d)}>{d} dias</Chip>)}
          </div>
          <Resumo items={[
            { t: 'Receita no período', v: brl(resumo.receita) },
            { t: 'Lucro estimado', v: brl(resumo.lucro), c: resumo.lucro >= 0 ? C.green : C.red },
            { t: 'Margem média', v: pct(resumo.margem), s: 'só itens com custo' },
            { t: 'CMV médio', v: pct(resumo.cmv) },
            { t: 'Abaixo da mínima', v: String(resumo.abaixo), c: resumo.abaixo ? C.red : C.green, s: resumo.abaixo === 1 ? 'item' : 'itens' },
            { t: 'Sem custo', v: String(resumo.semCusto), c: resumo.semCusto ? C.amber : C.green, s: resumo.semCusto === 1 ? 'item' : 'itens' },
          ]} />

          {sim.quantos > 0 && (
            <Card data-simulacao style={{ marginBottom: 14, borderColor: C.accent }}>
              <div style={{ fontSize: 14.5, fontWeight: 800 }}>Onde mexer primeiro</div>
              <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginTop: 4 }}>
                <b style={{ color: C.text }}>{sim.quantos} {sim.quantos === 1 ? 'item está' : 'itens estão'}</b> abaixo da meta. Aplicando o preço sugerido neles, e vendendo o mesmo tanto, o lucro do período vai de <b style={{ color: C.text }}>{brl(sim.lucroAntes)}</b> a <b data-ganho style={{ color: C.green }}>{brl(sim.lucroDepois)}</b> (+{brl(sim.ganho)}) e a margem média de {pct(sim.margemAntes)} a <b style={{ color: C.green }}>{pct(sim.margemDepois)}</b>.
                <span style={{ color: C.faint }}> É conta, não promessa: preço maior pode vender um pouco menos.</span>
              </div>
              <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {onCardapio && <Btn small onClick={aplicarTodos} data-aplicar-todos>Aplicar nos {sim.quantos}</Btn>}
                <Btn small kind="ghost" onClick={() => irParaItens('Abaixo', '')}>Ver um por um</Btn>
              </div>
            </Card>
          )}

          <SecTitle>Resultado por categoria</SecTitle>
          <Card style={{ padding: '4px 6px', marginBottom: 14, overflowX: 'auto' }}>
            <table data-tabela-categorias style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={{ ...th, textAlign: 'left' }}>Categoria</th><th style={th}>Margem</th><th style={th}>CMV</th><th style={th}>Lucro</th><th style={th}>Situação</th>
              </tr></thead>
              <tbody>
                {porCat.map((c) => (
                  <tr key={c.nome} data-cat-linha={c.nome} onClick={() => irParaItens('', c.nome)} style={{ cursor: 'pointer' }}>
                    <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>
                      <div style={{ fontWeight: 700 }}>{c.nome}</div>
                      <div style={{ fontSize: 11, color: C.faint, fontWeight: 500 }}>{c.itens} {c.itens === 1 ? 'item' : 'itens'} · {brl(c.receita)} ({pct(c.pctReceita, 0)})</div>
                    </td>
                    <td style={{ ...td, color: c.margem == null ? C.faint : c.margem >= c.meta.ideal ? C.green : c.margem >= c.meta.minima ? C.amber : C.red, fontWeight: 800 }}>{pct(c.margem)}</td>
                    <td style={{ ...td, color: c.cmv != null && c.cmv > c.meta.cmv ? C.red : C.text }}>{pct(c.cmv)}</td>
                    <td style={td}>{brl(c.lucro)}</td>
                    <td style={{ ...td, fontSize: 11.5 }}>
                      <span style={{ color: C.green }}>{c.ideal}</span> · <span style={{ color: C.amber }}>{c.atencao}</span> · <span style={{ color: C.red }}>{c.abaixo}</span> · <span style={{ color: C.faint }}>{c.semCusto}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <div style={{ fontSize: 11.5, color: C.faint, margin: '-6px 2px 14px' }}>Situação: <span style={{ color: C.green }}>ideal</span> · <span style={{ color: C.amber }}>atenção</span> · <span style={{ color: C.red }}>abaixo</span> · <span style={{ color: C.faint }}>sem custo</span>. Toca numa categoria pra ver os itens.</div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
            <div>
              <SecTitle>10 que mais dão lucro</SecTitle>
              <Card data-top-lucro style={{ padding: 12 }}>
                {top.length === 0 ? <div style={{ fontSize: 13, color: C.faint }}>Nenhum item com custo vendeu neste período.</div> : top.map((l, i) => (
                  <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '5px 0', borderTop: i ? `1px solid ${C.hair}` : 'none' }}>
                    <span style={{ minWidth: 0 }}><span style={{ color: C.faint }}>{i + 1}.</span> {l.nome} <span style={{ color: C.faint, fontSize: 11.5 }}>· {l.categoria}</span></span>
                    <span style={{ flexShrink: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}><b>{brl(l.lucroTotal)}</b> <span style={{ color: C.faint, fontSize: 11.5 }}>{pct(l.margem, 0)}</span></span>
                  </div>
                ))}
              </Card>
            </div>
            <div>
              <SecTitle>10 piores margens</SecTitle>
              <Card data-piores style={{ padding: 12 }}>
                {piores.length === 0 ? <div style={{ fontSize: 13, color: C.faint }}>Sem itens com custo ainda.</div> : piores.map((l, i) => (
                  <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '5px 0', borderTop: i ? `1px solid ${C.hair}` : 'none' }}>
                    <span style={{ minWidth: 0 }}><span style={{ color: C.faint }}>{i + 1}.</span> {l.nome}</span>
                    <span style={{ flexShrink: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}><b style={{ color: l.margem < 0 ? C.red : C.amber }}>{pct(l.margem)}</b> <span style={{ color: C.faint, fontSize: 11.5 }}>→ {l.precoSugerido == null ? '—' : brl(l.precoSugerido)}</span></span>
                  </div>
                ))}
              </Card>
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: C.faint, marginTop: 12, lineHeight: 1.5 }}>
            Vendas de {janela.de.slice(8)}/{janela.de.slice(5, 7)} a {janela.ate.slice(8)}/{janela.ate.slice(5, 7)}. O rateio de fixos + pró-labore é {pct(taxaDeFixos(params))} do preço de cada item ({brl(params.fixas + params.proLabore)} ÷ {brl(params.faturamento)}).
          </div>
        </div>
      )}

      {aba === 'itens' && (
        <div data-itens-preco>
          <input data-busca-preco value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar item…" style={{ width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 10, padding: '10px 12px', fontSize: 14, marginBottom: 10 }} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {[['', 'Todos'], ['Abaixo', 'Abaixo'], ['Atenção', 'Atenção'], ['Ideal', 'Ideal'], ['Sem custo', 'Sem custo']].map(([v, rot]) => (
              <Chip key={v || 'todos'} data-filtro-sit={v || 'todos'} ativo={filtroSit === v} cor={v ? corDe(v) : undefined} onClick={() => setFiltroSit(v)}>{rot}</Chip>
            ))}
          </div>
          <select data-filtro-cat value={filtroCat} onChange={(e) => setFiltroCat(e.target.value)} style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 10, padding: '9px 10px', fontSize: 13.5, marginBottom: 12, maxWidth: '100%' }}>
            <option value="">Todas as categorias</option>
            {categoriasDasLinhas.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {itens.length === 0 ? <Empty>Nenhum item com esses filtros.</Empty> : itens.map(cartaoItem)}
        </div>
      )}

      {aba === 'parametros' && (
        <div data-parametros>
          {!rascunho ? <Empty>Carregando…</Empty> : (
            <>
              <Card style={{ marginBottom: 14 }}>
                <SecTitle>Parâmetros gerais</SecTitle>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 8 }}>
                  {[['faturamento', 'Faturamento ideal do mês (R$)'], ['fixas', 'Despesas fixas por mês (R$)'], ['proLabore', 'Pró-labore total por mês (R$)'], ['cartao', 'Cartão + comissão (%)'], ['impostos', 'Impostos (%)']].map(([k, rot]) => (
                    <label key={k} style={{ display: 'block' }}>
                      <span style={{ fontSize: 11.5, color: C.muted, display: 'block', marginBottom: 3 }}>{rot}</span>
                      <input data-param={k} inputMode="decimal" value={rascunho[k]} onChange={(e) => setRascunho((r) => ({ ...r, [k]: e.target.value }))} style={{ width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '9px 10px', fontSize: 14, fontVariantNumeric: 'tabular-nums' }} />
                    </label>
                  ))}
                </div>
                {/* O PRÓ-LABORE MORA EM DOIS LUGARES: nas contas fixas (quanto cada
                    sócio tira) e aqui (quanto o preço tem que pagar). Se os dois
                    discordam, a tela avisa em vez de calcular preço com o velho. */}
                {proLaboreFixo > 0 && Math.abs(proLaboreFixo - num(rascunho.proLabore)) > 0.5 && (
                  <div data-prolabore-diferente style={{ fontSize: 12.5, color: C.amber, marginTop: 10, lineHeight: 1.5 }}>
                    Nas Contas fixas o pró-labore soma {brl(proLaboreFixo)} por mês.{' '}
                    <button type="button" onClick={() => setRascunho((r) => ({ ...r, proLabore: String(proLaboreFixo).replace('.', ',') }))} style={{ background: 'none', border: 'none', color: C.accent, fontWeight: 800, fontSize: 12.5, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>Usar esse valor</button>
                  </div>
                )}
                <div data-rateio style={{ fontSize: 12.5, color: C.muted, marginTop: 10, lineHeight: 1.5 }}>
                  Fixos + pró-labore = <b style={{ color: C.text }}>{pct(((num(rascunho.fixas) + num(rascunho.proLabore)) / Math.max(1, num(rascunho.faturamento))))}</b> do preço de cada item. Esse é o pedaço do preço que paga as contas da casa antes de sobrar lucro.
                </div>
                <div style={{ fontSize: 11.5, color: C.amber, marginTop: 6 }}>A planilha deixou pra confirmar: imposto (6% da contabilidade ou 7%?), cartão (3% da maquininha ou 3,15%?), a meta de R$ 20 mil/mês e as metas por categoria (com os sócios).</div>
              </Card>

              <Card style={{ marginBottom: 14, padding: 12 }}>
                <SecTitle>Meta de cada categoria</SecTitle>
                <div style={{ fontSize: 12, color: C.faint, marginBottom: 8, lineHeight: 1.45 }}>O preço ideal e a situação de cada item usam a meta da categoria dele. Item de categoria que não está na lista usa a de "Outros".</div>
                {rascunho.categorias.map((c, i) => (
                  <div key={i} data-param-cat={c.nome} style={{ borderTop: i ? `1px solid ${C.hair}` : 'none', padding: '10px 0' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input value={c.nome} onChange={(e) => setRascunho((r) => ({ ...r, categorias: r.categorias.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) }))} placeholder="Nome da categoria" style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px', fontSize: 14, fontWeight: 700 }} />
                      <button title="Tirar esta categoria" onClick={() => setRascunho((r) => ({ ...r, categorias: r.categorias.filter((_, j) => j !== i) }))} style={{ background: 'none', border: 'none', color: C.faint, fontSize: 20, cursor: 'pointer', padding: '0 6px' }}>×</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 8 }}>
                      {[['cmv', 'CMV alvo %'], ['ideal', 'Margem ideal %'], ['minima', 'Margem mínima %']].map(([k, rot]) => (
                        <label key={k} style={{ display: 'block' }}>
                          <span style={{ fontSize: 10.5, color: C.faint, display: 'block', marginBottom: 3 }}>{rot}</span>
                          <input data-cat-campo={`${c.nome}|${k}`} inputMode="decimal" value={c[k]} onChange={(e) => setRascunho((r) => ({ ...r, categorias: r.categorias.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) }))} style={{ width: '100%', boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px 8px', fontSize: 14, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }} />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <button onClick={() => setRascunho((r) => ({ ...r, categorias: [...r.categorias, { nome: '', cmv: '40', ideal: '10', minima: '5', porque: '' }] }))} style={{ marginTop: 8, background: 'none', border: `1px dashed ${C.line}`, color: C.accent, borderRadius: 9, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>+ Categoria</button>
              </Card>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Btn onClick={salvarRascunho} data-salvar-params>Salvar parâmetros</Btn>
                <Btn kind="ghost" onClick={() => { if (window.confirm('Voltar aos valores da planilha? Isso apaga o que tu mudou aqui.')) salvarParams({ acao: 'padrao' }); }}>Voltar aos da planilha</Btn>
              </div>
            </>
          )}
        </div>
      )}

      {aba === 'insumos' && (
        <div data-insumos-sem-custo>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 12 }}>
            Estes insumos estão sem custo no estoque, e por isso os pratos que usam eles ficam <b style={{ color: C.text }}>sem preço sugerido</b>. Preenche o custo por unidade e o prato destrava na hora. Quem trava mais pratos vem primeiro.
          </div>
          {insumosSemCusto.length === 0 ? <Empty>Todos os insumos das fichas têm custo. ✓</Empty> : insumosSemCusto.map((ins) => (
            <Card key={ins.id} data-insumo={ins.id} style={{ marginBottom: 9, padding: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <div style={{ fontSize: 14.5, fontWeight: 800, overflowWrap: 'anywhere' }}>{ins.nome}</div>
                <div style={{ fontSize: 11.5, color: C.faint, flexShrink: 0 }}>{ins.unidade ? `por ${ins.unidade}` : ''}{!ins.removido ? ` · saldo ${ins.saldo}` : ''}</div>
              </div>
              <div style={{ fontSize: 12, color: C.amber, marginTop: 4, lineHeight: 1.45 }}>Trava {ins.pratos.length} {ins.pratos.length === 1 ? 'prato' : 'pratos'}: {ins.pratos.join(', ')}</div>
              {ins.removido ? (
                <div style={{ fontSize: 12, color: C.faint, marginTop: 6 }}>Este item foi apagado do estoque, mas ainda está numa ficha: refaz o ingrediente na ficha técnica.</div>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 9, alignItems: 'center' }}>
                  <input data-custo-insumo={ins.id} inputMode="decimal" value={custos[ins.id] || ''} onChange={(e) => setCustos((c) => ({ ...c, [ins.id]: e.target.value }))} placeholder={`R$ por ${ins.unidade || 'unidade'}`} style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '10px 11px', fontSize: 14, fontVariantNumeric: 'tabular-nums' }} />
                  <Btn small onClick={() => salvarCusto(ins)} disabled={!(num(custos[ins.id]) > 0)}>Guardar custo</Btn>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
