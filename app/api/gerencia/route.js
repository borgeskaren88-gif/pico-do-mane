import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao, acessoDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { num, ymOf, todayISO, diaOperacional, FONTES_NAO_OPERACIONAL } from '../../../lib/util';
import { calcularMeta } from '../../../lib/meta';
import { montarDashboardDiretor, partesDoDia } from '../../../lib/dashboardDiretor';
import { cobrancasDeFiado } from '../../../lib/clientes';

export const dynamic = 'force-dynamic';

// O QUE A GERENTE VÊ QUE O RESTO DA EQUIPE NÃO VÊ — E SÓ ISSO.
//
// "Ela vai aprender todas as áreas, pra quando precisar salvar." Mas a dona
// decidiu o tamanho de cada janela:
//
//   - a META em porcentagem, sem reais ("72%, no ritmo, faltam 9 dias");
//   - o FIADO pra cobrar: quem deve, quanto, e a mensagem pronta;
//
// Por isso esta rota existe em vez de abrir pra ela as rotas da dona: as da
// dona devolvem o painel inteiro (faturamento, despesas, custos, salários).
// Aqui cada resposta é montada com o que pode sair, e mais nada.

const PAINEL = 'painel';
const arr = (v) => (Array.isArray(v) ? v : []);

function papel() {
  const p = papelDaSessao(cookies().get(nomeCookie())?.value);
  return p === 'gerente' || p === 'dona' ? p : null;
}

async function lerPainel(sb) {
  const { data, error } = await sb.from('pdm_dados').select('valor').eq('chave', PAINEL).maybeSingle();
  if (error) throw error;
  return (data?.valor && typeof data.valor === 'object') ? data.valor : {};
}

async function lerVendas(sb) {
  const { data, error } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
  if (error) throw error;
  return (data || []).map((r) => r.valor).filter(Boolean);
}

// A META SEM REAIS. A conta é a mesma da tela da dona (calcularMeta, com a
// receita operacional do mês); o que sai daqui é só a porcentagem e o ritmo.
function metaEmPorcentagem(blob) {
  const hoje = todayISO();
  const mes = ymOf(hoje);
  const doMes = arr(blob.receitas).filter((r) => r && ymOf(r.data) === mes && !FONTES_NAO_OPERACIONAL.includes(r.categoria));
  const realizado = doMes.reduce((s, r) => s + num(r.valor), 0);
  const m = calcularMeta({
    metas: blob.metas || null,
    realizado,
    ym: mes,
    hoje,
    temReceitaHoje: doMes.some((r) => r.data === hoje && num(r.valor) > 0),
    diasComReceita: [...new Set(doMes.filter((r) => num(r.valor) > 0).map((r) => r.data))],
  });
  if (m.semMeta) return { semMeta: true };
  return {
    semMeta: false,
    pct: Math.round(m.pct * 100),
    pctProjecao: Math.round(m.pctProjecao * 100),
    // Onde o mês JÁ DEVIA estar, em % da meta (nunca em reais).
    pctDevia: m.meta > 0 ? Math.round((m.ondeDeviaEstar / m.meta) * 100) : 0,
    estado: m.estado,
    bateu: m.bateu,
    diasRestantes: m.diasRestantes,
  };
}

// O QUE SÓ O DIRETOR OPERACIONAL VÊ: o vendido no dia — o que entrou, o que
// ficou no fiado e o total — e o número de comandas. Nem o mês, nem o lucro,
// nem a despesa, nem o custo. É a mesma conta do resumo do dia (vendas do dia
// operacional), sem nada além.
function vendidoHoje(vendas) {
  const dia = diaOperacional();
  const doDia = vendas.filter((v) => v && (v.data || '') === dia);
  const total = Math.round(doDia.reduce((s, v) => s + num(v.total), 0) * 100) / 100;
  return { total, ...partesDoDia(doDia, total), comandas: doDia.length, dia };
}

// O DASHBOARD DELE: o dia andando, o que falta e o salão agora. Só o total do dia
// (e o de ontem) em dinheiro — ver lib/dashboardDiretor.js. Se algo falhar, a
// tela inicial continua saindo; só o dashboard fica de fora.
async function dashboardDoDiretor(sb, blob, vendas) {
  try {
    const lerLinhas = async (prefixo) => ((await sb.from('pdm_dados').select('valor').like('chave', prefixo + '%')).data || []).map((r) => r.valor).filter(Boolean);
    const [comandas, registros, reservas] = await Promise.all([lerLinhas('comanda:'), lerLinhas('ponto:'), lerLinhas('reserva:')]);
    return montarDashboardDiretor({
      vendas, comandas, registros, reservas,
      estoque: arr(blob.estoque), fichas: arr(blob.fichas), cardapio: arr(blob.cardapio),
      mesasQtd: blob.mesasQtd, hoje: diaOperacional(),
    });
  } catch { return null; }
}

export async function GET() {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  // O crachá diz por qual porta entrou: 'diretor' é a gerência com uma janela a mais.
  const diretor = acessoDaSessao(cookies().get(nomeCookie())?.value) === 'diretor';
  try {
    const sb = bancoDaSessao();
    const [blob, vendas, jr] = await Promise.all([
      lerPainel(sb), lerVendas(sb),
      sb.from('pdm_dados').select('valor').eq('chave', 'jornadas').maybeSingle(),
    ]);
    // O nome dela, pra tela inicial dizer "Boa noite, Sarah". Sai da jornada
    // que a dona configurou no Ponto — só o nome, nunca o salário que mora ali.
    // (O diretor não é a gerente: a jornada com o nome dela não é dele.)
    const nome = diretor ? '' : String((jr?.data?.valor?.gerente && jr.data.valor.gerente.nome) || '').trim();
    return NextResponse.json({
      ok: true,
      nome,
      ...(diretor ? { diretor: true, vendidoHoje: vendidoHoje(vendas), dashboard: await dashboardDoDiretor(sb, blob, vendas) } : {}),
      tarefas: arr(blob.tarefasGerente).filter((t) => t && t.id).map((t) => ({ id: t.id, texto: t.texto, data: t.data || '', feito: !!t.feito })),
      meta: metaEmPorcentagem(blob),
      fiados: cobrancasDeFiado(vendas, arr(blob.clientes), diaOperacional()),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar.' }, { status: 500 });
  }
}

// MARCAR TAREFA: a única coisa que ela grava por aqui. (A contagem de
// garrafas saiu do sistema junto com o Controle de doses.)
export async function POST(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  // MARCAR TAREFA COMO FEITA. Só troca o "feito" de uma tarefa que a dona já
  // criou — a gerente não cria nem apaga tarefa por aqui.
  if (body?.acao === 'tarefa') {
    try {
      const sb = bancoDaSessao();
      const blob = await lerPainel(sb);
      const id = String(body?.id || '');
      const lista = arr(blob.tarefasGerente);
      if (!lista.some((t) => t && t.id === id)) return NextResponse.json({ ok: false, erro: 'Tarefa não encontrada.' }, { status: 404 });
      const feito = !!body?.feito;
      const nova = lista.map((t) => (t && t.id === id ? { ...t, feito, feitoEm: feito ? Date.now() : null } : t));
      const { error } = await sb.from('pdm_dados').upsert(
        { chave: PAINEL, valor: { ...blob, tarefasGerente: nova }, atualizado_em: new Date().toISOString() },
        { onConflict: 'chave' },
      );
      if (error) throw error;
      return NextResponse.json({ ok: true });
    } catch (e) {
      return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao marcar.' }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: false, erro: 'Ação desconhecida.' }, { status: 400 });
}
