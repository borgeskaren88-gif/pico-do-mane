import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { disponibilidadeCardapio, aplicarBaixasVendas, aplicarMovimentoItem, qtdNaUnidadeDoItem, ingredientesDoSabor } from '../../../lib/estoque';
import { num, limparNome, fiadoDaVenda, abertoDaVenda, brl, diaOperacional } from '../../../lib/util';
import { precoAgora, promoValeAgora } from '../../../lib/promocao';
import { fiadoEmAberto, situacaoFiado } from '../../../lib/clientes';
import { lerNegocio } from '../../../lib/negocio';
import { modoDaCasa, ehPulseira, telefoneValido, telefoneBonito, registrarCliente } from '../../../lib/comandas';
import { mesmaComanda } from '../../../lib/conferirSaldo';
import { enviarPush, notificarEstoqueCritico, notificarComandaFechada, notificarSaidaSemVenda } from '../../../lib/push';

export const dynamic = 'force-dynamic';

const arr = (v) => (Array.isArray(v) ? v : []);

const PAINEL = 'painel';
const PREFIXO = 'comanda:';
// O histórico de cortesia/consumo/perda: uma linha por lançamento, fora do
// painel. Serve pra uma coisa só, e é a que faltava — desfazer.
const CORTESIA = 'cortesia:';

// Só a dona e o garçom mexem em comandas. A cozinha não (ela não vê valores).
function papel() {
  const p = papelDaSessao(cookies().get(nomeCookie())?.value);
  // A gerente faz tudo que o atendimento faz nas comandas. O que é só da dona
  // continua só da dona, linha por linha: criar cliente de fiado, configurar
  // mesas, desfazer cortesia.
  // O DIRETOR DE CRIAÇÃO (o acesso de Reservas, promovido) também atende: abre,
  // lança e fecha comanda. Caixa ele não abre (a rota do caixa não o deixa
  // entrar), e o que é só da dona continua só da dona — cada checagem abaixo
  // já olha `p !== 'dona'`.
  return p === 'dona' || p === 'garcom' || p === 'gerente' || p === 'reservas' ? p : null;
}

const txt = (v, max) => String(v == null ? '' : v).slice(0, max).trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const chaveDe = (id) => PREFIXO + id;
// Data de hoje no fuso do Brasil (senão à noite o UTC vira o dia seguinte).
const hojeBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function lerPainel(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', PAINEL).maybeSingle();
  return data?.valor || {};
}
async function lerCardapio(sb) {
  const blob = await lerPainel(sb);
  return Array.isArray(blob.cardapio) ? blob.cardapio : [];
}
// Nº de mesas do salão (configurável pela dona). Padrão 20.
function mesasDe(blob) {
  const n = Math.floor(Number(blob?.mesasQtd));
  return n >= 1 && n <= 80 ? n : 20;
}

async function lerComanda(sb, id) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', chaveDe(id)).maybeSingle();
  return data?.valor || null;
}

// Grava SÓ algumas chaves do painel (estoque/clientes/mesasQtd…), relendo o
// blob mais recente na hora da gravação. Assim não apaga cardápio/clientes que a
// dona salvou em paralelo por outra tela (bug do cardápio que sumia).
async function gravarPainelParcial(sb, patch) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', PAINEL).maybeSingle();
  const base = (data?.valor && typeof data.valor === 'object') ? data.valor : {};
  const { error } = await sb.from('pdm_dados').upsert(
    { chave: PAINEL, valor: { ...base, ...patch }, atualizado_em: new Date().toISOString() },
    { onConflict: 'chave' }
  );
  if (error) throw error;
}

async function gravarComanda(sb, c) {
  const { error } = await sb.from('pdm_dados').upsert(
    { chave: chaveDe(c.id), valor: c, atualizado_em: new Date().toISOString() },
    { onConflict: 'chave' }
  );
  if (error) throw error;
}

// MEXER NUMA COMANDA QUE JÁ EXISTE — sem trazer de volta a que já fechou.
//
// 16/12, mesa 001: a conta fechou às 23h15, virou venda, e 57 segundos depois a
// MESMA comanda (aberta no mesmo milésimo) fechou de novo: R$ 89,09 contados
// duas vezes. Havia dois jeitos de ela sobreviver ao fechamento: o banco
// engasgar na hora de apagar, ou outro aparelho gravar nela, com a cópia lida um
// segundo antes, logo depois de apagada — o "grava ou cria" de cima CRIAVA de
// novo. Os dois estão fechados: este aqui, e a trava em fecharComanda.
//
// Aqui só ATUALIZA. Se a linha não existe mais, é porque a conta já fechou.
async function atualizarComanda(sb, c) {
  const { data, error } = await sb.from('pdm_dados')
    .update({ valor: c, atualizado_em: new Date().toISOString() })
    .eq('chave', chaveDe(c.id)).select('chave');
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}
const JA_FECHOU = () => NextResponse.json({ ok: false, erro: 'Comanda não encontrada ou já fechada.' }, { status: 404 });

// Total da comanda (qtd x preço de cada item).
function totalDe(c) {
  return (c.itens || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.preco) || 0), 0);
}

// Pagamentos parciais: quem foi embora mais cedo e pagou a parte dele.
const arrP = (v) => (Array.isArray(v) ? v : []);
function somaParciais(c) {
  return Math.round(arrP(c && c.parciais).reduce((s, x) => s + (Number(x && x.valor) || 0), 0) * 100) / 100;
}
const brlS = (n) => 'R$ ' + (Number(n) || 0).toFixed(2).replace('.', ',');

