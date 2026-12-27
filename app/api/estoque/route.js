import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { novoItemEstoque, aplicarMovimentoItem, editarMetadadosItem, aplicarBaixasVendas, aplicarEntradasEstoque, recalcularCustosPelasCompras, resolverCompraNoEstoque, entradaDaCompra, fundirItens, repontarFichas, tirarDasFichas, repontarCompras, comprasPendentesDeEstoque, igualNome, ehPorcionado, linhaDe } from '../../../lib/estoque';
import { separarSacos, abastecerLinha, contarPorcao, consumoPorSaco } from '../../../lib/porcoes';
import { limparNome, num, numQtd, qtd3, todayISO } from '../../../lib/util';
import { notificarEstoqueCritico, notificarSaidaSemVenda } from '../../../lib/push';
import { lerNegocio, nomeDoPapel } from '../../../lib/negocio';
import { desfazerContagensDoDia } from '../../../lib/controleDoses';
import { mesclarFichas } from '../../../lib/fichaCompleta';
import { lerComEtiqueta, gravarSeForAMesma, tentarDeNovo } from '../../../lib/painelSeguro';
import { guardarBilhetes } from '../../../lib/bilheteBaixa';

export const dynamic = 'force-dynamic';

// Ler o estoque e mexer no SALDO (entrada/saída/contagem) vale para a dona e a
// cozinha (a cozinha ajuda a cuidar do estoque no dia a dia). Cadastrar, editar,
// excluir itens e mexer nas fichas técnicas é só da dona. O garçom não acessa o
// estoque inteiro (ele vê a disponibilidade por /api/comandas).
function papelAtual() {
  return papelDaSessao(cookies().get(nomeCookie())?.value);
}

// O painel lido no começo do pedido guarda a ETIQUETA dele. Quem grava confere:
// se alguém salvou no meio, a ação inteira é refeita em cima do painel novo (ver
// lib/painelSeguro). Assim uma compra lançada enquanto uma mesa fecha não apaga a
// baixa da mesa, nem o contrário.
const lidos = new WeakMap();
async function lerPainel(sb) {
  const lido = await lerComEtiqueta(sb);
  lidos.set(lido.valor, lido);
  return lido.valor;
}

// Troca só as chaves do patch (estoque/fichas/estoqueBaixas…). `patch` pode ser
// uma função, que recebe o painel como está no banco.
async function gravarEstoque(sb, blob, patch) {
  const lido = lidos.get(blob);
  const base = lido.valor;
  const novo = { ...base, ...(typeof patch === 'function' ? patch(base) : patch) };
  const etiqueta = await gravarSeForAMesma(sb, novo, lido);
  lidos.set(blob, { existe: true, valor: novo, etiqueta });
  return novo;
}

const arr = (v) => (Array.isArray(v) ? v : []);
// QUANTO CUSTOU é da dona. A cozinha e a gerência contam, separam e dão baixa —
// a tela delas nunca mostrou custo, mas ele descia junto pro aparelho.
const itensPara = (papel, lista) => (papel === 'dona' ? arr(lista) : arr(lista).map((it) => { if (!it) return it; const { custo, ...resto } = it; return resto; }));

export async function GET() {
  const p = papelAtual();
  if (p !== 'dona' && p !== 'cozinha' && p !== 'gerente') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const blob = await lerPainel(sb);
    // As fichas só interessam à dona; a cozinha recebe só os itens.
    return NextResponse.json({
      ok: true,
      itens: itensPara(p, blob.estoque),
      fichas: p === 'dona' ? arr(blob.fichas) : [],
      duplicadosIgnorados: p === 'dona' ? arr(blob.duplicadosIgnorados) : [],
      naoUsamEstoque: p === 'dona' ? arr(blob.naoUsamEstoque) : [],
    });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar o estoque.' }, { status: 500 });
  }
}

export async function POST(request) {
  const p = papelAtual();
  if (p !== 'dona' && p !== 'cozinha' && p !== 'gerente') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  try {
    return await tentarDeNovo(() => executar(p, body));
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao salvar o estoque.' }, { status: 500 });
  }
}

