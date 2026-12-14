'use client';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { C, Card, Btn, KPI, Field, TextInput, NumInput, QtdInput, Select, Empty, Resumo, SecTitle, PageTitle, Sugestoes, Icone } from './ui';
import { brl, num, numQtd, totalCompra, todayISO, ymOf, fmtDate, addDays, uid, limparNome, montarParcelas, ratearParcelas, CATEGORIAS_PRODUTO, CATEGORIAS_DESPESA, paraCampo } from '../lib/util';
import { resolverCompraNoEstoque, entradaDaCompra, comprasPendentesDeEstoque, fatorEntre, UNIDADES, embalagemQueFalta } from '../lib/estoque';
import { efeitoDaEdicaoNaDespesa } from '../lib/despesaDaCompra';
import { precoNaUnidadeDoItem } from '../lib/cotacao';
import { guardarRascunho, lerRascunho, limparRascunho, registrarTentativa, lerTentativas, limparTentativas, quandoBR } from '../lib/notaPendente';

// Dados compartilhados da compra (valem pra todos os itens do carrinho).
// tipoConta: ONDE ISTO CAI NO DRE.
//
// Antes a despesa nascida de uma compra era carimbada sempre como
// "Fornecedores de insumo", escrito fixo no código. Pra bebida e comida está
// certo. Pra uma panela, uma peça de manutenção ou um equipamento, não: aquilo
// vira custo variável no DRE quando não é, e o lucro operacional aparece menor
// do que de verdade. Era por isso que a mesma compra acabava sendo lançada
// também em Despesas, à mão — e aí o estoque ficava de fora.
//
// emergencia: a corrida ao mercado no meio do expediente. Costuma ser a compra
// mais cara do mês e ninguém mede, porque não havia onde marcar.
const TIPO_PADRAO = 'Fornecedores de insumo';
const impostoVazio = () => ({ icmsST: '', ipi: '', outros: '' });
const compraVazia = () => ({
  data: todayISO(), fornecedor: '', formaPagto: 'À vista', pago: 'Sim', vencimento: '', nota: '',
  tipoConta: TIPO_PADRAO, emergencia: false, imposto: impostoVazio(),
});
// Item que está sendo digitado antes de entrar no carrinho.
// estoqueId: em qual item do estoque esta compra vai somar. Vazio = o sistema
// descobre pelo nome; 'nenhum' = ela disse que não controla isso no estoque.
// conteudo/conteudoUnid: o que vem DENTRO de cada um. "3 × Polenta 2kg" são 3
// na nota e 6 kg na prateleira. Vazio = 1 comprado vira 1 no estoque.
const itemVazio = () => ({ produto: '', categoria: '', quantidade: '', valorUnit: '', estoqueId: '', conteudo: '', conteudoUnid: '' });

// Mostra, ANTES de registrar, onde a compra vai cair no estoque.
//
// Era esse o buraco: a compra ia pra despesa e pra contas a pagar na hora, mas
// o saldo do estoque só subia se o nome batesse com um item cadastrado. Quando
// não batia, não acontecia nada e nada dizia nada. Agora o destino aparece na
// tela enquanto ela digita, e dá pra corrigir ali mesmo.
function DestinoEstoque({ item: linha, estoque, onLigar, compacto }) {
  const { produto, estoqueId } = linha;
  if (!produto) return null;
  const alvo = resolverCompraNoEstoque(linha, estoque);
  const entrada = alvo ? entradaDaCompra(linha, alvo.item) : null;
  const q = entrada ? entrada.qtd : (numQtd(linha.quantidade) || 0);
  const desligado = estoqueId === 'nenhum';
  const cor = alvo ? (entrada && entrada.erro ? C.amber : C.green) : desligado ? C.faint : C.amber;
  const base = { fontSize: compacto ? 11.5 : 12.5, color: cor, lineHeight: 1.45 };
  if (compacto) {
    const somaria = q > 0 ? ` (+${[q, alvo && alvo.item.unidade].filter(Boolean).join(' ')})` : '';
    return (
      <div style={base}>
        {alvo ? `→ estoque: ${alvo.item.nome}${somaria}`
          : desligado ? '→ fora do estoque' : <><Icone nome="alerta" style={{ marginRight: 4 }} />não vai entrar no estoque</>}
      </div>
    );
  }
  return (
    <div style={{ background: C.panel2, border: `1px solid ${cor}55`, borderRadius: 10, padding: 10, margin: '-4px 0 12px' }}>
      <div style={base}>
        {alvo ? (
          <>
            Vai somar no estoque em <b style={{ color: C.text }}>{alvo.item.nome}</b>
            {q > 0 && <> — <b style={{ color: C.text }}>+{q} {alvo.item.unidade || ''}</b></>}
            {entrada && entrada.convertido && entrada.custo > 0 && (
              <span style={{ color: C.muted }}> · custo {brl(entrada.custo)} por {alvo.item.unidade || 'un'}</span>
            )}
            {alvo.como === 'parecido' && <span style={{ color: C.muted }}> (casou pelo nome parecido — confere)</span>}
            {entrada && entrada.erro && <div style={{ color: C.amber, marginTop: 4 }}><Icone nome="alerta" style={{ marginRight: 5 }} />{entrada.erro} — vai entrar como {q} {alvo.item.unidade || 'un'}.</div>}
          </>
        ) : desligado ? (
          'Este produto não entra no estoque. Vai só pra despesa e pras contas.'
        ) : (
          <>Este produto <b>não está no estoque</b>, então esta compra não vai aumentar saldo nenhum — só vira despesa e conta a pagar. Liga ele a um item aqui embaixo, ou cadastra o produto em Abastecimento → Estoque.</>
        )}
      </div>
      <select
        value={estoqueId || (alvo ? alvo.item.id : '')}
        onChange={(e) => onLigar(e.target.value)}
        style={{ marginTop: 8, width: '100%', padding: '7px 9px', borderRadius: 9, fontSize: 12.5, background: C.panel, color: C.text, border: `1px solid ${C.line}` }}
      >
        <option value="">Descobrir pelo nome</option>
        {(estoque || []).map((it) => <option key={it.id} value={it.id}>{it.nome}{it.unidade ? ` (${it.unidade})` : ''}</option>)}
        <option value="nenhum">Não controlo isso no estoque</option>
      </select>
    </div>
  );
}