// MONTAR UM ITEM A PARTIR DO CARDÁPIO — um lugar só.
//
// O preço vem SEMPRE daqui, do cardápio lido no servidor, nunca do que o
// aparelho mandou: senão qualquer um adultera o valor da própria conta.
//
// Esta função nasceu quando o balcão apareceu. A tentação era copiar o bloco
// pro caminho novo — e aí o bar passaria a ter DOIS lugares decidindo quanto
// custa uma cerveja. Dois lugares que precisam concordar sempre acabam
// discordando; foi exatamente assim que a mesma tela de compras chegou a dizer
// 3,19 kg e cobrar mil vezes o valor.
//
// Devolve { item, mergeKey } ou { erro, status }. mergeKey null = cada pedido é
// uma linha própria (combos distribuídos nunca se juntam).
function montarItem(cardapio, pedido) {
  const cardapioId = txt(pedido?.cardapioId, 40);
  const saborNome = txt(pedido?.sabor, 40);
  const prod = (cardapio || []).find((x) => x && x.id === cardapioId);
  if (!prod) return { erro: 'Item não está no cardápio.', status: 400 };
  // O MESMO `num` DA TELA, E NÃO UMA RÉGUA PRÓPRIA.
  //
  // Aqui morava uma conta à mão que apagava TODO ponto antes de ler, tratando
  // ponto como separador de milhar. Preço digitado no teclado do iPad — que só
  // tem ponto — chegava como "299.99" e virava 29999. Cem vezes.
  //
  // E a tela não via nada: ela lê com `num`, que entende ponto com duas casas
  // como decimal. Então o garçom via "R$ 299,99" na lista, tocava, e a comanda
  // fechava em R$ 32.998,90. Duas réguas pro mesmo preço, cada uma numa ponta
  // do mesmo toque.
  //
  // E É AQUI, E SÓ AQUI, QUE A PROMOÇÃO POR HORÁRIO ENTRA.
  //
  // O preço do happy hour não é um preço guardado em outro campo que alguém
  // precisa lembrar de ligar e desligar: é este `preco`, decidido no instante
  // em que o item entra na comanda, pelo relógio de Floripa. Quem pediu às
  // 17h55 pagou 9,99 e fica pagando 9,99 mesmo que a conta feche às 20h — o
  // preço fica gravado no item da comanda, como sempre foi.
  const preco = precoAgora(prod);
  // Sabor/variação: se o item tem sabores, guarda a escolha em "extras" pra
  // baixar do estoque no fechamento. Dois modos:
  //  - Combo com saboresTotal > 0: o garçom distribui N unidades entre os
  //    sabores (ex.: 3 Tropical + 2 Melancia = 5). Baixa a soma de cada.
  //  - Sabor único (saboresTotal vazio): escolhe 1 sabor (ex.: caipirinha).
  // qStr em vírgula pra o num() ler certo (evita "1.5" virar milhar).
  const qStr = (v) => String(v).replace('.', ',');
  const temSabores = Array.isArray(prod.sabores) && prod.sabores.length;
  const totalSab = Math.floor(Number(prod.saboresTotal) || 0);
  let sabor, extras, mergeKey = '';
  if (temSabores && totalSab > 0) {
    const dist = (pedido && typeof pedido.saboresQtd === 'object' && pedido.saboresQtd) ? pedido.saboresQtd : {};
    const escolhidos = prod.sabores
      .map((s) => ({ s, n: Math.max(0, Math.floor(Number(dist[s.nome]) || 0)) }))
      .filter((x) => x.n > 0);
    const soma = escolhidos.reduce((a, x) => a + x.n, 0);
    if (soma !== totalSab) return { erro: `Escolha ${totalSab} no total (você marcou ${soma}).`, status: 400 };
    extras = escolhidos.flatMap((x) => ingredientesDoSabor(x.s).map((g) => ({ estoqueId: g.estoqueId, qtd: qStr(num(g.qtd) * x.n), unidade: String(g.unidade || '') })));
    sabor = escolhidos.map((x) => `${x.n} ${x.s.nome}`).join(', ');
    mergeKey = null; // cada distribuição é uma linha própria (nunca junta)
  } else if (temSabores) {
    const s = prod.sabores.find((x) => (x.nome || '').trim().toLowerCase() === saborNome.trim().toLowerCase());
    if (!s) return { erro: 'Escolha o sabor.', status: 400 };
    sabor = s.nome;
    extras = ingredientesDoSabor(s).map((g) => ({ estoqueId: g.estoqueId, qtd: String(g.qtd), unidade: String(g.unidade || '') }));
    mergeKey = sabor;
  }
  // Adicionais pagos (ex.: açaí + granola + leite condensado). Cada um soma o
  // preço dele no item e, se estiver ligado a um item do estoque, baixa junto
  // no fechamento.
  const pedidos = (pedido && typeof pedido.adicionais === 'object' && pedido.adicionais) ? pedido.adicionais : {};
  const listaAdd = Array.isArray(prod.adicionais) ? prod.adicionais : [];
  const nomesAdd = [];
  let precoAdd = 0;
  const extrasAdd = [];
  for (const a of listaAdd) {
    if (!a || !a.nome) continue;
    const n = Math.max(0, Math.floor(Number(pedidos[a.nome]) || 0));
    if (!n) continue;
    const pu = num(a.preco);  // mesma régua do preço do item, pelo mesmo motivo
    precoAdd += pu * n;
    nomesAdd.push(n > 1 ? `${n}x ${a.nome}` : a.nome);
    if (a.estoqueId && num(a.qtd) > 0) extrasAdd.push({ estoqueId: String(a.estoqueId), qtd: qStr(num(a.qtd) * n), unidade: String(a.unidade || '') });
  }
  const addKey = nomesAdd.join(', ');
  const precoFinal = Math.round((preco + precoAdd) * 100) / 100;
  const nomeItem = txt(prod.nome, 200) + (sabor ? ` (${sabor})` : '') + (addKey ? ` + ${addKey}` : '');
  const todosExtras = [...(Array.isArray(extras) ? extras : []), ...extrasAdd];
  return {
    mergeKey, addKey, cardapioId,
    item: {
      id: uid(), cardapioId, nome: nomeItem, preco: precoFinal, qtd: 1,
      ...(sabor ? { sabor } : {}), ...(addKey ? { add: addKey } : {}),
      ...(todosExtras.length ? { extras: todosExtras } : {}),
    },
  };
}

// Põe o item montado na lista: repetido só soma a quantidade (quando pode
// juntar), senão entra como linha nova.
//
// O PREÇO FAZ PARTE DA IDENTIDADE DA LINHA.
//
// Sem isso, a mesa que pediu dois chopps às 17h50 (9,99) e mais dois às 18h05
// (12,00) juntava os quatro numa linha só — e a linha ficava com o preço do
// primeiro. O happy hour vazaria pra fora do horário, quatro chopps a 9,99, e
// na conta do cliente não haveria nada de errado pra ver.
//
// Com o preço na chave, viram duas linhas: "2x Chopp 9,99" e "2x Chopp 12,00".
// É o que o cliente espera ver no papel, e é o que de fato aconteceu.
function porNaLista(itens, m) {
  const existe = m.mergeKey != null
    ? itens.find((it) => it.cardapioId === m.cardapioId && (it.sabor || '') === m.mergeKey && (it.add || '') === m.addKey
      && Math.round(num(it.preco) * 100) === Math.round(num(m.item.preco) * 100))
    : null;
  if (existe) existe.qtd = (Number(existe.qtd) || 0) + 1;
  else itens.push(m.item);
}

