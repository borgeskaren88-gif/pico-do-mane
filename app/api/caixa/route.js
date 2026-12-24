import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao, acessoDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { notificarCaixa, notificarConferencia, notificarMovimentoCaixa } from '../../../lib/push';
import { diaOperacional, num } from '../../../lib/util';
import { conferirFechamento, movimentoDoDia, ehContavel } from '../../../lib/fechamento';
import {
  esperadoPorForma, compararFormas, limparConferido, pistasDoCaixa, extratoDoCaixa,
  fiadosEmAberto, recebidosForaDoCaixa, diaBR, rotuloVenda, somaMovimentos, FORMAS_TROCA,
} from '../../../lib/caixaConferencia';
import { cartaoDoCaixa } from '../../../lib/taxaCartao';
import { resumirCaixa, vendasEmDobro } from '../../../lib/conferirSaldo';

export const dynamic = 'force-dynamic';

const CX = 'caixa:';
const VD = 'venda:';
const arr = (v) => (Array.isArray(v) ? v : []);
const FORMAS = ['Dinheiro', 'Pix', 'Crédito', 'Débito', 'Fiado'];

// Dona e garçom operam o caixa (é o dinheiro do turno). A cozinha não.
function papel() {
  const p = papelDaSessao(cookies().get(nomeCookie())?.value);
  return p === 'dona' || p === 'garcom' || p === 'gerente' ? p : null;
}
// Por qual porta entrou: o Diretor Operacional é papel "gerente" no
// servidor, com o crachá dele ('diretor').
const acesso = () => acessoDaSessao(cookies().get(nomeCookie())?.value);

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Aceita número ou texto em formato brasileiro ("1.234,50") e arredonda em 2 casas.
// O QUE CONTAR NO FECHAMENTO: TRÊS COISAS, E SÓ AS QUE SE CONTA COM O OLHO.
//
// "Toda vez que fecho o caixa estou ignorando essa conferência."
//
// Ela ignorava porque a lista trazia até DOZE itens, tudo que tinha mexido no
// dia — inclusive camarão em quilo e farinha, que ninguém pesa à uma da manhã.
// Conferência que ninguém faz vale exatamente zero, por mais completa que
// seja. Três garrafas contadas toda noite valem mais que doze itens pulados.
//
// Então são os 3 que mais giraram dinheiro hoje, entre os que vêm em unidade
// (long neck, lata, garrafa). Sempre pelo mesmo critério, de propósito: contar
// os mesmos campeões noite após noite é o que deixa aparecer o padrão — "essa
// cerveja falta toda sexta" só se vê em quem é contado toda sexta.
//
// Vai com NOME e UNIDADE só, pra qualquer um que esteja fechando. Quem vê "o
// sistema diz 6" digita 6 — não por má fé, é o que a cabeça faz com um número
// pronto na frente. E como tem noite que quem fecha é a dona e tem noite que é
// o atendimento, a tela tem que ser a mesma nas duas, senão as noites não são
// comparáveis entre si.
const QUANTOS_CONTAR = 3;
async function itensParaContar(sb, limite = QUANTOS_CONTAR) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
  const blob = (data?.valor && typeof data.valor === 'object') ? data.valor : {};
  const hoje = diaOperacional();
  return arr(blob.estoque)
    .filter((it) => it && it.id && ehContavel(it))
    .map((it) => {
      const m = movimentoDoDia(it, hoje);
      const girou = m.venda + m.entrou + m.perda + m.cortesia + m.consumo + m.outras;
      // Ordena pelo dinheiro que girou; sem custo cadastrado, vale a quantidade,
      // pra o item não sumir da lista só por faltar o preço.
      return { id: it.id, nome: it.nome, unidade: it.unidade || 'un', girou, peso: girou * (Number(it.custo) || 0) };
    })
    .filter((x) => x.girou > 0)
    .sort((a, b) => b.peso - a.peso || b.girou - a.girou)
    .slice(0, limite)
    .map(({ id, nome, unidade }) => ({ id, nome, unidade }));
}

