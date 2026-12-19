'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { C, Card, Btn, Empty, KPI } from './ui';
import { brl } from '../lib/util';
import Acessos from './Acessos';
import CalendarioTarefas from './CalendarioTarefas';
import AvisoReservas from './AvisoReservas';
import AvisoPorcoes from './AvisoPorcoes';
import MedidorMeta from './MedidorMeta';
import { Relogio } from './MetaMes';
import { useNomeDoPapel } from './useNomeDoPapel';

// AS TELAS DA GERENTE — o que ela vê e o resto da equipe não.
//
// Tudo aqui vem de /api/gerencia (e o ponto da equipe, de /api/ponto), que só
// devolvem o que a dona liberou: meta em porcentagem, quem deve no fiado, as
// tarefas do dia. Nenhum número de faturamento, custo ou
// salário passa por esta tela — nem escondido, nem "só no código".

const hora = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const SETOR = { garcom: 'Atendimento', cozinha: 'Cozinha', extra: 'Extra', dona: 'Dona', reservas: 'Reservas' };
const plural = (n, um, varios) => (Math.abs(Number(n)) === 1 ? um : varios);

const TITULO_META = {
  bateu: 'Meta batida', adiantada: 'Adiantada', 'no-ritmo': 'No ritmo', atras: 'Um pouco atrás', 'muito-atras': 'Atrás do ritmo', comecando: 'Mês começando', 'fechou-abaixo': 'Mês fechou abaixo',
};
const RECADO_META = {
  bateu: 'Meta batida!',
  adiantada: 'Adiantados: acima do ritmo.',
  'no-ritmo': 'No ritmo certo.',
  atras: 'Um pouco atrás do ritmo.',
  'muito-atras': 'Bem atrás do ritmo.',
  comecando: 'O mês está começando.',
  'fechou-abaixo': 'O mês fechou abaixo da meta.',
};

const corDaMeta = (meta) => (meta.bateu || meta.estado === 'adiantada' || meta.estado === 'no-ritmo' ? C.green : meta.estado === 'muito-atras' || meta.estado === 'fechou-abaixo' ? C.red : C.amber);

function Meta({ meta }) {
  if (!meta) return null;
  if (meta.semMeta) {
    return (
      <Card data-gerencia="meta" style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11.5, color: C.muted, textTransform: 'uppercase', letterSpacing: '.06em' }}>Meta do mês</div>
        <div style={{ fontSize: 13.5, color: C.faint, marginTop: 6 }}>A meta deste mês ainda não foi definida.</div>
      </Card>
    );
  }
  const cor = corDaMeta(meta);
  return (
    <Card data-gerencia="meta" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11.5, color: C.muted, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Meta do mês</div>
      {/* O medidor, só em porcentagem: nenhum valor em reais chega aqui. */}
      <MedidorMeta pct={meta.pct / 100} devia={(meta.pctDevia || 0) / 100} proj={meta.pctProjecao / 100} cor={cor} titulo={TITULO_META[meta.estado] || ''} bateu={!!meta.bateu} />
      <div style={{ fontSize: 12.5, color: C.muted, marginTop: 10, lineHeight: 1.5 }}>
        {meta.bateu
          ? 'Parabéns pra equipe.'
          : <>{RECADO_META[meta.estado] || ''} {meta.diasRestantes} {plural(meta.diasRestantes, 'dia de bar', 'dias de bar')} pela frente · nesse ritmo o mês fecha em <b style={{ color: C.text }}>{meta.pctProjecao}%</b>.</>}
      </div>
    </Card>
  );
}