// FECHAR A CONTA — e por que isto virou uma função.
//
// Aqui mora TODA a trava do dinheiro: a taxa de serviço, o desconto, a soma das
// formas de pagamento, o limite de fiado do cliente, a ligação com o caixa
// aberto, a baixa do estoque pela ficha técnica e os avisos.
//
// Quando o balcão apareceu, o caminho fácil era escrever um fechamento novo,
// mais simples, só pra ele. Seria um segundo lugar decidindo quanto entrou no
// caixa — e o dia em que os dois discordassem, o bar não teria como saber qual
// estava certo. Então o balcão não ganhou caminho próprio: ele monta uma
// comanda em memória e passa por AQUI, pelas mesmas travas.
//
// Devolve { venda } ou { falhou: true, erro, status, ... }.
// A "cara" de uma conta: que itens e quantos de cada, sem ordem.
function assinaturaItens(itens) {
  const m = new Map();
  for (const it of (Array.isArray(itens) ? itens : [])) {
    const q = Number(it && it.qtd) || 0;
    if (q <= 0) continue;
    const k = `${it.cardapioId || it.nome || ''}|${it.sabor || ''}`;
    m.set(k, Math.round(((m.get(k) || 0) + q) * 1000) / 1000);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, q]) => `${k}x${q}`).join(';');
}
// Mesa: 15 minutos. Balcão: 3 — ali é normal duas pessoas pedirem a mesma
// cerveja com poucos minutos de diferença, e a repetida por engano acontece
// logo em seguida (a pessoa toca de novo achando que não foi).
const JANELA_MESA = 15 * 60 * 1000;
const JANELA_BALCAO = 3 * 60 * 1000;
function vendaParecida(vendas, c, total) {
  const assin = assinaturaItens(c.itens);
  if (!assin) return null;
  const balcao = !!c.balcao;
  const janela = balcao ? JANELA_BALCAO : JANELA_MESA;
  const agora = Date.now();
  const igual = vendas
    .filter((v) => v && v.fechadaEm && agora - Date.parse(v.fechadaEm) < janela
      && (balcao ? !!v.balcao : (!v.balcao && String(v.mesa) === String(c.mesa)))
      && Math.abs((Number(v.total) || 0) - total) < 0.01 && assinaturaItens(v.itens) === assin)
    .sort((a, b) => String(b.fechadaEm).localeCompare(String(a.fechadaEm)))[0];
  if (!igual) return null;
  const hora = new Date(igual.fechadaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const resumo = (Array.isArray(igual.itens) ? igual.itens : []).filter((it) => Number(it.qtd) > 0)
    .map((it) => `${String(it.qtd).replace('.', ',')} ${it.nome || 'item'}`).join(', ');
  return { id: igual.id, hora, mesa: igual.balcao ? 'Balcão' : (igual.mesa || ''), total: Number(igual.total) || 0, resumo };
}

async function fecharComanda(sb, c, body, p) {

    const subtotal = totalDe(c);
    if (subtotal <= 0) return { falhou: true, erro: 'Comanda sem consumo. Use cancelar.', status: 400 };
    // Taxa de serviço (10%): ligada por padrão; a dona/garçom pode tirar na mesa.
    const servicoOn = c.servico !== false;
    const servico = servicoOn ? Math.round(subtotal * 0.10 * 100) / 100 : 0;
    const totalBruto = Math.round((subtotal + servico) * 100) / 100;
    // Desconto (%) dado na hora de fechar. Abate do total; o que o cliente
    // paga (e o que as formas de pagamento têm que somar) é o total já com desconto.
    const descontoPct = Math.max(0, Math.min(100, Number(body?.descontoPct) || 0));
    const desconto = Math.round(totalBruto * descontoPct / 100 * 100) / 100;
    const total = Math.round((totalBruto - desconto) * 100) / 100;
    // QUANTAS PESSOAS ESTAVAM NA MESA — agora é obrigatório.
    //
    // "Minha atendente não está anotando a quantidade de pessoas por mesa. Tem
    // como ser obrigatório? Eu preciso dessa informação."
    //
    // O pior não era vir vazio: era o que estava escrito aqui antes —
    // `Math.max(1, ... || 1)`. Sem ninguém contar, a venda era gravada como
    // "1 pessoa". Não ficava um buraco, ficava uma MENTIRA: a dona abria o
    // relatório, via "pessoas atendidas" e "gasto por pessoa" e acreditava,
    // porque número escrito não tem cara de chute.
    //
    // A trava mora aqui, e não só na tela, porque tela velha guardada no
    // aparelho continua mandando pedido — e a regra tem que valer pro garçom,
    // pra dona e pra qualquer aparelho.
    const pessoas = Math.floor(Number(body?.pessoas) || 0);
    if (!(pessoas >= 1 && pessoas <= 99)) {
      return { falhou: true, erro: 'Antes de fechar, diz quantas pessoas estavam na mesa.', faltaPessoas: true, status: 400 };
    }

    // Quem já pagou a parte dele durante a noite. Esse dinheiro não é cobrado
    // de novo: o que falta receber agora é o total menos ele.
    const parciais = arrP(c.parciais);
    const jaPago = somaParciais(c);
    if (jaPago > total + 0.05) {
      return { falhou: true, erro: `Já foi pago ${brlS(jaPago)} e a conta com desconto ficou em ${brlS(total)}. Diminui o desconto ou devolve a diferença por fora.`, status: 400 };
    }
    const aReceber = Math.round((total - jaPago) * 100) / 100;

    // Pagamento pode ser dividido em várias formas (novo) ou uma só (compat).
    let pags = [];
    if (Array.isArray(body?.pagamentos)) {
      pags = body.pagamentos
        .map((x) => ({ forma: txt(x?.forma, 20), valor: Math.round((Number(x?.valor) || 0) * 100) / 100 }))
        .filter((x) => x.forma && x.valor > 0);
    } else if (aReceber > 0.005) {
      pags = [{ forma: txt(body?.pagamento, 20) || 'Dinheiro', valor: aReceber }];
    }
    // Conta já quitada pelos parciais fecha sem cobrar mais nada.
    if (!pags.length && aReceber > 0.005) return { falhou: true, erro: 'Informe como foi pago.', status: 400 };
    // RESERVA = o sinal que o cliente já pagou ANTES (Pix na hora de garantir a
    // mesa). Abate da conta, mas o dinheiro já entrou naquele dia: aqui não é
    // Pix, nem cartão, nem gaveta — senão ele aparece duas vezes.
    // No balcão não existe reserva.
    if (c.balcao && pags.some((x) => x.forma === 'Reserva')) {
      return { falhou: true, status: 400, erro: 'Venda de balcão não tem reserva.' };
    }
    const soma = Math.round(pags.reduce((s, x) => s + x.valor, 0) * 100) / 100;
    if (Math.abs(soma - aReceber) > 0.05) {
      return { falhou: true, status: 400, erro: jaPago > 0.005
        ? `Faltam ${brlS(aReceber)} pra fechar (${brlS(jaPago)} já foi pago durante a noite), e as formas somam ${brlS(soma)}.`
        : 'A soma das formas de pagamento não bate com o total.' };
    }
    const fiado = Math.round(pags.filter((x) => x.forma === 'Fiado').reduce((s, x) => s + x.valor, 0) * 100) / 100;
    const nomeCli = txt(body?.nome, 60) || c.nome || '';
    // Trava: fiado SEM nome não pode — senão a dívida vira uma "Mesa X" sem dono.
    if (fiado > 0.005 && !nomeCli) return { falhou: true, erro: 'Fiado precisa do nome de quem ficou devendo.', status: 400 };

    // SÓ A DONA ABRE CONTA NOVA DE FIADO.
    //
    // "Meu atendente não está se dando bem com o fiado, ele acaba criando
    // novas contas sendo que são contas antigas."
    //
    // A lista dela tinha "igor" e "Igor Bittencourt"; "Gabreil" e "Gabriel
    // Bittencourt" — a mesma pessoa duas vezes, uma delas com o nome escrito
    // errado. Cada nome novo abre uma dívida própria: o limite de fiado não
    // vale, a cobrança some, e o total que ela acha que tem a receber está
    // repartido em dois lugares.
    //
    // A trava mora AQUI, e não só na tela, porque é regra de dinheiro. Tela é
    // sugestão: some num celular com a página velha em cache, numa tela que
    // eu mexer amanhã, ou em quem souber mandar o pedido direto. Regra de
    // quem pode criar dívida tem que estar onde o dado é gravado.
    if (fiado > 0.005 && p !== 'dona') {
      const blobCli = await lerPainel(sb);
      const nomes = (Array.isArray(blobCli.clientes) ? blobCli.clientes : [])
        .filter((x) => !(x && x.semFiado))
        .map((x) => limparNome(x && x.nome).toLowerCase()).filter(Boolean);
      if (!nomes.includes(limparNome(nomeCli).toLowerCase())) {
        return {
          falhou: true, status: 400,
          erro: `"${nomeCli}" não está na lista de clientes. Escolhe um nome da lista — quem cadastra cliente novo é a dona.`,
        };
      }
    }
    // Limite de fiado: se o cliente está cadastrado com limite e "bloquear",
    // barra o novo fiado que passaria do limite (soma o que já está em aberto).
    if (fiado > 0.005 && nomeCli) {
      const norm = (s) => (s || '').trim().toLowerCase();
      // Limite de fiado lido com a mesma régua: limite "1.500" tem que valer
      // o mesmo aqui e na tela onde ela digitou.
      const numBR = (s) => num(s);
      const fmt = (n) => 'R$ ' + (Number(n) || 0).toFixed(2).replace('.', ',');
      const blob = await lerPainel(sb);
      const clientes = Array.isArray(blob.clientes) ? blob.clientes : [];
      const cli = clientes.find((x) => norm(x.nome) === norm(nomeCli) && x.bloquear && numBR(x.limite) > 0);
      if (cli) {
        const limite = numBR(cli.limite);
        const { data: vrows } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
        // A mesma conta que a tela usa pra dizer "ainda pode fiar tanto".
        const abertoAtual = fiadoEmAberto((vrows || []).map((r) => r.valor), nomeCli);
        if (abertoAtual + fiado > limite + 0.005) {
          return { falhou: true, bloqueado: true, erro: `${cli.nome} atingiu o limite de fiado (${fmt(limite)}). Em aberto: ${fmt(abertoAtual)}. Não dá pra fiar mais ${fmt(fiado)}.`, status: 400 };
        }
      }
    }
    // VENDA REPETIDA?
    //
    // "Ela fez uma e aí fez outra porque achou que não tinha ido." A mesma
    // conta fechada duas vezes vira duas vendas — o caixa espera dinheiro que
    // não entrou e a garrafa baixa dose que não saiu. Se a MESMA mesa (ou o
    // balcão) acabou de fechar uma conta com OS MESMOS itens e o MESMO total,
    // o app pergunta antes. Confirmou (é outra conta igual)? Fecha.
    const { data: vendaRows } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
    const jaVendidas = (vendaRows || []).map((r) => r && r.valor).filter(Boolean);
    // ESTA MESMA COMANDA JÁ VIROU VENDA? Aí não há o que perguntar: a primeira
    // valeu e o que sobrou na mesa é resto. Tira o resto e responde que fechou —
    // nem o "OK, é outra conta" passa daqui, porque não é outra, é esta.
    if (!c.balcao) {
      const cara = assinaturaItens(c.itens);
      const jaFoi = jaVendidas.find((v) => mesmaComanda({ ...c, comandaId: c.id, id: `comanda-${c.id}` }, v)
        && Math.abs((Number(v.total) || 0) - total) < 0.01 && assinaturaItens(v.itens) === cara);
      if (jaFoi) {
        if (c.persistida !== false) await sb.from('pdm_dados').delete().eq('chave', chaveDe(c.id));
        return { venda: jaFoi };
      }
    }
    if (!body?.confirmarRepetida) {
      const repetida = vendaParecida(jaVendidas, c, total);
      if (repetida) {
        return {
          falhou: true, status: 409, repetida,
          erro: `Essa conta parece igual à que foi fechada às ${repetida.hora}${repetida.mesa ? ` (${repetida.mesa === 'Balcão' ? 'balcão' : `mesa ${repetida.mesa}`})` : ''}: ${repetida.resumo}, ${brlS(repetida.total)}.`,
        };
      }
    }
    // Liga a venda ao caixa aberto (se houver), pro fechamento do caixa somar.
    const { data: caixaRows } = await sb.from('pdm_dados').select('valor').like('chave', 'caixa:%');
    const caixaAberto = (caixaRows || []).map((r) => r.valor).find((x) => x && x.aberto);
    const venda = {
      // De qual comanda veio: é o que impede a mesma de virar duas vendas.
      ...(c.balcao ? {} : { comandaId: c.id }),
      id: uid(), data: diaOperacional(), mesa: c.mesa, ...(ehPulseira(c) ? { pulseira: true, telefone: c.telefone || '' } : {}), total, subtotal, servico, desconto, descontoPct, pessoas,
      // Os parciais entram na venda como pagamento normal: foi dinheiro que
      // entrou nesta conta, só que mais cedo. O caixa soma daqui.
      pagamentos: [...parciais.map((x) => ({ forma: x.forma, valor: x.valor, parcial: true, quem: x.quem || '' })), ...pags],
      pagamento: (parciais.length + pags.length) === 1 ? (pags[0]?.forma || parciais[0]?.forma) : 'Dividido',
      fiado,
      jaPagoAntes: jaPago > 0.005 ? jaPago : undefined,
      nome: txt(body?.nome, 60) || c.nome || '', itens: c.itens, caixaId: caixaAberto ? caixaAberto.id : null,
      // CONTAGEM DE VERDADE, e o carimbo que diz isso.
      //
      // Até esta regra existir, o servidor preenchia "1 pessoa" sozinho
      // quando ninguém contava. Essas vendas antigas estão no banco com o
      // número 1 e são indistinguíveis de uma mesa que era mesmo de uma
      // pessoa. Sem um carimbo, o relatório somaria as duas coisas e
      // apresentaria o resultado como se fosse tudo medido.
      //
      // Daqui pra frente ninguém fecha sem contar — então toda venda nova
      // sai marcada, e o relatório consegue dizer quanto do número é medição
      // e quanto é herança.
      pessoasContadas: true,
      // O CARIMBO QUE SEPARA BALCÃO DE MESA.
      //
      // A venda de balcão é venda de verdade: entra no caixa, baixa o estoque,
      // pendura o fiado. O que ela NÃO é, é uma mesa — e sem este carimbo o
      // "ticket médio por comanda" passaria a misturar uma long neck no balcão
      // com uma mesa de cinco pessoas, e ninguém notaria, porque o número
      // continuaria parecendo um número.
      ...(c.balcao ? { balcao: true } : {}),
      // Só fica "não pago" (na lista de fiados) o que ficou no fiado.
      pago: fiado <= 0.005, fechadaEm: new Date().toISOString(), fechadaPor: p,
      // A hora em que a mesa ABRIU é o que diz a que horas o bar enche — a
      // hora de fechar só diz quando a conta saiu. Guardar as duas deixa o
      // movimento por horário honesto daqui pra frente.
      abertaEm: c.abertaEm || '',
    };
    const { error: eV } = await sb.from('pdm_dados').upsert(
      { chave: 'venda:' + venda.id, valor: venda, atualizado_em: new Date().toISOString() },
      { onConflict: 'chave' }
    );
    if (eV) throw eV;
    // A comanda do balcão nunca chegou a ser gravada (nasce e fecha no mesmo
    // pedido), então não há linha pra apagar.
    if (c.persistida !== false) {
      // A venda já está salva. Se o banco engasgar bem aqui, tenta de novo; e se
      // nem assim sair, segue em frente: dizer "deu erro" faria a pessoa fechar
      // outra vez, e a trava lá de cima já reconhece a comanda que sobrou.
      const apagar = () => sb.from('pdm_dados').delete().eq('chave', chaveDe(c.id));
      const { error: eD } = await apagar();
      if (eD) await apagar();
    }
    // Baixa do estoque pela ficha técnica dos itens vendidos. Best-effort: se
    // algo falhar aqui, a venda NÃO é afetada (a reconciliação pega depois,
    // via /api/estoque sincronizar, porque a venda ainda não está em baixas).
    try {
      const blobAtual = await lerPainel(sb);
      const rb = aplicarBaixasVendas(arr(blobAtual.estoque), arr(blobAtual.fichas), [venda], arr(blobAtual.estoqueBaixas), false);
      if (rb.mudou) {
        await gravarPainelParcial(sb, { estoque: rb.estoque, estoqueBaixas: rb.baixadas });
        // Avisa na hora se algum item acabou/chegou no mínimo com essa venda.
        try { await notificarEstoqueCritico(sb, blobAtual.estoque, rb.estoque); } catch (e) { /* push nunca quebra a venda */ }
      }
    } catch (e) { /* estoque nunca quebra a venda */ }
    // Pulseira: quem pegou vira cliente (ou ganha o telefone, se já existia só
    // com o nome). Best-effort, e dentro de try: a venda já está salva.
    if (ehPulseira(c) && c.telefone) {
      try {
        const blobC = await lerPainel(sb);
        const r = registrarCliente(arr(blobC.clientes), { nome: c.nome, telefone: c.telefone, id: uid(), por: p });
        if (r.mudou) await gravarPainelParcial(sb, { clientes: r.clientes });
      } catch (e) { /* cadastro nunca quebra a venda */ }
    }
    // Aviso na hora da comanda fechada (fiado ou valor alto, conforme a dona
    // configurou em Notificações).
    try { await notificarComandaFechada(sb, venda); } catch (e) { /* push nunca quebra a venda */ }
    // Aviso na hora: se essa venda no fiado levou o cliente a bater o limite,
    // manda um push. Best-effort — nunca quebra a venda.
    if (fiado > 0.005 && venda.nome) {
      try {
        const nomeNorm = limparNome(venda.nome).toLowerCase();
        // Este `blob` não existia neste trecho: vinha de um bloco fechado mais
        // acima. Dava ReferenceError, e o try logo abaixo engolia — então o
        // aviso de "fiado no limite" NUNCA chegava no celular dela. Um alarme
        // que não toca é pior que alarme nenhum, porque dá a sensação de estar
        // coberta. Agora lê o painel aqui, onde é usado.
        const blobCli = await lerPainel(sb);
        const cli = arr(blobCli.clientes).find((x) => limparNome(x.nome).toLowerCase() === nomeNorm);
        const limite = cli ? num(cli.limite) : 0;
        if (limite > 0) {
          const { data: vrows } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
          const devido = (vrows || []).map((r) => r.valor).filter((v) => v && !v.pago && limparNome(v.nome).toLowerCase() === nomeNorm).reduce((s, v) => s + abertoDaVenda(v), 0);
          if (devido >= limite - 0.005) {
            await enviarPush(sb, { titulo: 'Fiado no limite', corpo: `${limparNome(venda.nome)} está em ${brl(devido)} de ${brl(limite)}.`, url: '/', tag: 'fiado-' + nomeNorm, audiencia: 'dona' });
          }
        }
      } catch (e) { /* push nunca quebra a venda */ }
    }
    return { venda };
}

export async function GET(request) {
  if (!papel()) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const { data, error } = await sb.from('pdm_dados').select('valor').like('chave', PREFIXO + '%');
    if (error) throw error;
    const comandas = (data || [])
      .map((r) => r.valor)
      .filter((c) => c && c.status === 'aberta')
      .sort((a, b) => Number(a.mesa) - Number(b.mesa) || (a.abertaEm || '').localeCompare(b.abertaEm || ''));

    // PEDIDO LEVE: só o que muda a toda hora (as mesas abertas e se tem caixa).
    //
    // As telas ficam perguntando "mudou alguma coisa?" de 12 em 12 segundos, e
    // até aqui cada pergunta dessas arrastava o painel INTEIRO do banco junto —
    // cardápio, estoque, fichas, clientes — pra mostrar "2 mesas · 7 pessoas".
    // O painel é a coisa mais pesada que existe aqui e quase nada nele muda
    // entre uma pergunta e outra.
    //
    // O Supabase cobra por tudo o que sai do banco. Medindo o Dashboard parado,
    // 79% da saída era painel relido à toa, 3 vezes por minuto. Com o pedido
    // leve isso vira quase zero — e o que sobra de folga é o que permite
    // atender mais gente no mesmo plano.
    // A LISTA DO QUE FOI DADO/CONSUMIDO/PERDIDO, pra tela de cortesia poder
    // oferecer o desfazer. Pedido separado de propósito: não tem por que
    // arrastar isto junto do cardápio toda vez que alguém abre uma mesa.
    if (new URL(request.url).searchParams.get('cortesias')) {
      const { data: cs, error: errC } = await sb.from('pdm_dados').select('valor').like('chave', CORTESIA + '%');
      if (errC) throw errC;
      const lista = (cs || []).map((r) => r.valor).filter((c) => c && c.id)
        .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
        .slice(0, 20);
      return NextResponse.json({ ok: true, cortesias: lista, podeDesfazer: papel() === 'dona' });
    }

    // QUEM JÁ É CLIENTE, pra não digitar o telefone de novo.
    //
    // "A gente tem pessoas que já têm conta aqui, já vieram e cadastraram um
    // número. Eu vou ter que botar o número toda vez?" Ao escrever o nome (ou
    // o começo do telefone) na pulseira, a tela sugere quem já está em
    // Clientes; tocar preenche os dois. Só devolve com 2 letras (ou 4 números)
    // e no máximo 6, pra não ser um jeito de baixar a lista inteira.
    const buscaCliente = new URL(request.url).searchParams.get('clienteBusca');
    if (buscaCliente != null) {
      const sem = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const q = sem(txt(buscaCliente, 40));
      const dig = q.replace(/\D/g, '');
      const porNumero = dig.length >= 4 && dig.length >= q.replace(/\s/g, '').length - 3;
      if (!porNumero && q.length < 2) return NextResponse.json({ ok: true, achados: [] });
      const blobB = await lerPainel(sb);
      const achados = arr(blobB.clientes)
        .filter((c) => c && c.nome)
        .filter((c) => (porNumero ? String(c.telefone || '').replace(/\D/g, '').includes(dig) : sem(c.nome).includes(q)))
        .sort((a, b) => Number(sem(b.nome).startsWith(q)) - Number(sem(a.nome).startsWith(q)) || String(a.nome).localeCompare(String(b.nome)))
        .slice(0, 6)
        .map((c) => ({ nome: String(c.nome), telefone: telefoneValido(c.telefone) ? telefoneBonito(c.telefone) : '' }));
      return NextResponse.json({ ok: true, achados });
    }

    // O FIADO DE QUEM ESTÁ NA COMANDA — perguntado SÓ quando a tela precisa.
    //
    // Isto lê todas as vendas, e a tela das mesas se atualiza sozinha a cada
    // poucos segundos. Se viesse junto na volta normal, o app releria o
    // histórico inteiro de vendas dezenas de vezes por minuto pra mostrar um
    // número que só muda quando alguém paga. Então é uma pergunta à parte,
    // feita quando o nome é escrito ou a comanda é aberta.
    const nomeFiadoPedido = new URL(request.url).searchParams.get('fiadoDe');
    if (nomeFiadoPedido != null) {
      const nomePedido = txt(nomeFiadoPedido, 60);
      if (!nomePedido) return NextResponse.json({ ok: true, fiado: null });
      const blobF = await lerPainel(sb);
      const { data: vf, error: errF } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
      if (errF) throw errF;
      return NextResponse.json({ ok: true, fiado: situacaoFiado(nomePedido, arr(blobF.clientes), (vf || []).map((r) => r.valor)) });
    }

    if (new URL(request.url).searchParams.get('leve')) {
      const { data: cxLeve } = await sb.from('pdm_dados').select('valor').like('chave', 'caixa:%');
      return NextResponse.json({
        ok: true, leve: true, comandas,
        caixaAberto: (cxLeve || []).map((r) => r.valor).some((x) => x && x.aberto),
      });
    }

    const blob = await lerPainel(sb);
    const cardapioAtivo = (Array.isArray(blob.cardapio) ? blob.cardapio : []).filter((i) => i && i.ativo !== false);
    // Disponibilidade de cada item (via fichas técnicas + estoque), pra avisar o
    // garçom o que está em falta/acabando. disp = null quando não há ficha.
    const disp = disponibilidadeCardapio(cardapioAtivo, arr(blob.fichas), arr(blob.estoque));
    // O PREÇO QUE VAI PRA TELA DO GARÇOM JÁ VEM COM A PROMOÇÃO APLICADA.
    //
    // A tela não calcula happy hour. Ela recebe `preco` pronto, do mesmo
    // `precoAgora` que vai cobrar quando o item entrar na comanda. Se a tela
    // fizesse essa conta por conta própria, bastaria o relógio do iPad estar
    // adiantado dez minutos pra ela mostrar 9,99 e o servidor cobrar 12,00.
    //
    // `promoDe` é só o preço normal, riscado, pro garçom saber que é promoção
    // e poder falar isso pro cliente. A regra em si não desce pra tela.
    const cardapio = cardapioAtivo.map((i) => {
      const emPromo = promoValeAgora(i.promo);
      const { promo, ...resto } = i;
      return {
        ...resto,
        preco: precoAgora(i),
        ...(emPromo ? { promoDe: num(i.preco) } : {}),
        disp: disp[i.id] ? disp[i.id].disp : null,
      };
    });
    // Só os nomes dos clientes, pro seletor de "quem ficou devendo" no fiado.
    const clientes = (Array.isArray(blob.clientes) ? blob.clientes : []).filter((c) => !(c && c.semFiado) || papel() === 'dona').map((c) => (c && c.nome ? String(c.nome) : '')).filter(Boolean).sort((a, b) => a.localeCompare(b));
    // Itens do estoque (só nome/unidade, SEM custo/saldo) pro garçom registrar
    // perda/quebra sem ver os números do bar.
    const estoqueItens = (Array.isArray(blob.estoque) ? blob.estoque : [])
      .map((it) => ({ id: it.id, nome: it.nome, unidade: it.unidade || 'un', categoria: it.categoria || '' }))
      .filter((it) => it.id && it.nome)
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    // Tem caixa aberto? A tela avisa antes de fechar comanda sem caixa — venda
    // sem caixa fica de fora do turno e, por tabela, da receita do dia.
    const { data: cxRows } = await sb.from('pdm_dados').select('valor').like('chave', 'caixa:%');
    const caixaAberto = (cxRows || []).map((r) => r.valor).some((x) => x && x.aberto);
    // A ordem das categorias é a que a dona arrumou no Cardápio. Sem mandar
    // ela aqui, a tela do garçom voltaria a usar uma lista fixa própria — e
    // duas listas que precisam concordar sempre acabam discordando.
    const cardapioCategorias = Array.isArray(blob.cardapioCategorias) ? blob.cardapioCategorias : null;
    // O nome e a cidade do bar, pro topo da conta em PDF que vai pro cliente.
    const neg = lerNegocio(blob);
    const negocio = { nome: neg.nome || '', cidade: neg.cidade || '' };
    return NextResponse.json({ ok: true, comandas, cardapio, cardapioCategorias, mesasQtd: mesasDe(blob), modoComanda: modoDaCasa(blob), clientes, estoqueItens, caixaAberto, negocio });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar comandas.' }, { status: 500 });
  }
}