// A CONFERÊNCIA É CALCULADA AQUI, no servidor, e não na tela.
//
// Quem fecha o caixa no fim da noite é o atendimento, não a dona. Se a conta
// dependesse da tela da dona, ela simplesmente nunca rodaria — foi o que
// aconteceu na primeira versão. Aqui o cliente manda só o que foi CONTADO na
// prateleira; o resto (estoque, fichas, cardápio, vendas do dia) o servidor já
// tem, e ninguém precisa estar olhando pra conta sair.
async function conferirNoServidor(sb, contagens, caixaResumo) {
  const limpas = {};
  for (const [k, v] of Object.entries(contagens || {})) {
    if (typeof k !== 'string' || !k || k.length > 40) continue;
    if (v == null || v === '') continue;
    limpas[k] = String(v).slice(0, 20);
  }
  if (!Object.keys(limpas).length) return null;

  const { data: prow } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
  const blob = (prow?.valor && typeof prow.valor === 'object') ? prow.valor : {};
  const hoje = diaOperacional();
  const { data: vrows } = await sb.from('pdm_dados').select('valor').like('chave', VD + '%');
  const vendas = (vrows || []).map((r) => r.valor).filter((v) => v && v.data === hoje);

  const r = conferirFechamento({
    estoque: arr(blob.estoque), fichas: arr(blob.fichas), cardapio: arr(blob.cardapio),
    vendas, contagens: limpas, caixa: caixaResumo, hoje,
  });
  return conferenciaSegura({
    totais: r.totais,
    faltas: r.linhas.filter((l) => l.nivel !== 'ok'),
    // Os NOMES de tudo que foi contado, inclusive o que bateu certo. Sem isso
    // não dá pra dizer "faltou em 6 das 9 noites em que foi contado" — só as
    // faltas ficavam guardadas, e uma falta sem o total de contagens não
    // separa azar de padrão.
    contados: r.linhas.map((l) => l.nome),
    veredito: r.veredito,
  });
}

// Poda o que vai ser gravado: o que fica guardado tem que ser previsível.
function conferenciaSegura(c) {
  if (!c || typeof c !== 'object' || !c.totais) return null;
  const n = (x) => (Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : 0);
  const faltas = (Array.isArray(c.faltas) ? c.faltas : []).slice(0, 30).map((x) => ({
    nome: String(x?.nome || '').slice(0, 60),
    falta: Number.isFinite(Number(x?.falta)) ? Math.round(Number(x.falta) * 1000) / 1000 : 0,
    unidade: String(x?.unidade || 'un').slice(0, 10),
    nivel: ['certo', 'duvidoso', 'sobra'].includes(x?.nivel) ? x.nivel : 'duvidoso',
    sistema: Number.isFinite(Number(x?.sistema)) ? Math.round(Number(x.sistema) * 1000) / 1000 : 0,
    contado: Number.isFinite(Number(x?.contado)) ? Math.round(Number(x.contado) * 1000) / 1000 : 0,
    receitaPerdida: n(x?.receitaPerdida), custoPerdido: n(x?.custoPerdido),
  }));
  const contados = (Array.isArray(c.contados) ? c.contados : [])
    .slice(0, 30).map((x) => String(x || '').slice(0, 60)).filter(Boolean);
  return {
    contados,
    totais: {
      conferidos: Math.max(0, parseInt(c.totais.conferidos, 10) || 0),
      comFalta: Math.max(0, parseInt(c.totais.comFalta, 10) || 0),
      custoPerdido: n(c.totais.custoPerdido), receitaPerdida: n(c.totais.receitaPerdida),
      receitaPerdidaCerta: n(c.totais.receitaPerdidaCerta),
      saidasNaMao: n(c.totais.saidasNaMao), faltaNoCaixa: n(c.totais.faltaNoCaixa),
    },
    faltas,
    veredito: { nivel: String(c.veredito?.nivel || '').slice(0, 20), texto: String(c.veredito?.texto || '').slice(0, 600) },
  };
}

