'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { C, Card, Btn, Empty, SecTitle, PageTitle, KPI } from './ui';
import RelogioPonto from './RelogioPonto';
import PontoLocal from './PontoLocal';
import { textoDoLocal, localPedeAtencao, horarioDaBatida, horarioTxt } from '../lib/localBar';
import { fmtDate, todayISO, mesLabel, brl, num } from '../lib/util';
import { pagoNaFolha, abatidoNaFolha, situacaoDoPagamento, periodoDaData, rotuloDoPeriodo, fechamentoValido, turnoEsquecido, saldoDaPessoa, saldoAcumulado, emReais, valorHoraDoMes, diasDeEscalaDoMes, horasJornada as horasJornadaLib, horasDoTurno, fmtHoras, recadoDoSaldo, aPagarNoMes, saldoAntesDoMes, alternadoValido, diasPorSemana, proximosAlternados } from '../lib/ponto';

const norm = (s) => (s || '').trim().toLowerCase();
const horaBR = (iso) => { try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); } catch { return ''; } };
const horasDe = horasDoTurno;

// Setores que batem ponto e têm jornada esperada. 'garcom' aparece como Atendimento.
// A gerente tem escala e salário como a equipe fixa: é assim que o saldo de
// horas dela (devendo ou sobrando) sai certo, na tela dela e na tua.
const SETORES = [['cozinha', 'Cozinha'], ['garcom', 'Atendimento'], ['gerente', 'Gerente']];
const DIAS = [[0, 'Dom'], [1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb']];
const DIA_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIA_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados'];
const fmtDiaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const horasJornada = horasJornadaLib;

// Ponto na visão da DONA: horas trabalhadas por pessoa no mês + saldo (em haver /
// devendo) contra a jornada esperada do setor. A dona configura a jornada aqui.
export default function PontoDona() {
  const [registros, setRegistros] = useState([]);
  const [jornadas, setJornadas] = useState({});
  // O dia em que a folha fecha (1 = mês do calendário). Vem do servidor.
  const [fech, setFech] = useState(1);
  // As chaves PIX de cada pessoa (só a dona recebe) e o painel "Pagar" aberto.
  const [pix, setPix] = useState({});
  const [pagando, setPagando] = useState('');
  const [pixTexto, setPixTexto] = useState('');
  const [editandoPix, setEditandoPix] = useState(false);
  const [copiou, setCopiou] = useState('');
  // Os pagamentos já marcados (só a dona recebe) e o valor que ela vai marcar.
  const [pagamentos, setPagamentos] = useState([]);
  const [valorPago, setValorPago] = useState('');
  const [abatido, setAbatido] = useState('');       // o que foi abatido em produto
  const [motivoAbatido, setMotivoAbatido] = useState('');
  const [editandoPag, setEditandoPag] = useState(''); // id do pagamento que está sendo editado
  const [carregado, setCarregado] = useState(false);
  const [aberto, setAberto] = useState('');
  const [busy, setBusy] = useState(false);
  const [configAberto, setConfigAberto] = useState(false);
  const [form, setForm] = useState({}); // cópia editável das jornadas
  const [msg, setMsg] = useState('');
  const [lancarAberto, setLancarAberto] = useState(false);
  const [lanc, setLanc] = useState({ nome: '', setor: 'cozinha', data: '', entrada: '16:00', saida: '00:00' });
  const [msgLanc, setMsgLanc] = useState('');
  // Onde fica o bar (só a dona recebe). Sem ele, o ponto não pede localização.
  const [localBar, setLocalBar] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/ponto', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok) { setRegistros(Array.isArray(j.registros) ? j.registros : []); setJornadas(j.jornadas && typeof j.jornadas === 'object' ? j.jornadas : {}); setFech(fechamentoValido(j.config && j.config.fechamentoDia)); setPix(j.pix && typeof j.pix === 'object' ? j.pix : {}); setPagamentos(Array.isArray(j.pagamentos) ? j.pagamentos : []); setLocalBar(j.localBar || null); }
    } catch { /* offline */ }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const excluir = async (id) => {
    if (typeof window !== 'undefined' && !window.confirm('Apagar este registro de ponto?')) return;
    setBusy(true);
    try { await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'excluir', id }) }); await carregar(); }
    catch { /* ignora */ }
    finally { setBusy(false); }
  };

  // ---- Config da jornada ----
  const abrirConfig = () => {
    const base = {};
    for (const [k] of SETORES) base[k] = jornadas[k]
      ? { nome: jornadas[k].nome || '', dias: [...(jornadas[k].dias || [])], entrada: jornadas[k].entrada || '16:00', saida: jornadas[k].saida || '00:00', salarioMes: jornadas[k].salarioMes ? String(jornadas[k].salarioMes).replace('.', ',') : '', alternado: jornadas[k].alternado || null }
      : { nome: '', dias: [], entrada: '16:00', saida: '00:00', salarioMes: '' };
    setForm(base); setMsg(''); setConfigAberto(true);
  };
  const toggleDia = (setor, d) => setForm((f) => {
    const j = f[setor] || { dias: [], entrada: '16:00', saida: '00:00' };
    const dias = j.dias.includes(d) ? j.dias.filter((x) => x !== d) : [...j.dias, d].sort((a, b) => a - b);
    // Tirou o dia que era "um sim, um não": a regra sai junto.
    const alternado = j.alternado && dias.includes(Number(j.alternado.dia)) ? j.alternado : null;
    return { ...f, [setor]: { ...j, dias, alternado } };
  });
  const setHora = (setor, campo, v) => setForm((f) => ({ ...f, [setor]: { ...(f[setor] || { dias: [], entrada: '16:00', saida: '00:00' }), [campo]: v } }));
  const salvarJornadas = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'jornadas', jornadas: form }) });
      const j = await r.json();
      if (j.ok) { setJornadas(j.jornadas || {}); setMsg('Jornada salva!'); setConfigAberto(false); }
      else setMsg(j.erro || 'Não consegui salvar.');
    } catch { setMsg('Sem conexão.'); }
    finally { setBusy(false); }
  };

  // ---- Pagar: a chave PIX à mão, pra copiar e colar no banco ----
  const abrirPagar = (p) => {
    if (pagando === p.chave) { setPagando(''); return; }
    setPagando(p.chave); setEditandoPix(false); setPixTexto(''); setCopiou('');
    // O valor a marcar já vem preenchido com o que falta pagar (dá pra mudar).
    setValorPago(p.sit && p.sit.falta > 0 ? valorParaPix(p.sit.falta) : '');
    setAbatido(''); setMotivoAbatido(''); setEditandoPag('');
  };
  // Digitar o abatimento ajusta sozinho o valor a pagar (falta - abatido); dá pra
  // mexer no valor depois. Editando um pagamento que já existe, nada se ajusta.
  const mudarAbatido = (p, v) => {
    setAbatido(v);
    if (editandoPag) return;
    const falta = p.sit ? p.sit.falta : 0;
    const a = Math.max(0, num(v));
    setValorPago(falta - a > 0 ? valorParaPix(falta - a) : '');
  };
  const marcarPago = async (p) => {
    setCopiou('');
    const corpo = editandoPag
      ? { acao: 'editarPagamento', id: editandoPag, valor: valorPago, abatido, motivo: num(abatido) > 0 ? motivoAbatido : '' }
      : { acao: 'pagar', nome: p.nome, folha: ym, valor: valorPago, abatido, motivo: num(abatido) > 0 ? motivoAbatido : '' };
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json();
      if (j.ok) {
        setPagamentos(j.pagamentos || []);
        setValorPago(''); setAbatido(''); setMotivoAbatido(''); setEditandoPag('');
        setCopiou(corpo.acao === 'pagar' ? 'Marcado como pago!' : 'Pagamento corrigido!'); setTimeout(() => setCopiou(''), 3500);
      } else setCopiou(j.erro || 'Não consegui marcar.');
    } catch { setCopiou('Sem conexão.'); }
  };
  const editarPagamento = (x) => {
    setEditandoPag(x.id);
    setValorPago(x.valor > 0 ? valorParaPix(x.valor) : '');
    setAbatido(x.abatido > 0 ? valorParaPix(x.abatido) : '');
    setMotivoAbatido(x.motivo || '');
    setCopiou('');
  };
  const cancelarEdicao = (p) => {
    setEditandoPag('');
    setValorPago(p.sit && p.sit.falta > 0 ? valorParaPix(p.sit.falta) : ''); setAbatido(''); setMotivoAbatido('');
  };
  const desfazerPagamento = async (id) => {
    if (typeof window !== 'undefined' && !window.confirm('Desfazer este pagamento? A pessoa volta a ter esse valor a pagar.')) return;
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'desfazerPagamento', id }) });
      const j = await r.json();
      if (j.ok) { setPagamentos(j.pagamentos || []); setCopiou('Pagamento desfeito.'); setTimeout(() => setCopiou(''), 3500); }
      else setCopiou(j.erro || 'Não consegui desfazer.');
    } catch { setCopiou('Sem conexão.'); }
  };
  const copiarTexto = async (texto, o_que) => {
    try { await navigator.clipboard.writeText(texto); setCopiou(`${o_que} copiado!`); setTimeout(() => setCopiou(''), 3500); }
    catch { setCopiou('Não consegui copiar sozinho: toca e segura no texto e copia.'); }
  };
  const salvarPix = async (nome, chave) => {
    setCopiou('');
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'pix', nome, chave }) });
      const j = await r.json();
      if (j.ok) { setPix(j.pix || {}); setEditandoPix(false); setPixTexto(''); setCopiou(chave.trim() ? 'Chave PIX guardada!' : 'Chave PIX apagada.'); setTimeout(() => setCopiou(''), 3500); }
      else setCopiou(j.erro || 'Não consegui guardar.');
    } catch { setCopiou('Sem conexão.'); }
  };
  const valorParaPix = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2).replace('.', ',');

  // ---- Em que dia a folha fecha ----
  const [msgFech, setMsgFech] = useState('');
  const salvarFechamento = async (dia) => {
    setMsgFech('');
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'config', fechamentoDia: dia }) });
      const j = await r.json();
      if (j.ok) { setFech(fechamentoValido(j.config && j.config.fechamentoDia)); setYm(null); setMsgFech('Fechamento da folha salvo!'); }
      else setMsgFech(j.erro || 'Não consegui salvar.');
    } catch { setMsgFech('Sem conexão.'); }
  };

  // ---- Lançar turno passado (dias que faltaram) ----
  const nomesConhecidos = useMemo(() => [...new Set(registros.map((r) => r.nome).filter(Boolean))], [registros]);
  const abrirLancar = () => {
    const j = jornadas.cozinha;
    setLanc({ nome: '', setor: 'cozinha', data: todayISO(), entrada: j?.entrada || '16:00', saida: j?.saida || '00:00' });
    setMsgLanc(''); setLancarAberto(true);
  };
  const setLancSetor = (setor) => setLanc((l) => { const j = jornadas[setor]; return { ...l, setor, entrada: j?.entrada || l.entrada, saida: j?.saida || l.saida }; });
  const lancarTurno = async () => {
    if (!lanc.nome.trim() || !lanc.data) { setMsgLanc('Preencha o nome e o dia.'); return; }
    setBusy(true); setMsgLanc('');
    try {
      const r = await fetch('/api/ponto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'lancar', nome: lanc.nome.trim(), setor: lanc.setor, data: lanc.data, entrada: lanc.entrada, saida: lanc.saida }) });
      const j = await r.json();
      if (j.ok) { setMsgLanc('Turno lançado! Troque o dia e lance o próximo.'); await carregar(); }
      else setMsgLanc(j.erro || 'Não consegui lançar.');
    } catch { setMsgLanc('Sem conexão.'); }
    finally { setBusy(false); }
  };

  // O mês que está sendo olhado. O saldo do mês é uma foto; o que decide se
  // alguém deve ou tem a receber é o ACUMULADO, porque hora se compensa no mês
  // seguinte (entrando mais cedo, ou cobrindo um turno que a dona precisar).
  // A "folha" olhada: o mês do calendário, ou — com o fechamento no dia 10 — de
  // 10/11 a 09/12 (leva o nome do mês em que termina).
  const periodoAtual = periodoDaData(todayISO(), fech);
  const [ymSel, setYm] = useState(null);
  const ym = ymSel || periodoAtual;
  const nomeFolha = (m) => { const r = rotuloDoPeriodo(m, fech); return r ? `${mesLabel(m)} (${r})` : mesLabel(m); };
  const mesesDisp = useMemo(() => {
    const set = new Set(registros.map((r) => periodoDaData(r.data, fech)).filter(Boolean));
    set.add(periodoAtual);
    return [...set].sort().reverse().slice(0, 12);
  }, [registros, fech, periodoAtual]);

  const doMesSel = useMemo(() => registros.filter((r) => periodoDaData(r.data, fech) === ym), [registros, fech, ym]);
  const pessoas = useMemo(() => {
    const doMes = doMesSel;
    const map = new Map();
    for (const r of doMes) {
      // O EXTRA É OUTRA PESSOA, mesmo com o mesmo nome. Um "João" que veio
      // um sábado não pode somar nas horas — nem na escala, nem no banco — do
      // João que trabalha lá todo dia.
      const ehExtra = r.papel === 'extra';
      const k = norm(r.nome) + (ehExtra ? '|extra' : '');
      if (!map.has(k)) map.set(k, { chave: k, nome: r.nome, horas: 0, turnos: [], papel: r.papel || '', extra: ehExtra });
      const g = map.get(k);
      if (!g.papel && r.papel) g.papel = r.papel;
      g.horas += horasDe(r);
      g.turnos.push(r);
    }
    // O saldo sai TURNO A TURNO (ver lib/ponto.js): somar o mês inteiro contra a
    // escala inteira deixava um turno extra tapar o buraco de vários turnos
    // curtos, e o saldo aparecia positivo com a pessoa nunca fechando o turno.
    const hojeISO = todayISO();
    for (const g of map.values()) {
      g.turnos.sort((a, b) => (b.entrada || '').localeCompare(a.entrada || ''));
      g.s = saldoDaPessoa(g.turnos, jornadas[g.papel], ym, hojeISO, fech);
      // O banco de horas roda sobre TODOS os registros da pessoa, não só os do
      // mês aberto — é isso que sobrevive à virada do mês.
      const todosDela = registros.filter((r) => norm(r.nome) === norm(g.nome) && (r.papel === 'extra') === g.extra);
      g.banco = saldoAcumulado(todosDela, jornadas[g.papel], hojeISO, fech);
      // Quanto o trabalho já feito vale. É a pergunta que ela faz no dia de
      // pagar, e era a única que esta tela não sabia responder.
      g.pagar = aPagarNoMes(g.turnos, jornadas[g.papel], ym, fech);
      // O que já foi pago dessa folha, e o que falta.
      g.sit = situacaoDoPagamento(g.pagar ? g.pagar.total : 0, pagoNaFolha(pagamentos, g.nome, ym), abatidoNaFolha(pagamentos, g.nome, ym));
      g.antes = saldoAntesDoMes(todosDela, jornadas[g.papel], ym, hojeISO, fech);
    }
    return [...map.values()].sort((a, b) => b.horas - a.horas);
  }, [registros, doMesSel, ym, jornadas, fech, pagamentos]);

  const totalHoras = pessoas.reduce((s, p) => s + p.horas, 0);
  // Soma da equipe pro relógio grande: só entra quem tem jornada configurada,
  // senão o "esperado" ficaria menor que o trabalhado e o anel mentiria.
  const equipe = useMemo(() => {
    let horas = 0, esperado = 0, quantos = 0;
    for (const p of pessoas) {
      if (!p.s || !p.s.temEscala) continue;
      horas += p.horas; esperado += p.s.esperado; quantos += 1;
    }
    return { horas, esperado: quantos ? esperado : null, quantos };
  }, [pessoas]);
  const trabalhandoAgora = registros.filter((r) => !r.saida && !turnoEsquecido(r));
  // Turno sem saída há mais de 16h: esquecimento. Aparece pra dona corrigir.
  const semSaida = registros.filter((r) => turnoEsquecido(r));
  // 'extra' tem rótulo mas NÃO tem jornada: quem vem um dia só não tem escala.
  const rotuloSetor = (papel) => (papel === 'extra' ? 'EXTRA' : (SETORES.find(([k]) => k === papel)?.[1] || ''));

  // Etiqueta de saldo (em haver / devendo / em dia) pra uma pessoa.
  const rotuloSaldo = (v) => (Math.abs(v) < 0.05 ? 'em dia' : v > 0 ? `+${fmtHoras(v)} em haver` : `−${fmtHoras(v)} devendo`);
  const corSaldo = (v) => (Math.abs(v) < 0.05 ? C.muted : v > 0 ? C.green : C.red);

  // O saldo em dinheiro. Só aparece quando o setor tem valor da hora
  // configurado — sem ele, mostrar R$ 0,00 seria pior que não mostrar nada.
  const fmtReais = (v) => (v == null ? '' : ` · ${v < 0 ? '−' : v > 0 ? '+' : ''}${brl(Math.abs(v))}`);
  const emDinheiro = (horas, papel, mes) => fmtReais(emReais(horas, jornadas[papel], mes, fech));

  const Saldo = ({ s, banco, papel }) => {
    if (papel === 'extra') return <span style={{ fontSize: 11, color: C.faint, display: 'block' }}>extra — sem escala, então sem saldo de horas</span>;
    if (!s || !s.temEscala) return <span style={{ fontSize: 11, color: C.faint, display: 'block' }}>sem escala configurada — não dá pra dizer saldo</span>;
    const recado = recadoDoSaldo(s);
    // O acumulado vem PRIMEIRO e em destaque: é ele que diz se a pessoa deve ou
    // tem a receber. O do mês é o detalhe de como chegou até aqui.
    const temBanco = banco && banco.temEscala && banco.meses.length > 1;
    return (
      <>
        {temBanco && (
          <span style={{ fontSize: 12, fontWeight: 900, color: corSaldo(banco.saldo), display: 'block' }}>
            {rotuloSaldo(banco.saldo)}{fmtReais(banco.reais)} <span style={{ color: C.faint, fontWeight: 600 }}>· no total</span>
          </span>
        )}
        <span style={{ fontSize: 11, fontWeight: 800, color: corSaldo(s.saldo), display: 'block' }}>
          {rotuloSaldo(s.saldo)}{emDinheiro(s.saldo, papel, ym)} <span style={{ color: C.faint, fontWeight: 500 }}>{temBanco ? `· na folha de ${nomeFolha(ym)}` : `· esperado ${fmtHoras(s.esperado)}`}</span>
        </span>
        {recado && <span style={{ fontSize: 10.5, color: C.amber, display: 'block', lineHeight: 1.4, marginTop: 2 }}>{recado}</span>}
      </>
    );
  };

  return (
    <div>
      <PageTitle sub={fech > 1 ? `Horas da equipe na folha de ${nomeFolha(ym)} — a equipe bate o ponto, você acompanha aqui` : "Horas da equipe neste mês — a equipe bate o ponto, você acompanha aqui"}>Ponto</PageTitle>

      {/* QUANTO PAGAR. Vem primeiro porque é a pergunta que ela faz.
          ============================================================
          "No Ponto tem como deixar claro tipo: até agora você tem que pagar
          tanto para a Francine."

          A tela sabia dizer horas ("54h") e saldo ("+2h em haver") e não sabia
          dizer dinheiro. Ela ficava fazendo a conta de cabeça — e conta de
          cabeça com hora quebrada dá errado, ainda mais no fim do mês.

          O número é o trabalho que JÁ foi feito, pela hora daquele mês. Se
          alguém saiu duas horas antes em cinco turnos, isso já saiu daqui
          sozinho. E quem cumpre o mês inteiro fecha exatamente no salário
          combinado — não é aproximação, é a mesma conta pelo avesso. */}
      {carregado && pessoas.length > 0 && (
        <Card style={{ marginBottom: 12, borderColor: C.accent }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 2 }}>
            <div style={{ fontSize: 15, fontWeight: 900 }}>
              {ym === periodoAtual ? 'Até agora, tu tens que pagar' : `A pagar — folha de ${nomeFolha(ym)}`}
            </div>
            {ym === periodoAtual && (
              <div style={{ fontSize: 11.5, color: C.faint, fontWeight: 700 }}>{nomeFolha(ym)}, até hoje</div>
            )}
          </div>

          {pessoas.map((p) => (
            <div key={p.chave} style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 10, marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: 14.5, fontWeight: 800, minWidth: 0 }}>
                  {p.nome}
                  {rotuloSetor(p.papel) ? <span style={{ color: C.faint, fontWeight: 500, fontSize: 12 }}> · {rotuloSetor(p.papel)}</span> : null}
                </span>
                {p.sit && (p.sit.quitado || (!p.pagar && p.sit.pago > 0)) ? (
                  <span data-quitado={p.chave} style={{ fontSize: 15, fontWeight: 900, color: C.green, flexShrink: 0, textAlign: 'right' }}>✓ Pago {brl(p.sit.pago)}{p.sit.abatido > 0 ? <span data-abatido-total style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.amber }}>+ abatido {brl(p.sit.abatido)}</span> : null}</span>
                ) : (
                  <span data-a-pagar={p.chave} style={{ fontSize: 21, fontWeight: 900, color: p.pagar ? C.green : C.faint, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                    {p.pagar ? brl(p.sit && (p.sit.pago > 0 || p.sit.abatido > 0) ? p.sit.falta : p.pagar.total) : '—'}
                  </span>
                )}
              </div>

              {p.pagar ? (
                <div style={{ fontSize: 11.5, color: C.faint, lineHeight: 1.45, marginTop: 2 }}>
                  {fmtHoras(p.pagar.horas)} trabalhadas em {p.pagar.turnos} turno(s) × {brl(Math.round(p.pagar.valorHora * 100) / 100)} a hora
                  {p.sit && (p.sit.pago > 0 || p.sit.abatido > 0) && !p.sit.quitado ? <b style={{ color: C.amber }}> · já pagou {brl(p.sit.pago)}{p.sit.abatido > 0 ? ` (+ ${brl(p.sit.abatido)} abatidos)` : ''}, falta {brl(p.sit.falta)}</b> : null}
                </div>
              ) : p.extra ? (
                // O extra é pago por diária, combinada na hora. A tela não
                // inventa valor: dá os turnos e as horas, que é o que ela
                // precisa pra fazer a conta — e não manda "configurar jornada"
                // de quem não tem jornada.
                <div style={{ fontSize: 11.5, color: C.faint, lineHeight: 1.45, marginTop: 2 }}>
                  Extra: {p.turnos.length} turno(s), {fmtHoras(p.horas)} no mês. A diária é a que tu combinou com ele.
                </div>
              ) : (
                // Sem salário configurado não dá pra dizer valor nenhum — e
                // R$ 0,00 aqui seria mentira com cara de número. O caminho de
                // arrumar fica a um toque, aberto já.
                <div style={{ fontSize: 11.5, color: C.amber, lineHeight: 1.45, marginTop: 3 }}>
                  Falta dizer quanto tu pagas.{' '}
                  <button onClick={abrirConfig} style={{ background: 'none', border: 'none', padding: 0, color: C.accent, fontSize: 11.5, fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}>
                    Configurar jornada
                  </button>
                </div>
              )}

              {/* O que veio de antes fica SEPARADO, de propósito: somar aqui
                  seria decidir por ela uma política de pagamento que ela nunca
                  me disse ter. O app avisa; quem paga decide. */}
              {p.antes && Math.abs(p.antes.horas) >= 0.05 && (
                <div style={{ fontSize: 11.5, color: C.amber, lineHeight: 1.45, marginTop: 4 }}>
                  De antes da folha de {nomeFolha(ym)} {p.antes.horas < 0 ? 'ela está devendo' : 'ela tem a receber'}{' '}
                  <b>{fmtHoras(p.antes.horas)}</b>{p.antes.reais != null ? ` (${brl(Math.abs(p.antes.reais))})` : ''} — e isso
                  {' '}<b>não está</b> somado no valor acima.
                </div>
              )}

              {/* PAGAR: a chave PIX de cada um à mão, pra copiar e colar no banco. */}
              <div style={{ marginTop: 8 }}>
                <button data-pagar={p.chave} onClick={() => abrirPagar(p)} style={{ background: pagando === p.chave ? C.accent : 'transparent', color: pagando === p.chave ? C.onAccent : C.accent, border: `1px solid ${C.accent}`, borderRadius: 9, padding: '6px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
                  {pagando === p.chave ? 'Fechar' : 'Pagar'}
                </button>
              </div>
              {pagando === p.chave && (() => {
                const guardada = pix[norm(p.nome)];
                return (
                  <div data-painel-pagar={p.chave} style={{ marginTop: 10, background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>Pagar {p.nome}{p.pagar ? <> · <span style={{ color: C.green }}>{brl(p.sit ? p.sit.falta : p.pagar.total)}</span></> : null}{p.sit && p.sit.quitado ? <span style={{ color: C.green, fontWeight: 700 }}> · já está pago ✓</span> : null}</div>
                    {p.pagar && (
                      <button data-copiar-valor onClick={() => copiarTexto(valorParaPix(p.sit ? p.sit.falta : p.pagar.total), 'Valor')} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: `1px solid ${C.line}`, borderRadius: 9, padding: '9px 11px', marginBottom: 8, color: C.text, cursor: 'pointer', fontSize: 13 }}>
                        <span style={{ color: C.muted, fontSize: 11.5, display: 'block' }}>Valor (toca pra copiar)</span>
                        <b style={{ fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>{valorParaPix(p.sit ? p.sit.falta : p.pagar.total)}</b>
                      </button>
                    )}
                    {guardada && !editandoPix ? (
                      <>
                        <button data-copiar-pix onClick={() => copiarTexto(guardada.chave, 'Chave PIX')} style={{ display: 'block', width: '100%', textAlign: 'left', background: C.accent, border: 'none', borderRadius: 9, padding: '10px 12px', color: C.onAccent, cursor: 'pointer' }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, display: 'block', opacity: 0.8 }}>Chave PIX (toca pra copiar)</span>
                          <b data-pix-chave style={{ fontSize: 16, overflowWrap: 'anywhere' }}>{guardada.chave}</b>
                        </button>
                        <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                          <button onClick={() => { setEditandoPix(true); setPixTexto(guardada.chave); }} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}>Trocar a chave</button>
                          <button onClick={() => { if (window.confirm(`Apagar a chave PIX de ${p.nome}?`)) salvarPix(p.nome, ''); }} style={{ background: 'none', border: 'none', color: C.faint, fontSize: 12.5, cursor: 'pointer', padding: 0 }}>Apagar</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 12, color: C.muted, marginBottom: 5 }}>{guardada ? 'Nova chave PIX' : `Ainda não tem a chave PIX de ${p.nome}. Cola aqui (CPF, telefone, e-mail ou chave aleatória):`}</div>
                        <input data-pix-input value={pixTexto} onChange={(e) => setPixTexto(e.target.value)} placeholder="chave PIX" autoComplete="off" style={{ width: '100%', boxSizing: 'border-box', background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '10px 11px', fontSize: 14 }} />
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                          <Btn small onClick={() => salvarPix(p.nome, pixTexto)} disabled={!pixTexto.trim()}>Guardar chave</Btn>
                          {guardada && <Btn small kind="ghost" onClick={() => { setEditandoPix(false); setPixTexto(''); }}>Cancelar</Btn>}
                        </div>
                      </>
                    )}
                    {/* DEPOIS DE PAGAR: marca aqui. Fica guardado (data, valor e o que foi abatido)
                        e a pessoa sai do "a pagar". O valor pode ser diferente: se algo foi
                        abatido em produto, é só dizer quanto. */}
                    <div data-marcar-pago style={{ borderTop: `1px solid ${C.line}`, marginTop: 12, paddingTop: 10 }}>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>{editandoPag ? 'Corrigindo um pagamento já marcado:' : 'Já pagou? Confere os valores e marca.'}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <label style={{ display: 'block' }}>
                          <span style={{ fontSize: 11.5, color: C.muted, display: 'block', marginBottom: 3 }}>Valor que pagou (R$)</span>
                          <input data-valor-pago inputMode="decimal" value={valorPago} onChange={(e) => setValorPago(e.target.value)} placeholder="0,00" style={{ width: '100%', boxSizing: 'border-box', background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '10px 11px', fontSize: 14, fontVariantNumeric: 'tabular-nums' }} />
                        </label>
                        <label style={{ display: 'block' }}>
                          <span style={{ fontSize: 11.5, color: C.muted, display: 'block', marginBottom: 3 }}>Abatido em produto (R$)</span>
                          <input data-valor-abatido inputMode="decimal" value={abatido} onChange={(e) => mudarAbatido(p, e.target.value)} placeholder="0,00" style={{ width: '100%', boxSizing: 'border-box', background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '10px 11px', fontSize: 14, fontVariantNumeric: 'tabular-nums' }} />
                        </label>
                      </div>
                      {num(abatido) > 0 && (
                        <input data-motivo-abatido value={motivoAbatido} onChange={(e) => setMotivoAbatido(e.target.value)} maxLength={80} placeholder="o que foi abatido (ex.: consumo, garrafa)" style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 9, padding: '9px 11px', fontSize: 13 }} />
                      )}
                      {(() => {
                        const faltaAgora = editandoPag ? null : (p.sit ? p.sit.falta : null);
                        const soma = Math.round((num(valorPago) + num(abatido)) * 100) / 100;
                        if (faltaAgora == null || !(soma > 0)) return null;
                        const resta = Math.round((faltaAgora - soma) * 100) / 100;
                        return (
                          <div data-resumo-pagamento style={{ fontSize: 12, marginTop: 8, color: resta > 0.005 ? C.amber : C.green, fontWeight: 700, lineHeight: 1.45 }}>
                            {resta > 0.005 ? `Vai faltar ${brl(resta)} (ainda fica a pagar).` : resta < -0.005 ? `Quita a folha, com ${brl(-resta)} a mais.` : `Quita a folha: ${brl(num(valorPago))} pagos${num(abatido) > 0 ? ` + ${brl(num(abatido))} abatidos` : ''}.`}
                          </div>
                        );
                      })()}
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <Btn small kind="ok" onClick={() => marcarPago(p)} disabled={!(num(valorPago) > 0 || num(abatido) > 0)}>{editandoPag ? 'Salvar alteração' : 'Marcar como pago'}</Btn>
                        {editandoPag && <Btn small kind="ghost" onClick={() => cancelarEdicao(p)}>Cancelar</Btn>}
                      </div>
                      {pagamentos.filter((x) => x.chave === norm(p.nome) && x.folha === ym).length > 0 && (
                        <div data-pagamentos-da-folha style={{ marginTop: 10 }}>
                          <div style={{ fontSize: 11.5, color: C.faint, marginBottom: 4 }}>Pagamentos desta folha:</div>
                          {pagamentos.filter((x) => x.chave === norm(p.nome) && x.folha === ym).map((x) => (
                            <div key={x.id} data-pagamento={x.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13, padding: '3px 0' }}>
                              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{fmtDate(x.data)} · <b>{x.valor > 0 ? brl(x.valor) : 'só abatimento'}</b>{x.abatido > 0 ? <span data-abatido-linha style={{ color: C.amber }}> + abatido {brl(x.abatido)}{x.motivo ? ` (${x.motivo})` : ''}</span> : null}</span>
                              <span style={{ flexShrink: 0, display: 'flex', gap: 10 }}>
                                <button data-editar-pagamento={x.id} onClick={() => editarPagamento(x)} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 12, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>editar</button>
                                <button onClick={() => desfazerPagamento(x.id)} style={{ background: 'none', border: 'none', color: C.faint, fontSize: 12, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>desfazer</button>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {copiou && <div data-pix-aviso style={{ fontSize: 12.5, color: C.accent, marginTop: 8, fontWeight: 700 }}>{copiou}</div>}
                  </div>
                );
              })()}
            </div>
          ))}

          {pessoas.filter((p) => p.pagar).length > 1 && (
            <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 12, paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: C.muted }}>Todo mundo junto (o que falta pagar)</span>
              <span style={{ fontSize: 18, fontWeight: 900, color: C.green, fontVariantNumeric: 'tabular-nums' }}>
                {brl(Math.round(pessoas.reduce((s, p) => s + (p.pagar ? (p.sit ? p.sit.falta : p.pagar.total) : 0), 0) * 100) / 100)}
              </span>
            </div>
          )}

          <div style={{ fontSize: 11, color: C.faint, lineHeight: 1.5, marginTop: 10 }}>
            É o que já foi trabalhado, não o salário cheio. Turno ainda aberto entra só quando a pessoa bate a saída.
          </div>
        </Card>
      )}

      {/* Relógio da equipe: enche conforme o mês anda. Vermelho enquanto falta
          hora pra fechar a jornada, verde quando já bateu. */}
      {equipe.esperado != null && (
        <Card style={{ padding: '18px 14px 16px', marginBottom: 12 }}>
          <RelogioPonto horas={equipe.horas} esperado={equipe.esperado} tamanho={196} />
          <div style={{ fontSize: 12, color: C.faint, textAlign: 'center', marginTop: 10, lineHeight: 1.45 }}>
            A equipe toda neste mês ({equipe.quantos} pessoa(s) com jornada configurada).
            <br />Verde = já fechou as horas · Vermelho = ainda falta.
          </div>
        </Card>
      )}

      <KPI titulo={fech > 1 ? "Horas na folha" : "Horas no mês"} valor={fmtHoras(totalHoras)} sub={`${pessoas.length} pessoa(s)`} />

      {/* Configurar a jornada esperada de cada setor */}
      <div style={{ margin: '14px 0' }}>
        {!configAberto ? (
          <button onClick={abrirConfig} style={{ background: 'none', border: `1px solid ${C.line}`, color: C.muted, borderRadius: 9, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            Configurar jornada (horas esperadas)
          </button>
        ) : (
          <Card style={{ padding: 14, borderColor: C.accent }}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 2 }}>Jornada esperada</div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 1.45 }}>Marque os dias e o horário de cada setor. O app usa isso pra calcular quem está <b style={{ color: C.green }}>em haver</b> (a mais) ou <b style={{ color: C.red }}>devendo</b> (a menos).</div>
            <div data-fechamento style={{ borderTop: `1px solid ${C.line}`, paddingTop: 12, marginTop: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>Quando a folha fecha</div>
              <select data-fechamento-dia value={fech} onChange={(e) => salvarFechamento(Number(e.target.value))} style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' }}>
                <option value={1}>No fim do mês (do dia 1 ao último dia)</option>
                {Array.from({ length: 27 }, (_, i) => i + 2).map((d) => <option key={d} value={d}>{`Do dia ${d} ao dia ${d - 1} do mês seguinte`}</option>)}
              </select>
              <div style={{ fontSize: 11, color: C.faint, marginTop: 5, lineHeight: 1.45 }}>
                {fech > 1 ? <>A folha de dezembro vai de {String(fech).padStart(2, '0')}/11 a {String(fech - 1).padStart(2, '0')}/12: o dia {fech} abre a folha nova, então nenhum dia conta duas vezes. Vale pra toda a equipe.</> : 'O mês do calendário, como sempre foi.'}
              </div>
              {msgFech && <div data-msg-fechamento style={{ fontSize: 12, color: C.accent, marginTop: 5 }}>{msgFech}</div>}
            </div>
            {SETORES.map(([k, rot]) => {
              const j = form[k] || { dias: [], entrada: '16:00', saida: '00:00' };
              const h = horasJornada(j);
              return (
                <div key={k} data-jornada={k} style={{ borderTop: `1px solid ${C.line}`, paddingTop: 12, marginTop: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>{rot}</div>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 4 }}>Nome do funcionário</div>
                    <input value={j.nome || ''} onChange={(e) => setForm((f) => ({ ...f, [k]: { ...(f[k] || { dias: [], entrada: '16:00', saida: '00:00' }), nome: e.target.value } }))} placeholder="Ex.: Francine" style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' }} />
                    <div style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>A tela de Ponto dela já vem com esse nome — ela só toca em Entrada/Saída.</div>
                    <div style={{ marginTop: 10 }}>
                      <span style={{ fontSize: 11.5, color: C.muted, fontWeight: 700, display: 'block', marginBottom: 4 }}>Quanto paga por mês (R$)</span>
                      <input value={j.salarioMes || ''} inputMode="decimal"
                        onChange={(e) => setForm((f) => ({ ...f, [k]: { ...(f[k] || { dias: [], entrada: '16:00', saida: '00:00' }), salarioMes: e.target.value } }))}
                        placeholder="Ex.: 1.500,00"
                        style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' }} />
                      <div style={{ fontSize: 11, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>
                        {(() => {
                          const prev = { ...j, salarioMes: num(j.salarioMes) };
                          const mesAtual = periodoAtual;
                          const vh = valorHoraDoMes(prev, mesAtual, fech);
                          const nd = diasDeEscalaDoMes(prev, mesAtual, fech);
                          if (!(vh > 0)) return 'Só pra traduzir o saldo de horas em dinheiro. Em branco, a tela mostra só as horas.';
                          return `Na folha de ${nomeFolha(mesAtual)} são ${nd} dia(s) de escala — a hora fica em ${brl(Math.round(vh * 100) / 100)}. Isso muda de mês pra mês, porque o mês tem mais ou menos dias de escala.`;
                        })()}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {DIAS.map(([d, dr]) => {
                      const on = j.dias.includes(d);
                      return (
                        <button key={d} onClick={() => toggleDia(k, d)} style={{ border: `1px solid ${on ? C.accent : C.line}`, background: on ? C.accent : 'transparent', color: on ? C.onAccent : C.muted, borderRadius: 999, padding: '7px 11px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{dr}</button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 13, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>Entra
                      <input type="time" value={j.entrada} onChange={(e) => setHora(k, 'entrada', e.target.value)} style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '6px 8px', fontSize: 14 }} />
                    </label>
                    <label style={{ fontSize: 13, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>Sai
                      <input type="time" value={j.saida} onChange={(e) => setHora(k, 'saida', e.target.value)} style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '6px 8px', fontSize: 14 }} />
                    </label>
                    <span data-jornada-semana={k} style={{ fontSize: 12, fontWeight: 700, color: C.accent }}>{j.dias.length
                      ? (alternadoValido(j)
                        ? `${String(diasPorSemana(j)).replace('.', ',')} dias × ${fmtHoras(h)} = ${fmtHoras(h * diasPorSemana(j))}/semana, em média`
                        : `${j.dias.length} dia(s) × ${fmtHoras(h)} = ${fmtHoras(h * j.dias.length)}/semana`)
                      : 'sem dias'}</span>
                  </div>
                  {/* UM SIM, UM NÃO: "a Sarah folga dois sábados no mês". */}
                  {j.dias.length > 0 && (() => {
                    const alt = j.alternado || null;
                    const valido = alternadoValido(j);
                    const prox = valido ? proximosAlternados(j, todayISO(), 3) : [];
                    const setAlt = (v) => setForm((f) => ({ ...f, [k]: { ...(f[k] || j), alternado: v } }));
                    return (
                      <div data-alternado={k} style={{ marginTop: 10, background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: '10px 12px' }}>
                        <label style={{ fontSize: 12.5, color: C.muted, fontWeight: 700, display: 'block', marginBottom: 6 }}>Algum desses dias é <b style={{ color: C.text }}>um sim, um não</b>?</label>
                        <select value={alt ? String(alt.dia) : ''} onChange={(e) => setAlt(e.target.value === '' ? null : { dia: Number(e.target.value), base: '' })}
                          style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '8px 10px', fontSize: 14, width: '100%' }}>
                          <option value="">Não — trabalha todos esses dias, toda semana</option>
                          {j.dias.map((d) => <option key={d} value={String(d)}>{`${DIA_PLURAL[d][0].toUpperCase()}${DIA_PLURAL[d].slice(1)}: um sim, um não`}</option>)}
                        </select>
                        {alt && (
                          <div style={{ marginTop: 8 }}>
                            <label style={{ fontSize: 12.5, color: C.muted, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              Um {DIA_NOME[alt.dia]} em que ela TRABALHA:
                              <input type="date" value={alt.base || ''} onChange={(e) => setAlt({ ...alt, base: e.target.value })}
                                style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '6px 8px', fontSize: 14 }} />
                            </label>
                            {alt.base && !valido && <div style={{ fontSize: 12, color: C.red, marginTop: 6, fontWeight: 700 }}>Essa data não é um {DIA_NOME[alt.dia]}. Escolhe um {DIA_NOME[alt.dia]} em que ela trabalha.</div>}
                            {valido && (
                              <div data-proximos={k} style={{ fontSize: 12.5, color: C.text, marginTop: 6, lineHeight: 1.5 }}>
                                Próximos {DIA_PLURAL[alt.dia]} dela: <b>{prox.map(fmtDiaMes).join(', ')}</b>. Nos outros, folga.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
            {msg && <div style={{ fontSize: 13, color: msg.includes('salva') ? C.green : C.red, marginTop: 10 }}>{msg}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <Btn onClick={salvarJornadas} disabled={busy}>{busy ? 'Salvando…' : 'Salvar jornada'}</Btn>
              <Btn kind="ghost" onClick={() => setConfigAberto(false)}>Cancelar</Btn>
            </div>
          </Card>
        )}
      </div>

      {/* Lançar turno passado (dias que faltaram antes de começar a bater ponto) */}
      <div style={{ marginBottom: 14 }}>
        {!lancarAberto ? (
          <button onClick={abrirLancar} style={{ background: 'none', border: `1px solid ${C.line}`, color: C.muted, borderRadius: 9, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            + Lançar turno que faltou (semanas anteriores)
          </button>
        ) : (() => {
          const inp = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text, borderRadius: 8, padding: '9px 10px', fontSize: 14, width: '100%' };
          const h = horasJornada({ entrada: lanc.entrada, saida: lanc.saida });
          return (
            <Card style={{ padding: 14, borderColor: C.accent }}>
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 2 }}>Lançar turno à mão</div>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 1.45 }}>Pra registrar os dias que a equipe trabalhou <b style={{ color: C.text }}>antes</b> de começar a bater ponto. Preencha e salve; dá pra lançar vários dias seguidos (é só trocar o dia).</div>
              <div style={{ display: 'grid', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 4 }}>Quem</div>
                  <input list="nomes-ponto" value={lanc.nome} onChange={(e) => setLanc((l) => ({ ...l, nome: e.target.value }))} placeholder="Nome" style={inp} />
                  <datalist id="nomes-ponto">{nomesConhecidos.map((n) => <option key={n} value={n} />)}</datalist>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 4 }}>Setor</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {/* Extra entra aqui (dá pra lançar o turno de quem veio e
                        não bateu), mas não na jornada lá em cima: quem vem um
                        dia só não tem escala. */}
                    {[...SETORES, ['extra', 'Extra']].map(([k, rot]) => (
                      <button key={k} onClick={() => setLancSetor(k)} style={{ flex: 1, border: `1px solid ${lanc.setor === k ? C.accent : C.line}`, background: lanc.setor === k ? C.accent : 'transparent', color: lanc.setor === k ? C.onAccent : C.muted, borderRadius: 9, padding: '9px 8px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{rot}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 4 }}>Dia</div>
                  <input type="date" value={lanc.data} max={todayISO()} onChange={(e) => setLanc((l) => ({ ...l, data: e.target.value }))} style={inp} />
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <label style={{ flex: 1, fontSize: 12, color: C.muted, fontWeight: 700 }}>Entrou<input type="time" value={lanc.entrada} onChange={(e) => setLanc((l) => ({ ...l, entrada: e.target.value }))} style={{ ...inp, marginTop: 4 }} /></label>
                  <label style={{ flex: 1, fontSize: 12, color: C.muted, fontWeight: 700 }}>Saiu<input type="time" value={lanc.saida} onChange={(e) => setLanc((l) => ({ ...l, saida: e.target.value }))} style={{ ...inp, marginTop: 4 }} /></label>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.accent }}>Esse turno = {fmtHoras(h)}</div>
              </div>
              {msgLanc && <div style={{ fontSize: 13, color: msgLanc.includes('lançado') ? C.green : C.red, marginTop: 10 }}>{msgLanc}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <Btn onClick={lancarTurno} disabled={busy}>{busy ? 'Lançando…' : 'Lançar turno'}</Btn>
                <Btn kind="ghost" onClick={() => setLancarAberto(false)}>Fechar</Btn>
              </div>
            </Card>
          );
        })()}
      </div>

      {semSaida.length > 0 && (
        <Card data-turnos-esquecidos style={{ marginBottom: 12, borderColor: C.amber }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: C.amber, marginBottom: 4 }}>Turno sem saída ({semSaida.length})</div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 6, lineHeight: 1.45 }}>Ficou aberto há mais de 16 horas — alguém esqueceu de bater a saída. Esses turnos não contam horas até tu corrigires: apaga o registro e lança o turno certo em "Lançar turno".</div>
          {semSaida.map((r) => <div key={r.id} style={{ fontSize: 13, padding: '3px 0' }}><b>{r.nome}</b> · {fmtDate(r.data)} · entrou às {horaBR(r.entrada)}</div>)}
        </Card>
      )}

      {trabalhandoAgora.length > 0 && (
        <Card style={{ margin: '14px 0', borderColor: C.green }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8, color: C.green }}>Trabalhando agora ({trabalhandoAgora.length})</div>
          {trabalhandoAgora.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, padding: '4px 0' }}>
              <span style={{ fontWeight: 700 }}>{r.nome}{rotuloSetor(r.papel) ? <span style={{ color: C.faint, fontWeight: 500 }}> · {rotuloSetor(r.papel)}</span> : null}</span>
              <span style={{ color: C.muted, textAlign: 'right' }}>desde {fmtDate(r.data)} {horaBR(r.entrada)}
                {localPedeAtencao(r.localEntrada) && <span data-agora-local style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: r.localEntrada.status === 'fora' ? C.red : C.amber }}>📍 {textoDoLocal(r.localEntrada)}</span>}
              </span>
            </div>
          ))}
        </Card>
      )}

      {carregado && <PontoLocal registros={doMesSel} jornadas={jornadas} localBar={localBar} onLocalBar={setLocalBar} folha={nomeFolha(ym)} />}

      <SecTitle>Por pessoa</SecTitle>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {mesesDisp.map((m) => (
          <button key={m} onClick={() => setYm(m)} style={{
            border: `1px solid ${ym === m ? C.accent : C.line}`,
            background: ym === m ? C.accent : 'transparent',
            color: ym === m ? C.onAccent : C.muted,
            borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
          }}>{mesLabel(m)}{rotuloDoPeriodo(m, fech) ? <span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.8 }}>{rotuloDoPeriodo(m, fech)}</span> : null}</button>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: C.faint, marginBottom: 12, lineHeight: 1.5 }}>
        O saldo <b>no total</b> é o banco de horas: soma todos os meses, porque hora se compensa depois —
        entrando mais cedo, ou cobrindo um turno que tu precisar. O de baixo é só a folha de {nomeFolha(ym)}.
      </div>
      {!carregado ? <Empty>Carregando…</Empty> : pessoas.length === 0 ? (
        <Empty>Nenhum ponto batido neste mês.<br />A equipe registra na aba Ponto do login dela.</Empty>
      ) : pessoas.map((p) => {
        const ab = aberto === p.chave;
        return (
          <div key={p.chave} style={{ marginBottom: 10 }}>
            <button onClick={() => setAberto(ab ? '' : p.chave)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '13px 14px', cursor: 'pointer', textAlign: 'left', boxShadow: C.cardShadow }}>
              <span style={{ color: C.accent, fontSize: 12, fontWeight: 800, width: 12, flexShrink: 0 }}>{ab ? '▾' : '▸'}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 800 }}>{p.nome}{rotuloSetor(p.papel) ? <span style={{ color: C.faint, fontWeight: 500, fontSize: 12 }}> · {rotuloSetor(p.papel)}</span> : null}</span>
                <span style={{ fontSize: 12, color: C.faint, display: 'block' }}>{p.turnos.length} turno(s)</span>
                <Saldo s={p.s} banco={p.banco} papel={p.papel} />
              </span>
              <span style={{ flexShrink: 0, textAlign: 'right' }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 800, color: C.accent }}>{fmtHoras(p.horas)}</span>
                {/* Aqui ficava o salário cheio — "R$ 1.500,00/mês" — do lado
                    das horas do mês. Era o número errado no lugar certo: no
                    dia 10 ela lia 1.500 ao lado de 48h e tinha que descobrir
                    sozinha que uma coisa não tem nada a ver com a outra. O que
                    serve ali é quanto aquelas horas valem. */}
                {p.pagar ? (
                  <span style={{ display: 'block', fontSize: 11.5, color: C.green, fontWeight: 800 }}>
                    {p.sit && p.sit.quitado ? <>✓ pago <span style={{ color: C.faint, fontWeight: 600 }}>{brl(p.sit.pago)}</span></> : <>{brl(p.sit && (p.sit.pago > 0 || p.sit.abatido > 0) ? p.sit.falta : p.pagar.total)} <span style={{ color: C.faint, fontWeight: 600 }}>{p.sit && (p.sit.pago > 0 || p.sit.abatido > 0) ? 'falta pagar' : 'a pagar'}</span></>}
                  </span>
                ) : null}
                {jornadas[p.papel]?.salarioMes > 0 && (
                  <span style={{ display: 'block', fontSize: 10.5, color: C.faint, fontWeight: 600 }}>de {brl(jornadas[p.papel].salarioMes)}/mês</span>
                )}
              </span>
            </button>
            {ab && (
              <div style={{ marginTop: 8 }}>
                {/* O relógio da pessoa: quanto ela já bateu do que era esperado. */}
                <Card style={{ marginBottom: 8, padding: '16px 14px 14px' }}>
                  <RelogioPonto horas={p.horas} esperado={p.s?.temEscala ? p.s.esperado : null} tamanho={168} nome={p.nome} />
                </Card>
                {p.turnos.map((r) => {
                  const t = (p.s?.porTurno || []).find((x) => x.id === r.id);
                  // O que este turno ficou devendo (ou passou). É aqui que
                  // "saiu 2h antes, toda vez" aparece — no total do mês isso
                  // sumia dentro da soma.
                  const dif = t && t.esperado != null && !t.aberto ? t.diff : null;
                  // Onde bateu e se bateu muito fora da escala. Turno lançado à
                  // mão não tem batida, então não tem nem um nem outro.
                  const hr = r.manual ? null : horarioDaBatida(r, jornadas[r.papel]);
                  const locs = [['Entrada', r.localEntrada], ['Saída', r.localSaida]].filter(([, l]) => l && typeof l === 'object');
                  return (
                  <Card key={r.id} style={{ marginBottom: 6, padding: '10px 14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13 }}>
                        <b>{fmtDate(r.data)}</b> · {horaBR(r.entrada)} → {r.saida ? horaBR(r.saida) : turnoEsquecido(r) ? <b data-sem-saida style={{ color: C.amber }}>sem saída (esquecido)</b> : 'em trabalho'}
                        {dif != null && Math.abs(dif) >= 0.02 && (
                          <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: dif < 0 ? C.red : C.green, marginTop: 2 }}>
                            {dif < 0 ? `saiu ${fmtHoras(dif)} antes` : `${fmtHoras(dif)} a mais`}
                            <span style={{ color: C.faint, fontWeight: 500 }}> · esperado {fmtHoras(t.esperado)}</span>
                          </span>
                        )}
                        {t && t.extra && (
                          <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.accent, marginTop: 2 }}>dia fora da escala — contou tudo como extra</span>
                        )}
                        {hr && (hr.entrouAntes || hr.saiuDepois) ? (
                          <span data-turno-horario style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.amber, marginTop: 2 }}>
                            {[hr.entrouAntes ? `entrou ${horarioTxt('entrada', hr.entrouAntes, hr.escalaEntrada, hr.escalaSaida)}` : '', hr.saiuDepois ? `saiu ${horarioTxt('saida', hr.saiuDepois, hr.escalaEntrada, hr.escalaSaida)}` : ''].filter(Boolean).join(' · ')}
                          </span>
                        ) : null}
                        {locs.length > 0 && (
                          <span data-turno-local style={{ display: 'block', fontSize: 11, fontWeight: 600, marginTop: 2 }}>
                            📍 {locs.map(([rot, l], i) => (
                              <React.Fragment key={rot}>{i > 0 ? <span style={{ color: C.faint }}> · </span> : null}<span style={{ color: C.faint }}>{rot}: </span><span style={{ color: l.status === 'fora' ? C.red : l.status === 'sem' ? C.amber : l.status === 'bar' ? C.green : C.faint, fontWeight: 700 }}>{textoDoLocal(l)}</span></React.Fragment>
                            ))}
                          </span>
                        )}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <b style={{ fontSize: 13, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{r.saida ? fmtHoras(horasDe(r)) : '—'}</b>
                        <button onClick={() => excluir(r.id)} disabled={busy} title="Apagar" style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: '0 2px' }}>×</button>
                      </span>
                    </div>
                  </Card>
                  );
                })}
                {p.s?.faltas?.length > 0 && (
                  <Card style={{ marginBottom: 6, padding: '10px 14px', borderColor: C.amber }}>
                    <div style={{ fontSize: 12.5, color: C.amber, fontWeight: 700 }}>
                      {p.s.faltas.length} dia(s) de escala sem ponto batido
                    </div>
                    <div style={{ fontSize: 11.5, color: C.faint, marginTop: 3, lineHeight: 1.45 }}>
                      {p.s.faltas.map((d) => fmtDate(d)).join(', ')} — cada um conta {fmtHoras(p.s.horasDia)} em falta. Se foi folga combinada, ajusta a escala em Configurar jornada.
                    </div>
                  </Card>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
