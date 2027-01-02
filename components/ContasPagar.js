'use client';
import React, { useState, useMemo } from 'react';
import { C, Card, Btn, KPI, Field, TextInput, NumInput, Select, Empty, SecTitle, PageTitle } from './ui';
import { brl, num, totalCompra, todayISO, fmtDate, addDays, daysBetween, uid, limparNome, montarParcelas, agruparContasAbertas, separarJuros, CATEGORIAS_PRODUTO, JUROS_ATRASO, ymOf, mesLabel } from '../lib/util';
import CalendarioFluxo from './CalendarioFluxo';
import ContasFixas from './ContasFixas';
import { ehContaFixa, despesaParecida, restoDaConta, valorTxt, DE_PESSOAL } from '../lib/contasFixas';

const formVazio = () => ({ fornecedor: '', descricao: '', categoria: '', valorTotal: '', parcelas: '1' });
const linhaVazia = () => [{ vencimento: todayISO(), valor: '' }];
const nfVazia = () => ({ produtos: '', icmsST: '', ipi: '', outros: '' });

export default function ContasPagar({ dados, onChange, despesas = [], onPagamento, contasFixas = null, onContasFixas }) {
  const hoje = todayISO();
  const [form, setForm] = useState(formVazio());
  const [parcelas, setParcelas] = useState(linhaVazia());
  const [notaFiscal, setNotaFiscal] = useState(nfVazia());
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const setNumParcelas = (v) => {
    setForm((f) => ({ ...f, parcelas: v }));
    setParcelas((prev) => montarParcelas(v, form.valorTotal, hoje, prev));
  };
  const setValorTotal = (v) => {
    setForm((f) => ({ ...f, valorTotal: v }));
    setParcelas((prev) => montarParcelas(form.parcelas, v, hoje, prev));
  };
  const setParcelaCampo = (i, campo) => (v) =>
    setParcelas((prev) => prev.map((p, idx) => (idx === i ? { ...p, [campo]: v } : p)));

  // Impostos da nota: soma produtos + ICMS ST + IPI + outros e joga no "Valor
  // total" automaticamente, pra bater com o boleto sem o dono ter que somar.
  const impostosNota = num(notaFiscal.icmsST) + num(notaFiscal.ipi) + num(notaFiscal.outros);
  const totalNota = num(notaFiscal.produtos) + impostosNota;
  const setNF = (k) => (v) => {
    const nf = { ...notaFiscal, [k]: v };
    setNotaFiscal(nf);
    const t = num(nf.produtos) + num(nf.icmsST) + num(nf.ipi) + num(nf.outros);
    setValorTotal(t > 0 ? t.toFixed(2).replace('.', ',') : '');
  };

  const nParcelas = parcelas.length;
  const somaParcelas = parcelas.reduce((s, p) => s + num(p.valor), 0);
  const totalDigitado = num(form.valorTotal);
  const somaBate = Math.abs(somaParcelas - totalDigitado) < 0.005;

  const registrar = () => {
    if (!form.fornecedor || !form.descricao) return;
    const notaObs = num(notaFiscal.produtos) > 0 && impostosNota > 0
      ? `Produtos ${brl(num(notaFiscal.produtos))} + impostos ${brl(impostosNota)}` : '';
    const novas = parcelas.map((p, i) => ({
      id: uid(), data: hoje, produto: limparNome(form.descricao), fornecedor: limparNome(form.fornecedor),
      categoria: form.categoria, quantidade: '1', valorUnit: p.valor || '0',
      formaPagto: 'Prazo', prazoDias: '', vencimento: p.vencimento, pago: 'Não',
      dataPagamento: '', obs: [nParcelas > 1 ? `Parcela ${i + 1}/${nParcelas}` : '', notaObs].filter(Boolean).join(' · '),
    }));
    onChange([...novas, ...dados]);
    setForm(formVazio());
    setParcelas(linhaVazia());
    setNotaFiscal(nfVazia());
  };

  const abertas = dados.filter((d) => d.pago !== 'Sim');
  const total = abertas.reduce((s, d) => s + totalCompra(d), 0);

  // Agrupa itens que compartilham a mesma "nota/boleto" (mesmo fornecedor) num
  // único pagamento. Itens sem nota ficam individuais. (Helper compartilhado com
  // a tela Hoje, pra os dois contarem boletos igual.)
  const grupos = useMemo(() => agruparContasAbertas(abertas), [abertas]);

  const vencidasGrupos = grupos.filter((g) => g.vencimento && g.vencimento < hoje);
  const totalVenc = vencidasGrupos.reduce((s, g) => s + g.total, 0);
  const proximas = grupos.filter((g) => g.vencimento && g.vencimento >= hoje && g.vencimento <= addDays(hoje, 7));

  // BOLETO ATRASADO SAI MAIS CARO QUE O BOLETO.
  //
  // "Estou pagando uns boletos atrasados e queria pôr os juros que estou
  // pagando e não temos essa opção." Não tinha mesmo: a baixa lançava sempre o
  // valor registrado, e o que o banco cobrou a mais ficava fora do sistema —
  // dinheiro saindo do caixa dela sem aparecer em lugar nenhum.
  //
  // O extra vira uma SEGUNDA despesa, na categoria de juros, em vez de engordar
  // a linha do fornecedor. Somado lá dentro, R$ 1.200 de mercadoria com R$ 80
  // de juros viram R$ 1.280 de "Fornecedores de insumo" — e aí o custo da
  // mercadoria aparece maior do que é, bem no número que ela usa pra conferir
  // preço de compra. Separado, ela enxerga quanto o atraso está custando.
  const [pagando, setPagando] = useState(null); // chave do grupo em confirmação
  const [jurosTxt, setJurosTxt] = useState('');
  // A CONTA FIXA É CRIADA COM O VALOR PREVISTO, e o previsto erra: a internet
  // vem mais barata, o DAS muda uns centavos, o pró-labore sai em pedaços. Então
  // ela confirma quanto saiu — e, se saiu menos, diz se o resto ainda deve.
  const [pagoTxt, setPagoTxt] = useState('');
  const [deixaResto, setDeixaResto] = useState(false);
  const fixaDe = (g) => (g.itens.length === 1 && ehContaFixa(g.itens[0]) ? g.itens[0] : null);
  const abrirPagamento = (g) => {
    const fixa = fixaDe(g);
    // Só pede os juros quando faz sentido pedir: conta vencida. Nas que estão
    // no prazo, "Marcar pago" continua sendo um toque só.
    if (fixa || (g.vencimento && g.vencimento < hoje)) {
      setPagando(g.chave); setJurosTxt('');
      setPagoTxt(fixa ? valorTxt(g.total) : '');
      setDeixaResto(!!fixa && DE_PESSOAL.includes(fixa.tipoConta));
    } else pagarGrupo(g, '');
  };

  // Marcar como pago: baixa a conta E lança a despesa automaticamente (pra não
  // esquecer de anotar). Guarda o id da despesa em cada item, pra permitir
  // desfazer depois removendo exatamente essa despesa.
  const pagarGrupo = (g, jurosEntrada = '') => {
    const ids = new Set(g.itens.map((x) => x.id));
    const despId = uid();
    const fixa = fixaDe(g);
    const valorPago = fixa ? num(pagoTxt) : g.total;
    const juros = separarJuros(jurosEntrada, valorPago);
    if (!(valorPago > 0)) return;
    const resto = fixa && deixaResto ? restoDaConta(fixa, valorPago, `fixa-${fixa.fixaId}-${fixa.fixaMes}-${uid()}`) : null;
    const atraso = g.vencimento && g.vencimento < hoje ? daysBetween(g.vencimento, hoje) : 0;
    const despesa = {
      // O TIPO DE CONTA VEM DA COMPRA, não é mais chutado.
      //
      // Era carimbado sempre como "Fornecedores de insumo". Quando o boleto era
      // de um equipamento ou de uma manutenção, o DRE recebia aquilo como custo
      // variável — e o lucro operacional aparecia menor do que é.
      id: despId, data: hoje, categoria: g.itens.find((x) => x && x.tipoConta)?.tipoConta || 'Fornecedores de insumo',
      descricao: [g.fornecedor, g.nota && `Nota ${g.nota}`,
        g.itens.some((x) => x && x.emergencia === 'Sim') && 'emergência'].filter(Boolean).join(' · ') || (g.itens[0].produto || 'Conta paga'),
      valor: valorPago.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      obs: fixa ? `Conta fixa de ${mesLabel(fixa.fixaMes)}` : 'Baixa de conta a pagar' + (g.itens.length > 1 ? ` · ${g.itens.length} itens` : ''),
      origem: 'conta-a-pagar',
    };
    const lancar = [despesa];
    let jurosId = '';
    if (juros > 0.005) {
      jurosId = uid();
      lancar.push({
        id: jurosId, data: hoje, categoria: JUROS_ATRASO,
        descricao: `Juros/multa · ${g.fornecedor || g.itens[0].produto || 'boleto'}`,
        valor: juros.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        obs: [atraso > 0 ? `${atraso} dia(s) de atraso` : '', `${fixa ? 'conta' : 'boleto'} de ${brl(valorPago)}`].filter(Boolean).join(' · '),
        origem: 'conta-a-pagar-juros',
      });
    }
    // Manda a INTENÇÃO (quais contas pagar + a despesa a lançar); o pai aplica
    // no estado mais recente, sem risco de apagar algo lançado no meio.
    onPagamento({
      pagarIds: [...ids], hoje, despId, jurosId, despesaNova: lancar,
      ...(fixa ? { valores: { [fixa.id]: valorTxt(valorPago) }, comprasNovas: resto ? [resto] : [] } : {}),
    });
    setPagando(null);
    setJurosTxt('');
  };

  // "SIM, É ESSA": a despesa que ela já tinha lançado na mão paga a conta fixa.
  // Nenhuma despesa nova nasce. Salário e pró-labore lançados pela metade (um
  // vale) deixam o resto em aberto.
  const casarComDespesa = (conta, d) => {
    const pago = num(d.valor);
    const resto = DE_PESSOAL.includes(conta.tipoConta) ? restoDaConta(conta, pago, `fixa-${conta.fixaId}-${conta.fixaMes}-${uid()}`) : null;
    onPagamento({ pagarIds: [conta.id], hoje: d.data, despId: d.id, despesaManual: true, valores: { [conta.id]: valorTxt(pago) }, comprasNovas: resto ? [resto] : [] });
  };
  const naoEEssa = (conta, d) => onChange(dados.map((x) => (x.id === conta.id ? { ...x, naoSao: [...(Array.isArray(x.naoSao) ? x.naoSao : []), d.id] } : x)));

  // Desfazer: volta a conta pra "em aberto" e remove as despesas lançadas
  // automaticamente (a do boleto e, se teve, a dos juros). Esquecer a dos juros
  // deixaria a conta voltar pra aberta com o juros ainda lançado — ela pagaria
  // de novo e o mês ficaria com juros em dobro.
  const desfazerGrupo = (g) => {
    const ids = new Set(g.itens.map((x) => x.id));
    // A despesa que ela mesma escreveu fica: aqui só se desfaz a ligação.
    const despIds = [...new Set(g.itens.flatMap((x) => [x.despesaManual ? '' : x.despesaId, x.jurosDespesaId]).filter(Boolean))];
    onPagamento({ estornarIds: [...ids], removerDespesaIds: despIds });
  };

  // Editar uma conta em aberto (fornecedor/categoria em comum + cada parcela).
  const [editChave, setEditChave] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const setEditField = (k) => (v) => setEditForm((f) => ({ ...f, [k]: v }));
  const setEditItem = (i, campo) => (v) => setEditForm((f) => ({ ...f, itens: f.itens.map((it, idx) => (idx === i ? { ...it, [campo]: v } : it)) }));
  const abrirEdicao = (g) => {
    setEditChave(g.chave);
    setEditForm({
      fornecedor: g.fornecedor || '',
      categoria: g.itens[0].categoria || '',
      // Um grupo é UM boleto: a data é dele, não de cada item da nota.
      vencimento: g.vencimento || '',
      itens: g.itens.map((it) => ({ id: it.id, produto: it.produto || '', valor: it.valorUnit || '' })),
    });
  };
  const cancelarEdicao = () => { setEditChave(null); setEditForm(null); };
  const salvarEdicao = () => {
    const m = new Map(editForm.itens.map((it) => [it.id, it]));
    onChange(dados.map((x) => {
      if (!m.has(x.id)) return x;
      const e = m.get(x.id);
      return { ...x, fornecedor: limparNome(editForm.fornecedor), categoria: editForm.categoria, produto: limparNome(e.produto), vencimento: editForm.vencimento, valorUnit: e.valor || '0' };
    }));
    cancelarEdicao();
  };
  const excluirGrupo = (g) => {
    const pergunta = fixaDe(g)
      ? 'Excluir só a conta deste mês? No mês que vem ela é criada de novo.\n\nPra parar de vez, toque em "Tirar" nas Contas fixas.'
      : 'Excluir esta conta em aberto? O lançamento será removido.';
    if (typeof window !== 'undefined' && !window.confirm(pergunta)) return;
    const ids = new Set(g.itens.map((x) => x.id));
    if (editChave === g.chave) cancelarEdicao();
    onChange(dados.filter((x) => !ids.has(x.id)));
  };

  // Contas já pagas, agrupadas e mais recentes primeiro (pra desfazer).
  const pagosGrupos = useMemo(() => {
    const map = new Map();
    for (const d of dados) {
      if (d.pago !== 'Sim') continue;
      const chave = d.despesaId ? `d:${d.despesaId}` : `p:${d.dataPagamento || ''}|${(d.fornecedor || '').trim().toLowerCase()}|${(d.nota || '').trim()}`;
      let g = map.get(chave);
      if (!g) { g = { chave, fornecedor: d.fornecedor, nota: (d.nota || '').trim(), dataPagamento: d.dataPagamento, itens: [], total: 0, despesaIds: new Set(), jurosIds: new Set(), auto: false }; map.set(chave, g); }
      g.itens.push(d);
      g.total += totalCompra(d);
      if (d.despesaId) { g.despesaIds.add(d.despesaId); g.auto = true; }
      if (d.jurosDespesaId) g.jurosIds.add(d.jurosDespesaId);
      if (d.dataPagamento && (!g.dataPagamento || d.dataPagamento > g.dataPagamento)) g.dataPagamento = d.dataPagamento;
    }
    return [...map.values()].sort((a, b) => (b.dataPagamento || '').localeCompare(a.dataPagamento || ''));
  }, [dados]);

  // Os juros saem das despesas na categoria de juros — as mesmas que o
  // pagamento de boleto atrasado cria. Nada é somado de novo por fora.
  const mesHoje = ymOf(todayISO());
  const somaJuros = (filtro) => {
    const l = (despesas || []).filter((d) => d && d.categoria === JUROS_ATRASO && filtro(String(d.data || '')));
    return { total: Math.round(l.reduce((s, d) => s + num(d.valor), 0) * 100) / 100, n: l.length };
  };
  const jurosMes = somaJuros((d) => d.slice(0, 7) === mesHoje);
  const jurosAno = somaJuros((d) => d.slice(0, 4) === mesHoje.slice(0, 4));

  return (
    <div>
      <PageTitle sub="Boletos e contas em aberto">Contas a Pagar</PageTitle>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
        <KPI titulo="Total em aberto" valor={brl(total)} cor={C.red} sub={`${grupos.length} conta(s)`} />
        <KPI titulo="Vencidas" valor={brl(totalVenc)} cor={vencidasGrupos.length ? C.red : C.faint} sub={`${vencidasGrupos.length} vencida(s)`} />
      </div>

      {/* OS JUROS DO MÊS, À VISTA.
          "Quero também ter bem claro o tanto de juros gasto no mês."
          O juro de boleto atrasado é o gasto mais evitável do bar, e ele se
          escondia: cada um virava uma linha no meio das despesas. Aqui ele é
          um número só, na tela onde se decide o que pagar primeiro. */}
      <Card data-placar="juros" style={{ marginBottom: 14, borderColor: jurosMes.total > 0 ? C.red : C.line }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: C.muted, textTransform: 'uppercase', letterSpacing: '.06em' }}>Juros e multas em {mesLabel(mesHoje)}</div>
            <div style={{ fontSize: 12, color: C.faint, marginTop: 3, lineHeight: 1.45 }}>
              {jurosMes.total > 0
                ? <>em {jurosMes.n} {jurosMes.n === 1 ? 'boleto pago atrasado' : 'boletos pagos atrasados'}{jurosAno.total > jurosMes.total + 0.005 ? <> · no ano: <b style={{ color: C.muted }}>{brl(jurosAno.total)}</b></> : null}</>
                : <>Nenhum juro pago neste mês.{jurosAno.total > 0 ? <> No ano: <b style={{ color: C.muted }}>{brl(jurosAno.total)}</b>.</> : null}</>}
            </div>
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: jurosMes.total > 0 ? C.red : C.green, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{brl(jurosMes.total)}</div>
        </div>
      </Card>

      {onContasFixas && <ContasFixas config={contasFixas} compras={dados} despesas={despesas} onSalvar={onContasFixas} />}

      <CalendarioFluxo contas={abertas} />

      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Registrar conta a pagar</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>Para boletos parcelados, informe o valor total e o nº de parcelas — cada uma vira uma conta com seu próprio vencimento.</div>

        <Field label="Fornecedor / conta"><TextInput value={form.fornecedor} onChange={set('fornecedor')} placeholder="Ambev, Energia, Aluguel…" /></Field>
        <Field label="Descrição"><TextInput value={form.descricao} onChange={set('descricao')} placeholder="Boleto compra, fatura…" /></Field>
        <Field label="Categoria (opcional)"><Select value={form.categoria} onChange={set('categoria')} options={CATEGORIAS_PRODUTO} /></Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Valor total (R$)"><NumInput value={form.valorTotal} onChange={setValorTotal} /></Field>
          <Field label="Nº de parcelas"><NumInput value={form.parcelas} onChange={setNumParcelas} placeholder="1" /></Field>
        </div>

        <details style={{ marginBottom: 14 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: C.muted, fontWeight: 600, padding: '2px 0' }}>+ Calcular pelo valor da nota (produtos + impostos)</summary>
          <div style={{ marginTop: 10, padding: 12, background: C.raised, borderRadius: 10 }}>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>Digite o valor dos produtos e os impostos da nota (ICMS ST, IPI…). O <b>Valor total</b> acima é somado sozinho, batendo com o boleto.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Produtos (R$)"><NumInput value={notaFiscal.produtos} onChange={setNF('produtos')} /></Field>
              <Field label="ICMS ST (R$)"><NumInput value={notaFiscal.icmsST} onChange={setNF('icmsST')} /></Field>
              <Field label="IPI (R$)"><NumInput value={notaFiscal.ipi} onChange={setNF('ipi')} /></Field>
              <Field label="Outros impostos (R$)"><NumInput value={notaFiscal.outros} onChange={setNF('outros')} /></Field>
            </div>
            {totalNota > 0 && (
              <div style={{ fontSize: 14, color: C.text, marginTop: 4 }}>
                Total da nota: <b style={{ color: C.accent }}>{brl(totalNota)}</b>
                {impostosNota > 0 && <span style={{ color: C.muted, fontSize: 12 }}> · produtos {brl(num(notaFiscal.produtos))} + impostos {brl(impostosNota)}</span>}
              </div>
            )}
          </div>
        </details>

        <div style={{ marginBottom: 6, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.muted, fontWeight: 600 }}>
          {nParcelas > 1 ? 'Datas e valores das parcelas' : 'Vencimento e valor'}
        </div>
        {parcelas.map((p, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: nParcelas > 1 ? 'auto 1fr 1fr' : '1fr 1fr', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            {nParcelas > 1 && <div style={{ fontSize: 13, color: C.faint, fontWeight: 700, width: 22 }}>{i + 1}ª</div>}
            <TextInput type="date" value={p.vencimento} onChange={setParcelaCampo(i, 'vencimento')} />
            <NumInput value={p.valor} onChange={setParcelaCampo(i, 'valor')} />
          </div>
        ))}

        {nParcelas > 1 && (
          <div style={{ fontSize: 13, marginTop: 4, marginBottom: 12, color: somaBate ? C.green : C.amber, fontWeight: 600 }}>
            Soma das parcelas: {brl(somaParcelas)}
            {totalDigitado > 0 && !somaBate && <span> · não bate com o total ({brl(totalDigitado)})</span>}
            {totalDigitado > 0 && somaBate && <span> confere</span>}
          </div>
        )}

        <div style={{ marginTop: 8 }}>
          <Btn onClick={registrar}>{nParcelas > 1 ? `Registrar ${nParcelas} parcelas` : 'Registrar conta'}</Btn>
        </div>
      </Card>

      {proximas.length > 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.amber }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.amber, fontWeight: 700 }}>Vencem nos próximos 7 dias</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{proximas.length} conta(s) chegando. Programe o caixa.</div>
        </Card>
      )}

      <SecTitle>Contas em aberto ({grupos.length})</SecTitle>
      <div style={{ fontSize: 12, color: C.muted, marginTop: -6, marginBottom: 10 }}>
        Ao marcar como pago, a conta também é lançada automaticamente em Despesas.
      </div>
      {grupos.length === 0 ? <Empty>Nenhuma conta em aberto.<br />Tudo pago por aqui.</Empty> :
        grupos.map((g) => {
          const vencida = g.vencimento && g.vencimento < hoje;
          const proxima = g.vencimento && g.vencimento >= hoje && g.vencimento <= addDays(hoje, 7);
          const cor = vencida ? C.red : proxima ? C.amber : C.line;
          const agrupado = g.itens.length > 1;
          const primeiro = g.itens[0];
          const titulo = g.fornecedor || primeiro.produto || 'Conta';
          const subtitulo = agrupado
            ? `${g.nota ? g.nota + ' · ' : ''}${g.itens.length} itens: ${g.itens.map((i) => i.produto).filter(Boolean).join(', ')}`
            : [primeiro.produto, g.nota && `Nota: ${g.nota}`, primeiro.obs].filter(Boolean).join(' · ');
          if (editChave === g.chave) {
            return (
              <Card key={g.chave} style={{ marginBottom: 8, padding: '14px', borderColor: C.accent }}>
                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>Editar conta</div>
                <Field label="Fornecedor / conta"><TextInput value={editForm.fornecedor} onChange={setEditField('fornecedor')} /></Field>
                {!fixaDe(g) && <Field label="Categoria"><Select value={editForm.categoria} onChange={setEditField('categoria')} options={CATEGORIAS_PRODUTO} /></Field>}
                <Field label="Vencimento"><TextInput type="date" value={editForm.vencimento} onChange={setEditField('vencimento')} /></Field>
                {editForm.itens.map((it, i) => (
                  <div key={it.id} style={{ marginBottom: 6, paddingTop: editForm.itens.length > 1 && i > 0 ? 10 : 0, borderTop: editForm.itens.length > 1 && i > 0 ? `1px solid ${C.line}` : 'none' }}>
                    {editForm.itens.length > 1 && <div style={{ fontSize: 12, color: C.faint, fontWeight: 700, marginBottom: 6 }}>Item {i + 1}</div>}
                    <Field label="Descrição"><TextInput value={it.produto} onChange={setEditItem(i, 'produto')} /></Field>
                    <Field label="Valor (R$)"><NumInput value={it.valor} onChange={setEditItem(i, 'valor')} /></Field>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                  <Btn onClick={salvarEdicao}>Salvar</Btn>
                  <Btn kind="ghost" onClick={cancelarEdicao}>Cancelar</Btn>
                </div>
              </Card>
            );
          }
          const fixa = fixaDe(g);
          const parecida = fixa ? despesaParecida(fixa, despesas, dados) : null;
          const falta = fixa ? Math.round((g.total - num(pagoTxt)) * 100) / 100 : 0;
          const base = fixa ? num(pagoTxt) : g.total;
          const juros = pagando === g.chave ? separarJuros(jurosTxt, base) : 0;
          return (
            <Card key={g.chave} data-conta={titulo} style={{ marginBottom: 8, padding: '12px 14px', borderColor: cor }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{titulo}</div>
                  {subtitulo && <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{subtitulo}</div>}
                  <div style={{ fontSize: 12, marginTop: 3, color: vencida ? C.red : proxima ? C.amber : C.faint, fontWeight: vencida || proxima ? 700 : 400 }}>
                    {g.vencimento ? `Vence ${fmtDate(g.vencimento)}${vencida ? ' · VENCIDA' : ''}` : 'Sem vencimento'} · {fixa ? 'Conta fixa' : g.formaPagto}
                  </div>
                </div>
                <div style={{ fontWeight: 800, color: C.text, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{brl(g.total)}</div>
              </div>
              {parecida && pagando !== g.chave && (
                <div data-ja-lancada style={{ marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
                  <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
                    Em Despesas já tem <b style={{ color: C.text }}>{limparNome(parecida.descricao) || parecida.categoria} · {brl(num(parecida.valor))}</b>, de {fmtDate(parecida.data)}. É o pagamento desta conta?
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <Btn kind="ok" small onClick={() => casarComDespesa(fixa, parecida)}>Sim, é essa</Btn>
                    <Btn kind="ghost" small onClick={() => naoEEssa(fixa, parecida)}>Não é</Btn>
                  </div>
                </div>
              )}
              {pagando === g.chave ? (
                <div style={{ marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 11 }}>
                  {fixa && (
                    <div data-quanto-pagou>
                      <Field label="Quanto foi pago (R$)"><NumInput value={pagoTxt} onChange={setPagoTxt} /></Field>
                      {num(pagoTxt) > 0 && falta > 0.005 && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, color: C.text, marginBottom: 12, cursor: 'pointer' }}>
                          <input type="checkbox" checked={deixaResto} onChange={(e) => setDeixaResto(e.target.checked)} style={{ width: 20, height: 20, accentColor: C.accent }} />
                          <span>Ainda faltam {brl(falta)}. Deixar em aberto.</span>
                        </label>
                      )}
                    </div>
                  )}
                  {vencida && (
                    <>
                      <div style={{ fontSize: 13, color: C.muted, marginBottom: 9, lineHeight: 1.5 }}>
                        Venceu há {daysBetween(g.vencimento, hoje)} dia(s). {fixa ? 'Se veio juros ou multa junto, põe aqui.' : 'Põe o total que saiu da conta, e eu separo os juros.'}
                        {' '}Se pagou só o valor {fixa ? 'da conta' : 'do boleto'}, deixa em branco.
                      </div>
                      <Field label={fixa ? 'Juros e multa (R$)' : 'Total pago, com juros (R$)'}><NumInput value={jurosTxt} onChange={setJurosTxt} /></Field>
                    </>
                  )}
                  <div style={{ fontSize: 14, marginBottom: 11 }}>
                    Sai do caixa: <b style={{ color: C.text }}>{brl(base + juros)}</b>
                    {juros > 0.005 && (
                      <div style={{ fontSize: 12, color: C.amber, marginTop: 3, fontWeight: 700 }}>
                        {fixa ? 'conta' : 'boleto'} {brl(base)} + juros {brl(juros)} — {(juros / Math.max(0.01, base) * 100).toFixed(1).replace('.', ',')}% a mais
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <Btn kind="ghost" small onClick={() => setPagando(null)}>Cancelar</Btn>
                    <Btn kind="ok" small disabled={!!fixa && !(num(pagoTxt) > 0)} onClick={() => pagarGrupo(g, jurosTxt)}>Confirmar pagamento</Btn>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 10 }}>
                  <Btn kind="ghost" small onClick={() => abrirEdicao(g)}>Editar</Btn>
                  <Btn kind="ok" small onClick={() => abrirPagamento(g)}>Marcar pago</Btn>
                  <Btn kind="danger" small onClick={() => excluirGrupo(g)}>Excluir</Btn>
                </div>
              )}
            </Card>
          );
        })}

      {pagosGrupos.length > 0 && (
        <details style={{ marginTop: 20 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, textTransform: 'uppercase', letterSpacing: '.08em', color: C.muted, fontWeight: 600, padding: '4px 0' }}>
            Contas pagas ({pagosGrupos.length}) — toque para ver / desfazer
          </summary>
          <div style={{ marginTop: 12 }}>
            {pagosGrupos.slice(0, 30).map((g) => {
              // O juros aparece na linha do boleto que o gerou. Solto lá em
              // Despesas ele vira um número sem dono, e dois meses depois ela
              // não saberia mais de qual conta atrasada ele veio.
              const jurosPago = [...g.jurosIds].reduce((s, id) => s + num((despesas.find((x) => x.id === id) || {}).valor), 0);
              return (
              <Card key={g.chave} style={{ marginBottom: 8, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{g.fornecedor || g.itens[0].produto || 'Conta'}</div>
                    <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>
                      {g.itens.length > 1 ? `${g.itens.length} itens` : (g.itens[0].produto || '')}{g.nota ? ` · Nota ${g.nota}` : ''}
                    </div>
                    <div style={{ fontSize: 12, color: C.faint, marginTop: 3 }}>
                      {g.dataPagamento ? `Pago em ${fmtDate(g.dataPagamento)}` : 'Pago'}{g.auto ? ' · lançado em Despesas' : ''}
                    </div>
                    {jurosPago > 0.005 && (
                      <div style={{ fontSize: 12, color: C.amber, marginTop: 3, fontWeight: 700 }}>
                        + {brl(jurosPago)} de juros e multa por atraso
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{brl(g.total + jurosPago)}</div>
                    <div style={{ marginTop: 8 }}><Btn kind="ghost" small onClick={() => desfazerGrupo(g)}>Desfazer</Btn></div>
                  </div>
                </div>
              </Card>
              );
            })}
            {pagosGrupos.length > 30 && <div style={{ fontSize: 12, color: C.faint, textAlign: 'center', marginTop: 6 }}>Mostrando as 30 mais recentes.</div>}
          </div>
        </details>
      )}
    </div>
  );
}