// Pelo `num` da casa, e não por uma régua própria: a antiga apagava TODO ponto
// antes de ler, então "150.50" — do teclado do iPad, que só tem ponto — virava
// quinze mil e cinquenta no caixa. Foi assim que um combo de R$ 299,99 fechou
// comanda em R$ 32.998,90.
const n2 = (n) => Math.round(num(n) * 100) / 100;

// Soma as entradas de um caixa, separadas por forma. Duas origens:
//  - Comandas fechadas no turno (vendas ligadas ao caixa) — venda de hoje.
//  - Fiado RECEBIDO no turno (recebimentos ligados ao caixa, de qualquer venda,
//    inclusive de dívidas antigas) — dinheiro que entrou de fiado, NÃO é comanda
//    de hoje. Fica num balde próprio (fiadoRecebido) pra dar pra separar na tela.
// Recebe as vendas já lidas, em vez de ler de novo: quem chama aqui quase
// sempre precisa da mesma lista pra outra coisa, e eram duas varridas da
// história inteira no mesmo pedido.
function entradasDoCaixa(todas, caixaId) {
  const vendas = todas.filter((v) => v.caixaId === caixaId);
  const ent = { Dinheiro: 0, Pix: 0, 'Crédito': 0, 'Débito': 0, Fiado: 0, Reserva: 0 };
  let servico = 0;
  for (const v of vendas) {
    servico = n2(servico + (Number(v.servico) || 0));
    const pags = Array.isArray(v.pagamentos) ? v.pagamentos : (v.pagamento ? [{ forma: v.pagamento, valor: Number(v.total) || 0 }] : []);
    for (const pg of pags) { if (ent[pg.forma] != null) ent[pg.forma] = n2(ent[pg.forma] + (Number(pg.valor) || 0)); }
  }
  // Fiado recebido neste caixa (dinheiro que entrou de contas antigas/do mês).
  const fiadoRecebido = { Dinheiro: 0, Pix: 0, 'Crédito': 0, 'Débito': 0, total: 0 };
  for (const v of todas) {
    for (const rc of (Array.isArray(v.recebimentos) ? v.recebimentos : [])) {
      if (!rc || rc.caixaId !== caixaId) continue;
      const val = n2(rc.valor);
      if (!(val > 0)) continue;
      const forma = fiadoRecebido[rc.forma] != null ? rc.forma : 'Dinheiro';
      fiadoRecebido[forma] = n2(fiadoRecebido[forma] + val);
      fiadoRecebido.total = n2(fiadoRecebido.total + val);
    }
  }
  return { entradas: ent, qtdVendas: vendas.length, servico, fiadoRecebido };
}

function resumo(caixa, entradas, fiadoRecebido) {
  const fr = fiadoRecebido || { Dinheiro: 0, Pix: 0, 'Crédito': 0, 'Débito': 0, total: 0 };
  // Recebido = comandas (sem o fiado gerado) + fiado recebido de verdade.
  const recebido = n2(entradas.Dinheiro + entradas.Pix + entradas['Crédito'] + entradas['Débito'] + fr.total);
  // Na gaveta entra o dinheiro das comandas + o fiado recebido em dinheiro,
  // mais o troco que alguém pôs (suprimento), menos o que tirou (sangria) e
  // o que foi trocado por Pix/cartão (a troca não muda o recebido: o dinheiro
  // só mudou de forma).
  const esperado = esperadoPorForma(caixa, entradas, fr);
  const { sangria, suprimento, troca, trocaTotal } = somaMovimentos(caixa.movimentos);
  return { recebido, dinheiroFinal: esperado.Dinheiro, fiado: entradas.Fiado, esperado, sangria, suprimento, troca, trocaTotal };
}

// Vendas de HOJE que ficaram sem caixa nenhum (fechadas com o caixa fechado).
async function todasAsVendas(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').like('chave', VD + '%');
  return (data || []).map((r) => r.valor).filter(Boolean);
}
function soltasDoDia(todas) {
  const hoje = diaOperacional();
  return todas.filter((v) => !v.caixaId && v.data === hoje);
}
async function vendasSoltasDoDia(sb) {
  return soltasDoDia(await todasAsVendas(sb));
}

