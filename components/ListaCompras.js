'use client';
import React, { useState, useMemo, useEffect } from 'react';
import { C, Card, Btn, Field, TextInput, NumInput, Select, Empty, SecTitle, PageTitle, Sugestoes } from './ui';
import { brl, num, numQtd, todayISO, addDays, uid, limparNome, CATEGORIAS_PRODUTO } from '../lib/util';
import { analisarLista, entenderItens, juntarNaLista, nomesConhecidos, diaDoCarimbo, ADIAR_DIAS } from '../lib/listaInteligente';
import MicBtn from './MicBtn';

const itemVazio = () => ({ nome: '', quantidade: '', categoria: '' });

// Formata quando a cozinha deu OK numa tarefa (aceita ISO ou timestamp).
const fmtQuando = (v) => {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora}`;
};

// "Agora não" numa sugestão: some por uma semana, só neste aparelho.
const CHAVE_ADIADOS = 'picoos-lista-adiados';
const lerAdiados = () => { try { const v = JSON.parse(localStorage.getItem(CHAVE_ADIADOS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const gravarAdiados = (v) => { try { localStorage.setItem(CHAVE_ADIADOS, JSON.stringify(v)); } catch { /* sem armazenamento: vale só nesta visita */ } };

const quandoComprou = (ms) => {
  const d = diaDoCarimbo(ms);
  if (!d) return '';
  const h = todayISO();
  if (d === h) return 'hoje';
  if (d === addDays(h, -1)) return 'ontem';
  return `em ${d.slice(8, 10)}/${d.slice(5, 7)}`;
};
const juntarNomes = (ns) => (ns.length <= 1 ? ns.join('') : `${ns.slice(0, -1).join(', ')} e ${ns[ns.length - 1]}`);
const corDoNivel = (n) => (n === 'comprar' ? C.red : n === 'acabando' ? C.amber : C.faint);
const corDaSugestao = (t) => (t === 'acabou' ? C.red : t === 'acabando' ? C.amber : C.accent);
const POUCAS_SUGESTOES = 5;

const linkBtn = { background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: 4 };

export default function ListaCompras({
  itens = [], outraLista = [], modelos = [], cotacoes = [], compras = [], despesas = [], estoque = [], fichas = [], cardapio = [],
  onAplicar, tarefasCozinha = [], onTarefasCozinha, subtitulo, mostrarTarefasCozinha = false, sugerir = false,
}) {
  const sugestoesProdutos = useMemo(() => [
    ...estoque.map((e) => e && e.nome),
    ...(Array.isArray(compras) ? compras : []).map((c) => c && c.produto),
    ...(Array.isArray(cotacoes) ? cotacoes : []).map((c) => c && c.produto),
  ].filter(Boolean), [estoque, compras, cotacoes]);
  const [novo, setNovo] = useState(itemVazio());
  const [novaTarefaCoz, setNovaTarefaCoz] = useState('');
  const addTarefaCoz = () => { if (!novaTarefaCoz.trim() || !onTarefasCozinha) return; onTarefasCozinha([{ id: uid(), texto: novaTarefaCoz.trim() }, ...tarefasCozinha]); setNovaTarefaCoz(''); };
  const removerTarefaCoz = (id) => onTarefasCozinha && onTarefasCozinha(tarefasCozinha.filter((t) => t.id !== id));
  const [editId, setEditId] = useState(null);
  const [marcandoId, setMarcandoId] = useState(null);
  const [lancForm, setLancForm] = useState({ quantidade: '1', valor: '', fornecedor: '', forma: 'À vista', vencimento: '' });
  const [nomeModelo, setNomeModelo] = useState('');
  const [verComprados, setVerComprados] = useState(false);
  const [recado, setRecado] = useState('');
  const [recente, setRecente] = useState(null);     // o último marcado, pra desfazer
  const [adiados, setAdiados] = useState({});
  const [todasSug, setTodasSug] = useState(false);
  const [copiado, setCopiado] = useState('');
  // Lançamento em lote: vários itens do mesmo fornecedor num boleto só.
  const [selForn, setSelForn] = useState(null);
  const [selItens, setSelItens] = useState({});
  const [boleto, setBoleto] = useState({ fornecedor: '', forma: 'A prazo', vencimento: '', nota: '' });
  const set = (k) => (v) => setNovo((f) => ({ ...f, [k]: v }));
  const setLanc = (k) => (v) => setLancForm((f) => ({ ...f, [k]: v }));
  const setBol = (k) => (v) => setBoleto((f) => ({ ...f, [k]: v }));
  const setSelItem = (id, k) => (v) => setSelItens((m) => ({ ...m, [id]: { ...m[id], [k]: v } }));
  const toggleSel = (id) => setSelItens((m) => ({ ...m, [id]: { ...m[id], sel: !m[id]?.sel } }));

  // A barra do "desfazer" some sozinha; o "lançar" continua nos comprados.
  useEffect(() => {
    if (!recente) return undefined;
    const t = setTimeout(() => setRecente(null), 10000);
    return () => clearTimeout(t);
  }, [recente]);

  const hoje = todayISO();
  useEffect(() => {
    // O que já venceu sai da memória.
    const v = lerAdiados();
    const vivos = Object.fromEntries(Object.entries(v).filter(([, ate]) => typeof ate === 'string' && ate >= hoje));
    setAdiados(vivos);
    if (Object.keys(vivos).length !== Object.keys(v).length) gravarAdiados(vivos);
  }, [hoje]);

  // O que o app sabe de cada item, as sugestões e os pedidos por fornecedor.
  const analise = useMemo(
    () => analisarLista({ itens, outraLista, estoque, compras, cotacoes, fichas, cardapio, hoje, adiados, sugerir }),
    [itens, outraLista, estoque, compras, cotacoes, fichas, cardapio, hoje, adiados, sugerir],
  );
  const conhecidos = useMemo(() => nomesConhecidos({ estoque, compras, cotacoes }), [estoque, compras, cotacoes]);

  // Melhor preço já cotado para um produto, do jeito que veio (por embalagem):
  // é o que preenche o "valor unitário" ao lançar.
  const melhorCotacao = (nome) => {
    const key = limparNome(nome || '').toLowerCase();
    if (!key) return null;
    const matches = cotacoes.filter((c) => limparNome(c.produto || '').toLowerCase() === key && num(c.preco) > 0);
    if (!matches.length) return null;
    const best = matches.reduce((a, b) => (num(a.preco) <= num(b.preco) ? a : b));
    return { preco: num(best.preco), fornecedor: limparNome(best.fornecedor || '') };
  };

  const ativos = itens.filter((i) => !i.comprado);
  const comprados = itens.filter((i) => i.comprado);

  // --- pôr na lista: entende a frase e não repete o que já tem
  const recadoDe = (r) => {
    const partes = [];
    if (r.adicionados.length) partes.push(`Pus na lista: ${juntarNomes(r.adicionados)}.`);
    for (const j of r.jaTinha) partes.push(j.quantidade ? `${j.nome} já estava na lista — agora com ${j.quantidade}.` : `${j.nome} já estava na lista.`);
    return partes.join(' ');
  };
  const por = (novos) => {
    const r = juntarNaLista(itens, novos, { estoque });
    if (r.adicionados.length || r.jaTinha.some((j) => j.quantidade)) onAplicar({ listaCompras: r.itens });
    setRecado(recadoDe(r));
  };
  const salvarItem = () => {
    if (!novo.nome.trim()) return;
    if (editId) {
      const limpo = { nome: novo.nome.trim(), quantidade: novo.quantidade.trim(), categoria: novo.categoria };
      onAplicar({ listaCompras: itens.map((i) => (i.id === editId ? { ...i, ...limpo } : i)) });
      setNovo(itemVazio()); setEditId(null);
      return;
    }
    const lidos = entenderItens(novo.nome, conhecidos);
    if (!lidos.length) return;
    por(lidos);
    setNovo(itemVazio());
  };
  const editarItem = (it) => { setNovo({ nome: it.nome || '', quantidade: it.quantidade || '', categoria: it.categoria || '' }); setEditId(it.id); setRecado(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const excluirItem = (id) => { if (id === editId) { setNovo(itemVazio()); setEditId(null); } if (id === marcandoId) setMarcandoId(null); if (recente && recente.id === id) setRecente(null); onAplicar({ listaCompras: itens.filter((i) => i.id !== id) }); };
  const usarQtd = (it, q) => onAplicar({ listaCompras: itens.map((x) => (x.id === it.id ? { ...x, quantidade: q } : x)) });

  // --- sugestões
  const adiar = (s) => { const v = { ...adiados, [s.chave]: addDays(hoje, ADIAR_DIAS - 1) }; setAdiados(v); gravarAdiados(v); };
  const porSugestoes = (ss) => por(ss.map((s) => ({ nome: s.nome, quantidade: s.quantidade || '', categoria: s.categoria || '' })));

  // --- comprou: um toque marca; lançar a compra é opcional (e dá pra desfazer)
  const marcar = (it) => {
    onAplicar({ listaCompras: itens.map((x) => (x.id === it.id ? { ...x, comprado: true, compradoEm: Date.now() } : x)) });
    setRecente({ id: it.id, nome: it.nome });
    if (marcandoId === it.id) setMarcandoId(null);
  };
  const desmarcar = (it) => {
    onAplicar({ listaCompras: itens.map((x) => { if (x.id !== it.id) return x; const { compradoEm, ...resto } = x; return { ...resto, comprado: false, lancado: false }; }) });
    if (recente && recente.id === it.id) setRecente(null);
    if (marcandoId === it.id) setMarcandoId(null);
  };
  const abrirLancar = (it) => {
    const best = melhorCotacao(it.nome);
    const inf = analise.info.get(it.id);
    setMarcandoId(it.id);
    setLancForm({
      quantidade: numQtd(it.quantidade) > 0 ? String(numQtd(it.quantidade)).replace('.', ',') : '1',
      valor: best ? best.preco.toFixed(2).replace('.', ',') : '',
      fornecedor: (it.fornecedor && it.fornecedor.trim()) || best?.fornecedor || (inf && inf.fornecedor) || '',
      forma: 'À vista', vencimento: addDays(todayISO(), 7),
    });
  };
  const lancarAgora = () => {
    const it = recente && itens.find((x) => x.id === recente.id);
    if (!it) return;
    setVerComprados(true);
    abrirLancar(it);
    setRecente(null);
    setTimeout(() => { const el = document.querySelector(`[data-comprado="${it.id}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
  };

  const lancar = (it) => {
    const hoje = todayISO();
    const aVista = lancForm.forma === 'À vista';
    const unit = lancForm.valor || '0';
    const qtd = numQtd(lancForm.quantidade) > 0 ? numQtd(lancForm.quantidade) : 1;
    const total = qtd * num(unit);
    const totalStr = total.toFixed(2).replace('.', ',');
    const forn = lancForm.fornecedor.trim();
    const despId = aVista ? uid() : '';
    const compraEntry = {
      id: uid(), data: hoje, produto: it.nome, fornecedor: forn, categoria: it.categoria || '',
      quantidade: String(qtd), valorUnit: unit, formaPagto: aVista ? 'À vista' : 'Prazo', prazoDias: '',
      vencimento: aVista ? '' : (lancForm.vencimento || ''), pago: aVista ? 'Sim' : 'Não',
      dataPagamento: aVista ? hoje : '', despesaId: despId, obs: 'Lista de compras',
    };
    const payload = {
      listaCompras: itens.map((x) => (x.id === it.id ? { ...x, comprado: true, lancado: true, compradoEm: x.compradoEm || Date.now() } : x)),
      comprasNovas: [compraEntry],
    };
    if (aVista) payload.despesaNova = { id: despId, data: hoje, categoria: 'Fornecedores de insumo', descricao: [forn, it.nome].filter(Boolean).join(' · ') || it.nome, valor: totalStr, obs: 'Compra à vista (lista de compras)', origem: 'lista-compras' };
    if (num(unit) > 0 && forn) payload.cotacoesNovas = [{ id: uid(), data: hoje, produto: it.nome, fornecedor: forn, preco: unit, categoria: it.categoria || '' }];
    onAplicar(payload);
    setMarcandoId(null);
  };

  // --- Lançar vários itens num boleto só (mesmo fornecedor) ---
  const abrirBoleto = (g) => {
    const map = {};
    for (const it of g.itens) {
      const best = melhorCotacao(it.nome);
      map[it.id] = {
        sel: true,
        quantidade: numQtd(it.quantidade) > 0 ? String(numQtd(it.quantidade)).replace('.', ',') : '1',
        valor: best ? best.preco.toFixed(2).replace('.', ',') : '',
      };
    }
    setSelItens(map);
    setBoleto({ fornecedor: g.definido ? g.fornecedor : '', forma: 'A prazo', vencimento: addDays(todayISO(), 7), nota: '' });
    setSelForn(g.fornecedor);
    setMarcandoId(null);
  };
  const cancelarBoleto = () => { setSelForn(null); setSelItens({}); };

  const lancarBoleto = (g) => {
    const hoje = todayISO();
    const aVista = boleto.forma === 'À vista';
    const selecionados = g.itens.filter((it) => selItens[it.id]?.sel);
    if (!selecionados.length) return;
    const forn = boleto.fornecedor.trim();
    // Uma "nota" compartilhada faz os itens virarem UM boleto só em Contas a Pagar.
    const nota = aVista ? '' : (boleto.nota.trim() || `LC-${Date.now().toString(36).slice(-5).toUpperCase()}`);
    const despId = aVista ? uid() : '';
    let total = 0;
    const novasCompras = [];
    const novasCotacoes = [];
    const idsSel = new Set(selecionados.map((it) => it.id));
    for (const it of selecionados) {
      const f = selItens[it.id];
      const unit = f.valor || '0';
      const qtd = numQtd(f.quantidade) > 0 ? numQtd(f.quantidade) : 1;
      total += qtd * num(unit);
      novasCompras.push({
        id: uid(), data: hoje, produto: it.nome, fornecedor: forn, categoria: it.categoria || '',
        quantidade: String(qtd), valorUnit: unit, formaPagto: aVista ? 'À vista' : 'Prazo', prazoDias: '',
        vencimento: aVista ? '' : (boleto.vencimento || ''), pago: aVista ? 'Sim' : 'Não',
        dataPagamento: aVista ? hoje : '', despesaId: despId, nota, obs: 'Lista de compras',
      });
      if (num(unit) > 0 && forn) novasCotacoes.push({ id: uid(), data: hoje, produto: it.nome, fornecedor: forn, preco: unit, categoria: it.categoria || '' });
    }
    const payload = {
      listaCompras: itens.map((x) => (idsSel.has(x.id) ? { ...x, comprado: true, lancado: true, compradoEm: Date.now() } : x)),
      comprasNovas: novasCompras,
    };
    if (novasCotacoes.length) payload.cotacoesNovas = novasCotacoes;
    if (aVista) {
      const nomes = selecionados.map((it) => it.nome).slice(0, 3).join(', ') + (selecionados.length > 3 ? '…' : '');
      payload.despesaNova = { id: despId, data: hoje, categoria: 'Fornecedores de insumo', descricao: [forn, nomes].filter(Boolean).join(' · ') || nomes, valor: total.toFixed(2).replace('.', ','), obs: `Compra à vista (lista de compras · ${selecionados.length} itens)`, origem: 'lista-compras' };
    }
    onAplicar(payload);
    cancelarBoleto();
  };

  const limparComprados = () => { setRecente(null); onAplicar({ listaCompras: itens.filter((i) => !i.comprado) }); };

  // Modelos (listas recorrentes).
  const salvarModelo = () => {
    if (!nomeModelo.trim() || ativos.length === 0) return;
    const modelo = { id: uid(), nome: nomeModelo.trim(), itens: ativos.map((i) => ({ nome: i.nome, quantidade: i.quantidade || '', categoria: i.categoria || '' })) };
    onAplicar({ listasModelo: [modelo, ...modelos] });
    setNomeModelo('');
  };
  const carregarModelo = (modelo) => {
    por(modelo.itens.map((i) => ({ nome: i.nome, quantidade: i.quantidade || '', categoria: i.categoria || '' })));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const excluirModelo = (id) => onAplicar({ listasModelo: modelos.filter((m) => m.id !== id) });

  const copiar = async (g) => {
    try { await navigator.clipboard.writeText(g.mensagem); setCopiado(g.fornecedor); }
    catch { setCopiado(''); }
  };

  const Check = ({ marcado, onClick }) => (
    <button data-check onClick={onClick} aria-label={marcado ? 'Desmarcar' : 'Marcar como comprado'}
      style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, cursor: 'pointer', border: `2px solid ${marcado ? C.green : C.line}`, background: marcado ? C.green : 'transparent', marginTop: 1 }} />
  );

  const formLancar = (it) => (
    <div data-lancar-form style={{ background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: 12, marginTop: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Lançar em Compras / Contas a Pagar</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label="Qtd"><NumInput value={lancForm.quantidade} onChange={setLanc('quantidade')} /></Field>
        <Field label="Valor unitário (R$)"><NumInput value={lancForm.valor} onChange={setLanc('valor')} /></Field>
      </div>
      <Field label="Fornecedor"><TextInput value={lancForm.fornecedor} onChange={setLanc('fornecedor')} placeholder="Ambev…" /></Field>
      <div style={{ fontSize: 12, color: C.muted, margin: '-4px 0 10px' }}>
        Total: <b style={{ color: C.text }}>{brl((numQtd(lancForm.quantidade) > 0 ? numQtd(lancForm.quantidade) : 1) * num(lancForm.valor))}</b>
        {numQtd(lancForm.quantidade) > 1 && <span style={{ color: C.faint }}> ({numQtd(lancForm.quantidade)} × {brl(num(lancForm.valor))})</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: lancForm.forma === 'À vista' ? '1fr' : '1fr 1fr', gap: 10 }}>
        <Field label="Pagamento"><Select value={lancForm.forma} onChange={setLanc('forma')} options={['À vista', 'A prazo']} /></Field>
        {lancForm.forma === 'A prazo' && <Field label="Vencimento"><TextInput type="date" value={lancForm.vencimento} onChange={setLanc('vencimento')} /></Field>}
      </div>
      <div style={{ fontSize: 11, color: C.faint, margin: '-4px 0 10px' }}>
        {lancForm.forma === 'À vista' ? 'Vira uma despesa paga hoje.' : 'Vira uma conta a pagar com esse vencimento.'} O preço também entra nas Cotações.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Btn small onClick={() => lancar(it)}>Lançar</Btn>
        <Btn kind="ghost" small onClick={() => setMarcandoId(null)}>Agora não</Btn>
      </div>
    </div>
  );

  const sugestoes = analise.sugestoes;
  const sugVisiveis = todasSug ? sugestoes : sugestoes.slice(0, POUCAS_SUGESTOES);
  const recenteVivo = recente && itens.some((x) => x.id === recente.id && x.comprado) ? recente : null;

  return (
    <div>
      <PageTitle sub={subtitulo || 'O que falta repor no bar'}>Lista de Compras</PageTitle>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 12 }}>{editId ? 'Editar item' : 'O que falta?'}</div>
        <form onSubmit={(e) => { e.preventDefault(); salvarItem(); }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <div data-lista-entrada style={{ flex: 1, minWidth: 0 }}><TextInput value={novo.nome} onChange={set('nome')} placeholder={editId ? 'Nome do item' : 'Ex.: 2 fardos de heineken, limão e gelo'} list="lista-produtos" /></div>
            <MicBtn value={novo.nome} onChange={set('nome')} />
            <Sugestoes id="lista-produtos" itens={sugestoesProdutos} />
          </div>
          {!editId && <div style={{ fontSize: 12, color: C.faint, margin: '7px 2px 0', lineHeight: 1.45 }}>Dá pra pôr vários de uma vez, com a quantidade na frente. O que já está na lista não repete.</div>}
          {editId && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
              <Field label="Quantidade"><TextInput value={novo.quantidade} onChange={set('quantidade')} placeholder="2 fardos, 5kg…" /></Field>
              <Field label="Categoria"><Select value={novo.categoria} onChange={set('categoria')} options={CATEGORIAS_PRODUTO} /></Field>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: editId ? 0 : 12 }}>
            <Btn type="submit">{editId ? 'Salvar' : 'Pôr na lista'}</Btn>
            {editId && <Btn kind="ghost" onClick={() => { setNovo(itemVazio()); setEditId(null); }}>Cancelar</Btn>}
          </div>
        </form>
        {recado && !editId && <div data-lista-recado style={{ fontSize: 13, color: C.green, marginTop: 10, lineHeight: 1.45 }}>{recado}</div>}

        {!editId && analise.frequentes.length > 0 && (
          <div data-sempre style={{ marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 8 }}>Compras de sempre — toca pra pôr</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {analise.frequentes.map((f) => (
                <button key={f.chave} data-sempre-item={f.chave} onClick={() => porSugestoes([f])} title={`Comprado ${f.vezes} vezes nos últimos 3 meses`}
                  style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 999, padding: '6px 11px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                  + {f.nome}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {sugerir && sugestoes.length > 0 && (
        <Card data-sugestoes style={{ marginBottom: 16, padding: 14, borderColor: C.accent }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>O que está faltando <span style={{ color: C.faint, fontWeight: 600 }}>({sugestoes.length})</span></div>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Pelo estoque e pelo que tu costumas comprar.</div>
            </div>
            {sugestoes.length > 1 && <Btn small onClick={() => porSugestoes(sugestoes)} style={{ whiteSpace: 'nowrap', flexShrink: 0 }}><span data-sug-todas>Pôr todas</span></Btn>}
          </div>
          {sugVisiveis.map((s) => (
            <div key={s.chave} data-sugestao={s.chave} data-sug-tipo={s.tipo} style={{ display: 'flex', gap: 10, alignItems: 'center', borderTop: `1px solid ${C.line}`, padding: '10px 0 8px', marginTop: 8 }}>
              <span aria-hidden="true" style={{ width: 4, alignSelf: 'stretch', borderRadius: 4, background: corDaSugestao(s.tipo), flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{s.nome}{s.quantidade && <span style={{ color: C.muted, fontWeight: 400 }}> · {s.quantidade}</span>}</div>
                <div style={{ fontSize: 12, color: s.tipo === 'ritmo' ? C.muted : corDaSugestao(s.tipo), marginTop: 1 }}>{s.motivo}</div>
                {(s.qtdMotivo || s.onde) && <div style={{ fontSize: 11.5, color: C.faint, marginTop: 1 }}>{[s.quantidade && s.qtdMotivo ? `${s.quantidade}: ${s.qtdMotivo}` : '', s.onde].filter(Boolean).join(' · ')}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, flexShrink: 0 }}>
                <button data-sug-por onClick={() => porSugestoes([s])} style={{ background: C.accent, color: C.onAccent, border: 'none', borderRadius: 9, padding: '6px 11px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>+ Lista</button>
                <button data-sug-adiar onClick={() => adiar(s)} title={`Some por ${ADIAR_DIAS} dias`} style={{ ...linkBtn, color: C.faint, fontWeight: 600 }}>agora não</button>
              </div>
            </div>
          ))}
          {sugestoes.length > POUCAS_SUGESTOES && (
            <button data-sug-mais onClick={() => setTodasSug((v) => !v)} style={{ ...linkBtn, color: C.accent, padding: '8px 0 0' }}>
              {todasSug ? 'mostrar menos' : `ver mais ${sugestoes.length - POUCAS_SUGESTOES}`}
            </button>
          )}
        </Card>
      )}

      {recenteVivo && (
        // Embaixo da tela, perto do dedo: o item que ela marcou pode estar lá
        // no fim da lista, longe do topo.
        <div data-desfazer-barra role="status" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', zIndex: 60, width: 'min(520px, calc(100% - 32px))', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', background: C.raised, border: `1px solid ${C.line}`, borderRadius: 14, padding: '9px 10px 9px 14px', fontSize: 13, boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>
          <span style={{ flex: 1, minWidth: 160 }}><b>{recenteVivo.nome}</b> foi pros comprados.</span>
          <button data-lancar-agora onClick={lancarAgora} style={{ ...linkBtn, color: C.accent }}>Lançar a compra</button>
          <button data-desfazer onClick={() => { const it = itens.find((x) => x.id === recenteVivo.id); if (it) desmarcar(it); }} style={{ ...linkBtn, color: C.text }}>Desfazer</button>
          <button aria-label="Fechar" onClick={() => setRecente(null)} style={{ ...linkBtn, color: C.faint, fontSize: 18, lineHeight: 1 }}>×</button>
        </div>
      )}

      <SecTitle>A comprar ({ativos.length})</SecTitle>
      {ativos.length === 0 ? <Empty>Lista vazia.<br />{sugerir && sugestoes.length ? 'Olha acima o que está faltando — ou anote o que precisa.' : 'Anote o que está faltando no bar — ou carregue uma lista-modelo abaixo.'}</Empty> :
        analise.grupos.map((g) => (
          <Card key={g.fornecedor} data-grupo={g.fornecedor} style={{ marginBottom: 10, padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 14, minWidth: 0 }}>
                {g.definido ? g.fornecedor : 'Sem fornecedor ainda'}
                <span style={{ fontSize: 12, color: C.faint, fontWeight: 400 }}> · {g.itens.length} {g.itens.length === 1 ? 'item' : 'itens'}</span>
              </div>
              {g.total > 0 && <div data-grupo-total style={{ fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>~ <b style={{ color: C.text }}>{brl(g.total)}</b></div>}
            </div>
            {g.abaixoDoMinimo && <div style={{ fontSize: 12, color: C.amber, marginBottom: 6 }}>Abaixo do pedido mínimo dele ({brl(g.minPedido)}).</div>}
            {selForn !== g.fornecedor && (g.definido || g.itens.length > 1) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 2 }}>
                {g.definido && (
                  <span data-pedido-whats>
                    <Btn small href={`https://wa.me/?text=${encodeURIComponent(g.mensagem)}`} target="_blank" rel="noopener noreferrer">Mandar pedido no WhatsApp</Btn>
                  </span>
                )}
                {g.definido && <button data-pedido-copiar onClick={() => copiar(g)} style={{ ...linkBtn, color: C.muted }}>{copiado === g.fornecedor ? 'copiado!' : 'copiar pedido'}</button>}
                {g.itens.length > 1 && (
                  <button onClick={() => abrirBoleto(g)} style={{ background: 'none', border: `1px solid ${C.accent}`, color: C.accent, cursor: 'pointer', fontSize: 12, fontWeight: 700, borderRadius: 8, padding: '6px 10px' }}>
                    Comprei vários — lançar num boleto só
                  </button>
                )}
              </div>
            )}
            {selForn === g.fornecedor ? (() => {
              const totalBoleto = g.itens.reduce((s, it) => { const f = selItens[it.id]; if (!f?.sel) return s; const q = numQtd(f.quantidade) > 0 ? numQtd(f.quantidade) : 1; return s + q * num(f.valor); }, 0);
              const qtdeSel = g.itens.filter((it) => selItens[it.id]?.sel).length;
              const aVista = boleto.forma === 'À vista';
              return (
                <div style={{ background: C.panel2, border: `1px solid ${C.accent}`, borderRadius: 10, padding: 12, marginTop: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>Boleto único — marque os itens deste fornecedor</div>
                  <div style={{ fontSize: 11, color: C.faint, marginBottom: 10 }}>Confira quantidade e valor unitário de cada um. Tudo vira {aVista ? 'uma despesa' : 'uma conta a pagar'} só.</div>
                  {g.itens.map((it) => {
                    const f = selItens[it.id] || {};
                    return (
                      <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: `1px solid ${C.line}`, paddingTop: 8, marginTop: 8, opacity: f.sel ? 1 : 0.45 }}>
                        <button onClick={() => toggleSel(it.id)} aria-label={f.sel ? 'Tirar do boleto' : 'Pôr no boleto'}
                          style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, cursor: 'pointer', border: `2px solid ${f.sel ? C.accent : C.line}`, background: f.sel ? C.accent : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {f.sel && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 6.5" /></svg>}
                        </button>
                        <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>{it.nome}</div>
                        <div style={{ width: 56, flexShrink: 0 }}><NumInput value={f.quantidade || ''} onChange={setSelItem(it.id, 'quantidade')} /></div>
                        <span style={{ fontSize: 12, color: C.faint }}>×</span>
                        <div style={{ width: 82, flexShrink: 0 }}><NumInput value={f.valor || ''} onChange={setSelItem(it.id, 'valor')} /></div>
                      </div>
                    );
                  })}
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
                    <Field label="Fornecedor"><TextInput value={boleto.fornecedor} onChange={setBol('fornecedor')} placeholder="Ambev…" /></Field>
                    <div style={{ display: 'grid', gridTemplateColumns: aVista ? '1fr' : '1fr 1fr', gap: 10 }}>
                      <Field label="Pagamento"><Select value={boleto.forma} onChange={setBol('forma')} options={['À vista', 'A prazo']} /></Field>
                      {!aVista && <Field label="Vencimento"><TextInput type="date" value={boleto.vencimento} onChange={setBol('vencimento')} /></Field>}
                    </div>
                    {!aVista && <Field label="Nº do boleto / nota (opcional)"><TextInput value={boleto.nota} onChange={setBol('nota')} placeholder="Deixe em branco se não tiver" /></Field>}
                  </div>
                  <div style={{ fontSize: 14, margin: '2px 0 10px' }}>
                    Total do boleto: <b style={{ color: C.text }}>{brl(totalBoleto)}</b>
                    <span style={{ fontSize: 12, color: C.faint }}> · {qtdeSel} {qtdeSel === 1 ? 'item' : 'itens'}</span>
                  </div>
                  <div style={{ fontSize: 11, color: C.faint, marginBottom: 10 }}>
                    {aVista ? 'Vira uma despesa paga hoje.' : 'Vira uma conta a pagar única (todos os itens juntos) com esse vencimento.'} Os preços também entram nas Cotações.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Btn small onClick={() => lancarBoleto(g)}>Lançar boleto</Btn>
                    <Btn kind="ghost" small onClick={cancelarBoleto}>Cancelar</Btn>
                  </div>
                </div>
              );
            })() : g.itens.map((it) => {
              const inf = analise.info.get(it.id) || {};
              return (
                <div key={it.id} data-item={it.id} style={{ borderTop: `1px solid ${C.line}`, paddingTop: 9, marginTop: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <Check marcado={false} onClick={() => marcar(it)} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{it.nome}{it.quantidade && <span style={{ color: C.muted, fontWeight: 400 }}> · {it.quantidade}</span>}</div>
                      {inf.estoque && <div data-item-estoque style={{ fontSize: 12, color: corDoNivel(inf.estoque.nivel), marginTop: 1 }}>{inf.estoque.texto}</div>}
                      {inf.preco && <div data-item-preco style={{ fontSize: 12, color: inf.preco.maisBarato ? C.green : C.faint, marginTop: 1 }}>{inf.preco.texto}</div>}
                      {!inf.estoque && !inf.preco && <div style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{it.categoria || 'sem preço ainda'}</div>}
                      {inf.sugestaoQtd && (
                        <div data-item-qtd style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                          Quanto? <b style={{ color: C.text }}>{inf.sugestaoQtd.texto}</b> — {inf.sugestaoQtd.motivo}
                          <button data-usar-qtd onClick={() => usarQtd(it, inf.sugestaoQtd.texto)} style={{ ...linkBtn, color: C.accent, padding: '0 4px' }}>usar</button>
                        </div>
                      )}
                    </div>
                    <button onClick={() => editarItem(it)} title="Editar" style={{ ...linkBtn, color: C.accent }}>Editar</button>
                    <button onClick={() => excluirItem(it.id)} title="Excluir" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}>×</button>
                  </div>
                </div>
              );
            })}
          </Card>
        ))}

      {comprados.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '6px 2px 10px' }}>
            <button data-comprados-abrir onClick={() => setVerComprados((v) => !v)} style={{ background: 'none', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 13, fontWeight: 700, padding: 0 }}>
              {verComprados ? '▾' : '▸'} Comprados ({comprados.length})
            </button>
            <button onClick={limparComprados} style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: 0 }}>limpar comprados</button>
          </div>
          {verComprados && [...comprados].sort((a, b) => (Number(b.compradoEm) || 0) - (Number(a.compradoEm) || 0)).map((it) => (
            <Card key={it.id} data-comprado={it.id} style={{ marginBottom: 6, padding: '10px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Check marcado onClick={() => desmarcar(it)} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, color: C.faint, textDecoration: 'line-through' }}>{it.nome}{it.quantidade && ` · ${it.quantidade}`}</div>
                  {it.compradoEm && <div style={{ fontSize: 11, color: C.faint }}>comprado {quandoComprou(it.compradoEm)}</div>}
                </div>
                {it.lancado
                  ? <span style={{ fontSize: 11, fontWeight: 700, color: C.green, background: `${C.hair}`, borderRadius: 999, padding: '2px 8px' }}>lançado</span>
                  : marcandoId !== it.id && <button data-lancar onClick={() => abrirLancar(it)} style={{ ...linkBtn, color: C.accent }}>lançar</button>}
                <button onClick={() => excluirItem(it.id)} title="Excluir" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}>×</button>
              </div>
              {marcandoId === it.id && formLancar(it)}
            </Card>
          ))}
        </div>
      )}

      <div style={{ marginTop: 22 }}>
        <SecTitle>Listas-modelo</SecTitle>
        <Card style={{ padding: 14 }}>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>Salve listas que se repetem (ex.: “Reposição semanal de bebidas”) e recarregue num toque.</div>
          {modelos.length === 0 ? <div style={{ fontSize: 13, color: C.faint, marginBottom: 12 }}>Nenhum modelo salvo ainda.</div> :
            modelos.map((m) => (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: `1px solid ${C.line}`, padding: '9px 0' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{m.nome}</div>
                  <div style={{ fontSize: 12, color: C.faint }}>{m.itens.length} {m.itens.length === 1 ? 'item' : 'itens'}: {m.itens.map((i) => i.nome).slice(0, 4).join(', ')}{m.itens.length > 4 ? '…' : ''}</div>
                </div>
                <Btn kind="ghost" small onClick={() => carregarModelo(m)}>Carregar</Btn>
                <button onClick={() => excluirModelo(m.id)} title="Excluir modelo" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}>×</button>
              </div>
            ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
            <div style={{ flex: 1, minWidth: 0 }}><TextInput value={nomeModelo} onChange={setNomeModelo} placeholder="Nome do modelo (ex.: Reposição semanal)" /></div>
            <Btn small onClick={salvarModelo}>Salvar lista atual</Btn>
          </div>
          {ativos.length === 0 && <div style={{ fontSize: 11, color: C.faint, marginTop: 6 }}>Adicione itens acima para salvar como modelo.</div>}
        </Card>
      </div>

      {mostrarTarefasCozinha && (
      <div style={{ marginTop: 22 }}>
        <SecTitle>Tarefas para a cozinha</SecTitle>
        <Card style={{ padding: 14 }}>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>Recados e tarefas que aparecem no acesso da cozinha (ela vê, não edita).</div>
          {tarefasCozinha.length === 0 ? <div style={{ fontSize: 13, color: C.faint, marginBottom: 12 }}>Nenhuma tarefa para a cozinha ainda.</div> :
            tarefasCozinha.map((t) => (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: `1px solid ${C.line}`, padding: '9px 0' }}>
                <span style={{ width: 18, height: 18, borderRadius: 6, flexShrink: 0, border: `2px solid ${t.feito ? C.green : C.line}`, background: t.feito ? C.green : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {t.feito && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#06101F" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 6.5" /></svg>}
                </span>
                <div style={{ flex: 1, minWidth: 0, fontSize: 14, color: t.feito ? C.faint : C.text, textDecoration: t.feito ? 'line-through' : 'none' }}>{t.texto}</div>
                {t.feito && (
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.green }}>feita</div>
                    {t.feitoEm && <div style={{ fontSize: 10, color: C.faint, whiteSpace: 'nowrap' }}>{fmtQuando(t.feitoEm)}</div>}
                  </div>
                )}
                <button onClick={() => removerTarefaCoz(t.id)} title="Remover" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}>×</button>
              </div>
            ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
            <div style={{ flex: 1, minWidth: 0 }}><TextInput value={novaTarefaCoz} onChange={setNovaTarefaCoz} placeholder="Ex.: Descongelar o frango pra amanhã" /></div>
            <Btn small onClick={addTarefaCoz}>Adicionar</Btn>
          </div>
        </Card>
      </div>
      )}
    </div>
  );
}