function Equipe({ equipe }) {
  const nomeDoPapel = useNomeDoPapel();
  // Os quatro acessos com nome que a dona deu ("CEO"); extra e gerente seguem fixos.
  const setorNome = (s) => (['dona', 'cozinha', 'garcom', 'reservas'].includes(s) ? nomeDoPapel(s) : (SETOR[s] || s || '—'));
  if (!equipe) return null;
  const agora = equipe.filter((r) => !r.saida);
  const sairam = equipe.filter((r) => r.saida);
  return (
    <Card data-gerencia="equipe" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>Equipe hoje</div>
      {equipe.length === 0 ? (
        <div style={{ fontSize: 13, color: C.faint }}>Ninguém bateu o ponto hoje ainda.</div>
      ) : (
        <>
          {agora.map((r, i) => (
            <div key={`a${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13.5, padding: '5px 0', borderTop: `1px solid ${C.hair}` }}>
              <span><span style={{ color: C.green, fontWeight: 900 }}>● </span><b>{r.nome}</b> <span style={{ color: C.faint }}>· {setorNome(r.setor)}</span></span>
              <span style={{ color: C.muted, flexShrink: 0 }}>desde {hora(r.entrada)}</span>
            </div>
          ))}
          {sairam.map((r, i) => (
            <div key={`s${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '5px 0', borderTop: `1px solid ${C.hair}`, color: C.faint }}>
              <span>{r.nome} · {setorNome(r.setor)}</span>
              <span style={{ flexShrink: 0 }}>{hora(r.entrada)}–{hora(r.saida)}</span>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}

function Fiados({ fiados }) {
  const [copiado, setCopiado] = useState('');
  if (!fiados) return null;
  const copiar = async (f) => {
    try { await navigator.clipboard.writeText(f.mensagem); setCopiado(`Mensagem pra ${f.nome} copiada. Abre o WhatsApp e cola.`); }
    catch { setCopiado(`Não consegui copiar. A mensagem é: ${f.mensagem}`); }
  };
  return (
    <Card data-gerencia="fiados" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 2 }}>Fiado pra cobrar</div>
      <div style={{ fontSize: 12, color: C.faint, marginBottom: 8, lineHeight: 1.45 }}>Quem deve e quanto. O botão abre o WhatsApp com a mensagem pronta. Receber o pagamento continua com a dona.</div>
      {copiado && <div style={{ fontSize: 12.5, color: C.green, fontWeight: 700, marginBottom: 8 }}>{copiado}</div>}
      {fiados.length === 0 ? <div style={{ fontSize: 13, color: C.faint }}>Ninguém devendo. 👏</div> : fiados.map((f) => (
        <div key={f.nome} data-fiado-nome={f.nome} style={{ borderTop: `1px solid ${C.hair}`, padding: '9px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <b style={{ fontSize: 14.5, minWidth: 0 }}>{f.nome}</b>
            <b style={{ fontSize: 15, color: f.cobrarAgora ? C.red : C.amber, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{brl(f.total)}</b>
          </div>
          <div style={{ fontSize: 11.5, color: C.faint, marginTop: 1 }}>
            {f.cobrarAgora ? <>cobrar agora: <b style={{ color: C.muted }}>{brl(f.agora)}</b>{f.proximo > 0.005 ? <> · o resto fica pro mês que vem</> : null}</> : 'só consumiu depois que o mês virou: cobra no mês que vem'}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 7, flexWrap: 'wrap' }}>
            {f.link
              ? <Btn small href={f.link} target="_blank" rel="noopener noreferrer">Cobrar no WhatsApp</Btn>
              : <Btn small kind="ghost" onClick={() => copiar(f)}>Copiar a cobrança</Btn>}
            {!f.temTelefone && <span style={{ fontSize: 11.5, color: C.faint, alignSelf: 'center' }}>sem telefone no cadastro</span>}
            {f.temTelefone && !f.link && <span data-telefone-sem-ddd style={{ fontSize: 11.5, color: C.amber, alignSelf: 'center' }}>telefone sem DDD no cadastro</span>}
          </div>
        </div>
      ))}
    </Card>
  );
}

// OS DADOS DA GERENTE, carregados UMA vez pela tela dela e repartidos entre
// as telas do menu (início, fiado, equipe). Assim o número de
// tarefas no menu e a lista no calendário são sempre o mesmo número.
export function useGerencia() {
  const [dados, setDados] = useState(null);
  const [equipe, setEquipe] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(async () => {
    try {
      const [g, p] = await Promise.all([
        fetch('/api/gerencia', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/ponto', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (g && g.ok) { setDados(g); setErro(''); } else setErro((g && g.erro) || 'Não consegui carregar.');
      if (p && p.ok && Array.isArray(p.equipeHoje)) setEquipe(p.equipeHoje);
    } catch { setErro('Sem conexão.'); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return { dados, setDados, equipe, erro, carregar };
}

const Carregando = ({ g }) => (
  <>
    {g.erro && <div style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{g.erro}</div>}
    {!g.dados && !g.erro && <Empty>Carregando…</Empty>}
  </>
);

// CADA PEDAÇO É UMA TELA DO MENU, igual ao painel da dona: um assunto por
// tela, com o nome em cima, em vez de tudo empilhado numa aba só.
export function FiadosGerente({ g }) {
  return <><Carregando g={g} />{g.dados && <Fiados fiados={g.dados.fiados} />}</>;
}
export function EquipeGerente({ g }) {
  return <Equipe equipe={g.equipe || []} />;
}
export function ExtraGerente() {
  return <Acessos soExtra />;
}

// ---------------------------------------------------------------------------
// A TELA INICIAL DELA.
//
// "Crie uma tela inicial bonita, e que nela tenha um calendário no qual eu
// possa pôr tarefas e aparece pra ela."
//
// É a primeira coisa que ela vê ao entrar: o cumprimento, como está a meta
// (que é o bônus dela), quem está no turno, as tarefas que a dona passou e
// as reservas do dia. Dali, um toque leva pras comandas, pro caixa ou pro
// ponto — o resto mora no menu do lado, igual ao da dona.
// ---------------------------------------------------------------------------
const DIAS_EXT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES_EXT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function agoraBR() {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())) if (x.type !== 'literal') p[x.type] = x.value;
  const iso = `${p.year}-${p.month}-${p.day}`;
  return { hora: Number(p.hour), dia: Number(p.day), mes: Number(p.month) - 1, semana: new Date(`${iso}T12:00:00Z`).getUTCDay() };
}

// O DASHBOARD DO DIRETOR OPERACIONAL: o dia andando. Do dinheiro, só o total do
// dia e o de ontem; o resto é operação (salão, o que falta, reservas, o que mais
// saiu — em quantidade, nunca em reais).
const mm = (n) => (n >= 60 ? `${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}` : `${n} min`);

// O DESENHO — o mesmo do Dashboard da dona.
//
// "Vamos pôr no perfil do Diretor operacional um Dashboard mais parecido com o
// meu do CEO, digo de layout." Era uma coluna estreita de cartões empilhados,
// cada um com um título azul, e nada de cabeçalho: no computador sobrava tela
// dos dois lados e o que importa no meio do serviço ficava no terceiro rolar.
//
// Agora é a mesma ordem de leitura da dona: cabeçalho com o dia e o Ocultar;
// "Pra olhar agora" com o relógio da meta do lado; e duas camadas — o Hoje
// (quadradinhos, reservas, o que falta) e o Movimento (números do salão,
// comparação com ontem, e o gráfico recolhido) — que no computador ficam lado
// a lado.
//
// O DESENHO MUDOU, O QUE ELE VÊ NÃO. Continua só o total do dia (e o de
// ontem, pra comparar) e a meta em porcentagem. Nada de mês em reais, lucro,
// despesa, custo ou salário — o servidor nem manda.
const LBL = { fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: C.faint, margin: '0 2px 10px' };
const TAB = { fontVariantNumeric: 'tabular-nums' };

function Tile({ rotulo, onClick, children, ...resto }) {
  return (
    <button onClick={onClick} {...resto}
      style={{ textAlign: 'left', background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 14, boxShadow: C.cardShadow, padding: '11px 12px', cursor: 'pointer', color: C.text, fontFamily: 'inherit', minWidth: 0 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: C.faint, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rotulo}</div>
      <div style={{ fontSize: 17, fontWeight: 800, marginTop: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</div>
    </button>
  );
}

// "QUANTO VENDEU HOJE, MAS TAMBÉM O QUE FOI FIADO E O QUE FOI FEITO NO TOTAL."
// Três números lado a lado: o que entrou, o que ficou no fiado (amarelo, a cor
// do fiado no sistema inteiro) e o total, que é a soma dos dois. O mesmo
// bloco serve pro Dashboard e pro Início dele.
//
// NUNCA CORTA O NÚMERO. Numa noite de R$ 12.345,67 os três não cabem lado a
// lado num celular pequeno, e "R$ 12.3…" é pior que nada. Então cada número
// ocupa a largura que precisa, e quando não cabe o total desce pra linha de
// baixo — inteiro.
function PartesDoDia({ v, oculto = (t) => t, grande = false }) {
  const recebido = v.recebido != null ? v.recebido : v.total;
  const fiado = v.fiado != null ? v.fiado : 0;
  const parte = (id, rot, valor, cor, forte) => (
    <span data-parte={id} style={{ display: 'block', flex: '1 1 0', minWidth: 'max-content' }}>
      <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.muted, whiteSpace: 'nowrap' }}>{rot}</span>
      <span {...(id === 'total' ? { 'data-dash-total': '' } : {})}
        style={{ display: 'block', fontSize: grande ? (forte ? 24 : 18) : (forte ? 18 : 15.5), fontWeight: forte ? 900 : 800, color: cor || C.text, marginTop: 2, whiteSpace: 'nowrap', ...TAB }}>
        {oculto(brl(valor))}
      </span>
    </span>
  );
  return (
    <span data-partes-do-dia style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'flex-end', whiteSpace: 'normal' }}>
      {parte('recebido', 'Recebido', recebido)}
      {parte('fiado', 'Fiado', fiado, fiado > 0.005 ? C.amber : C.faint)}
      {parte('total', 'Total', v.total, null, true)}
    </span>
  );
}

// A linha inteira leva pra tela do assunto; o "›" só avisa que leva.
function Leva({ onClick, children, style, ...resto }) {
  return (
    <button onClick={onClick} {...resto}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', background: 'none', border: 'none', margin: 0, padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', fontFamily: 'inherit', ...style }}>
      {children}
      <span aria-hidden="true" style={{ flexShrink: 0, color: C.faint, fontSize: 19, fontWeight: 800, lineHeight: 1 }}>›</span>
    </button>
  );
}

// O relógio da meta no canto, igual ao da dona — mas só em porcentagem.
// Um toque abre o medidor completo logo abaixo.
function MetaCanto({ meta, aberto, onClick }) {
  if (!meta) return null;
  const caixa = { flex: '1 1 104px', minWidth: 104, borderRadius: 18, alignSelf: 'stretch', marginBottom: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 8px' };
  if (meta.semMeta) {
    return (
      <div data-meta-canto style={{ ...caixa, border: `1px dashed ${C.line}`, color: C.faint, fontSize: 11.5, fontWeight: 700, textAlign: 'center', lineHeight: 1.3 }}>
        Meta do mês<br />ainda não definida
      </div>
    );
  }
  const cor = corDaMeta(meta);
  return (
    <button data-meta-canto onClick={onClick} aria-expanded={aberto} title="Meta do mês"
      style={{ ...caixa, cursor: 'pointer', background: C.panel, border: `1px solid ${aberto ? cor : `${cor}66`}`, color: C.text, fontFamily: 'inherit' }}>
      <Relogio pct={(meta.pct || 0) / 100} pace={(meta.pctDevia || 0) / 100} cor={cor} tamanho={62} />
      <span style={{ fontSize: 11.5, fontWeight: 800, lineHeight: 1.2, textAlign: 'center' }}>{TITULO_META[meta.estado] || ''}</span>
      <span style={{ fontSize: 10, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 700 }}>Meta</span>
    </button>
  );
}

export function DashboardDiretor({ g, onIr }) {
  const { dados, erro } = g;
  const d = dados && dados.dashboard;
  const [mostrar, setMostrar] = useState(true);
  const [verMeta, setVerMeta] = useState(false);
  const [detalhes, setDetalhes] = useState(false);
  const [caixa, setCaixa] = useState(null);

  // O Ocultar e o "abrir/fechar" ficam lembrados, como no Dashboard da dona.
  useEffect(() => {
    try {
      setMostrar(localStorage.getItem('picoos-dir-ocultar') !== '1');
      setDetalhes(localStorage.getItem('picoos-dir-detalhes') === '1');
    } catch { /* ignora */ }
  }, []);
  const trocarMostrar = () => setMostrar((m) => {
    try { localStorage.setItem('picoos-dir-ocultar', m ? '1' : '0'); } catch { /* ignora */ }
    return !m;
  });
  const guardarDetalhes = (aberto) => {
    setDetalhes(aberto);
    try { localStorage.setItem('picoos-dir-detalhes', aberto ? '1' : '0'); } catch { /* ignora */ }
  };

  // Caixa aberto ou fechado: a versão leve só lê as linhas de caixa.
  useEffect(() => {
    let vivo = true;
    fetch('/api/caixa?leve=1').then((r) => r.json()).then((j) => { if (vivo && j && j.ok) setCaixa(!!j.aberto); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const ir = (tela, sub) => onIr && onIr(tela, sub);
  const t = agoraBR();
  const ola = t.hora >= 5 && t.hora < 12 ? 'Bom dia' : t.hora >= 12 && t.hora < 18 ? 'Boa tarde' : 'Boa noite';
  const oculto = (txt) => (mostrar ? txt : 'R$ ••••');

  const cabecalho = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em' }}>{DIAS_EXT[t.semana]}, {t.dia} de {MESES_EXT[t.mes]}</div>
        <div data-dash-titulo style={{ fontSize: 26, fontWeight: 900, marginTop: 2 }}>Dashboard</div>
        <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>{ola} · o dia de hoje no bar</div>
      </div>
      <button data-ocultar onClick={trocarMostrar} title={mostrar ? 'Ocultar valores' : 'Mostrar valores'}
        style={{ flexShrink: 0, background: 'transparent', border: `1px solid ${C.line}`, color: C.muted, borderRadius: 10, padding: '7px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
        {mostrar ? 'Ocultar' : 'Mostrar'}
      </button>
    </div>
  );

  if (!d) {
    return (
      <div data-dashboard-diretor>
        {cabecalho}
        {erro && <div style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{erro}</div>}
        <Empty>{dados ? 'O dashboard não carregou agora. Tenta de novo daqui a pouco.' : 'Carregando…'}</Empty>
      </div>
    );
  }

  const v = d.vendido; const o = d.ontem; const s = d.salao;
  const subiu = o.vs != null && o.vs >= 0;
  const maxQtd = Math.max(1, ...d.maisVendidos.map((x) => x.qtd));
  const maxMov = Math.max(1, ...d.movimento.map((x) => x.comandas));
  const temDetalhes = d.movimento.length > 0 || d.maisVendidos.length > 0;
  const hojeISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const tarefasHoje = ((dados && dados.tarefas) || []).filter((x) => x.data === hojeISO && !x.feito).length;

  // PRA OLHAR AGORA: o que pede uma ação, cada linha levando pra tela certa.
  const olhar = [];
  if (d.falta.total > 0) {
    olhar.push({ id: 'falta', cor: d.falta.comprar > 0 ? C.red : C.amber, ir: () => ir('estoque'),
      titulo: `${d.falta.total} ${plural(d.falta.total, 'item', 'itens')} pra repor${d.falta.comprar > 0 ? ` (${d.falta.comprar} já acabou)` : ''}` });
  }
  if (s.maisAntiga) {
    olhar.push({ id: 'mesa', cor: s.maisAntiga.minutos >= 120 ? C.amber : C.accent, ir: () => ir('salao', 'comandas'),
      titulo: `Mesa mais antiga: mesa ${s.maisAntiga.numero}, aberta há ${mm(s.maisAntiga.minutos)}` });
  }
  if (tarefasHoje > 0) {
    olhar.push({ id: 'tarefas', cor: C.accent, ir: () => ir('inicio'), titulo: `${tarefasHoje} ${plural(tarefasHoje, 'tarefa', 'tarefas')} pra hoje` });
  }
  if (d.reservas.total > 0) {
    olhar.push({ id: 'reservas', cor: C.green, ir: () => ir('reservas'),
      titulo: `${d.reservas.total} ${plural(d.reservas.total, 'reserva', 'reservas')} hoje · ${d.reservas.pessoas} ${plural(d.reservas.pessoas, 'pessoa', 'pessoas')}` });
  }

  const textoOntem = o.vs == null
    ? (o.total > 0 ? `Ontem: ${oculto(brl(o.total))}` : 'Ontem não teve vendas pra comparar.')
    : `${subiu ? '▲' : '▼'} ${Math.abs(o.vs)}% ${subiu ? 'acima' : 'abaixo'} de ontem (${oculto(brl(o.total))})`;

  return (
    <div data-dashboard-diretor>
      {cabecalho}
      {erro && <div style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{erro}</div>}

      {/* O RESUMO E O RELÓGIO, LADO A LADO — o mesmo truque do 999 da dona:
          dividindo a linha, o resumo engole a folga; sozinho (celular), o
          relógio ocupa a linha inteira em vez de deixar um buraco. */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap', marginBottom: 2 }}>
        <div style={{ flex: '999 1 260px', minWidth: 0 }}>
          <Card data-pra-olhar style={{ padding: 0, overflow: 'hidden', marginBottom: 14, height: 'calc(100% - 14px)' }}>
            <div style={{ padding: '10px 13px 8px' }}>
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.09em', color: C.faint, marginBottom: 2 }}>PRA OLHAR AGORA</div>
              {olhar.length === 0 ? (
                <div style={{ fontSize: 13.5, fontWeight: 700, color: C.green, padding: '6px 0' }}>Tudo em ordem por aqui ✓</div>
              ) : olhar.map((x) => (
                <button key={x.id} data-olhar={x.id} onClick={x.ir}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: x.cor, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: C.text, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.titulo}</span>
                  <span aria-hidden="true" style={{ flexShrink: 0, color: C.faint, fontSize: 16, fontWeight: 800, lineHeight: 1 }}>›</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
        <MetaCanto meta={dados.meta} aberto={verMeta} onClick={() => setVerMeta((x) => !x)} />
      </div>
      {verMeta && <Meta meta={dados.meta} />}

      <style>{`
.dd-camadas{display:grid;grid-template-columns:minmax(0,1fr);gap:0 18px;align-items:start}
@media (min-width:1150px){.dd-camadas{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.dd-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}
.dd-tiles>[data-tile=vendido]{grid-column:1/-1}
.dd-det>summary{list-style:none;cursor:pointer}
.dd-det>summary::-webkit-details-marker{display:none}
`}</style>
      <div className="dd-camadas">
        <section data-camada="hoje">
          <div style={LBL}>Hoje</div>
          <div className="dd-tiles">
            {/* Sempre na linha inteira: três números não cabem num terço. */}
            <Tile rotulo="Vendido hoje" data-tile="vendido" data-dash="vendido" onClick={() => ir('salao', 'caixa')}>
              <PartesDoDia v={v} oculto={oculto} />
            </Tile>
            <Tile rotulo="Mesas abertas" data-tile="mesas" onClick={() => ir('salao', 'comandas')}>
              <span style={TAB}>{s.mesasOcupadas}/{s.mesasTotal}</span>
              {s.pessoas > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: C.muted }}> · {s.pessoas} pess.</span>}
            </Tile>
            <Tile rotulo="Caixa" data-tile="caixa" onClick={() => ir('salao', 'caixa')}>
              <span style={{ color: caixa ? C.green : C.muted }}>{caixa == null ? '…' : caixa ? 'Aberto' : 'Fechado'}</span>
            </Tile>
          </div>

          {d.falta.total > 0 && (
            <Card data-dash="falta" style={{ marginBottom: 12, borderColor: d.falta.comprar > 0 ? C.red : C.amber, background: C.raised }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: d.falta.comprar > 0 ? C.red : C.amber, fontWeight: 700, marginBottom: 6 }}>O que falta</div>
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                <b>{d.falta.total} {plural(d.falta.total, 'item', 'itens')}</b> pra repor{d.falta.comprar > 0 ? ` (${d.falta.comprar} já acabou)` : ''}: <span style={{ color: C.muted }}>{d.falta.nomes.join(', ')}{d.falta.total > d.falta.nomes.length ? '…' : ''}</span>
              </div>
              <div style={{ marginTop: 10 }}><Btn small onClick={() => ir('estoque')}>Ver no estoque</Btn></div>
            </Card>
          )}

          <Card data-dash="reservas" style={{ marginBottom: 14 }}>
            <Leva onClick={() => ir('reservas')} style={{ marginBottom: d.reservas.total ? 6 : 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>Reservas de hoje</div>
                <div style={{ fontSize: 13, color: d.reservas.total ? C.muted : C.faint, marginTop: 4 }}>
                  {d.reservas.total === 0 ? 'Nenhuma reserva pra hoje.' : `${d.reservas.total} ${plural(d.reservas.total, 'reserva', 'reservas')} · ${d.reservas.pessoas} ${plural(d.reservas.pessoas, 'pessoa', 'pessoas')}`}
                </div>
              </div>
            </Leva>
            {d.reservas.lista.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13.5, padding: '5px 0', borderTop: `1px solid ${C.line}` }}>
                <span style={{ color: C.accent, fontWeight: 800, minWidth: 44, ...TAB }}>{r.hora || '—'}</span>
                <span style={{ minWidth: 0 }}>{r.ocasiao === 'Aniversário' ? '🎂 ' : ''}{r.nome} · {r.pessoas} {plural(r.pessoas, 'pessoa', 'pessoas')}</span>
              </div>
            ))}
          </Card>
        </section>

        <section data-camada="movimento">
          <div style={LBL}>Movimento</div>
          <div data-dash="salao" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            <KPI titulo="Comandas" valor={String(v.comandas)} sub={v.comandas === 0 ? 'nenhuma fechada ainda' : plural(v.comandas, 'fechada hoje', 'fechadas hoje')} />
            <KPI titulo="Ticket médio" valor={v.comandas ? oculto(brl(v.ticketMedio)) : '—'} sub="por comanda" />
            <KPI titulo="Por pessoa" valor={v.ticketPorPessoa != null ? oculto(brl(v.ticketPorPessoa)) : '—'} sub={v.pessoas ? `${v.pessoas} ${plural(v.pessoas, 'pessoa', 'pessoas')}` : 'sem pessoas marcadas'} />
            <KPI titulo="Equipe no turno" valor={String(s.equipe)} sub={`${s.pessoas} ${plural(s.pessoas, 'pessoa', 'pessoas')} no bar`} />
          </div>
          <Card style={{ marginBottom: 12, padding: '12px 15px' }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800 }}>Comparado a ontem</div>
            <div data-dash-ontem style={{ fontSize: 14, marginTop: 6, color: o.vs == null ? C.faint : subiu ? C.green : C.red, fontWeight: 800 }}>{textoOntem}</div>
          </Card>

          {/* O RESTO, RECOLHIDO — gráfico e ranking são pra quando dá tempo. */}
          {temDetalhes && (
            <details className="dd-det" data-detalhes-dia open={detalhes} onToggle={(e) => guardarDetalhes(e.currentTarget.open)}
              style={{ background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 16, boxShadow: C.cardShadow, marginBottom: 14, overflow: 'hidden' }}>
              <summary style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 16px', fontSize: 14, fontWeight: 800 }}>
                <span>{[d.movimento.length > 0 && 'Movimento por hora', d.maisVendidos.length > 0 && 'mais vendidos'].filter(Boolean).join(' e ').replace(/^./, (c) => c.toUpperCase())}</span>
                <span aria-hidden="true" style={{ color: C.faint, fontSize: 12, fontWeight: 800 }}>{detalhes ? 'fechar' : 'abrir'}</span>
              </summary>
              {detalhes && (
                <div style={{ padding: '0 16px 14px' }}>
                  {d.movimento.length > 0 && (
                    <div data-dash="movimento" style={{ marginBottom: d.maisVendidos.length ? 16 : 0 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 80 }}>
                        {d.movimento.map((m) => (
                          <div key={m.hora} title={`${m.hora}h: ${m.comandas} ${plural(m.comandas, 'comanda', 'comandas')}`} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                            <div style={{ width: '100%', height: `${(m.comandas / maxMov) * 100}%`, minHeight: m.comandas ? 3 : 0, background: C.accent, borderRadius: 3 }} />
                          </div>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        {d.movimento.map((m) => <div key={m.hora} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 9.5, color: C.faint }}>{m.hora}h</div>)}
                      </div>
                      <div style={{ fontSize: 11.5, color: C.faint, marginTop: 6 }}>Comandas fechadas em cada hora.</div>
                    </div>
                  )}
                  {d.maisVendidos.length > 0 && (
                    <div data-dash="mais-vendidos">
                      <div style={{ ...LBL, margin: '0 0 6px' }}>O que mais saiu hoje</div>
                      {d.maisVendidos.map((x) => (
                        <div key={x.nome} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0' }}>
                          <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.nome}</span>
                          <span style={{ flex: '0 0 90px', height: 5, borderRadius: 999, background: C.hair, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${Math.max(6, (x.qtd / maxQtd) * 100)}%`, background: C.muted, borderRadius: 999 }} /></span>
                          <b style={{ flex: '0 0 34px', textAlign: 'right', fontSize: 15, fontWeight: 800, ...TAB }}>{x.qtd}</b>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </details>
          )}
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Btn kind="ghost" onClick={() => ir('salao', 'comandas')}>Comandas</Btn>
        <Btn kind="ghost" onClick={() => ir('salao', 'caixa')}>Caixa</Btn>
      </div>
    </div>
  );
}

// O VENDIDO NO DIA — só aparece pro Diretor Operacional (o servidor só manda
// esses números pra ele). O que entrou, o fiado, o total e as comandas: nada
// de mês, lucro ou custo.
function VendidoHoje({ v }) {
  if (!v) return null;
  return (
    <Card data-vendido-hoje style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, color: C.accent, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', marginBottom: 6 }}>Vendido hoje</div>
      <div data-vendido-total><PartesDoDia v={v} grande /></div>
      <div style={{ fontSize: 13, color: C.muted, marginTop: 8 }}>{v.comandas === 0 ? 'Nenhuma comanda fechada ainda.' : `${v.comandas} ${v.comandas === 1 ? 'comanda' : 'comandas'} hoje`}</div>
    </Card>
  );
}

export function InicioGerente({ g, onIr }) {
  const { dados, setDados, equipe, erro } = g;
  const diretor = !!(dados && dados.diretor);
  const [marcando, setMarcando] = useState('');
  const t = agoraBR();
  const ola = t.hora >= 5 && t.hora < 12 ? 'Bom dia' : t.hora >= 12 && t.hora < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = dados && dados.nome ? dados.nome.split(/\s+/)[0] : '';
  const noTurno = (equipe || []).filter((r) => !r.saida);
  const tarefas = (dados && dados.tarefas) || [];
  const hojeISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const deHoje = tarefas.filter((x) => x.data === hojeISO && !x.feito).length;

  // Marca na hora (a tela não espera o servidor pra mostrar o ✓) e desfaz se
  // o servidor recusar — senão a tarefa pareceria feita sem estar.
  const marcar = async (id, feito) => {
    if (marcando) return;
    setMarcando(id);
    const antes = dados;
    setDados((d) => ({ ...d, tarefas: d.tarefas.map((x) => (x.id === id ? { ...x, feito } : x)) }));
    try {
      const r = await fetch('/api/gerencia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'tarefa', id, feito }) });
      const j = await r.json();
      if (!j.ok) setDados(antes);
    } catch { setDados(antes); }
    finally { setMarcando(''); }
  };

  const atalho = (area, sub, rot, dica) => (
    <button key={`${area}-${sub || ''}`} data-atalho={sub || area} onClick={() => onIr && onIr(area, sub)} style={{
      flex: '1 1 30%', minWidth: 0, textAlign: 'left', cursor: 'pointer', borderRadius: 14, padding: '12px 12px',
      border: `1px solid ${C.line}`, background: C.panel, color: C.text,
    }}>
      <div style={{ fontSize: 14, fontWeight: 900, lineHeight: 1.2 }}>{rot}</div>
      <div style={{ fontSize: 11, color: C.faint, marginTop: 3 }}>{dica}</div>
    </button>
  );

  return (
    <div data-inicio-gerente>
      {/* O CUMPRIMENTO. Grande e com o nome dela: é a tela de quem chega. */}
      <div style={{
        borderRadius: 18, padding: '18px 18px 16px', marginBottom: 14,
        background: `linear-gradient(135deg, color-mix(in srgb, ${C.accent} 26%, ${C.panel}), ${C.panel})`,
        border: `1px solid color-mix(in srgb, ${C.accent} 30%, transparent)`,
      }}>
        <div style={{ fontSize: 12, color: C.accent, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase' }}>{DIAS_EXT[t.semana]}, {t.dia} de {MESES_EXT[t.mes]}</div>
        <div data-ola style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>{ola}{nome ? `, ${nome}` : ''}!</div>
        <div style={{ fontSize: 13, color: C.muted, marginTop: 6, lineHeight: 1.45 }}>
          {deHoje > 0 ? <>Tu tens <b style={{ color: C.text }}>{deHoje} {deHoje === 1 ? 'tarefa' : 'tarefas'}</b> pra hoje.</> : 'Nenhuma tarefa pra hoje.'}
          {' '}{noTurno.length > 0 ? <>{noTurno.length} {noTurno.length === 1 ? 'pessoa' : 'pessoas'} no turno agora.</> : 'Ninguém no turno ainda.'}
        </div>
      </div>

      {erro && <div style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{erro}</div>}

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {atalho('salao', 'comandas', 'Comandas', 'mesas e balcão')}
        {atalho('salao', 'caixa', 'Caixa', 'abrir e fechar')}
        {!diretor && atalho('ponto', '', 'Ponto', 'entrada e saída')}
      </div>

      <AvisoReservas />
      <AvisoPorcoes onIr={() => onIr && onIr('porcoes')} />

      {!dados ? <Empty>Carregando…</Empty> : (
        <>
          {diretor && <VendidoHoje v={dados.vendidoHoje} />}
          <Meta meta={dados.meta} />
          <CalendarioTarefas modo="gerente" titulo="Minhas tarefas" tarefas={tarefas} onMarcar={marcar} />
          <Equipe equipe={equipe} />
        </>
      )}
    </div>
  );
}