// O QUE O DETETIVE PRECISA SABER DO TURNO: as contas do caixa, quem ainda
// deve fiado, o fiado recebido fora do caixa nos dias dele e — enquanto o
// caixa está aberto — as contas abertas que já receberam uma parte.
async function dadosDoDetetive(sb, caixa, todas, { comParciais = false } = {}) {
  const vendas = todas.filter((v) => v.caixaId === caixa.id);
  const dias = [diaBR(caixa.abertoEm), diaBR(caixa.fechadoEm || new Date().toISOString())];
  let comandasComParcial = [];
  if (comParciais) {
    const { data } = await sb.from('pdm_dados').select('valor').like('chave', 'comanda:%');
    comandasComParcial = (data || []).map((r) => r.valor)
      .filter((c) => c && c.status === 'aberta' && arr(c.parciais).length)
      .map((c) => ({ rotulo: rotuloVenda(c), valor: n2(arr(c.parciais).reduce((t, x) => t + n2(x && x.valor), 0)), formas: [...new Set(arr(c.parciais).map((x) => x && x.forma))] }));
  }
  return {
    vendas, saldoInicial: n2(caixa.saldoInicial), fiadosAbertos: fiadosEmAberto(todas),
    recebidosForaDoCaixa: recebidosForaDoCaixa(todas, dias), comandasComParcial,
    movimentos: arr(caixa.movimentos),
  };
}

// Confere as formas e procura as pistas (que citam nome de cliente de fiado:
// coisa da dona, como o resultado inteiro do fechamento às cegas).
async function conferir(sb, caixa, todas, conferidoBruto, opcoes) {
  const { entradas, fiadoRecebido } = entradasDoCaixa(todas, caixa.id);
  const esperado = esperadoPorForma(caixa, entradas, fiadoRecebido);
  const conferido = limparConferido(conferidoBruto);
  const comp = compararFormas(esperado, conferido);
  const pistas = comp.conferidas ? pistasDoCaixa({ linhas: comp.linhas, ...(await dadosDoDetetive(sb, caixa, todas, opcoes)) }) : [];
  return { esperado, conferido, ...comp, pistas };
}
// QUEM CONFERE O CAIXA são os superiores: o CEO (a dona) e o Diretor
// Operacional (pedido dela). O resto da equipe — atendimento, gerente, extra —
// FECHA ÀS CEGAS: conta a gaveta, a maquininha e o Pix SEM ver o que o
// sistema espera, e não vê o resultado. Quem vê o "era pra ter" acaba
// digitando o "era pra ter"; e quem fica sabendo que sobrou dinheiro antes do
// superior recolher sabe que tem dinheiro sobrando na gaveta.
const confereCaixa = (p, ac) => p === 'dona' || (p === 'gerente' && ac === 'diretor');