export async function POST(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  const acao = txt(body?.acao, 20);
  try {
    const sb = bancoDaSessao();

    // Configurar o nº de mesas do salão (só a dona). Preserva o resto do painel.
    if (acao === 'config') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona configura as mesas.' }, { status: 403 });
      // O MODO: abrir comanda por MESA (como sempre) ou por PULSEIRA (número, nome,
      // telefone e pessoas). Dá pra mandar só o modo, só a quantidade de mesas, ou os dois.
      const patch = {};
      if ('modoComanda' in (body || {})) {
        if (body.modoComanda !== 'mesa' && body.modoComanda !== 'pulseira') return NextResponse.json({ ok: false, erro: 'Modo inválido.' }, { status: 400 });
        patch.modoComanda = body.modoComanda;
      }
      if ('mesasQtd' in (body || {})) {
        const n = Math.floor(Number(body?.mesasQtd));
        if (!(n >= 1 && n <= 80)) return NextResponse.json({ ok: false, erro: 'Número de mesas inválido (1 a 80).' }, { status: 400 });
        patch.mesasQtd = n;
      }
      if (!Object.keys(patch).length) return NextResponse.json({ ok: false, erro: 'Nada pra configurar.' }, { status: 400 });
      await gravarPainelParcial(sb, patch);
      return NextResponse.json({ ok: true, ...patch });
    }

    // Abrir uma comanda numa mesa. Se a mesa já tem comanda aberta, devolve ela
    // (não duplica a mesa).
    // VENDA DE BALCÃO: entra, pede uma cerveja e vai embora.
    //
    // "Tem pessoas que entram no bar, pedem uma cerveja e vão embora. Isso
    // deveria contar como uma venda de uma comanda? Não deveria ser."
    //
    // Deveria contar como venda — é a comanda que tira a cerveja do estoque e
    // que pendura o fiado no nome de quem levou. Lançar como receita solta
    // deixaria a cerveja no estoque pra sempre e o CMV mentiria a favor dela.
    //
    // O que ela NÃO deveria ser é uma MESA. Abrir mesa pra uma long neck custa
    // seis toques, entope o grid e, pior, suja o "ticket médio por mesa": cada
    // cerveja de balcão entrava na conta como se fosse uma mesa que consumiu
    // pouco.
    //
    // Então o balcão é uma comanda que nasce e morre no mesmo pedido: nunca
    // chega a ser gravada como mesa aberta, mas passa inteira pelas travas do
    // fechamento — limite de fiado, baixa de estoque, caixa, avisos.
    if (acao === 'balcao') {
      const pedidos = Array.isArray(body?.itens) ? body.itens.slice(0, 40) : [];
      if (!pedidos.length) return NextResponse.json({ ok: false, erro: 'Escolhe o que foi vendido.' }, { status: 400 });
      const cardapio = await lerCardapio(sb);
      const itens = [];
      for (const ped of pedidos) {
        // Quantidade vem como repetição do mesmo item: é o que o merge já sabe
        // fazer, e evita um segundo jeito de dizer "três cervejas".
        const vezes = Math.max(1, Math.min(99, Math.floor(Number(ped?.qtd) || 1)));
        for (let k = 0; k < vezes; k++) {
          const m = montarItem(cardapio, ped);
          if (m.erro) return NextResponse.json({ ok: false, erro: m.erro }, { status: m.status });
          porNaLista(itens, m);
        }
      }
      // Quantas pessoas: o balcão assume 1 (entrou uma pessoa, bebeu, saiu), e
      // a tela deixa mudar quando é um casal. Isso mantém o "gasto por pessoa"
      // honesto — quem passou pelo bar, passou.
      const pessoas = Math.max(1, Math.min(99, Math.floor(Number(body?.pessoas) || 1)));
      const c = {
        id: uid(), mesa: '', balcao: true, persistida: false,
        status: 'aberta', pessoas, itens,
        // Taxa de serviço no balcão não existe: ninguém serviu a mesa de
        // ninguém. Fica desligada, e a tela nem mostra a opção.
        servico: false,
        nome: txt(body?.nome, 60),
        abertaEm: new Date().toISOString(), abertaPor: p,
      };
      const r = await fecharComanda(sb, c, { ...body, pessoas }, p);
      if (r.falhou) {
        const { falhou, status, ...resto } = r;
        return NextResponse.json({ ok: false, ...resto }, { status });
      }
      return NextResponse.json({ ok: true, venda: r.venda });
    }

    if (acao === 'abrir') {
      const pulseira = modoDaCasa(await lerPainel(sb)) === 'pulseira';
      const mesa = txt(body?.mesa, 20);
      if (!mesa) return NextResponse.json({ ok: false, erro: pulseira ? 'Informe o número da pulseira.' : 'Informe a mesa.' }, { status: 400 });
      const { data } = await sb.from('pdm_dados').select('valor').like('chave', PREFIXO + '%');
      const existente = (data || []).map((r) => r.valor).find((c) => c && c.status === 'aberta' && String(c.mesa) === String(mesa));
      // PULSEIRA É ÚNICA: se o número já está aberto, quase certo que foi digitado
      // errado — abrir "a mesma" devolvendo a comanda de outra pessoa seria cobrar
      // o consumo de um no nome do outro. Aqui avisa, e quem abriu escolhe.
      if (existente && pulseira) {
        return NextResponse.json({ ok: false, erro: `A pulseira ${mesa} já está aberta${existente.nome ? ` (${existente.nome})` : ''}. Confere o número da pulseira.`, pulseiraEmUso: true, comandaId: existente.id }, { status: 409 });
      }
      if (existente) return NextResponse.json({ ok: true, comanda: existente, jaExistia: true });
      // NA PULSEIRA, NOME E TELEFONE SÃO OBRIGATÓRIOS: é o que liga a pulseira a uma
      // pessoa que dá pra chamar depois (e pra cobrar o fiado, se for o caso).
      let nomeCliente = '';
      let telefone = '';
      if (pulseira) {
        nomeCliente = limparNome(txt(body?.nome, 60));
        if (nomeCliente.length < 2) return NextResponse.json({ ok: false, erro: 'Escreve o nome de quem pegou a pulseira.', faltaNome: true }, { status: 400 });
        telefone = telefoneValido(body?.telefone);
        if (!telefone) return NextResponse.json({ ok: false, erro: 'Escreve o telefone com DDD (10 ou 11 números).', faltaTelefone: true }, { status: 400 });
      }
      // QUANTAS PESSOAS — perguntado AQUI, na hora de abrir.
      //
      // "Preciso que ela seja obrigada a fazer na hora que anota a comanda,
      // depois ela não vai lembrar quantas pessoas tinha na mesa."
      //
      // Está certíssimo. A trava no fechamento garantia que o número existisse,
      // mas às duas da manhã ele vira chute — e chute anotado é pior que campo
      // vazio, porque tem cara de dado. Quem sabe quantos são é quem está na
      // mesa no momento em que as pessoas sentam.
      const pessoas = Math.floor(Number(body?.pessoas) || 0);
      if (!(pessoas >= 1 && pessoas <= 99)) {
        return NextResponse.json({ ok: false, erro: pulseira ? 'Diz quantas pessoas estão na comanda.' : 'Diz quantas pessoas sentaram nessa mesa.', faltaPessoas: true }, { status: 400 });
      }
      const comanda = { id: uid(), mesa, status: 'aberta', pessoas, itens: [], abertaEm: new Date().toISOString(), abertaPor: p, ...(pulseira ? { pulseira: true, nome: nomeCliente, telefone } : {}) };
      await gravarComanda(sb, comanda);
      return NextResponse.json({ ok: true, comanda });
    }

    // Salvar um nome novo na lista de clientes (usado quando fecha um fiado com
    // um nome que ainda não está cadastrado). Não duplica se já existir.
    if (acao === 'novoCliente') {
      const nome = txt(body?.nome, 60);
      if (!nome) return NextResponse.json({ ok: false, erro: 'Informe o nome.' }, { status: 400 });
      const norm = (s) => (s || '').trim().toLowerCase();
      const blob = await lerPainel(sb);
      const clientes = Array.isArray(blob.clientes) ? blob.clientes : [];
      if (clientes.some((cli) => norm(cli?.nome) === norm(nome))) {
        return NextResponse.json({ ok: true, jaExistia: true });
      }
      const novo = { id: uid(), nome, telefone: '', limite: '', bloquear: false };
      await gravarPainelParcial(sb, { clientes: [novo, ...clientes] });
      return NextResponse.json({ ok: true, cliente: novo });
    }

    // Registrar perda/quebra: o garçom (ou a dona) baixa um item do estoque por
    // perda (quebrou, congelou, estragou, venceu). Não vira venda nem toca no
    // caixa/DRE — é só ajuste do estoque, com o motivo no histórico do item.
    if (acao === 'perda') {
      const itemId = txt(body?.itemId, 40);
      const qtd = Number(body?.qtd);
      const motivo = (txt(body?.motivo, 40) || 'Perda');
      // QUEM. "Eu só quero poder saber quem pegou o que."
      const quem = limparNome(txt(body?.quem, 60));
      if (!itemId || !(qtd > 0)) return NextResponse.json({ ok: false, erro: 'Escolha o item e diga quanto se perdeu.' }, { status: 400 });
      // Consumo da casa sem nome não passa, nem por aqui. A trava vive nos dois
      // caminhos (item do estoque e produto do cardápio) porque a cerveja que a
      // equipe pega é item do estoque — era justamente ela que não tinha onde
      // ser lançada, e não adianta abrir a porta e deixar o nome de fora.
      if (motivo === 'Consumo da casa' && !quem) {
        return NextResponse.json({ ok: false, erro: 'Diz quem pegou — é pra isso que serve o consumo da casa.', faltaQuem: true }, { status: 400 });
      }
      const blob = await lerPainel(sb);
      const estoque = Array.isArray(blob.estoque) ? blob.estoque : [];
      let achou = false;
      const novos = estoque.map((it) => { if (it.id !== itemId) return it; achou = true; return aplicarMovimentoItem(it, 'saida', qtd, motivo + (quem ? ` · ${quem}` : '') + ' (atendimento)', undefined, { ...(quem ? { quem } : {}), por: p }); });
      if (!achou) return NextResponse.json({ ok: false, erro: 'Item não encontrado no estoque.' }, { status: 404 });
      await gravarPainelParcial(sb, { estoque: novos });
      try { await notificarEstoqueCritico(sb, estoque, novos); } catch (e) { /* push nunca quebra a baixa */ }
      try {
        const it = novos.find((x) => x.id === itemId);
        await notificarSaidaSemVenda(sb, {
          titulo: `${motivo}: ${limparNome(it?.nome)}`,
          descricao: `${qtd} ${it?.unidade || 'un'} · ${quem ? `${quem} · ` : ''}lançado pel${p === 'dona' ? 'a dona' : p === 'gerente' ? 'a gerência' : p === 'reservas' ? 'o diretor de criação' : 'o atendimento'}`,
          valor: qtd * num(it?.custo),
        });
      } catch (e) { /* push nunca quebra a baixa */ }
      return NextResponse.json({ ok: true });
    }

    // Cortesia: um produto do CARDÁPIO liberado de graça. Baixa os ingredientes
    // da ficha técnica (igual a uma venda), com motivo "Cortesia · <prato>". Não
    // vira venda nem toca no caixa/DRE — é só ajuste do estoque.
    if (acao === 'cortesia') {
      const cardapioId = txt(body?.cardapioId, 40);
      const qtd = Math.max(1, Math.floor(Number(body?.qtd) || 1));
      // Motivo: 'Cortesia' (padrão), 'Consumo da casa' ou 'Perda' — o drink que
      // caiu no chão, o prato que voltou. Vai no histórico e manda a baixa pra
      // categoria certa do resumo "Para onde foi".
      const motivoPedido = txt(body?.motivo, 30);
      const motivoBase = motivoPedido === 'Consumo da casa' ? 'Consumo da casa'
        : motivoPedido === 'Perda' ? 'Perda' : 'Cortesia';
      // QUEM PEGOU. No consumo da casa é o ponto da coisa: sem nome, o resumo
      // diz "saiu uma caipirinha" e ela continua sem saber de quem foi.
      const quem = limparNome(txt(body?.quem, 60));
      if (!cardapioId) return NextResponse.json({ ok: false, erro: 'Escolha o produto.' }, { status: 400 });
      // Consumo da casa SEM nome é o caso que ela pediu pra resolver: deixar
      // passar em branco devolveria o problema que motivou isto.
      if (motivoBase === 'Consumo da casa' && !quem) {
        return NextResponse.json({ ok: false, erro: 'Diz quem pegou — é pra isso que serve o consumo da casa.', faltaQuem: true }, { status: 400 });
      }
      const blob = await lerPainel(sb);
      const estoque = Array.isArray(blob.estoque) ? blob.estoque : [];
      const fichas = Array.isArray(blob.fichas) ? blob.fichas : [];
      const cardapio = Array.isArray(blob.cardapio) ? blob.cardapio : [];
      const ficha = fichas.find((f) => f.cardapioId === cardapioId);
      const prato = cardapio.find((c) => c.id === cardapioId)?.nome || motivoBase;
      if (!ficha || !Array.isArray(ficha.itens) || !ficha.itens.length) {
        return NextResponse.json({ ok: false, erro: `"${prato}" não tem ficha técnica, então não dá pra baixar os ingredientes. A dona precisa montar a ficha primeiro.` }, { status: 400 });
      }
      // O sabor escolhido (a fruta da caipirinha) não está na ficha: ele fica no
      // cardápio, e numa venda vira "extra". Aqui é igual — sem isso a fruta que
      // foi pro copo continuaria contada no estoque.
      const prod = cardapio.find((c) => c.id === cardapioId);
      const saborNome = txt(body?.sabor, 40);
      const extras = [];
      if (saborNome && Array.isArray(prod?.sabores)) {
        const sv = prod.sabores.find((x) => (x.nome || '').trim().toLowerCase() === saborNome.trim().toLowerCase());
        if (sv) for (const g of ingredientesDoSabor(sv)) extras.push({ estoqueId: g.estoqueId, qtd: g.qtd, unidade: g.unidade || '' });
      }

      const novoEstoque = estoque.slice();
      const nomeCompleto = saborNome ? `${prato} (${saborNome})` : prato;
      const motivo = `${motivoBase} · ${nomeCompleto}${quem ? ` · ${quem}` : ''}`;
      // O BILHETE DA BAIXA, pra poder desfazer.
      //
      // "Fui colocar uma Heineken como cortesia e acabei colocando 11, como
      // reverto isto?" — não revertia. Lançou, saiu do estoque, acabou.
      //
      // Guardo o que REALMENTE saiu de cada item, não o que eu pedi pra sair:
      // a baixa trava no zero (quem tem 5 e tira 11 fica com 0, não com -6).
      // Devolvendo o pedido em vez do tirado, o estoque sairia maior do que
      // era antes do erro — um conserto que estraga mais que o estrago.
      const idCortesia = uid();
      const baixas = [];
      let mudou = false;
      for (const ing of [...ficha.itens, ...extras]) {
        const idx = novoEstoque.findIndex((x) => x.id === ing.estoqueId);
        if (idx < 0) continue;
        const baixa = qtd * qtdNaUnidadeDoItem(ing.qtd, ing.unidade, novoEstoque[idx]);
        if (!(baixa > 0)) continue;
        const antes = num(novoEstoque[idx].saldo);
        novoEstoque[idx] = aplicarMovimentoItem(novoEstoque[idx], 'saida', baixa, motivo, undefined, { ...(quem ? { quem } : {}), por: p, produto: nomeCompleto, refCortesia: idCortesia });
        const saiu = Math.round((antes - num(novoEstoque[idx].saldo)) * 1000) / 1000;
        if (saiu > 0) baixas.push({ estoqueId: ing.estoqueId, qtd: saiu });
        mudou = true;
      }
      if (!mudou) return NextResponse.json({ ok: false, erro: 'Não achei ingredientes pra baixar (confira a ficha).' }, { status: 400 });
      await gravarPainelParcial(sb, { estoque: novoEstoque });
      // Uma linha por lançamento, fora do painel: o painel é lido inteiro a
      // cada abertura do app, e isto aqui é histórico que só a tela de
      // cortesia abre.
      try {
        await sb.from('pdm_dados').upsert([{
          chave: CORTESIA + idCortesia,
          valor: { id: idCortesia, ts: Date.now(), data: diaOperacional(), prato: nomeCompleto, qtd, motivo: motivoBase, quem, por: p, baixas },
        }]);
      } catch (e) { /* o histórico é um luxo; a baixa já aconteceu */ }
      try { await notificarEstoqueCritico(sb, estoque, novoEstoque); } catch (e) { /* push nunca quebra a baixa */ }
      try { await notificarSaidaSemVenda(sb, { titulo: `${motivoBase}: ${nomeCompleto}`, descricao: `${qtd} ${qtd === 1 ? 'unidade' : 'unidades'}${quem ? ` · ${quem}` : ''} · lançado pel${p === 'dona' ? 'a dona' : p === 'gerente' ? 'a gerência' : 'o atendimento'}` }); } catch (e) { /* push nunca quebra a baixa */ }
      return NextResponse.json({ ok: true, prato: nomeCompleto, quem, id: idCortesia });
    }

    // DESFAZER A BAIXA.
    //
    // "Acabei colocando 11, como reverto isto?" Devolve ao estoque exatamente
    // o que saiu, item por item, e tira o lançamento do histórico.
    //
    // SÓ A DONA. O atendimento lança cortesia, mas desfazer é apagar rastro de
    // saída de mercadoria — e isso tem dono. O mesmo motivo de só ela abrir
    // conta de fiado.
    if (acao === 'desfazerCortesia') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona desfaz um lançamento desses.' }, { status: 403 });
      const idAlvo = txt(body?.id, 40);
      if (!idAlvo) return NextResponse.json({ ok: false, erro: 'Faltou dizer qual lançamento.' }, { status: 400 });
      const { data: linhas, error: errLer } = await sb.from('pdm_dados').select('valor').eq('chave', CORTESIA + idAlvo);
      if (errLer) throw errLer;
      const reg = (linhas || [])[0]?.valor;
      if (!reg) return NextResponse.json({ ok: false, erro: 'Esse lançamento não está mais aqui.' }, { status: 404 });

      const blob = await lerPainel(sb);
      const estoque = arr(blob.estoque).slice();
      const motivoVolta = `Desfeito · ${reg.motivo} · ${reg.prato}`;
      let voltou = false;
      for (const b of arr(reg.baixas)) {
        const idx = estoque.findIndex((x) => x.id === b.estoqueId);
        if (idx < 0) continue;
        const q = num(b.qtd);
        if (!(q > 0)) continue;
        estoque[idx] = aplicarMovimentoItem(estoque[idx], 'entrada', q, motivoVolta, undefined, { por: p, produto: reg.prato, desfazCortesia: idAlvo });
        voltou = true;
      }
      if (voltou) await gravarPainelParcial(sb, { estoque });
      // A linha sai mesmo que não tenha sobrado item pra devolver (item
      // apagado do estoque depois): deixar o lançamento na lista com um
      // "desfazer" que não faz nada é pior que tirá-lo.
      await sb.from('pdm_dados').delete().eq('chave', CORTESIA + idAlvo);
      return NextResponse.json({ ok: true, voltou, prato: reg.prato, qtd: reg.qtd });
    }

    // Ações que mexem numa comanda existente: sempre lê -> altera -> grava
    // (read-modify-write), pra dois garçons na mesma mesa não apagarem o item
    // um do outro.
    const id = txt(body?.comandaId, 40);
    if (!id) return NextResponse.json({ ok: false, erro: 'Comanda não informada.' }, { status: 400 });
    const c = await lerComanda(sb, id);
    if (!c || c.status !== 'aberta') return NextResponse.json({ ok: false, erro: 'Comanda não encontrada ou já fechada.' }, { status: 404 });
    c.itens = Array.isArray(c.itens) ? c.itens : [];

    if (acao === 'add') {
      const m = montarItem(await lerCardapio(sb), body);
      if (m.erro) return NextResponse.json({ ok: false, erro: m.erro }, { status: m.status });
      porNaLista(c.itens, m);
      // A HORA DO ÚLTIMO PEDIDO. É o que o mapa de mesas usa pra pintar a
      // mesa que está há tempo sem pedir nada (amarela, depois vermelha).
      c.pedidoEm = new Date().toISOString();
      if (!(await atualizarComanda(sb, c))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: c });
    }

    if (acao === 'setQtd') {
      const itemId = txt(body?.itemId, 40);
      const qtd = Math.max(0, Math.floor(Number(body?.qtd) || 0));
      // Aumentar a quantidade ("mais um chopp") também é pedido novo.
      const antes = c.itens.find((it) => it.id === itemId);
      if (antes && qtd > (Number(antes.qtd) || 0)) c.pedidoEm = new Date().toISOString();
      c.itens = qtd <= 0 ? c.itens.filter((it) => it.id !== itemId) : c.itens.map((it) => (it.id === itemId ? { ...it, qtd } : it));
      if (!(await atualizarComanda(sb, c))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: c });
    }

    if (acao === 'remover') {
      const itemId = txt(body?.itemId, 40);
      c.itens = c.itens.filter((it) => it.id !== itemId);
      if (!(await atualizarComanda(sb, c))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: c });
    }

    // Infos da mesa: nome do cliente, nº de pessoas, observação. Só grava o que
    // vier no corpo (deixa o resto como estava).
    if (acao === 'infos') {
      if ('nome' in body) c.nome = txt(body?.nome, 60);
      if ('telefone' in body) { const t = telefoneValido(body.telefone); if (!t && String(body.telefone || '').trim()) return NextResponse.json({ ok: false, erro: 'Telefone inválido: escreve com DDD (10 ou 11 números).' }, { status: 400 }); c.telefone = t; }
      if ('obs' in body) c.obs = txt(body?.obs, 200);
      if ('pessoas' in body) { const n = Math.floor(Number(body?.pessoas)); c.pessoas = n >= 1 && n <= 99 ? n : 0; }
      if ('servico' in body) c.servico = !!body.servico; // taxa de 10% liga/desliga
      if (!(await atualizarComanda(sb, c))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: c });
    }

    // Fechar a conta: vira uma "venda do salão" (registro próprio, chave
    // venda:<id>) e libera a mesa. A venda é somada como receita no financeiro
    // da dona, sem entrar na lista que ela digita à mão (não tem risco de um
    // salvamento apagar o outro).
    // PAGAMENTO PARCIAL numa comanda que continua aberta.
    //
    // Mesa de cinco, uma pessoa vai embora mais cedo e paga a parte dela. Antes
    // só dava pra fechar a conta inteira — e aí ou a mesa toda ia embora, ou o
    // dinheiro dela ficava fora do sistema até o fim da noite.
    //
    // O parcial é dinheiro que já entrou: fica guardado na comanda e, quando
    // ela fechar, entra na venda junto com o resto. Assim o caixa soma tudo uma
    // vez só e nada aparece em dobro.
    if (acao === 'parcial') {
      const valor = Math.round((Number(body?.valor) || 0) * 100) / 100;
      if (!(valor > 0)) return NextResponse.json({ ok: false, erro: 'Informe quanto essa pessoa pagou.' }, { status: 400 });
      const forma = txt(body?.forma, 20) || 'Dinheiro';
      // Fiado não é pagamento parcial: fiado é dívida, e o caminho dela é o
      // fechamento com nome, limite e tudo mais. Deixar entrar aqui furaria
      // essas travas pela porta dos fundos.
      if (forma === 'Fiado') return NextResponse.json({ ok: false, erro: 'Fiado não entra como pagamento parcial — isso se resolve no fechamento da conta.' }, { status: 400 });

      const subtotal = totalDe(c);
      const servicoOn = c.servico !== false;
      const servicoVal = servicoOn ? Math.round(subtotal * 0.10 * 100) / 100 : 0;
      const totalBruto = Math.round((subtotal + servicoVal) * 100) / 100;
      const jaPago = somaParciais(c);
      if (jaPago + valor > totalBruto + 0.05) {
        return NextResponse.json({ ok: false, erro: `A conta está em ${brlS(totalBruto)} e já foi pago ${brlS(jaPago)}. Não dá pra receber mais ${brlS(valor)}.` }, { status: 400 });
      }

      const parcial = {
        id: uid(), forma, valor,
        quem: txt(body?.quem, 40) || '',
        em: new Date().toISOString(), por: p,
      };
      const atualizada = { ...c, parciais: [...arrP(c.parciais), parcial] };
      if (!(await atualizarComanda(sb, atualizada))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: atualizada, jaPago: Math.round((jaPago + valor) * 100) / 100 });
    }

    // Desfaz um pagamento parcial lançado errado.
    if (acao === 'desfazerParcial') {
      const parcialId = txt(body?.parcialId, 40);
      const antes = arrP(c.parciais);
      const depois = antes.filter((x) => x && x.id !== parcialId);
      if (depois.length === antes.length) return NextResponse.json({ ok: false, erro: 'Pagamento não encontrado.' }, { status: 404 });
      const atualizada = { ...c, parciais: depois };
      if (!(await atualizarComanda(sb, atualizada))) return JA_FECHOU();
      return NextResponse.json({ ok: true, comanda: atualizada, jaPago: somaParciais(atualizada) });
    }

    if (acao === 'fechar') {
      const r = await fecharComanda(sb, c, body, p);
      if (r.falhou) {
        const { falhou, status, ...resto } = r;
        return NextResponse.json({ ok: false, ...resto }, { status });
      }
      return NextResponse.json({ ok: true, venda: r.venda });
    }

    if (acao === 'cancelar') {
      const temConsumo = (c.itens || []).length > 0;
      if (temConsumo && p !== 'dona') return NextResponse.json({ ok: false, erro: 'Comanda com consumo: só a dona pode cancelar.' }, { status: 403 });
      const { error } = await sb.from('pdm_dados').delete().eq('chave', chaveDe(id));
      if (error) throw error;
      return NextResponse.json({ ok: true, cancelada: true });
    }

    return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao salvar comanda.' }, { status: 500 });
  }
}