// Compras já registradas que nunca viraram saldo. Em vez de mandar ela digitar
// a nota de novo, lança com um toque — a conta já existe, falta só a prateleira.
// Fechado por padrão: é um aviso, não o assunto da tela. Aberto, vira a lista
// com os botões. Uma parede de 20 linhas com botão azul em cada uma estava
// tapando a tela de Compras, que é onde ela vem pra trabalhar.
function FaltouNoEstoque({ pendentes, onLancar, onDispensar, onLigar, estoque = [], ocupado }) {
  const [aberto, setAberto] = useState(false);
  if (!pendentes.length) return null;
  // So entra no "lancar todas" quem ja tem destino. As sem item precisam da
  // ligacao antes, e ela e a unica que sabe qual item e.
  const ids = pendentes.filter((x) => !x.semItem).map((x) => x.compra.id);
  const semDestino = pendentes.filter((x) => x.semItem).length;
  const opcoes = [...estoque].filter(Boolean).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          background: 'transparent', border: `1px solid ${C.amber}55`, borderRadius: 10,
          padding: '9px 12px', marginBottom: 14, cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ fontSize: 12.5, color: C.amber, lineHeight: 1.4 }}>
          {pendentes.length} compra{pendentes.length > 1 ? 's' : ''} {pendentes.length > 1 ? 'não somaram' : 'não somou'} saldo no estoque
          {semDestino > 0 && <b> · {semDestino} sem item ligado</b>}
        </span>
        <span style={{ fontSize: 12, color: C.muted, flexShrink: 0 }}>ver</span>
      </button>
    );
  }

  return (
    <Card style={{ marginBottom: 14, borderColor: `${C.amber}55` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: C.amber }}>Não somou no estoque ({pendentes.length})</div>
        <button onClick={() => setAberto(false)} style={{ background: 'none', border: 'none', color: C.muted, fontSize: 12, cursor: 'pointer', padding: 2 }}>fechar</button>
      </div>
      <div style={{ fontSize: 12, color: C.muted, margin: '4px 0 10px', lineHeight: 1.5 }}>
        Já estão no financeiro, só não somaram saldo. Se tu já deu entrada na mão lá atrás, usa <b>Dispensar</b> — senão
        entra duas vezes.
      </div>
      <div style={{ maxHeight: 260, overflowY: 'auto', margin: '0 -4px', padding: '0 4px' }}>
        {pendentes.map(({ compra: c, item, entrada, semItem }) => (
          <div key={c.id} style={{ padding: '6px 0', borderTop: `1px solid ${C.hair}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, color: C.text }}>{limparNome(c.produto)}</div>
                <div style={{ fontSize: 11.5, color: semItem ? C.amber : C.faint }}>
                  {fmtDate(c.data)}
                  {semItem
                    ? ` · ${numQtd(c.qtdCompra || c.quantidade)} ${c.embalagem || ''} — não achei esse produto no estoque`
                    : <> · <b style={{ color: C.green }}>+{entrada.qtd} {item.unidade || 'un'}</b> em {item.nome}
                        {entrada.convertido && entrada.custo > 0 ? ` · ${brl(entrada.custo)}/${item.unidade || 'un'}` : ''}</>}
                </div>
              </div>
              {!semItem && <Btn small kind="ghost" onClick={() => onLancar([c.id])}>Entrar</Btn>}
            </div>
            {/* Sem destino, o unico caminho honesto e perguntar. O nome que ela
                digita na nota quase nunca e o nome do cadastro — "Coca Cola
                310ml Zero" comprada, "Coca Cola lata ZERO 350ml" cadastrada. */}
            {semItem && (
              <select
                value=""
                onChange={(e) => e.target.value && onLigar(c.id, e.target.value)}
                style={{ marginTop: 6, width: '100%', padding: '7px 9px', borderRadius: 9, fontSize: 12.5, background: C.panel, color: C.text, border: `1px solid ${C.line}` }}
              >
                <option value="">— ligar a um item do estoque —</option>
                {opcoes.map((it) => <option key={it.id} value={it.id}>{limparNome(it.nome)} ({it.unidade || 'un'})</option>)}
                <option value="nenhum">Não é item de estoque (só despesa)</option>
              </select>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        {ids.length > 0 && <Btn small onClick={() => onLancar(ids)}>{ocupado ? 'Lançando…' : `Lançar todas (${ids.length})`}</Btn>}
        <Btn small kind="ghost" onClick={() => onDispensar(ids)}>Dispensar todas</Btn>
      </div>
    </Card>
  );
}

export default function Compras({ dados, cotacoes, despesas = [], estoque = [], onChange, onRegistrar, onPagamento, onEstoque, carrinhoInicial = null, onCarrinhoUsado }) {
  // Sugestões de produto: os itens do ESTOQUE primeiro (esses fazem a compra
  // entrar automático), mais o que já foi comprado/cotado. Digitar e escolher a
  // sugestão garante o nome IGUAL — sem precisar decorar.
  const sugestoesProdutos = useMemo(() => [
    ...estoque.map((e) => e && e.nome),
    ...(Array.isArray(dados) ? dados : []).map((d) => d && d.produto),
    ...(Array.isArray(cotacoes) ? cotacoes : []).map((c) => c && c.produto),
  ].filter(Boolean), [estoque, dados, cotacoes]);
  const [compra, setCompra] = useState(compraVazia());
  const [item, setItem] = useState(itemVazio());
  const [carrinho, setCarrinho] = useState([]);
  const [gerarCotacao, setGerarCotacao] = useState(true);
  const [editId, setEditId] = useState(null);
  // O que a edição fez com o dinheiro, escrito na tela. Sem isto ela salvava e
  // saía sem saber se o financeiro andou — que foi exatamente a queixa.
  const [msgEdicao, setMsgEdicao] = useState('');
  const [filtroMes, setFiltroMes] = useState(ymOf(todayISO()));
  const [busca, setBusca] = useState('');
  // Boleto parcelado: uma linha por vencimento, com o valor de cada uma.
  const [nParcelas, setNParcelas] = useState('1');
  const [parcelas, setParcelas] = useState([]);
  const [lancando, setLancando] = useState(false);
  const [msgLanc, setMsgLanc] = useState('');
  // O recado de "somei no estoque" some sozinho; o de problema, não. E o
  // relógio de um nunca pode apagar o recado do outro — foi assim que um aviso
  // que importava já sumiu da tela antes de ela ler.
  const relogioLanc = useRef(null);
  const avisarLanc = (texto, apagarEm = 0) => {
    clearTimeout(relogioLanc.current);
    setMsgLanc(texto);
    if (apagarEm > 0) relogioLanc.current = setTimeout(() => setMsgLanc(''), apagarEm);
  };
  // Gravando a compra. Trava o botão (dois toques = duas notas) e diz na tela
  // que está indo, porque no celular dela a volta do servidor demora.
  const [salvando, setSalvando] = useState(false);
  // A caixa-preta: o que foi enviado e o que voltou, nas últimas vezes. É o que
  // transforma "não entrou" (mistério) em uma linha que dá pra ler.
  const [tentativas, setTentativas] = useState([]);
  const [verTentativas, setVerTentativas] = useState(false);
  const [rascunhoVoltou, setRascunhoVoltou] = useState(false);
  const [falhou, setFalhou] = useState('');

  // AO ABRIR A TELA: se ficou uma nota digitada e não gravada, ela volta.
  //
  // Antes, uma gravação que não foi levava a nota inteira com ela — e ela
  // descobria depois, tendo que digitar tudo de novo, produto por produto.
  useEffect(() => {
    setTentativas(lerTentativas());
    if (carrinhoInicial || carrinho.length) return;
    const r = lerRascunho();
    if (!r) return;
    if (r.compra) setCompra({ ...compraVazia(), ...r.compra });
    if (Array.isArray(r.carrinho)) setCarrinho(r.carrinho);
    if (r.nParcelas) setNParcelas(r.nParcelas);
    if (Array.isArray(r.parcelas)) setParcelas(r.parcelas);
    setRascunhoVoltou(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // E a cada mexida no carrinho, guarda de novo. Editar uma linha antiga não é
  // nota nova, então não mexe no rascunho.
  useEffect(() => {
    if (editId) return;
    guardarRascunho(carrinho.length ? { compra, carrinho, nParcelas, parcelas } : null);
  }, [compra, carrinho, nParcelas, parcelas, editId]);

  // Compras registradas que não viraram saldo. O servidor refaz esta conta antes
  // de gravar, então tocar duas vezes não soma duas vezes.
  const pendentes = useMemo(
    () => (onEstoque ? comprasPendentesDeEstoque(dados, estoque) : []),
    [dados, estoque, onEstoque],
  );
  // Pra marcar a linha certa no histórico sem refazer a conta por linha.
  const pendentePorId = useMemo(() => new Map(pendentes.map((x) => [x.compra.id, x])), [pendentes]);

  const lancarNoEstoque = async (ids) => {
    if (lancando || !onEstoque) return;
    setLancando(true); avisarLanc('');
    const j = await onEstoque({ acao: 'lancarCompras', ids });
    setLancando(false);
    if (j && j.ok) {
      avisarLanc(j.lancadas
        ? `${j.lancadas === 1 ? 'Somei 1 compra' : `Somei ${j.lancadas} compras`} no estoque: ${(j.resumo || []).map((r) => `${r.item} +${r.qtd} ${r.unidade}`).join(', ')}.`
        : 'Essas já estavam no estoque — não somei de novo.', 14000);
    } else avisarLanc('Não consegui lançar agora. Tenta de novo.');
  };

  // Dispensar: marca como resolvida SEM mexer no saldo. É pra compra velha que
  // ela já deu entrada na mão — o aviso some e o estoque não é tocado.
  // Ligar uma compra orfa a um item do estoque. Grava o vinculo na propria
  // compra (`estoqueId`) e, quando ha destino de verdade, ja manda somar o
  // saldo — que e o que ela queria quando registrou a nota.
  const ligarPendente = async (compraId, itemId) => {
    if (!compraId || !itemId) return;
    onChange(dados.map((d) => (d.id === compraId ? { ...d, estoqueId: itemId } : d)));
    if (itemId === 'nenhum' || !onEstoque) return;
    setLancando(true); avisarLanc('');
    const j = await onEstoque({ acao: 'lancarCompras', ids: [compraId], vinculos: { [compraId]: itemId } });
    setLancando(false);
    avisarLanc(j && j.ok && j.lancadas
      ? `Somei no estoque: ${(j.resumo || []).map((r) => `${r.item} +${r.qtd} ${r.unidade}`).join(', ')}.`
      : 'Liguei o item. Se o saldo não subir, toca em Entrar na linha.', 14000);
  };

  const dispensar = async (ids) => {
    if (lancando || !onEstoque) return;
    if (typeof window !== 'undefined' && !window.confirm(
      `Dispensar ${ids.length} compra(s)?\n\nO aviso some e o estoque NÃO muda. Usa isso quando tu já deu entrada nelas na mão.`,
    )) return;
    setLancando(true); avisarLanc('');
    const j = await onEstoque({ acao: 'dispensarCompras', ids });
    setLancando(false);
    avisarLanc(j && j.ok
      ? `${j.dispensadas === 1 ? '1 compra dispensada' : `${j.dispensadas} compras dispensadas`}. O estoque não mudou.`
      : 'Não consegui agora. Tenta de novo.', 12000);
  };

  const setC = (k) => (v) => setCompra((f) => ({ ...f, [k]: v }));
  const setI = (k) => (v) => setItem((f) => ({ ...f, [k]: v }));
  const setImposto = (k) => (v) => setCompra((f) => ({ ...f, imposto: { ...(f.imposto || {}), [k]: v } }));
  // Ao trocar a forma de pagamento, ajusta o "já pago?" pro padrão de cada uma:
  // à vista costuma já estar paga; a prazo vai pro A Pagar (não paga ainda).
  const setForma = (v) => setCompra((f) => ({ ...f, formaPagto: v, pago: v === 'À vista' ? 'Sim' : 'Não' }));

  // Menor cotação já registrada pro produto que está sendo digitado, NA MESMA
  // unidade em que a nota está entrando no estoque.
  //
  // Antes comparava o valor unitário digitado com o preço BRUTO da cotação.
  // A cotação do chopp é "R$ 345 o barril, 30 L dentro"; a nota está em litro.
  // Comparar 11,50 com 345 dizia "abaixo da menor cotação" quando ela estava
  // pagando exatamente o cotado — e diria o mesmo com R$ 20 o litro, que é
  // quase o dobro. O erro apontava sempre pro lado de "tá barato".
  //
  // Agora os dois lados viram custo por unidade DO ITEM DE ESTOQUE, que é a
  // única régua que não depende de como ela digitou a linha.
  const alvoItem = useMemo(() => resolverCompraNoEstoque(item, estoque), [item, estoque]);
  const custoNaNota = useMemo(() => {
    const e = alvoItem ? entradaDaCompra(item, alvoItem.item) : null;
    return e && e.custo > 0 ? e.custo : 0;
  }, [item, alvoItem]);

  const menorCot = useMemo(() => {
    if (!item.produto || !alvoItem) return null;
    const regs = cotacoes.filter((c) => limparNome(c.produto).toLowerCase() === limparNome(item.produto).toLowerCase());
    if (!regs.length) return null;
    const comPreco = regs
      .map((c) => ({ c, unit: precoNaUnidadeDoItem(c, alvoItem.item, fatorEntre) }))
      .filter((x) => x.unit != null && x.unit > 0);
    // Cotação que não dá pra trazer pra unidade do item fica de fora: melhor
    // não comparar do que comparar errado.
    if (!comPreco.length) return null;
    const melhor = comPreco.reduce((a, b) => (b.unit < a.unit ? b : a));
    return { menor: melhor.unit, forn: limparNome(melhor.c.fornecedor), unidade: alvoItem.item.unidade || 'un' };
  }, [item, alvoItem, cotacoes]);

  const totalItem = totalCompra(item);
  const difVsCot = menorCot && custoNaNota > 0 ? Math.round((custoNaNota - menorCot.menor) * 100) / 100 : 0;
  const totalItens = carrinho.reduce((s, it) => s + totalCompra(it), 0);
  // O IMPOSTO DA NOTA, SEM MEXER NO CAMINHO DO DINHEIRO.
  //
  // O boleto da distribuidora vem com ICMS ST e IPI por cima dos produtos, e
  // nunca fecha com a soma dos itens. Em vez de inventar um caminho novo pro
  // dinheiro, o imposto entra como UMA LINHA A MAIS da nota — que não vai pro
  // estoque. Assim parcelas, despesa, fornecedor e DRE continuam somando
  // sozinhos, pelo mesmo caminho de sempre.
  const totalImposto = num(compra.imposto?.icmsST) + num(compra.imposto?.ipi) + num(compra.imposto?.outros);
  const linhaImposto = () => ({
    produto: 'Impostos da nota', categoria: '', quantidade: '1', valorUnit: paraCampo(totalImposto),
    estoqueId: 'nenhum', conteudo: '', conteudoUnid: '',
    obs: ['ICMS ST ' + brl(num(compra.imposto?.icmsST)), 'IPI ' + brl(num(compra.imposto?.ipi)), 'outros ' + brl(num(compra.imposto?.outros))].join(' · '),
  });
  const totalCarrinho = totalItens + totalImposto;

  // O IMPOSTO RATEADO POR DENTRO, item por item.
  //
  // Reparte pelo VALOR de cada item, que é como a distribuidora cobra o ICMS
  // ST: quem custa mais carrega mais imposto. Rateio em centavos exatos (o
  // mesmo das parcelas), pra a soma bater no tostão com o boleto.
  const custoComImposto = useMemo(() => {
    if (!(totalImposto > 0) || !carrinho.length) return [];
    const totais = carrinho.map((it) => totalCompra(it));
    const fatias = ratearParcelas(totais, [totalImposto])[0] || [];
    return carrinho.map((it, i) => {
      const q = numQtd(it.quantidade) || 1;
      const unitAntes = num(it.valorUnit);
      const unitDepois = Math.round(((totais[i] + (fatias[i] || 0)) / q) * 10000) / 10000;
      return { i, produto: it.produto || '—', unitAntes, unitDepois, fatia: fatias[i] || 0 };
    });
  }, [carrinho, totalImposto]);

  // Põe o imposto dentro do preço de cada item e zera os campos. O total pago
  // não muda em um centavo: o que muda é o custo que vai pro estoque, pra
  // ficha e pro preço de venda.
  const porImpostoNoCusto = () => {
    if (!custoComImposto.length) return;
    const porIndice = new Map(custoComImposto.map((x) => [x.i, x]));
    setCarrinho((lista) => lista.map((it, i) => {
      const x = porIndice.get(i);
      if (!x) return it;
      return {
        ...it,
        valorUnit: String(x.unitDepois).replace('.', ','),
        // O rastro de onde veio: na conferência com a nota, o preço do app não
        // vai bater com o V.UNIT impresso, e ela precisa saber por quê.
        obs: [it.obs, `${brl(x.unitAntes)} na nota + ${brl(x.fatia)} de imposto rateado`].filter(Boolean).join(' · '),
      };
    }));
    setCompra((f) => ({ ...f, imposto: impostoVazio() }));
  };

  // Parcelar só faz sentido em compra a prazo. Ao mudar o nº de parcelas (ou o
  // carrinho), as linhas são remontadas a partir do total — e ela ainda pode
  // ajustar data e valor de cada uma, porque boleto real raramente é redondo.
  const parcelado = compra.formaPagto === 'Prazo' && parcelas.length > 1;
  const setNumParcelas = (v) => {
    setNParcelas(v);
    const n = Math.max(1, Math.min(36, parseInt(v, 10) || 1));
    setParcelas(n <= 1 ? [] : montarParcelas(n, totalCarrinho, compra.vencimento || compra.data, parcelas));
  };
  const setParcelaCampo = (i, campo) => (v) =>
    setParcelas((prev) => prev.map((p, idx) => (idx === i ? { ...p, [campo]: v } : p)));
  // Mexeu no carrinho depois de escolher as parcelas: refaz os valores, senão
  // ela registra com a soma velha e o total da compra sai errado.
  useEffect(() => {
    if (parcelas.length > 1) setParcelas((prev) => montarParcelas(prev.length, totalCarrinho, compra.vencimento || compra.data, prev.map((p) => ({ vencimento: p.vencimento }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalCarrinho]);
  const somaParcelas = parcelas.reduce((s, p) => s + num(p.valor), 0);
  const parcelasBatem = !parcelado || Math.abs(somaParcelas - totalCarrinho) < 0.005;

  // Carrinho que chegou pronto de fora — hoje, do abastecimento por voz. Entra
  // uma vez e avisa quem mandou, pra nao entrar de novo a cada re-render nem
  // voltar quando ela sair e reentrar na aba.
  useEffect(() => {
    if (!Array.isArray(carrinhoInicial) || !carrinhoInicial.length) return;
    setCarrinho((c) => [...c, ...carrinhoInicial.map((it) => ({ ...it, id: uid() }))]);
    if (onCarrinhoUsado) onCarrinhoUsado();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrinhoInicial]);

  const addItem = () => {
    if (!item.produto || !item.valorUnit) return;
    setCarrinho((c) => [...c, { ...item, id: uid() }]);
    setItem(itemVazio());
  };
  const removeItem = (id) => setCarrinho((c) => c.filter((x) => x.id !== id));

  // Salva a compra inteira: cria as linhas de compra, gera as cotações de preço
  // (se marcado) e, quando a compra já está paga, lança a despesa — tudo de uma
  // vez, pra você digitar só aqui e os dados aparecerem nos três lugares.
  const registrar = async () => {
    if (!compra.fornecedor || !carrinho.length || salvando) return;
    if (!parcelasBatem) return; // a soma das parcelas tem que dar o total da nota
    const venc = compra.formaPagto === 'À vista' ? compra.data : (compra.vencimento || '');
    const pago = compra.pago === 'Sim' ? 'Sim' : 'Não';
    const forn = limparNome(compra.fornecedor);

    let despId = '';
    let despesaNova = null;
    if (pago === 'Sim' && totalCarrinho > 0) {
      despId = uid();
      despesaNova = {
        id: despId, data: compra.data, categoria: compra.tipoConta || TIPO_PADRAO,
        descricao: [forn, compra.nota && `Nota ${compra.nota}`, compra.emergencia && 'emergência'].filter(Boolean).join(' · ') || 'Compra',
        valor: totalCarrinho.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        obs: [`Compra ${compra.formaPagto.toLowerCase()} · ${carrinho.length} ${carrinho.length > 1 ? 'itens' : 'item'}`,
          totalImposto > 0 && `imposto da nota ${brl(totalImposto)}`,
          compra.emergencia && 'COMPRA DE EMERGÊNCIA'].filter(Boolean).join(' · '),
        origem: 'compra',
      };
    }

    // Boleto parcelado vira uma linha POR ITEM E POR PARCELA, e cada linha leva
    // só a fatia de dinheiro da sua parcela. Com isso todas as somas que já
    // existem (fornecedor, DRE, previsão, contas a pagar) continuam batendo
    // sozinhas, e cada vencimento aparece como um boleto separado.
    //
    // Duas coisas ficam SÓ na primeira parcela, pra não acontecerem três vezes:
    // a entrada no estoque e o conteúdo da embalagem. E o preço inteiro do
    // produto vai em `precoCheio`, porque o CUSTO do ingrediente é o preço
    // cheio — não um terço dele.
    const plano = parcelado ? parcelas : [{ vencimento: venc, valor: paraCampo(totalCarrinho) }];
    const nP = plano.length;
    // A linha do imposto entra aqui, no fim, junto com os itens — pra o rateio
    // das parcelas e todas as somas tratarem ela como qualquer outra linha.
    const itensDaNota = totalImposto > 0 ? [...carrinho, linhaImposto()] : carrinho;
    const totaisItem = itensDaNota.map((it) => totalCompra(it));
    const rateio = ratearParcelas(totaisItem, plano.map((p) => p.valor));
    const novasCompras = [];
    plano.forEach((p, iP) => {
      itensDaNota.forEach((it, iI) => {
        const dinheiro = rateio[iP][iI];
        novasCompras.push({
          id: uid(), data: compra.data, produto: limparNome(it.produto), fornecedor: forn,
          categoria: it.categoria,
          // Na parcelada a linha é uma LINHA DE PAGAMENTO: 1 × o valor da
          // fatia. Isso mantém o dinheiro exato em centavos — dividir o preço
          // unitário por 3 deixaria sobra de arredondamento em toda soma.
          // A quantidade de verdade viaja em qtdCompra, que é quem o estoque lê.
          quantidade: nP > 1 ? '1' : (it.quantidade || '1'),
          valorUnit: nP > 1 ? String(dinheiro) : (it.valorUnit || '0'),
          qtdCompra: nP > 1 ? String(it.quantidade || '1') : '',
          precoCheio: nP > 1 ? (it.valorUnit || '0') : '',
          formaPagto: compra.formaPagto, prazoDias: '', vencimento: p.vencimento || venc, pago,
          dataPagamento: pago === 'Sim' ? compra.data : '',
          obs: [nP > 1 && `Parcela ${iP + 1}/${nP}`, it.obs].filter(Boolean).join(' · '), nota: compra.nota,
          // Viajam na linha pra quem pagar depois (Contas a pagar) lançar a
          // despesa no lugar certo do DRE, e pro relatório saber o que foi
          // correria.
          tipoConta: compra.tipoConta || TIPO_PADRAO,
          emergencia: compra.emergencia ? 'Sim' : '',
          despesaId: despId || undefined,
          parcela: nP > 1 ? `${iP + 1}/${nP}` : '',
          // Onde isto soma no estoque. Fica gravado na linha da compra pra que
          // conferir depois (e reaplicar) use a mesma ligação que ela viu na tela.
          estoqueId: iP === 0 ? (it.estoqueId || '') : 'nenhum',
          conteudo: iP === 0 ? (it.conteudo || '') : '',
          conteudoUnid: iP === 0 ? (it.conteudoUnid || '') : '',
        });
      });
    });

    let cotacoesNovas = null;
    if (gerarCotacao) {
      // A linha de imposto não é produto: não vira cotação de preço.
      const novos = carrinho.filter((it) => num(it.valorUnit) > 0).map((it) => ({
        id: uid(), data: compra.data, produto: limparNome(it.produto), fornecedor: forn,
        preco: it.valorUnit, categoria: it.categoria,
      }));
      if (novos.length) cotacoesNovas = novos;
    }

    // Envia SÓ os itens novos (deltas). O servidor junta ao que está no banco,
    // numa gravação só — dinheiro e estoque juntos.
    //
    // E O CARRINHO SÓ SE ESVAZIA COM A CONFIRMAÇÃO DO SERVIDOR.
    //
    // Antes a tela limpava na hora e seguia em frente: se a gravação falhasse,
    // a nota tinha sumido da tela e não estava salva em lugar nenhum — ela
    // digitaria tudo de novo, se descobrisse. Agora, se falhar, o carrinho
    // continua cheio e o aviso diz pra tocar de novo.
    setSalvando(true); setFalhou('');
    const resumo = { fornecedor: forn, itens: carrinho.length, total: totalCarrinho, pago };
    try {
      const r = await onRegistrar({ comprasNovas: novasCompras, despesaNova, cotacoesNovas });
      const ok = !!(r && r.ok);
      // A caixa-preta registra SEMPRE, deu certo ou não. É o que me deixa ler
      // depois o que aconteceu, em vez de adivinhar.
      setTentativas(registrarTentativa({
        ...resumo,
        resultado: ok ? 'ok' : (r && r.status ? 'erro' : 'sem-resposta'),
        detalhe: ok ? `${(r.entradas || []).length} entrada(s) no estoque${(r.naoEntraram || []).length ? ` · ${r.naoEntraram.length} sem saldo` : ''}` : (r && (r.erro || r.status) ? String(r.erro || `HTTP ${r.status}`) : 'não chegou resposta'),
      }));
      if (!ok) {
        setFalhou('A nota NÃO foi gravada — e está guardada aqui no aparelho, inteira. Não digita de novo: toca em "Registrar compra" outra vez quando a internet voltar.');
        return;
      }
      limparRascunho();
      setCompra(compraVazia()); setItem(itemVazio()); setCarrinho([]);
      setNParcelas('1'); setParcelas([]);
      setRascunhoVoltou(false);
    } finally { setSalvando(false); }
  };

  // Edição de uma linha existente (uma por vez, sem gerar cotação/despesa nova).
  const editar = (d) => {
    setEditId(d.id);
    setMsgEdicao('');
    setCompra({ data: d.data || todayISO(), fornecedor: d.fornecedor || '', formaPagto: d.formaPagto || 'À vista', pago: d.pago || 'Não', vencimento: d.vencimento || '', nota: d.nota || '' });
    setItem({ produto: d.produto || '', categoria: d.categoria || '', quantidade: d.quantidade || '', valorUnit: d.valorUnit || '', estoqueId: d.estoqueId || '', conteudo: d.conteudo || '', conteudoUnid: d.conteudoUnid || '' });
    setCarrinho([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // EDITAR UMA COMPRA AGORA MEXE NO DINHEIRO TAMBÉM.
  //
  // "Coloquei como pago dois boletos da Copal e meu Dashboard não mudou o
  // financeiro."
  //
  // Ela estava certa, e o defeito era aqui: este salvamento trocava a palavra
  // "Não" por "Sim" na linha e ia embora. Quem marca pago em Finanças → Contas
  // a pagar tem a despesa lançada junto; quem marca pago AQUI, na pergunta que
  // literalmente diz "Já foi paga?", não tinha. Duas portas pro mesmo ato, e a
  // que ela usou não chegava no financeiro — calada, ainda por cima.
  //
  // Vai tudo num pedido só (linha + dinheiro), porque gravar metade seria pior
  // que não gravar.
  const salvarEdicao = () => {
    if (!item.produto || !item.valorUnit) return;
    const venc = compra.formaPagto === 'À vista' ? compra.data : (compra.vencimento || '');
    const antes = dados.find((d) => d.id === editId);
    const atualizar = (d) => ({
      ...d, data: compra.data, produto: limparNome(item.produto), fornecedor: limparNome(compra.fornecedor),
      categoria: item.categoria, quantidade: item.quantidade || '1', valorUnit: item.valorUnit || '0',
      formaPagto: compra.formaPagto, vencimento: venc, pago: compra.pago,
      dataPagamento: compra.pago === 'Sim' ? (d.dataPagamento || compra.data) : '', nota: compra.nota,
      estoqueId: item.estoqueId || '',
      conteudo: item.conteudo || '', conteudoUnid: item.conteudoUnid || '',
    });
    const depois = antes ? atualizar(antes) : null;
    const efeito = antes ? efeitoDaEdicaoNaDespesa(antes, depois) : { tipo: 'nada' };

    // Sem o canal pro financeiro (telas antigas), grava a linha como antes — mas
    // não finge que o dinheiro andou.
    if (!onPagamento || efeito.tipo === 'nada') {
      onChange(dados.map((d) => (d.id === editId ? atualizar(d) : d)));
      setMsgEdicao(efeito.tipo === 'nada' ? '' : 'A linha foi salva, mas o financeiro não foi mexido aqui.');
      cancelarEdicao();
      return;
    }

    const op = {};
    let recado = '';
    if (efeito.tipo === 'criar') {
      const despId = uid();
      op.despesaNova = {
        id: despId, data: depois.dataPagamento || compra.data, categoria: compra.tipoConta || TIPO_PADRAO,
        descricao: [limparNome(compra.fornecedor), compra.nota && `Nota ${compra.nota}`].filter(Boolean).join(' · ') || limparNome(item.produto) || 'Compra',
        valor: efeito.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        obs: `Marcada como paga em Compras · ${limparNome(item.produto)}`,
        origem: 'compra',
      };
      op.comprasSubstituir = dados.map((d) => (d.id === editId ? { ...atualizar(d), despesaId: despId } : d));
      recado = `Lancei ${brl(efeito.valor)} em Despesas. Teu financeiro já mudou.`;
    } else if (efeito.tipo === 'ajustar') {
      op.ajustarDespesa = { id: efeito.id, delta: efeito.delta };
      op.comprasSubstituir = dados.map((d) => (d.id === editId
        ? { ...atualizar(d), despesaId: compra.pago === 'Sim' ? d.despesaId : '' }
        : d));
      recado = efeito.delta < 0
        ? `Tirei ${brl(Math.abs(efeito.delta))} das Despesas.`
        : `Somei ${brl(efeito.delta)} nas Despesas.`;
    } else {
      // Era paga e não tem despesa ligada: o app não sabe qual lançamento
      // corrigir, e inventar um seria pior. Diz o número e manda ela olhar.
      op.comprasSubstituir = dados.map((d) => (d.id === editId ? atualizar(d) : d));
      recado = `Salvei a linha, mas esta compra não tem despesa ligada — então ${brl(Math.abs(efeito.delta))} podem ter ficado sobrando em Finanças → Despesas. Dá uma olhada lá.`;
    }
    onPagamento(op);
    setMsgEdicao(recado);
    cancelarEdicao();
  };
  const cancelarEdicao = () => { setEditId(null); setCompra(compraVazia()); setItem(itemVazio()); };
  const excluir = (id) => onChange(dados.filter((d) => d.id !== id));

  const mesesDisp = [...new Set(dados.map((d) => ymOf(d.data)))].sort().reverse();
  const lista = dados
    .filter((d) => ymOf(d.data) === filtroMes)
    .filter((d) => (d.produto + ' ' + d.fornecedor).toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const totalMes = lista.reduce((s, d) => s + totalCompra(d), 0);
  const gastoGeral = dados.reduce((s, d) => s + totalCompra(d), 0);
  const emAberto = dados.filter((d) => d.pago !== 'Sim').length;

  return (
    <div>
      <PageTitle sub="Itens comprados, com preço e fornecedor">Compras</PageTitle>
      <Resumo items={[
        { t: 'Compras', v: dados.length },
        { t: 'Total gasto', v: brl(gastoGeral), c: C.red },
        { t: 'Em aberto', v: emAberto, c: emAberto ? C.amber : C.faint },
      ]} />

      {msgLanc && <div style={{ fontSize: 13, color: C.green, fontWeight: 700, marginBottom: 12, lineHeight: 1.5 }}>{msgLanc}</div>}
      {/* O que a edição fez com o dinheiro, por escrito. Antes ela marcava
          "pago", salvava, e saía sem nenhum sinal de que o financeiro tinha (ou
          não) mexido — e nesse caso não tinha mexido mesmo. Fica até ela fechar:
          aviso que some sozinho foi o que deixou os outros casos passarem
          batido. */}
      {msgEdicao && (
        <div style={{ background: C.panel2, border: `1px solid ${msgEdicao.includes('não tem despesa') ? C.amber : C.green}`, borderRadius: 10, padding: '10px 13px', marginBottom: 12, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: msgEdicao.includes('não tem despesa') ? C.amber : C.green, lineHeight: 1.5 }}>{msgEdicao}</span>
          <button onClick={() => setMsgEdicao('')} aria-label="Fechar aviso" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 2px', flexShrink: 0 }}>×</button>
        </div>
      )}
      <FaltouNoEstoque pendentes={pendentes} onLancar={lancarNoEstoque} onDispensar={dispensar} onLigar={ligarPendente} estoque={estoque} ocupado={lancando} />

      {/* A GRAVAÇÃO NÃO FOI. Isto fica na tela até ela resolver: é a diferença
          entre "não entrou e eu não sei por quê" e "está aqui, toca de novo". */}
      {falhou && (
        <div style={{ background: C.panel, border: `2px solid ${C.red}`, borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.red, lineHeight: 1.45 }}>{falhou}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <Btn small onClick={registrar}>{salvando ? 'Enviando…' : 'Tentar de novo'}</Btn>
            <Btn small kind="ghost" onClick={() => setFalhou('')}>Fechar</Btn>
          </div>
        </div>
      )}
      {/* A nota que sobrou de uma tentativa anterior. Ela precisa saber que o
          carrinho não é de agora — senão registra duas vezes. */}
      {rascunhoVoltou && !falhou && carrinho.length > 0 && (
        <div style={{ background: C.panel2, border: `1px solid ${C.amber}`, borderRadius: 10, padding: '10px 13px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.amber, fontWeight: 700, lineHeight: 1.5 }}>
            Esta nota ficou digitada aqui no aparelho e não foi gravada. Confere e toca em <b>Registrar compra</b> — ou limpa o carrinho pelo × de cada item.
          </span>
          <button onClick={() => setRascunhoVoltou(false)} aria-label="Fechar aviso" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 2px', flexShrink: 0 }}>×</button>
        </div>
      )}

      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>{editId ? 'Editar compra' : 'Nova compra'}</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>
          {editId ? 'Ajuste os dados desta linha e salve.' : 'Preencha os dados da compra, adicione os itens ao carrinho e registre. Cada preço vira cotação e, se a compra estiver paga, vira despesa — tudo automático.'}
        </div>

        {/* Dados da compra (valem pra todos os itens) */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Data"><TextInput type="date" value={compra.data} onChange={setC('data')} /></Field>
          <Field label="Fornecedor"><TextInput value={compra.fornecedor} onChange={setC('fornecedor')} placeholder="Komprão, Ambev…" /></Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Forma de pagamento"><Select value={compra.formaPagto} onChange={setForma} options={['À vista', 'Prazo']} /></Field>
          <Field label="Já foi paga?"><Select value={compra.pago} onChange={setC('pago')} options={['Sim', 'Não']} /></Field>
        </div>
        {compra.formaPagto === 'Prazo' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label={parcelado ? 'Vencimento da 1ª' : 'Vencimento (opcional)'}>
                <TextInput type="date" value={compra.vencimento} onChange={setC('vencimento')} />
              </Field>
              <Field label="Parcelas"><NumInput value={nParcelas} onChange={setNumParcelas} placeholder="1" /></Field>
            </div>
            {parcelado && (
              <div style={{ background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                <div style={{ fontSize: 11.5, color: C.muted, marginBottom: 8, lineHeight: 1.45 }}>
                  Cada parcela vira um boleto separado em Contas a Pagar, com seu vencimento. Os produtos entram no
                  estoque <b style={{ color: C.text }}>uma vez só</b> — eles chegaram todos agora.
                </div>
                {parcelas.map((p, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '24px 1fr 1fr', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, color: C.faint, fontWeight: 700 }}>{i + 1}ª</span>
                    <TextInput type="date" value={p.vencimento} onChange={setParcelaCampo(i, 'vencimento')} />
                    <NumInput value={p.valor} onChange={setParcelaCampo(i, 'valor')} />
                  </div>
                ))}
                <div style={{ fontSize: 12, marginTop: 8, color: parcelasBatem ? C.muted : C.amber, lineHeight: 1.45 }}>
                  Soma das parcelas: <b style={{ color: parcelasBatem ? C.text : C.amber }}>{brl(somaParcelas)}</b>
                  {' '}· carrinho: <b style={{ color: C.text }}>{brl(totalCarrinho)}</b>
                  {!parcelasBatem && <> — <b>não bate</b>. Ajusta uma parcela, senão o total da compra fica errado.</>}
                </div>
              </div>
            )}
          </>
        )}
        <Field label="Nota / boleto (opcional)"><TextInput value={compra.nota} onChange={setC('nota')} placeholder="ex: NF 4567" /></Field>

        {/* ONDE ISTO CAI NO DRE.
            Vem em "Fornecedores de insumo", que é o caso de quase toda compra.
            Ela só mexe quando não for — e aí não precisa lançar a mesma compra
            de novo em Despesas só pra classificar certo. */}
        <Field label="Tipo de conta (onde cai no DRE)">
          <Select value={compra.tipoConta || TIPO_PADRAO} onChange={setC('tipoConta')} options={CATEGORIAS_DESPESA} />
        </Field>
        {(compra.tipoConta || TIPO_PADRAO) !== TIPO_PADRAO && (
          <div style={{ fontSize: 12, color: C.muted, marginTop: -8, marginBottom: 12, lineHeight: 1.45 }}>
            Esta compra vai pro DRE como <b style={{ color: C.text }}>{compra.tipoConta}</b> — e não como mercadoria.
            Os produtos continuam entrando no estoque normal.
          </div>
        )}

        {/* COMPRA DE EMERGÊNCIA.
            A corrida ao mercado no meio do expediente costuma ser a compra mais
            cara do mês, e ninguém mede porque não havia onde marcar. */}
        <button type="button" onClick={() => setC('emergencia')(!compra.emergencia)}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', cursor: 'pointer',
            background: compra.emergencia ? C.panel2 : 'transparent', borderRadius: 10, padding: '10px 12px',
            border: `1px solid ${compra.emergencia ? C.amber : C.line}`, color: C.text, marginBottom: 12,
          }}>
          <span style={{
            width: 18, height: 18, borderRadius: 5, flexShrink: 0, display: 'inline-flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 12, fontWeight: 900,
            background: compra.emergencia ? C.amber : 'transparent',
            border: `1px solid ${compra.emergencia ? C.amber : C.line}`, color: '#2A1A00',
          }}>{compra.emergencia ? '✓' : ''}</span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>Foi compra de emergência</span>
            <span style={{ display: 'block', fontSize: 12, color: C.faint, marginTop: 1, lineHeight: 1.45 }}>
              Acabou no meio do expediente e teve que correr no mercado. O relatório soma quanto do mês foi assim.
            </span>
          </span>
        </button>

        {/* O IMPOSTO DO BOLETO.
            O boleto da distribuidora vem com ICMS ST e IPI por cima, e nunca
            fecha com a soma dos itens. Aqui ele entra como uma linha a mais da
            nota — que não vai pro estoque. */}
        <details style={{ marginBottom: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: C.accent, fontWeight: 700, padding: '4px 0' }}>
            O boleto veio com imposto? (ICMS ST, IPI)
          </summary>
          <div style={{ background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: 12, marginTop: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <Field label="ICMS ST (R$)"><NumInput value={compra.imposto?.icmsST || ''} onChange={setImposto('icmsST')} /></Field>
              <Field label="IPI (R$)"><NumInput value={compra.imposto?.ipi || ''} onChange={setImposto('ipi')} /></Field>
              <Field label="Outros (R$)"><NumInput value={compra.imposto?.outros || ''} onChange={setImposto('outros')} /></Field>
            </div>
            <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
              {totalImposto > 0 ? (
                <>Itens <b style={{ color: C.text }}>{brl(totalItens)}</b> + imposto <b style={{ color: C.text }}>{brl(totalImposto)}</b> ={' '}
                <b style={{ color: C.text }}>{brl(totalCarrinho)}</b> — tem que fechar com o boleto.</>
              ) : 'Preenche só se o boleto tiver imposto por cima dos produtos.'}
            </div>

            {/* O IMPOSTO TAMBÉM É CUSTO DA MERCADORIA.
                A nota do chopp dela: 30 L a R$ 8,86 na linha do produto, e
                R$ 345,00 no fim do boleto. A diferença é ICMS ST e IPI — que
                ela PAGA, e que num bar do Simples não volta como crédito.
                Deixando o imposto só na linha da nota, o dinheiro fica certo
                e o CUSTO DO LITRO fica 23% abaixo do real. E aí a ficha
                técnica mente, o CMV mente pra melhor e o Preço Certo manda
                cobrar menos do que devia — tudo calado.
                Rateando por dentro, o total pago é EXATAMENTE o mesmo: muda
                só onde o dinheiro é contado. */}
            {totalImposto > 0 && carrinho.length > 0 && (
              <div style={{ marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: C.text, marginBottom: 4 }}>
                  Esse imposto é custo da mercadoria?
                </div>
                <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5, marginBottom: 9 }}>
                  Se tu paga e não recebe de volta (é o caso do Simples), ele faz parte do que o produto te custa.
                  Hoje ele entra só como linha da nota: o boleto fecha certo, mas o custo de cada item fica
                  abaixo do real — e é esse custo que vai pra ficha técnica, pro CMV e pro preço de venda.
                </div>
                {custoComImposto.slice(0, 4).map((x) => (
                  <div key={x.i} style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.6 }}>
                    {x.produto}: <b style={{ color: C.text }}>{brl(x.unitAntes)}</b> → <b style={{ color: C.accent }}>{brl(x.unitDepois)}</b> cada
                  </div>
                ))}
                {custoComImposto.length > 4 && (
                  <div style={{ fontSize: 11, color: C.faint, marginTop: 2 }}>e mais {custoComImposto.length - 4}…</div>
                )}
                <div style={{ marginTop: 9 }}>
                  <Btn small onClick={porImpostoNoCusto}>Pôr o imposto no custo dos itens</Btn>
                </div>
                <div style={{ fontSize: 11, color: C.faint, marginTop: 6, lineHeight: 1.45 }}>
                  O total continua {brl(totalCarrinho)} — só muda onde o dinheiro é contado. Se tu preferir deixar
                  separado, é só não tocar: o boleto fecha igual dos dois jeitos.
                </div>
              </div>
            )}
          </div>
        </details>

        <div style={{ borderTop: `1px solid ${C.line}`, margin: '8px 0 14px' }} />

        {/* Item a adicionar */}
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.muted, fontWeight: 700, marginBottom: 8 }}>
          {editId ? 'Produto' : 'Adicionar item'}
        </div>
        <Field label="Produto"><TextInput value={item.produto} onChange={setI('produto')} placeholder="Comece a digitar — sugere o que já existe" list="compras-produtos" /></Field>
        <Sugestoes id="compras-produtos" itens={sugestoesProdutos} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <Field label="Categoria"><Select value={item.categoria} onChange={setI('categoria')} options={CATEGORIAS_PRODUTO} /></Field>
          <Field label="Qtd"><NumInput value={item.quantidade} onChange={setI('quantidade')} /></Field>
          <Field label="Valor un. (R$)"><NumInput value={item.valorUnit} onChange={setI('valorUnit')} /></Field>
        </div>
        <DestinoEstoque item={item} estoque={estoque} onLigar={setI('estoqueId')} />
        {/* O que vem DENTRO de cada um. Sem isso, "3 x Polenta 2kg" soma 3 no
            estoque em vez de 6 kg, e grava o custo do pacote como se fosse o do
            quilo — o dobro em cada prato que usa polenta.

            QtdInput e não NumInput: aqui a embalagem é "pacote de 2 kg",
            "galão de 3,5 kg" — fração é o comum. O teclado do iPad só tem
            ponto, e quem lê isto (porUnidadeDaCompra) trata ponto como
            decimal. Com QtdInput o ponto vira vírgula na hora, então ela VÊ
            "3,5" e não um "3.500" que seria lido como três e meio. */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Cada um tem"><QtdInput value={item.conteudo} onChange={setI('conteudo')} placeholder="ex: 30" /></Field>
          <Field label="De quê"><Select value={item.conteudoUnid} onChange={setI('conteudoUnid')} options={UNIDADES} placeholder="un, kg, g, L, ml…" /></Field>
        </div>
        {/* A PERGUNTA NA HORA, QUANDO OS DOIS NÚMEROS BRIGAM.

            Os campos acima sempre estiveram aqui e ela nunca precisou deles —
            até o pão de alho, que entrou como "1 × R$ 18,40" e virou um pão
            de R$ 18,40 no Preço Certo. O campo existir não adianta: a tela
            tem que PERGUNTAR, e com o pacote ainda na mão. */}
        {(() => {
          // alvoItem é a MESMA resolução que o resto da tela usa. Resolver de
          // novo aqui abriria a porta pra este aviso falar de um item e a
          // linha entrar em outro.
          const f = alvoItem ? embalagemQueFalta(item, alvoItem.item) : null;
          if (!f) return null;
          return (
            <div style={{ background: C.raised, border: `1px solid ${C.amber}`, borderRadius: 10, padding: 12, margin: '-4px 0 12px' }}>
              <div style={{ fontSize: 12, color: C.amber, fontWeight: 800, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.05em' }}>
                Esse valor é do pacote ou de um só?
              </div>
              <div style={{ fontSize: 13, color: C.text, lineHeight: 1.5 }}>
                No estoque, <b>{f.nome}</b> está a <b>{brl(f.noItem)}</b> por {f.unidade}. Tu está lançando a <b>{brl(f.naNota)}</b> — {String(f.vezes).replace('.', ',')}× mais.
              </div>
              <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, marginTop: 5 }}>
                Se esse valor é de uma embalagem fechada, diz quantos vêm dentro. Senão o app vai achar
                que cada {f.unidade} custa {brl(f.naNota)}, e o Preço Certo vai mandar tu cobrar caro demais.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Btn small onClick={() => setItem((x) => ({ ...x, conteudo: paraCampo(f.sugerido), conteudoUnid: f.unidade }))}>
                  Vêm {f.sugerido} {f.unidade} ({brl(f.cadaUm)} cada)
                </Btn>
                <Btn kind="ghost" small onClick={() => setItem((x) => ({ ...x, conteudo: '', conteudoUnid: '' }))}>É de um só mesmo</Btn>
              </div>
            </div>
          );
        })()}

        {/* Mesma pergunta e mesmo exemplo da tela de Cotações — veja a nota lá. */}
        <div style={{ fontSize: 11.5, color: C.faint, margin: '-4px 0 10px', lineHeight: 1.45 }}>
          O que vem <b>dentro</b> de cada embalagem: barril de <b>30 L</b>, caixa de <b>12 un</b>, pacote de <b>2 kg</b>.
          Unidade avulsa pode deixar em branco. Aí o estoque soma o conteúdo, e não o número de pacotes.
        </div>
        <div style={{ fontSize: 11.5, color: C.faint, margin: '-4px 0 10px', lineHeight: 1.45 }}>
          Em <b style={{ color: C.muted }}>Quantidade</b>, aí em cima, vai o que tu <b style={{ color: C.muted }}>carregou pra dentro do bar</b>:
          um barril é <b>1</b>, mesmo tendo 30 litros dentro.
        </div>
        {totalItem > 0 && <div style={{ fontSize: 13, color: C.text, margin: '-4px 0 8px' }}>Subtotal do item: <b>{brl(totalItem)}</b></div>}
        {menorCot && custoNaNota > 0 && (
          <div style={{ background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, marginBottom: 12, fontSize: 13 }}>
            <div style={{ color: C.muted }}>
              Menor cotação: <b style={{ color: C.green }}>{brl(menorCot.menor)}</b> por {menorCot.unidade}{menorCot.forn && ` (${menorCot.forn})`}
            </div>
            <div style={{ color: C.faint, fontSize: 12, marginTop: 2 }}>
              Nesta nota tu está pagando <b style={{ color: C.muted }}>{brl(custoNaNota)}</b> por {menorCot.unidade}
            </div>
            <div style={{ marginTop: 3, color: difVsCot > 0 ? C.red : C.green, fontWeight: 700 }}>
              {difVsCot > 0 ? `Pagando ${brl(difVsCot)} a mais por ${menorCot.unidade}`
                : difVsCot < 0 ? `Abaixo da menor cotação — ${brl(-difVsCot)} a menos por ${menorCot.unidade}`
                  : 'No melhor preço'}
            </div>
          </div>
        )}

        {editId ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <Btn onClick={salvarEdicao}>Salvar compra</Btn>
            <Btn kind="ghost" onClick={cancelarEdicao}>Cancelar</Btn>
          </div>
        ) : (
          <>
            <Btn kind="ghost" onClick={addItem}>+ Adicionar ao carrinho</Btn>

            {/* Carrinho */}
            {carrinho.length > 0 && (
              <div style={{ marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: C.muted, fontWeight: 700, marginBottom: 8 }}>
                  Carrinho ({carrinho.length} {carrinho.length > 1 ? 'itens' : 'item'})
                </div>
                {carrinho.map((it) => (
                  <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: `1px solid ${C.hair}` }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, color: C.text }}>{it.produto}</div>
                      <div style={{ fontSize: 12, color: C.faint }}>{numQtd(it.quantidade) || 1} × {brl(num(it.valorUnit))}{it.categoria ? ` · ${it.categoria}` : ''}</div>
                      {/* Conferindo com o papel, o preço daqui não vai bater
                          com o V.UNIT impresso quando o imposto foi rateado.
                          Sem dizer por quê, ela acha que o app errou. */}
                      {it.obs && <div style={{ fontSize: 11, color: C.faint, fontStyle: 'italic' }}>{it.obs}</div>}
                      <DestinoEstoque compacto item={it} estoque={estoque} onLigar={() => {}} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                      <b style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(totalCompra(it))}</b>
                      <button onClick={() => removeItem(it.id)} title="Remover" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}>×</button>
                    </div>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, fontSize: 15 }}>
                  <span style={{ color: C.muted }}>Total da compra</span>
                  <b style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(totalCarrinho)}</b>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0', fontSize: 13, color: C.muted, cursor: 'pointer' }}>
                  <input type="checkbox" checked={gerarCotacao} onChange={(e) => setGerarCotacao(e.target.checked)} style={{ width: 16, height: 16, accentColor: C.accent }} />
                  Salvar os preços nas Cotações
                </label>
                <div style={{ fontSize: 12, color: C.faint, marginBottom: 12, lineHeight: 1.4 }}>
                  {compra.pago === 'Sim'
                    ? 'Compra paga: será lançada em Despesas automaticamente.'
                    : 'Compra em aberto: vai para Contas a Pagar; vira despesa quando você marcar como paga.'}
                </div>
                <Btn onClick={registrar} kind={parcelasBatem && !salvando ? 'primary' : 'ghost'}>
                  {salvando ? 'Gravando compra e estoque…'
                    : parcelasBatem ? `Registrar compra (${brl(totalCarrinho)})` : 'Ajusta as parcelas pra registrar'}
                </Btn>
              </div>
            )}
          </>
        )}
      </Card>

      {/* A CAIXA-PRETA DOS ENVIOS.
          "Registrei e não entrou" era um mistério: não havia onde olhar. Aqui
          fica o que foi enviado e o que o servidor respondeu, das últimas vezes
          — inclusive as que falharam. Um print disto me diz o motivo. */}
      {tentativas.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <button onClick={() => setVerTentativas((v) => !v)} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: `1px solid ${C.line}`, borderRadius: 10, padding: '9px 12px', cursor: 'pointer', color: C.muted, fontSize: 12.5 }}>
            Últimos envios de compra ({tentativas.length}) — {tentativas[0].resultado === 'ok' ? 'o último deu certo' : 'o último FALHOU'} · {verTentativas ? 'esconder' : 'ver'}
          </button>
          {verTentativas && (
            <Card style={{ marginTop: 8 }}>
              {tentativas.map((t, i) => {
                const cor = t.resultado === 'ok' ? C.green : C.red;
                return (
                  <div key={i} style={{ padding: '7px 0', borderTop: i ? `1px solid ${C.hair}` : 'none', fontSize: 12.5, lineHeight: 1.5 }}>
                    <div style={{ color: cor, fontWeight: 800 }}>
                      {t.resultado === 'ok' ? 'gravou' : t.resultado === 'erro' ? 'o servidor recusou' : 'não chegou no servidor'}
                      <span style={{ color: C.faint, fontWeight: 400 }}> · {quandoBR(t.em)}</span>
                    </div>
                    <div style={{ color: C.muted }}>
                      {t.fornecedor || 'sem fornecedor'} · {t.itens} {t.itens > 1 ? 'itens' : 'item'} · {brl(t.total)} · {t.pago === 'Sim' ? 'paga' : 'em aberto'}
                    </div>
                    {t.detalhe && <div style={{ color: C.faint }}>{t.detalhe}</div>}
                  </div>
                );
              })}
              <div style={{ marginTop: 10 }}>
                <Btn small kind="ghost" onClick={() => { limparTentativas(); setTentativas([]); }}>Limpar esta lista</Btn>
              </div>
            </Card>
          )}
        </div>
      )}

      <SecTitle>Histórico de compras</SecTitle>
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 120 }}><Select value={filtroMes} onChange={setFiltroMes} options={mesesDisp.length ? mesesDisp : [ymOf(todayISO())]} placeholder="Mês" /></div>
        <div style={{ flex: 1, minWidth: 120 }}><TextInput value={busca} onChange={setBusca} placeholder="Produto/fornecedor" /></div>
      </div>
      <div style={{ textAlign: 'right', marginBottom: 10, fontSize: 14 }}>
        <span style={{ color: C.muted }}>Total do mês: </span><b style={{ color: C.text, fontVariantNumeric: 'tabular-nums' }}>{brl(totalMes)}</b>
      </div>

      {lista.length === 0 ? <Empty>Nenhuma compra neste mês.</Empty> :
        lista.map((d) => {
          const tot = totalCompra(d);
          const aberto = d.pago !== 'Sim';
          return (
            <Card key={d.id} style={{ marginBottom: 8, padding: '12px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{d.produto}</div>
                  <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{limparNome(d.fornecedor)} · {fmtDate(d.data)}</div>
                  <div style={{ fontSize: 12, color: C.faint, marginTop: 3 }}>
                    {d.parcela
                      ? <>{numQtd(d.qtdCompra || d.quantidade)} × {brl(num(d.precoCheio))} · <b style={{ color: C.amber }}>parcela {d.parcela}</b></>
                      : <>{numQtd(d.quantidade)} × {brl(num(d.valorUnit))}</>} · {d.formaPagto}
                    {d.vencimento && d.formaPagto === 'Prazo' ? ` · vence ${fmtDate(d.vencimento)}` : ''}
                    {aberto ? <span style={{ color: C.amber }}> · em aberto</span> : <span style={{ color: C.green }}> · pago</span>}
                  </div>
                  {(d.nota || d.obs) && <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>{[d.nota && `Nota: ${d.nota}`, d.obs].filter(Boolean).join(' · ')}</div>}
                  {/* Duas situações diferentes, e o aviso antigo confundia as
                      duas. Se ela cadastrou o produto DEPOIS de lançar a
                      compra, a linha passa a achar um item — e o aviso sumia,
                      como se tivesse entrado. Só que não entrou: quem sabe
                      disso é o extrato do item, não o nome. */}
                  {/* A pendente SEM item nao tem `entrada` nem `item` — ler
                      `.entrada.qtd` aqui derrubava a tela inteira de Compras, e
                      justo pra quem tinha uma compra orfa, que e quem mais
                      precisa desta tela. */}
                  {pendentePorId.get(d.id) && !pendentePorId.get(d.id).semItem ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11.5, color: C.amber, lineHeight: 1.4 }}>
                        <Icone nome="alerta" style={{ marginRight: 5 }} />Não somou saldo — vira <b>+{pendentePorId.get(d.id).entrada.qtd} {pendentePorId.get(d.id).item.unidade || 'un'}</b> em {pendentePorId.get(d.id).item.nome}
                      </span>
                      <Btn small kind="ghost" onClick={() => lancarNoEstoque([d.id])}>Entrar no estoque</Btn>
                    </div>
                  ) : pendentePorId.get(d.id) ? (
                    <div style={{ fontSize: 11.5, color: C.amber, marginTop: 3, lineHeight: 1.4 }}>
                      <Icone nome="alerta" style={{ marginRight: 5 }} />Não achei esse produto no estoque — liga ele a um item no aviso lá em cima.
                    </div>
                  ) : estoque.length > 0 && d.estoqueId !== 'nenhum' && !resolverCompraNoEstoque(d, estoque) && (
                    <div style={{ fontSize: 11.5, color: C.amber, marginTop: 3, lineHeight: 1.4 }}>
                      <Icone nome="alerta" style={{ marginRight: 5 }} />Sem item no estoque com esse nome — esta compra não somou saldo.
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontWeight: 800, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{brl(tot)}</div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, justifyContent: 'flex-end' }}>
                    <Btn kind="ghost" small onClick={() => editar(d)}>Editar</Btn>
                    <Btn kind="danger" small onClick={() => excluir(d.id)}>×</Btn>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
    </div>
  );
}