export async function GET(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  const confere = confereCaixa(p, acesso());
  try {
    const sb = bancoDaSessao();
    const { data, error } = await sb.from('pdm_dados').select('valor').like('chave', CX + '%');
    if (error) throw error;
    const caixas = (data || []).map((r) => r.valor).filter(Boolean);
    const aberto = caixas.find((c) => c.aberto) || null;

    // PEDIDO LEVE: "tem caixa aberto?" e mais nada.
    //
    // O Dashboard pergunta isso de minuto em minuto só pra mostrar o aviso de
    // caixa esquecido aberto. A resposta completa, porém, varre TODAS as vendas
    // já registradas no bar — a história inteira — pra contar as de hoje. Num
    // bar com um ano de comandas isso é a leitura mais cara do sistema, e ela
    // só cresce. O leve responde lendo apenas as linhas de caixa.
    const params = new URL(request.url).searchParams;
    if (params.get('leve')) {
      return NextResponse.json({ ok: true, leve: true, aberto });
    }

    const todas = await todasAsVendas(sb);

    // PRA CONFERIR O "QUANTO EU TENHO": os caixas desde a última contagem, só
    // com os números que a conta usa, e a comanda que virou venda duas vezes.
    // É tela de dinheiro da casa: só a dona.
    const desde = String(params.get('saldo') || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(desde)) {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 403 });
      const lista = caixas
        .map((c) => ({ c, dia: diaBR(c.abertoEm || c.fechadoEm) }))
        .filter((x) => x.dia >= desde)
        .map(({ c, dia }) => resumirCaixa(c, { dia, cartao: cartaoDoCaixa(c) }));
      return NextResponse.json({
        ok: true,
        caixas: lista.filter((c) => !c.aberto), abertos: lista.filter((c) => c.aberto),
        repetidas: vendasEmDobro(todas.filter((v) => v && v.data >= desde)),
      });
    }

    // O EXTRATO DE UM CAIXA JÁ FECHADO — pra caçar a sobra no dia seguinte,
    // com o extrato do banco na mão. Coisa de quem confere (o resto fecha às cegas).
    const idExtrato = String(params.get('extrato') || '').slice(0, 40);
    if (idExtrato) {
      if (!confere) return NextResponse.json({ ok: false, erro: 'Só quem confere o caixa (o superior) abre o extrato de um caixa fechado.' }, { status: 403 });
      const cx = caixas.find((c) => c.id === idExtrato);
      if (!cx) return NextResponse.json({ ok: false, erro: 'Caixa não encontrado.' }, { status: 404 });
      return NextResponse.json({ ok: true, extrato: extratoDoCaixa(cx, todas.filter((v) => v.caixaId === cx.id), todas) });
    }

    let entradas = null, extra = null, qtdVendas = 0, servico = 0, fiadoRecebido = null;
    if (aberto) {
      const r = entradasDoCaixa(todas, aberto.id);
      entradas = r.entradas; qtdVendas = r.qtdVendas; servico = r.servico; fiadoRecebido = r.fiadoRecebido; extra = resumo(aberto, r.entradas, r.fiadoRecebido);
    }
    // Comanda fechada sem caixa aberto fica "solta": não entra no fechamento
    // nem, por consequência, na receita do dia. Em vez de sumir calada, ela é
    // contada aqui pra tela poder oferecer o resgate.
    const soltas = soltasDoDia(todas);
    const historico = caixas.filter((c) => !c.aberto).sort((a, b) => (b.fechadoEm || '').localeCompare(a.fechadoEm || '')).slice(0, 15);
    // A lista vale pros dois papéis: a contagem é às cegas pra quem estiver
    // fechando, inclusive pra dona. Ver o saldo esperado enquanto conta faz a
    // pessoa digitar o esperado — e aí a conferência não mede nada.
    const paraContar = aberto ? await itensParaContar(sb) : null;
    const soltasResumo = { qtd: soltas.length, total: n2(soltas.reduce((t, v) => t + (Number(v.total) || 0), 0)) };
    // ÀS CEGAS: nada do que o sistema espera viaja pra equipe — nem as
    // entradas por forma, nem a gaveta, nem o extrato (somando as linhas dá o
    // esperado), nem o histórico com as diferenças. Só o que ela mesma registra.
    if (!confere) {
      return NextResponse.json({ ok: true, papel: p, cego: true, confere: false, aberto, qtdVendas, historico: [], paraContar, soltas: soltasResumo });
    }
    const extrato = aberto ? extratoDoCaixa(aberto, todas.filter((v) => v.caixaId === aberto.id), todas) : null;
    return NextResponse.json({
      ok: true, papel: p, confere: true, aberto, entradas, servico, fiadoRecebido, ...(extra || {}), qtdVendas, historico, paraContar, extrato,
      soltas: soltasResumo,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar o caixa.' }, { status: 500 });
  }
}