async function executar(p, body) {
  const acao = String(body?.acao || '');
  try {
    const sb = bancoDaSessao();
    const blob = await lerPainel(sb);
    let itens = arr(blob.estoque);

    // Movimento de saldo (entrada/saída/contagem): dona OU cozinha.
    if (acao === 'mov') {
      const id = String(body?.id || '');
      const tipo = ['entrada', 'saida', 'contagem'].includes(body?.tipo) ? body.tipo : null;
      if (!id || !tipo) return NextResponse.json({ ok: false, erro: 'Dados do movimento incompletos.' }, { status: 400 });
      // Item porcionado mora em dois freezers, e o saldo dele é a SOMA dos
      // dois. Uma entrada ou contagem por aqui mexeria só no total e deixaria
      // os dois freezers dizendo outra coisa — o saldo discordaria de si mesmo,
      // e todo aviso da cozinha nasceria errado a partir daí.
      const alvoMov = itens.find((it) => it.id === id);
      if (ehPorcionado(alvoMov)) {
        return NextResponse.json({ ok: false, erro: 'Esse item é separado em sacos. Use Separei / Levei pra frente / Contei.' }, { status: 400 });
      }
      let achou = false;
      const quem = p === 'cozinha' ? ' (cozinha)' : p === 'gerente' ? ' (gerência)' : '';
      // Saída lançada pela COZINHA é sempre Desperdício, decidido aqui e não na
      // tela. Eles perdiam carne na limpeza e marcavam "Consumo da casa" (que
      // era a primeira opção da lista), e aí a perda sumia do balde de perdas.
      // Consumo da casa e cortesia são decisão da dona — ela lança na tela dela.
      // A gerente lança cortesia e consumo pela tela de Cortesia (que passa pela
      // comanda); por aqui ela entra igual à cozinha: saída é desperdício.
      const motivo = ((p === 'cozinha' || p === 'gerente') && tipo === 'saida') ? 'Desperdício' : String(body?.motivo || '');
      itens = itens.map((it) => { if (it.id !== id) return it; achou = true; return aplicarMovimentoItem(it, tipo, body?.qtd, motivo + quem, body?.validade); });
      if (!achou) return NextResponse.json({ ok: false, erro: 'Item não encontrado.' }, { status: 404 });
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      // Saída/contagem podem zerar um item: avisa na hora se cruzou pro mínimo/zero.
      if (tipo === 'saida' || tipo === 'contagem') { try { await notificarEstoqueCritico(sb, arr(blob.estoque), itens); } catch (e) { /* push nunca quebra o movimento */ } }
      // Perda, quebra e vencido também avisam na hora — saída sem venda é a que
      // mais come margem calada.
      if (tipo === 'saida' && /(desperd|vencid|quebr|perda)/i.test(motivo)) {
        try {
          const it = itens.find((x) => x.id === id);
          await notificarSaidaSemVenda(sb, {
            titulo: `${motivo || 'Perda'}: ${limparNome(it?.nome)}`,
            descricao: `${num(body?.qtd)} ${it?.unidade || 'un'}${quem ? ' ·' + quem : ''}`,
            valor: num(body?.qtd) * num(it?.custo),
          });
        } catch (e) { /* push nunca quebra o movimento */ }
      }
      return NextResponse.json({ ok: true, itens: itensPara(p, novo.estoque) });
    }

    // DESFAZER AS CONTAGENS DE UM DIA DO CONTROLE DE DOSES — só a dona.
    //
    // Estoque e registro mudam juntos, numa gravação só, lendo o painel
    // fresco: se um dos dois mudasse sem o outro, o saldo voltaria e a
    // contagem continuaria na lista (ou o contrário).
    if (acao === 'desfazerContagens') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona desfaz contagem.' }, { status: 403 });
      // O dia vem da tela (o da última rodada de contagens). "Fiz tudo errado"
      // pode ser dito no dia seguinte — a Karen contou na terça à noite e
      // pediu pra desfazer depois da meia-noite.
      const data = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.data || '')) ? String(body.data) : todayISO();
      let quantas = 0;
      const novo = await gravarEstoque(sb, blob, (base) => {
        const d = desfazerContagensDoDia(arr(base.estoque), base.controleDoses, data);
        if (!d) return {};
        quantas = d.quantas;
        const soma = new Map(d.ajustes.map((a) => [a.estoqueId, a.soma]));
        const estoque = arr(base.estoque).map((it) => {
          if (!it || !soma.has(it.id) || Math.abs(soma.get(it.id)) < 1e-9) return it;
          const saldo = Math.max(0, Math.round((num(it.saldo) - soma.get(it.id)) * 1000) / 1000);
          return aplicarMovimentoItem(it, 'contagem', saldo, 'Desfeita a contagem do controle de doses');
        });
        return { estoque, controleDoses: d.controleDoses };
      });
      if (!quantas) return NextResponse.json({ ok: false, erro: 'Não tem contagem desse dia pra desfazer.' }, { status: 400 });
      return NextResponse.json({ ok: true, quantas, itens: itensPara(p, novo.estoque), controleDoses: novo.controleDoses });
    }

    // VÁRIAS ENTRADAS DE UMA VEZ (é o que a entrada por voz usa).
    //
    // Uma chamada por linha faria N gravações do painel inteiro, e duas delas
    // se atropelando perderiam a primeira. Aqui tudo entra numa gravação só.
    if (acao === 'movLote') {
      const entradas = arr(body?.entradas)
        // `custo` vem quando ela falou o preco. Passa por num() como tudo que
        // chega de fora: o que nao for numero vira 0 e e ignorado adiante.
        .map((e) => ({ id: String(e?.id || ''), qtd: numQtd(e?.qtd), validade: String(e?.validade || ''), custo: num(e?.custo) }))
        .filter((e) => e.id && e.qtd > 0);
      if (!entradas.length) return NextResponse.json({ ok: false, erro: 'Nenhuma entrada pra lançar.' }, { status: 400 });

      const quem = p === 'cozinha' ? ' (cozinha)' : p === 'gerente' ? ' (gerência)' : '';
      const motivo = (String(body?.motivo || '').trim() || 'Entrada por voz') + quem;
      const feitas = [];
      // Aplica uma a uma, em ordem: duas linhas do MESMO item viram dois
      // movimentos somando, e não uma sobrescrevendo a outra.
      for (const e of entradas) {
        let achou = false;
        itens = itens.map((it) => {
          if (it.id !== e.id) return it;
          achou = true;
          const movido = aplicarMovimentoItem(it, 'entrada', e.qtd, motivo, e.validade);
          // Preco dito na fala vira o custo do item. So quando veio um numero
          // de verdade: sem isso, uma entrada sem preco zeraria o custo e
          // levaria o CMV do mes junto.
          const custoFalado = num(e.custo);
          return custoFalado > 0 ? { ...movido, custo: custoFalado } : movido;
        });
        if (achou) feitas.push(e);
      }
      if (!feitas.length) return NextResponse.json({ ok: false, erro: 'Nenhum dos itens foi encontrado.' }, { status: 404 });

      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({
        ok: true,
        itens: itensPara(p, novo.estoque),
        lancadas: feitas.length,
        resumo: feitas.map((e) => {
          const it = itens.find((x) => x.id === e.id);
          return { nome: limparNome(it?.nome), qtd: e.qtd, unidade: it?.unidade || 'un', saldo: num(it?.saldo) };
        }),
      });
    }

    // OS TRÊS MOVIMENTOS DO PORCIONAMENTO — dona OU cozinha.
    //
    // Quem separa e quem abastece é a cozinha; a dona também mexe porque é ela
    // que confere. Os três assinam quem fez: o pedido era "pra eu poder
    // cobrar", e cobrar sem registro é memória contra memória.
    if (acao === 'porcaoSeparar' || acao === 'porcaoAbastecer' || acao === 'porcaoContar') {
      const id = String(body?.id || '');
      const alvo = itens.find((it) => it.id === id);
      if (!alvo) return NextResponse.json({ ok: false, erro: 'Item não encontrado.' }, { status: 404 });
      if (!ehPorcionado(alvo)) return NextResponse.json({ ok: false, erro: 'Esse item não é separado em sacos.' }, { status: 400 });
      // Quem fez o movimento, com o nome que o negócio configurou.
      const quem = (p === 'cozinha' || p === 'gerente') ? nomeDoPapel(lerNegocio(blob), p) : nomeDoPapel(lerNegocio(blob), 'dona');

      let r = null;
      let brutoNovo = null;
      if (acao === 'porcaoSeparar') {
        const bruto = itens.find((it) => it.id === alvo.separar.brutoId);
        if (!bruto) return NextResponse.json({ ok: false, erro: 'O pacote fechado desse item não está mais no estoque.' }, { status: 400 });
        const usado = numQtd(body?.usado);
        const viraSaco = Math.round(num(body?.sacos)) * consumoPorSaco(alvo, bruto);
        if (usado > 0 && usado < viraSaco - 0.0005) {
          return NextResponse.json({ ok: false, erro: 'O peso antes de limpar é menor que o dos saquinhos. Confere os dois.' }, { status: 400 });
        }
        r = separarSacos(alvo, bruto, body?.sacos, quem, usado);
        if (r) brutoNovo = r.bruto;
      } else if (acao === 'porcaoAbastecer') {
        r = abastecerLinha(alvo, body?.sacos, quem);
        if (!r) return NextResponse.json({ ok: false, erro: 'O Salva-Vidas está vazio — não tem o que levar pra frente.' }, { status: 400 });
      } else {
        const brutoDe = itens.find((it) => it.id === alvo.separar.brutoId) || null;
        r = contarPorcao(alvo, body?.linha, body?.salva, quem, brutoDe, body?.tirarDoPacote === true, body?.inteira == null ? null : numQtd(body.inteira));
        if (r && r.bruto) brutoNovo = r.bruto;
      }
      if (!r) return NextResponse.json({ ok: false, erro: 'Não consegui registrar. Confere a quantidade.' }, { status: 400 });

      // Os dois itens trocam na MESMA gravação: separar tira do pacote e põe no
      // freezer, e meio movimento gravado seria comida sumindo do sistema.
      itens = itens.map((it) => (it.id === r.item.id ? r.item : (brutoNovo && it.id === brutoNovo.id ? brutoNovo : it)));
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      // Separar consome o pacote fechado: é a hora certa de avisar que ele
      // cruzou o mínimo, porque é agora que dá tempo de comprar.
      if (brutoNovo) { try { await notificarEstoqueCritico(sb, arr(blob.estoque), itens); } catch (e) { /* push nunca quebra o movimento */ } }
      if (r.limpeza > 0) {
        try {
          await notificarSaidaSemVenda(sb, { titulo: `Perda na limpeza: ${limparNome(brutoNovo.nome)}`, descricao: `${qtd3(r.limpeza)} ${brutoNovo.unidade || 'un'} · ${quem}`, valor: r.limpeza * num(brutoNovo.custo) });
        } catch (e) { /* push nunca quebra o movimento */ }
      }
      return NextResponse.json({ ok: true, itens: itensPara(p, novo.estoque) });
    }

    // A partir daqui, só a dona.
    if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Essa ação é só da dona.' }, { status: 403 });

    // "Vem um pacote de 2 kg": o tamanho do pacote inteiro. Zero apaga.
    if (acao === 'porcaoPacote') {
      const alvo = itens.find((it) => it.id === String(body?.id || ''));
      if (!ehPorcionado(alvo)) return NextResponse.json({ ok: false, erro: 'Item não encontrado.' }, { status: 404 });
      itens = itens.map((it) => (it === alvo ? editarMetadadosItem(it, { separar: { ...it.separar, pacote: numQtd(body?.pacote) } }) : it));
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: novo.estoque });
    }

    // ESCONDER DA LISTA (e mostrar de novo). O item não some do estoque nem das
    // fichas — só deixa de aparecer na lista e de entrar nos avisos de "comprar".
    // É pra quem zerou, não é mais usado e estava atrapalhando a leitura.
    if (acao === 'arquivar') {
      const ids = new Set(arr(body?.ids).map(String));
      const esconder = body?.arquivado !== false;
      if (!ids.size) return NextResponse.json({ ok: false, erro: 'Nenhum item escolhido.' }, { status: 400 });
      let mudou = 0;
      itens = itens.map((it) => {
        if (!ids.has(String(it.id))) return it;
        mudou += 1;
        const n = { ...it };
        if (esconder) n.arquivado = true; else delete n.arquivado;
        return n;
      });
      if (!mudou) return NextResponse.json({ ok: false, erro: 'Item não encontrado.' }, { status: 404 });
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque), mudou });
    }

    if (acao === 'add') {
      const item = novoItemEstoque(body?.item || {});
      if (!item.nome) return NextResponse.json({ ok: false, erro: 'Informe o nome do item.' }, { status: 400 });
      const jaTem = itens.some((it) => (it.nome || '').trim().toLowerCase() === item.nome.toLowerCase());
      if (jaTem) return NextResponse.json({ ok: true, itens, jaExistia: true });
      itens = [item, ...itens];
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque), novoId: item.id });
    }

    if (acao === 'edit') {
      const id = String(body?.id || '');
      let achou = false;
      itens = itens.map((it) => { if (it.id !== id) return it; achou = true; return editarMetadadosItem(it, body?.campos || {}); });
      if (!achou) return NextResponse.json({ ok: false, erro: 'Item não encontrado.' }, { status: 404 });
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque) });
    }

    if (acao === 'del') {
      const id = String(body?.id || '');
      itens = itens.filter((it) => it.id !== id);
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque) });
    }

    // Apaga UMA linha do histórico de um item (ex.: saída digitada errada). NÃO
    // altera o saldo — o saldo atual continua sendo a verdade (a dona já ajustou
    // com o Contar). Só remove o registro, pra ele parar de contar no resumo.
    if (acao === 'delMov') {
      const id = String(body?.id || '');
      const movId = String(body?.movId || '');
      let achou = false;
      itens = itens.map((it) => {
        if (it.id !== id) return it;
        const movs = (it.movimentos || []).filter((m) => m.id !== movId);
        if (movs.length !== (it.movimentos || []).length) achou = true;
        return { ...it, movimentos: movs };
      });
      if (!achou) return NextResponse.json({ ok: false, erro: 'Movimento não encontrado.' }, { status: 404 });
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque) });
    }

    // Desfazer (estornar) um movimento: reverte o efeito no saldo E remove a
    // linha. Saída/venda voltam ao estoque; entrada/compra saem. Contagem não dá
    // pra estornar com segurança (não guarda o "antes"), então só é removida.
    if (acao === 'estornarMov') {
      const id = String(body?.id || '');
      const movId = String(body?.movId || '');
      let achou = false;
      itens = itens.map((it) => {
        if (it.id !== id) return it;
        const mov = (it.movimentos || []).find((m) => m.id === movId);
        if (!mov) return it;
        achou = true;
        let saldo = num(it.saldo);
        const q = num(mov.qtd);
        // Da venda, volta só o que saiu de verdade: o que foi vendido com o
        // saldo zerado nunca esteve na prateleira pra voltar.
        if (mov.tipo === 'saida' || mov.tipo === 'venda') saldo = saldo + Math.max(0, q - num(mov.semSaldo));
        else if (mov.tipo === 'entrada' || mov.tipo === 'compra') saldo = Math.max(0, saldo - q);
        saldo = Math.round(saldo * 100000) / 100000;
        const volta = { ...it, saldo, movimentos: (it.movimentos || []).filter((m) => m.id !== movId) };
        // Item em sacos: o saldo é a soma dos dois freezers, e tem que continuar sendo.
        if (ehPorcionado(it)) {
          volta.linha = Math.min(linhaDe(it), saldo);
          volta.salva = Math.round((saldo - volta.linha) * 1000) / 1000;
        }
        return volta;
      });
      if (!achou) return NextResponse.json({ ok: false, erro: 'Movimento não encontrado.' }, { status: 404 });
      const novo = await gravarEstoque(sb, blob, { estoque: itens });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque) });
    }

    // Corrige custos inflados recalculando pelo preço das Compras (fonte da verdade).
    if (acao === 'corrigirCustos') {
      const r = recalcularCustosPelasCompras(itens, arr(blob.compras));
      if (r.corrigidos > 0) { const novo = await gravarEstoque(sb, blob, { estoque: r.estoque }); return NextResponse.json({ ok: true, itens: arr(novo.estoque), corrigidos: r.corrigidos }); }
      return NextResponse.json({ ok: true, itens, corrigidos: 0 });
    }

    // REGISTRAR UMA COMPRA: o dinheiro E a mercadoria, numa gravação só.
    //
    // Isto era feito por DOIS pedidos ao mesmo tempo: /api/data gravava a
    // compra, a despesa e a cotação; /api/estoque somava o saldo. Só que os
    // dois leem o painel inteiro, mexem na cópia e gravam de volta — e o
    // /api/data repõe de propósito o estoque que leu no começo (pra não apagar
    // uma baixa de venda feita em paralelo). Quem gravasse por último apagava o
    // trabalho do outro:
    //
    //   estoque por último  -> a compra desaparecia do financeiro;
    //   /api/data por último -> o saldo voltava ao que era. "No finanças
    //                           entrou, no estoque não" — foi o que ela viu.
    //
    // Não tem remendo que resolva uma corrida: o que resolve é não correr. Aqui
    // é UM pedido, UMA leitura fresca e UMA gravação, com tudo dentro. Ou entra
    // tudo, ou não entra nada — nunca metade.
    if (acao === 'entradaCompras') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 403 });
      const comprasNovas = arr(body?.comprasNovas);
      const despesaNova = (body?.despesaNova && typeof body.despesaNova === 'object') ? body.despesaNova : null;
      const cotacoesNovas = arr(body?.cotacoesNovas);
      if (!comprasNovas.length) return NextResponse.json({ ok: true, itens, naoEntraram: [], entradas: [] });

      let naoEntraram = [];
      let entradas = [];
      const novo = await gravarEstoque(sb, blob, (base) => {
        // Tudo é calculado sobre a base FRESCA — inclusive o saldo. Assim uma
        // comanda fechada neste segundo (que baixou estoque) não é atropelada.
        const itensFrescos = arr(base.estoque);
        entradas = [];
        const temQtd = (c) => numQtd(c && (c.qtdCompra || c.quantidade)) > 0;
        // Carimba em cada linha ONDE ela caiu no estoque e QUANDO. Sem isso a
        // ligação era redescoberta pelo nome a cada conferência — e uma compra
        // já lançada voltava a aparecer como pendente.
        const carimbadas = comprasNovas.map((c) => {
          const r = temQtd(c) ? resolverCompraNoEstoque(c, itensFrescos) : null;
          if (!r) return { ...c };
          const e = entradaDaCompra(c, r.item);
          if (e && e.qtd > 0) entradas.push({ nome: r.item.nome, qtd: e.qtd, unidade: r.item.unidade || 'un' });
          return { ...c, estoqueId: c.estoqueId || r.item.id, estoqueEm: todayISO() };
        });
        naoEntraram = [...new Set(
          carimbadas.filter((c) => temQtd(c) && c.estoqueId !== 'nenhum' && !c.estoqueEm)
            .map((c) => limparNome(c.produto)).filter(Boolean)
        )];

        const patch = { estoque: aplicarEntradasEstoque(itensFrescos, carimbadas) };
        // Reenvio (ela tocou duas vezes, ou a resposta se perdeu na volta) não
        // pode duplicar nada: casa por id.
        const jaCompras = new Set(arr(base.compras).map((c) => String(c && c.id)));
        patch.compras = [...carimbadas.filter((c) => !jaCompras.has(String(c.id))), ...arr(base.compras)];
        if (despesaNova && despesaNova.id && !arr(base.despesas).some((d) => String(d && d.id) === String(despesaNova.id))) {
          patch.despesas = [despesaNova, ...arr(base.despesas)];
        }
        if (cotacoesNovas.length) {
          const jaCot = new Set(arr(base.cotacoes).map((c) => String(c && c.id)));
          patch.cotacoes = [...cotacoesNovas.filter((c) => !jaCot.has(String(c.id))), ...arr(base.cotacoes)];
        }
        return patch;
      });
      // Só devolve a lista que EXISTE no banco. Devolver `[]` de uma lista que
      // nunca existiu fazia a tela zerar despesas/cotações que estavam lá.
      const resp = { ok: true, itens: arr(novo.estoque), naoEntraram, entradas };
      for (const k of ['compras', 'despesas', 'cotacoes']) if (Array.isArray(novo[k])) resp[k] = novo[k];
      return NextResponse.json(resp);
    }

    // Lança no estoque compras que já estão registradas mas nunca viraram
    // saldo. Ela aperta um botão em vez de digitar a nota de novo.
    if (acao === 'lancarCompras') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 403 });
      const ids = new Set(arr(body?.ids).map(String));
      // Vinculo escolhido na hora, quando a compra nao casava com item nenhum.
      // Tem que ser aplicado AQUI: a tela grava o `estoqueId` por outro caminho
      // e pode nao ter chegado ainda, e ai o servidor recalcularia sem ele e
      // diria "nada pra lancar" — de novo.
      const vinculos = (body?.vinculos && typeof body.vinculos === 'object') ? body.vinculos : {};
      const todas = arr(blob.compras).map((c) => {
        const alvo = c && vinculos[String(c.id)];
        return alvo ? { ...c, estoqueId: String(alvo) } : c;
      });
      // Recalcula as pendentes AQUI, no servidor, com o estoque de agora. Se a
      // tela estiver um passo atrás (ou ela tocar duas vezes), o que já entrou
      // não entra de novo.
      // `semItem` nao tem pra onde ir: ela precisa ligar primeiro. Lancar aqui
      // seria adivinhar o destino, que e exatamente o que deu errado antes.
      const pendentes = comprasPendentesDeEstoque(todas, itens)
        .filter((x) => !x.semItem && ids.has(String(x.compra.id)));
      if (!pendentes.length) return NextResponse.json({ ok: true, itens, lancadas: 0 });
      const novoEstoque = aplicarEntradasEstoque(itens, pendentes.map((x) => x.compra));
      const marcadas = new Set(pendentes.map((x) => String(x.compra.id)));
      // O vinculo tambem fica gravado, senao a compra volta pra lista de orfas
      // no proximo carregamento e ela teria que escolher o item de novo.
      // Carimba sobre a lista FRESCA: uma compra registrada enquanto isto rodava
      // não pode sumir porque a nossa cópia é de segundos atrás.
      const novo = await gravarEstoque(sb, blob, (base) => ({
        estoque: novoEstoque,
        compras: arr(base.compras).map((c) => {
          if (!c) return c;
          const alvo = vinculos[String(c.id)];
          const comVinculo = alvo ? { ...c, estoqueId: String(alvo) } : c;
          return marcadas.has(String(c.id)) ? { ...comVinculo, estoqueEm: todayISO() } : comVinculo;
        }),
      }));
      return NextResponse.json({
        ok: true, itens: arr(novo.estoque), compras: arr(novo.compras),
        lancadas: pendentes.length,
        resumo: pendentes.map((x) => ({ produto: limparNome(x.compra.produto), item: x.item.nome, qtd: x.entrada.qtd, unidade: x.item.unidade || 'un' })),
      });
    }

    // Dispensar: marca a compra como resolvida SEM tocar no saldo. É pra compra
    // antiga que ela já deu entrada na mão — o aviso some e o estoque fica como
    // está. Guarda o motivo, pra depois dar pra saber por que aquela linha não
    // tem movimento correspondente.
    if (acao === 'dispensarCompras') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 403 });
      const ids = new Set(arr(body?.ids).map(String));
      if (!ids.size) return NextResponse.json({ ok: true, itens, dispensadas: 0 });
      const alvo = arr(blob.compras).filter((c) => c && !c.estoqueEm && ids.has(String(c.id))).map((c) => String(c.id));
      if (!alvo.length) return NextResponse.json({ ok: true, itens, dispensadas: 0 });
      const marcar = new Set(alvo);
      const novo = await gravarEstoque(sb, blob, (base) => ({
        compras: arr(base.compras).map((c) => (c && marcar.has(String(c.id)) ? { ...c, estoqueEm: todayISO(), estoqueDispensada: true } : c)),
      }));
      const n = alvo.length;
      return NextResponse.json({ ok: true, itens, compras: arr(novo.compras), dispensadas: n });
    }

    // Pente fino: junta itens repetidos num só. Mexe em receita e em compra,
    // então é só da dona.
    if (acao === 'fundir') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona pode juntar itens.' }, { status: 403 });
      const principalId = String(body?.principalId || '');
      const absorvidos = arr(body?.absorvidos).map(String);
      const r = fundirItens(itens, arr(blob.fichas), arr(blob.compras), principalId, absorvidos);
      if (!r.fundidos) return NextResponse.json({ ok: true, itens, fundidos: 0, naoDeu: r.naoDeu });
      // Refaz o reaponte sobre as listas FRESCAS (ver gravarEstoque).
      const novo = await gravarEstoque(sb, blob, (base) => ({
        estoque: r.estoque,
        fichas: repontarFichas(arr(base.fichas), r.absorvidos, principalId),
        compras: repontarCompras(arr(base.compras), r.absorvidos, principalId),
      }));
      return NextResponse.json({ ok: true, itens: arr(novo.estoque), fichas: arr(novo.fichas), compras: arr(novo.compras), fundidos: r.fundidos, naoDeu: r.naoDeu });
    }

    // TROCAR UM INGREDIENTE APAGADO POR OUTRO, em todas as fichas de uma vez
    // (ou tirar, com `para` vazio). Só vale pra ingrediente que NÃO existe mais
    // no estoque: trocar um que existe é editar a ficha, na ficha.
    if (acao === 'trocarIngrediente') {
      const de = String(body?.de || '');
      const para = String(body?.para || '');
      if (!de || itens.some((it) => it.id === de)) return NextResponse.json({ ok: false, erro: 'Esse ingrediente ainda está no estoque.' }, { status: 400 });
      if (para && !itens.some((it) => it.id === para)) return NextResponse.json({ ok: false, erro: 'Escolhe um item que está no estoque.' }, { status: 400 });
      const novo = await gravarEstoque(sb, blob, (base) => ({
        fichas: para ? repontarFichas(arr(base.fichas), [de], para) : tirarDasFichas(arr(base.fichas), de),
      }));
      return NextResponse.json({ ok: true, fichas: arr(novo.fichas) });
    }

    // "Esses dois são parecidos mas não são a mesma coisa" — pra o aviso não
    // voltar toda vez que ela abrir a tela.
    if (acao === 'ignorarDuplicado') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 403 });
      const chave = String(body?.chave || '');
      if (!chave) return NextResponse.json({ ok: false, erro: 'Grupo inválido.' }, { status: 400 });
      const atuais = arr(blob.duplicadosIgnorados).map(String);
      const novo = await gravarEstoque(sb, blob, { duplicadosIgnorados: [...new Set([...atuais, chave])] });
      return NextResponse.json({ ok: true, itens, duplicadosIgnorados: arr(novo.duplicadosIgnorados) });
    }

    // Produto que se vende e não gasta nada do estoque: sai do aviso "vendeu e
    // não saiu".
    if (acao === 'naoUsaEstoque') {
      const id = String(body?.cardapioId || '');
      if (!id) return NextResponse.json({ ok: false, erro: 'Escolhe o produto.' }, { status: 400 });
      const novo = await gravarEstoque(sb, blob, (base) => ({ naoUsamEstoque: [...new Set([...arr(base.naoUsamEstoque).map(String), id])] }));
      return NextResponse.json({ ok: true, itens, naoUsamEstoque: arr(novo.naoUsamEstoque) });
    }

    if (acao === 'fichas') {
      // Mescla sobre o blob FRESCO: ficha que chega sem `preparo` (tela antiga,
      // ajudantes) mantém o modo de preparo que já estava guardado.
      const novo = await gravarEstoque(sb, blob, (base) => ({ fichas: mesclarFichas(body?.fichas, arr(base.fichas)) }));
      return NextResponse.json({ ok: true, fichas: arr(novo.fichas) });
    }

    // Importa um "modelo" de fichas: cria os ingredientes que faltam no estoque
    // e monta as fichas ligando cada prato ao item do CARDÁPIO com o mesmo nome.
    // Genérico: o modelo (ingredientes + fichas) vem do cliente. Não mexe em
    // preço nem cria itens no cardápio — só relata os pratos que não casaram.
    if (acao === 'importarModelo') {
      const norm = (s) => limparNome(s).toLowerCase();
      const ingredientes = arr(body?.ingredientes);
      const fichasModelo = arr(body?.fichas);
      const cardapio = arr(blob.cardapio);

      const idPorNome = new Map(itens.map((it) => [norm(it.nome), it.id]));
      let criados = 0;
      for (const ing of ingredientes) {
        if (!ing?.nome || idPorNome.has(norm(ing.nome))) continue;
        const item = novoItemEstoque({ nome: ing.nome, categoria: ing.categoria || 'Cozinha', unidade: ing.unidade || 'un', conteudo: ing.conteudo, conteudoUnid: ing.conteudoUnid, saldo: 0 });
        itens = [item, ...itens];
        idPorNome.set(norm(item.nome), item.id);
        criados += 1;
      }

      const card = cardapio.map((c) => ({ id: c.id, n: norm(c.nome) }));
      const acharCardapio = (prato) => {
        const p = norm(prato);
        let c = card.find((x) => x.n === p);
        if (c) return c.id;
        c = card.find((x) => x.n && (x.n.includes(p) || p.includes(x.n)));
        return c ? c.id : null;
      };

      let fichas = arr(blob.fichas);
      const naoEncontrados = [];
      let fichasCriadas = 0;
      for (const fm of fichasModelo) {
        const cid = acharCardapio(fm?.prato || '');
        if (!cid) { naoEncontrados.push(fm?.prato || '?'); continue; }
        const itensFicha = arr(fm.itens)
          .map((x) => ({ estoqueId: idPorNome.get(norm(x.ingrediente)), qtd: String(x.qtd), unidade: String(x.unidade || '') }))
          .filter((x) => x.estoqueId);
        if (!itensFicha.length) { naoEncontrados.push((fm?.prato || '?') + ' (sem ingredientes)'); continue; }
        const antiga = fichas.find((f) => f.cardapioId === cid);
        fichas = [...fichas.filter((f) => f.cardapioId !== cid), { ...(antiga && antiga.preparo ? { preparo: antiga.preparo } : {}), cardapioId: cid, itens: itensFicha }];
        fichasCriadas += 1;
      }

      const novo = await gravarEstoque(sb, blob, { estoque: itens, fichas });
      return NextResponse.json({ ok: true, itens: arr(novo.estoque), fichas: arr(novo.fichas), report: { criados, fichasCriadas, naoEncontrados, cardapioVazio: cardapio.length === 0 } });
    }

    // Reconciliação: baixa qualquer venda ainda não processada (rede de segurança).
    if (acao === 'sincronizar') {
      const { data: vrows } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
      const vendas = (vrows || []).map((r) => r.valor).filter(Boolean);
      const r = aplicarBaixasVendas(itens, arr(blob.fichas), vendas, arr(blob.estoqueBaixas));
      if (r.mudou || r.baixadas !== arr(blob.estoqueBaixas)) {
        const novo = await gravarEstoque(sb, blob, { estoque: r.estoque, estoqueBaixas: r.baixadas });
        await guardarBilhetes(sb, r.bilhetes);
        if (r.mudou) { try { await notificarEstoqueCritico(sb, itens, r.estoque); } catch (e) { /* push nunca quebra a sincronização */ } }
        return NextResponse.json({ ok: true, itens: arr(novo.estoque), fichas: arr(novo.fichas), resumo: r.resumo });
      }
      return NextResponse.json({ ok: true, itens, fichas: arr(blob.fichas), resumo: r.resumo });
    }

    return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
  } catch (e) {
    if (e?.painelMudou) throw e; // alguém salvou no meio: quem chamou refaz
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao salvar o estoque.' }, { status: 500 });
  }
}