export async function POST(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  const acao = String(body?.acao || '').slice(0, 20);
  const ac = acesso();
  const confere = confereCaixa(p, ac);
  try {
    const sb = bancoDaSessao();
    const { data } = await sb.from('pdm_dados').select('valor').like('chave', CX + '%');
    const caixas = (data || []).map((r) => r.valor).filter(Boolean);
    const aberto = caixas.find((c) => c.aberto) || null;

    // Puxa pro caixa aberto as vendas de hoje que ficaram soltas. Só mexe no
    // caixaId — a venda em si (itens, pagamento, fiado) fica intacta —, e como
    // só pega venda SEM caixa, não tem como roubar venda de outro turno nem
    // contar duas vezes.
    if (acao === 'adotarSoltas') {
      if (!aberto) return NextResponse.json({ ok: false, erro: 'Abra o caixa antes de puxar as vendas.' }, { status: 400 });
      const soltas = await vendasSoltasDoDia(sb);
      if (!soltas.length) return NextResponse.json({ ok: true, adotadas: 0 });
      for (const v of soltas) {
        const nova = { ...v, caixaId: aberto.id, puxadaPraCaixa: new Date().toISOString() };
        const { error } = await sb.from('pdm_dados').upsert(
          { chave: VD + v.id, valor: nova, atualizado_em: new Date().toISOString() },
          { onConflict: 'chave' },
        );
        if (error) throw error;
      }
      return NextResponse.json({ ok: true, adotadas: soltas.length, total: n2(soltas.reduce((t, v) => t + (Number(v.total) || 0), 0)) });
    }

    if (acao === 'abrir') {
      if (aberto) return NextResponse.json({ ok: false, erro: 'Já existe um caixa aberto.' }, { status: 400 });
      // O garçom (atendimento) só abre o caixa se tiver batido o ponto (entrada
      // aberta). A dona abre livremente.
      // A gerente segue a mesma regra do atendimento: abre o caixa quem está
      // no turno, com o ponto batido.
      if (p === 'garcom' || p === 'gerente') {
        const { data: prows } = await sb.from('pdm_dados').select('valor').like('chave', 'ponto:%');
        // O ponto do EXTRA também vale. O turno dele sai carimbado 'extra' pra
        // não se misturar com a equipe fixa — e por isso esta regra, que só
        // olhava 'garcom', deixava o extra de fora: ele batia o ponto e o app
        // respondia "bata seu ponto". Quem está no salão com o ponto aberto
        // pode abrir o caixa, fixo ou não.
        const temPontoAberto = (prows || []).map((r) => r.valor).some((v) => v && !v.saida && (!v.papel || v.papel === 'garcom' || v.papel === 'extra' || v.papel === 'gerente'));
        if (!temPontoAberto) return NextResponse.json({ ok: false, semPonto: true, erro: 'Bata seu ponto (Entrada) antes de abrir o caixa.' }, { status: 400 });
      }
      const saldoInicial = n2(body?.saldoInicial);
      const caixa = { id: uid(), aberto: true, saldoInicial, abertoEm: new Date().toISOString(), abertoPor: p };
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + caixa.id, valor: caixa, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      try { await notificarCaixa(sb, caixa, 'abrir'); } catch (e) { /* push nunca quebra a abertura */ }
      return NextResponse.json({ ok: true, caixa });
    }

    // Corrigir o saldo inicial de um caixa já aberto (ex.: abriu sem o valor).
    if (acao === 'ajustar') {
      const id = String(body?.id || '').slice(0, 40);
      const caixa = caixas.find((c) => c.id === id && c.aberto);
      if (!caixa) return NextResponse.json({ ok: false, erro: 'Caixa não encontrado ou já fechado.' }, { status: 404 });
      caixa.saldoInicial = n2(body?.saldoInicial);
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + caixa.id, valor: caixa, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, caixa });
    }

    // SANGRIA E SUPRIMENTO: dinheiro que sai da gaveta (gelo, motoboy, vale)
    // ou troco que entra, fora das vendas. Fica no caixa com quem, quando e por
    // quê — e entra na conta do que tem que ter na gaveta.
    // E A TROCA: o cliente manda Pix (ou passa o cartão) e leva em dinheiro.
    // Sai da gaveta e entra no Pix — pra não virar sobra no Pix no fim da noite.
    if (acao === 'movimento') {
      if (!aberto) return NextResponse.json({ ok: false, erro: 'Abre o caixa primeiro.' }, { status: 400 });
      const tipo = ['sangria', 'suprimento', 'troca'].includes(body?.tipo) ? body.tipo : '';
      if (!tipo) return NextResponse.json({ ok: false, erro: 'Tipo inválido.' }, { status: 400 });
      const forma = tipo === 'troca' ? (FORMAS_TROCA.includes(body?.forma) ? body.forma : '') : null;
      if (tipo === 'troca' && !forma) return NextResponse.json({ ok: false, erro: 'Diz por onde o cliente pagou a troca (Pix, crédito ou débito).' }, { status: 400 });
      const valor = n2(body?.valor);
      if (!(valor > 0) || valor > 100000) return NextResponse.json({ ok: false, erro: 'Informe o valor.' }, { status: 400 });
      const motivo = String(body?.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      // Na troca o motivo é opcional: o que ela é já está dito.
      if (!motivo && tipo !== 'troca') return NextResponse.json({ ok: false, erro: tipo === 'sangria' ? 'Diz pra que foi o dinheiro (ex.: gelo, motoboy).' : 'Diz de onde veio o troco.' }, { status: 400 });
      const mov = { id: uid(), tipo, valor, motivo, ...(forma ? { forma } : {}), em: new Date().toISOString(), por: p };
      const atualizado = { ...aberto, movimentos: [...arr(aberto.movimentos), mov] };
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + aberto.id, valor: atualizado, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      const quem = p === 'dona' ? 'dona' : p === 'gerente' ? 'gerência' : 'atendimento';
      try { await notificarMovimentoCaixa(sb, mov, quem); } catch (e) { /* push nunca quebra o registro */ }
      return NextResponse.json({ ok: true, movimento: mov });
    }
    // Apagar um registro desses é coisa da dona: senão "tirei R$ 50 pro gelo"
    // vira uma linha que some junto com o dinheiro.
    if (acao === 'apagarMovimento') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona apaga um registro desses.' }, { status: 403 });
      if (!aberto) return NextResponse.json({ ok: false, erro: 'O caixa já fechou.' }, { status: 400 });
      const movId = String(body?.movId || '').slice(0, 40);
      const depois = arr(aberto.movimentos).filter((m) => m && m.id !== movId);
      if (depois.length === arr(aberto.movimentos).length) return NextResponse.json({ ok: false, erro: 'Registro não encontrado.' }, { status: 404 });
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + aberto.id, valor: { ...aberto, movimentos: depois }, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    // A PRÉVIA: enquanto a pessoa digita o que a maquininha e o banco dizem, o
    // app já compara forma por forma e aponta onde olhar — sem gravar nada.
    if (acao === 'previa') {
      if (!confere) return NextResponse.json({ ok: false, erro: 'No fechamento às cegas a conferência vai direto pro superior.' }, { status: 403 });
      if (!aberto) return NextResponse.json({ ok: false, erro: 'Não tem caixa aberto.' }, { status: 400 });
      const r = await conferir(sb, aberto, await todasAsVendas(sb), body?.conferido, { comParciais: true });
      return NextResponse.json({ ok: true, linhas: r.linhas, total: r.total, pistas: r.pistas });
    }

    // CONFERIR DEPOIS: o extrato do banco e o relatório da maquininha às vezes
    // só ficam prontos no dia seguinte. A dona digita ali, no caixa fechado.
    if (acao === 'conferirDepois') {
      if (!confere) return NextResponse.json({ ok: false, erro: 'Só quem confere o caixa (o superior) confere um caixa já fechado.' }, { status: 403 });
      const id = String(body?.id || '').slice(0, 40);
      const cx = caixas.find((c) => c.id === id && !c.aberto);
      if (!cx) return NextResponse.json({ ok: false, erro: 'Caixa não encontrado.' }, { status: 404 });
      const r = await conferir(sb, cx, await todasAsVendas(sb), { ...(cx.conferidoFormas || {}), ...(body?.conferido || {}) });
      const din = r.linhas.find((l) => l.forma === 'Dinheiro');
      const atualizado = {
        ...cx, conferidoFormas: r.conferido, conferenciaFormas: r.linhas, pistasCaixa: r.pistas,
        ...(din && din.dif != null ? { contado: din.conferido, diferenca: din.dif } : {}),
      };
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + cx.id, valor: atualizado, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, caixa: atualizado });
    }

    if (acao === 'fechar') {
      const id = String(body?.id || '').slice(0, 40);
      const caixa = caixas.find((c) => c.id === id && c.aberto);
      if (!caixa) return NextResponse.json({ ok: false, erro: 'Caixa não encontrado ou já fechado.' }, { status: 404 });
      const todasFechar = await todasAsVendas(sb);
      const { entradas, qtdVendas, servico, fiadoRecebido } = entradasDoCaixa(todasFechar, caixa.id);
      const r = resumo(caixa, entradas, fiadoRecebido);
      const contadoBruto = body?.contado != null && body?.contado !== '' ? body.contado : body?.conferido?.Dinheiro;
      const contado = contadoBruto != null && String(contadoBruto).trim() !== '' ? n2(num(contadoBruto)) : null;
      // Às cegas a gaveta TEM que ser contada: é o único número que o
      // superior não tem como saber sozinho. (Dos últimos 40 fechamentos, só 2 tinham.)
      if (!confere && contado == null) {
        return NextResponse.json({ ok: false, faltaContar: true, erro: 'Conta o dinheiro da gaveta antes de fechar (se não tiver nada, digita 0).' }, { status: 400 });
      }
      // A conferência por forma. O "contado" antigo (só a gaveta) continua
      // valendo como o Dinheiro, pra quem ainda fecha do jeito de antes.
      const conf = await conferir(sb, caixa, todasFechar, { ...(body?.conferido || {}), ...(contado != null ? { Dinheiro: contado } : {}) }, { comParciais: true });
      const cedulas = body?.cedulas && typeof body.cedulas === 'object'
        ? Object.fromEntries(Object.entries(body.cedulas).slice(0, 12).map(([k, v]) => [String(k).slice(0, 8), Math.max(0, Math.min(100000, Math.round(Number(String(v).replace(',', '.')) || 0)))]).filter(([, v]) => v > 0))
        : null;
      const fechado = {
        ...caixa, aberto: false, fechadoEm: new Date().toISOString(), fechadoPor: p,
        entradas, fiadoRecebido, recebido: r.recebido, dinheiroFinal: r.dinheiroFinal, fiado: r.fiado, servico,
        qtdVendas, contado, diferenca: contado != null ? n2(contado - r.dinheiroFinal) : null,
        sangria: r.sangria, suprimento: r.suprimento,
        ...(r.trocaTotal > 0 ? { troca: r.troca, trocaTotal: r.trocaTotal } : {}),
        conferidoFormas: conf.conferido, conferenciaFormas: conf.linhas, pistasCaixa: conf.pistas,
        ...(cedulas && Object.keys(cedulas).length ? { cedulas } : {}),
        ...(!confere ? { aCegas: true } : {}),
        ...(ac === 'diretor' ? { fechadoAcesso: 'diretor' } : {}),
        // Resultado da conferência de estoque feita na tela do fechamento.
        // Vem pronto do cliente porque quem contou a prateleira foi ela — o
        // servidor não tem como refazer essa parte.
        conferencia: await conferirNoServidor(sb, body?.contagens, { dinheiroFinal: r.dinheiroFinal, contado }),
        conferidoPor: body?.contagens && Object.keys(body.contagens).length ? p : null,
      };
      const { error } = await sb.from('pdm_dados').upsert({ chave: CX + caixa.id, valor: fechado, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      try { await notificarCaixa(sb, fechado, 'fechar'); } catch (e) { /* push nunca quebra o fechamento */ }
      try { await notificarConferencia(sb, fechado); } catch (e) { /* idem */ }
      // Às cegas, quem fechou fica sabendo só que fechou (o resultado foi pro superior).
      if (!confere) {
        return NextResponse.json({ ok: true, cego: true, caixa: { id: fechado.id, aberto: false, fechadoEm: fechado.fechadoEm, fechadoPor: p, aCegas: true } });
      }
      return NextResponse.json({ ok: true, caixa: fechado });
    }

    return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao atualizar o caixa.' }, { status: 500 });
  }
}
