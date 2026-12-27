import { num, uid, todayISO } from './util';
import { qtdNaUnidadeDoItem, aplicarMovimentoItem, MAX_MOV, ehPorcionado, linhaDe, salvaDe, baixarDosFreezers } from './estoque';

// Os quatro primitivos moram em estoque.js, junto da baixa de venda que os usa.
// Reexportados aqui pra quem pensa em "porção" ter um lugar só pra olhar.
export { ehPorcionado, linhaDe, salvaDe, baixarDosFreezers };

// PORCIONAMENTO — do pacote fechado ao saco pronto pra fritar.
//
// O estoque sabia contar pacote fechado. Mas ninguém vende pacote fechado: o
// que atende a mesa é o SACO JÁ SEPARADO, e é ele que falta às onze da noite.
// Entre a caixa de 15 kg de carne e a porção que sai pro salão existe um
// trabalho — pesar e ensacar — que o sistema não enxergava. Por isso a cozinha
// só descobria a falta na hora de fritar, e a dona só descobria depois.
//
// São TRÊS lugares, e essa é a ideia toda:
//
//   ESTOQUE ........ o pacote fechado, ainda não separado
//   SALVA-VIDAS .... o freezer de trás, os sacos já separados de reserva
//   LINHA DE FRENTE  o freezer da boca do fogão, o que a noite come
//
// A venda come da LINHA DE FRENTE. Quando ela baixa do mínimo, alguém tem que
// ir no Salva-Vidas buscar. Quando o Salva-Vidas baixa do mínimo, alguém tem
// que SEPARAR. Quando não tem pacote pra separar, alguém tem que COMPRAR.
//
// Cada uma dessas três frases é uma pessoa diferente sendo avisada na hora
// certa — e é isso que o sistema passa a fazer sozinho.

// Quanto do item BRUTO sai por saco, já na unidade em que o bruto é contado.
// Ex.: saco de 400 g de batata, batata cadastrada em kg -> 0,4.
//
// A conversão é a MESMA que a ficha técnica usa. Uma segunda régua aqui seria
// uma segunda chance de divergir do custo — e o custo do saco tem que ser o
// mesmo, seja quem for que pergunte.
export function consumoPorSaco(item, bruto) {
  if (!ehPorcionado(item) || !bruto) return 0;
  const s = item.separar;
  const q = qtdNaUnidadeDoItem(num(s.gramas), s.unidade || 'g', bruto);
  return q > 0 ? q : 0;
}

// Separar produz saco INTEIRO: ninguem pesa dois terços de saco. Mas o que
// está DENTRO do freezer pode ser meio saco — a Favorita usa 200 g de um saco
// de 400 g, e os outros 200 g voltam pro freezer esperando a próxima. Então
// quem conta e quem carrega aceita fração; só quem fabrica é que não.
const inteiro = (v) => Math.max(0, Math.round(num(v)));

// O retrato de um produto porcionado: onde ele está, quanto falta em cada
// lugar, e a frase que diz o que fazer.
export function estadoDaPorcao(item, bruto) {
  const s = (item && item.separar) || {};
  const linha = linhaDe(item);
  const salva = salvaDe(item);
  const minLinha = inteiro(s.minLinha);
  const minSalva = inteiro(s.minSalva);
  const total = linha + salva;
  const alvo = minLinha + minSalva;

  // Quantos sacos levar do fundo pra frente — limitado pelo que existe no fundo.
  const faltaLinha = Math.max(0, minLinha - linha);
  const podeAbastecer = Math.min(faltaLinha, salva);

  // Quantos sacos separar pra fechar os DOIS mínimos. O alvo é a soma: separar
  // só até o mínimo da linha deixaria a reserva vazia, e a reserva existe
  // justamente pra ninguém ter que correr no meio do serviço.
  const precisaSeparar = Math.max(0, alvo - total);

  // Quantos sacos o pacote fechado ainda dá. Sem item bruto cadastrado não dá
  // pra afirmar nada — e `null` diz isso, enquanto `0` diria "acabou".
  const porSaco = consumoPorSaco(item, bruto);
  const rendeDoBruto = bruto && porSaco > 0 ? Math.floor(num(bruto.saldo) / porSaco) : null;
  const precisaComprar = rendeDoBruto == null ? 0 : Math.max(0, precisaSeparar - rendeDoBruto);

  // O saldo do item TEM que ser a soma dos dois freezers. Quando nao e, alguma
  // saida mexeu so no total — e a diferenca fica invisivel: o quadro le os
  // freezers, o card do estoque le o saldo, e os dois mostram numeros
  // diferentes sem nada explicando. Uma contagem resolve, mas so se alguem
  // souber que precisa contar.
  const saldo = num(item && item.saldo);
  const desencontro = Math.abs(saldo - total) > 0.001 ? cent(saldo - total) : 0;

  let nivel = 'ok';
  if (minLinha > 0 && linha <= 0) nivel = 'vazio';
  else if (linha < minLinha) nivel = 'critico';
  else if (salva < minSalva) nivel = 'atencao';

  return {
    id: item && item.id, nome: (item && item.nome) || '',
    linha, salva, total, minLinha, minSalva,
    faltaLinha, podeAbastecer, precisaSeparar,
    porSaco, rendeDoBruto, precisaComprar,
    saldo, desencontro,
    brutoNome: (bruto && bruto.nome) || '', brutoSaldo: bruto ? num(bruto.saldo) : null,
    brutoUnidade: (bruto && bruto.unidade) || '',
    pacote: bruto ? num(s.pacote) : 0,
    inteiro: oInteiro(bruto, num(s.pacote)),
    nivel,
    recado: recadoDaPorcao({ linha, minLinha, salva, minSalva, podeAbastecer, faltaLinha, precisaSeparar, rendeDoBruto, precisaComprar }),
    acao: acaoDaPorcao({ linha, minLinha, salva, minSalva, podeAbastecer, faltaLinha, desencontro }),
  };
}

// O QUE AINDA ESTÁ INTEIRO, do jeito que ela conta no freezer.
//
// "Eu precisava saber quantas carnes inteiras tem no freezer, que seria o nosso
// estoque de frios, e quantas tem no salva-vidas e na linha de frente." E: "vem
// batata frita, vem um pacote de 2 kg, a gente separa por 400 gramas."
//
// Batata se conta em PACOTE: 4,2 kg são 2 pacotes e 0,2 kg aberto. Carne se
// conta em quilo, porque cada peça tem um peso.
export function oInteiro(bruto, pacote) {
  if (!bruto) return { valor: '—', legenda: '' };
  const saldo = Math.max(0, num(bruto.saldo));
  const un = bruto.unidade || 'un';
  if (!(pacote > 0)) return { valor: q(saldo), unidade: un, legenda: '' };
  const cheios = Math.floor(saldo / pacote + 0.0005);
  const aberto = tresCasas(saldo - cheios * pacote);
  return {
    valor: q(cheios), unidade: '',
    legenda: `pacote${cheios === 1 ? '' : 's'} de ${q(pacote)} ${un}${aberto > 0 ? ` e ${q(aberto)} ${un} aberto` : ''}`,
  };
}

// Número do jeito que se lê em português. Meio saco é "0,5", nunca "0.5" —
// e num recado que alguém lê correndo, o ponto no lugar da vírgula é um
// tropeço a mais numa frase que precisa ser obedecida sem ser estudada.
const q = (v) => Number(num(v).toFixed(3)).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

// A frase que a cozinha lê. Tem que ser uma ORDEM com número, não um estado:
// "tem 2" faz pensar, "leva 3 do salva-vidas" faz levantar.
export function recadoDaPorcao(e) {
  if (e.linha < e.minLinha) {
    const ondeEstou = e.linha <= 0 ? 'A linha de frente ZEROU' : `A linha de frente tem ${q(e.linha)}`;
    if (e.podeAbastecer > 0 && e.podeAbastecer >= e.faltaLinha) {
      return `${ondeEstou}. Pega ${q(e.faltaLinha)} no Salva-Vidas e leva pra frente.`;
    }
    if (e.podeAbastecer > 0) {
      return `${ondeEstou}. Leva os ${q(e.podeAbastecer)} que tem no Salva-Vidas — e separa mais ${q(e.precisaSeparar)}.`;
    }
    return `${ondeEstou} e o Salva-Vidas está vazio. Separa ${q(Math.max(e.faltaLinha, e.precisaSeparar))} agora.`;
  }
  if (e.salva < e.minSalva) {
    const quanto = Math.max(1, e.precisaSeparar);
    if (e.precisaComprar > 0 && e.rendeDoBruto != null) {
      return e.rendeDoBruto > 0
        ? `Separa ${q(e.rendeDoBruto)} — é tudo que o pacote dá. Faltam ${q(e.precisaComprar)} e precisa comprar mais.`
        : `Precisa separar ${q(quanto)}, mas não tem pacote fechado. Avisa a Karen.`;
    }
    return `Separa ${q(quanto)} pro Salva-Vidas.`;
  }
  return '';
}

// QUAL DOS TRÊS BOTÕES É O DA VEZ.
//
// "Por que aqui pede pra levar pra linha de frente se já temos 5 na linha de
// frente?"
//
// Não pedia. O recado dizia "Separa 1 pro Salva-Vidas" — o fundo é que estava
// baixo, a frente estava cheia. Mas logo abaixo moravam três botões iguais
// (Separei · Levei pra frente · Contei), com o mesmo peso, e um deles
// contradizia a ordem que estava escrita acima. Quem lê correndo lê o botão.
//
// A sugestão nasce AQUI, do lado do recado e dos mesmos números, porque são a
// mesma decisão dita de dois jeitos. Calculada na tela, ela acabaria
// discordando da frase — e um painel que se contradiz é pior que um painel
// mudo: o mudo ninguém obedece por engano.
export function acaoDaPorcao(e) {
  if (e.linha < e.minLinha) {
    // Tem reserva que resolve? Então é carregar, não fabricar.
    return e.podeAbastecer > 0 && e.podeAbastecer >= e.faltaLinha ? 'abastecer' : 'separar';
  }
  if (e.salva < e.minSalva) return 'separar';
  // Nada faltando, mas os freezers discordam do saldo: contar é o que resolve.
  if (e.desencontro) return 'contar';
  return '';
}

// A ordem em que a cozinha deve olhar: primeiro o que para a venda hoje.
const PESO = { vazio: 0, critico: 1, atencao: 2, ok: 3 };

export function painelDasPorcoes(estoque = []) {
  const porId = new Map((estoque || []).map((it) => [it.id, it]));
  const lista = (estoque || [])
    .filter(ehPorcionado)
    .map((it) => estadoDaPorcao(it, porId.get(it.separar.brutoId) || null))
    .sort((a, b) => (PESO[a.nivel] - PESO[b.nivel]) || (a.nome || '').localeCompare(b.nome || ''));
  return {
    lista,
    // Contas prontas pro aviso, pra tela não ter que refazer nenhuma.
    aFazer: lista.filter((p) => p.nivel !== 'ok'),
    vazios: lista.filter((p) => p.nivel === 'vazio'),
    aSeparar: lista.filter((p) => p.precisaSeparar > 0),
    aComprar: lista.filter((p) => p.precisaComprar > 0),
  };
}

// Porções que nenhuma ficha técnica usa ainda.
//
// Só acusa quando NINGUÉM usa: nem o saco, nem o pacote de onde ele vem. Ficha
// que pede a batata solta já tira do saco na venda (ver repartirSaida); acusar
// essa era mandar mexer numa ficha que está certa.
export function porcoesSemFicha(estoque = [], fichas = []) {
  const usados = new Set();
  for (const f of fichas || []) {
    for (const i of ((f && f.itens) || [])) if (i && i.estoqueId) usados.add(i.estoqueId);
  }
  return (estoque || [])
    .filter((it) => ehPorcionado(it) && !usados.has(it.id) && !usados.has(it.separar.brutoId))
    .map((it) => ({ id: it.id, nome: it.nome || '' }));
}

// Fichas que usam o SACO e o PACOTE FECHADO ao mesmo tempo.
//
// O aviso de porção órfã pega quem esqueceu de trocar a ficha. Este pega o
// contrário: quem trocou e esqueceu de TIRAR a linha velha. As duas linhas
// convivendo fazem a comida sair duas vezes — uma quando a cozinha ensaca e
// outra quando a mesa pede — e o prato aparece na Margem custando quase o
// dobro do que custa.
//
// Nada disso dá erro na hora. É por isso que precisa de alguém apontando.
export function fichasComPacoteESaco(fichas = [], estoque = [], cardapio = []) {
  const porId = new Map((estoque || []).map((it) => [it.id, it]));
  const nomeProduto = new Map((cardapio || []).filter((c) => c && c.id).map((c) => [c.id, c.nome || '']));
  const achados = [];
  for (const f of fichas || []) {
    const itens = (f && Array.isArray(f.itens)) ? f.itens : [];
    const usados = new Set(itens.map((i) => i && i.estoqueId).filter(Boolean));
    for (const id of usados) {
      const saco = porId.get(id);
      if (!ehPorcionado(saco)) continue;
      if (!usados.has(saco.separar.brutoId)) continue;
      const bruto = porId.get(saco.separar.brutoId);
      achados.push({
        cardapioId: f.cardapioId,
        produto: nomeProduto.get(f.cardapioId) || '(produto sem nome)',
        saco: saco.nome || '',
        bruto: (bruto && bruto.nome) || '',
      });
    }
  }
  return achados;
}

// ---------------------------------------------------------------------------
// OS TRÊS MOVIMENTOS
// ---------------------------------------------------------------------------
// Todos devolvem objetos NOVOS e todos deixam RASTRO no histórico do item. O
// rastro é metade do pedido: "pra eu poder cobrar" só funciona se estiver
// escrito quem separou, quanto e quando — senão a conversa vira memória contra
// memória, e nessa ninguém ganha.

const tresCasas = (v) => Math.max(0, Math.round(num(v) * 1000) / 1000);
// Arredonda mantendo o SINAL: o desencontro pode ser pra baixo ou pra cima.
const cent = (v) => Math.round(num(v) * 1000) / 1000;

// Anexa o movimento no item. `saldoDepois` é lido do item JÁ mexido, pra linha
// do histórico bater com o que a tela mostra no mesmo instante.
const registrar = (item, mov) => ({
  ...item,
  atualizadoEm: todayISO(),
  movimentos: [
    { id: uid(), ...mov, saldoDepois: num(item.saldo), data: todayISO(), ts: Date.now() },
    ...(item.movimentos || []),
  ].slice(0, MAX_MOV),
});

const assina = (quem) => (quem ? ` — ${quem}` : '');

// SEPAREI: saiu do pacote fechado, entrou no Salva-Vidas. Mexe em DOIS itens ao
// mesmo tempo, e se o pacote não dá conta não mexe em nenhum dos dois.
//
// A baixa do pacote vai pelo caminho normal de saída (aplicarMovimentoItem), e
// não por uma conta escrita aqui: assim os lotes de validade continuam sendo
// comidos do mais velho pro mais novo, como em qualquer outra saída. Uma
// segunda conta própria aqui seria uma segunda chance de discordar da primeira.
//
// `usado` é quanto pesava a peça ANTES de limpar. O que não virou saco é gordura
// e nervo: sai do inteiro também, como perda. Sem isso ela lançava "Desperdício"
// à mão depois de ensacar, ou a carne limpa continuava aparecendo no freezer.
export function separarSacos(item, bruto, sacos, quem = '', usado = 0) {
  const n = inteiro(sacos);
  if (!ehPorcionado(item) || !bruto || n <= 0) return null;
  const porSaco = consumoPorSaco(item, bruto);
  if (!(porSaco > 0)) return null;
  const gasto = Math.round(n * porSaco * 1000) / 1000;
  const salva = salvaDe(item) + n;
  // O custo do saco não é um dado próprio dele: é uma fatia do pacote, e este é
  // o instante exato em que ela se define. Sem isto, o valor do estoque caía a
  // cada separação — o quilo saía do pacote e entrava num saco que valia zero.
  const custoBruto = num(bruto.custo);
  const custo = custoBruto > 0 ? Math.round(porSaco * custoBruto * 10000) / 10000 : num(item.custo);
  const comSacos = { ...item, salva, custo, saldo: tresCasas(linhaDe(item) + salva) };
  const limpeza = num(usado) > 0 ? tresCasas(num(usado) - gasto) : 0;
  let resto = aplicarMovimentoItem(bruto, 'saida', gasto, `Separado em ${n} × ${item.nome || 'porção'}${assina(quem)}`);
  if (limpeza > 0) resto = aplicarMovimentoItem(resto, 'saida', limpeza, `Perda na limpeza · ${n} × ${item.nome || 'porção'}${assina(quem)}`);
  return {
    item: registrar(comSacos, { tipo: 'porcao', qtd: n, motivo: `Separou ${n} — foi pro Salva-Vidas${assina(quem)}` }),
    bruto: resto,
    gasto,
    limpeza,
  };
}

// LEVEI PRA FRENTE: do Salva-Vidas pra Linha de Frente. O total não muda —
// mudou de freezer, não de quantidade.
export function abastecerLinha(item, sacos, quem = '') {
  if (!ehPorcionado(item)) return null;
  // Não dá pra levar o que não tem: leva o que existe e diz quantos foram.
  // Fração entra aqui porque o saco aberto também vai pra frente.
  const n = Math.min(tresCasas(sacos), salvaDe(item));
  if (n <= 0) return null;
  const linha = linhaDe(item) + n;
  const salva = salvaDe(item) - n;
  const movido = { ...item, linha, salva, saldo: tresCasas(linha + salva) };
  return {
    item: registrar(movido, { tipo: 'porcao', qtd: n, motivo: `Levou ${q(n)} do Salva-Vidas pra Linha de Frente${assina(quem)}` }),
    movidos: n,
  };
}

// CONTEI: a contagem física manda. É o único jeito de consertar o que a
// correria comeu sem ninguém apontar.
//
// `inteira`: quanto contou do que ainda está inteiro (null = não contou). Quem
// contou os TRÊS lugares já disse tudo: não tem o que descontar do pacote.
export function contarPorcao(item, linha, salva, quem = '', bruto = null, tirarDoPacote = false, inteira = null) {
  if (!ehPorcionado(item)) return null;
  // Arredondar aqui transformaria "quatro e meio" em cinco, e o sistema passaria
  // a jurar que tem um saco que não existe.
  const l = tresCasas(linha);
  const s = tresCasas(salva);
  const antes = `${q(linhaDe(item))}+${q(salvaDe(item))}`;
  const contado = { ...item, linha: l, salva: s, saldo: tresCasas(l + s) };
  delete contado.semSaldo;
  const out = {
    item: registrar(contado, { tipo: 'contagem', qtd: l + s, motivo: `Contagem dos freezers: ${q(l)} na frente, ${q(s)} no fundo (estava ${antes})${assina(quem)}` }),
  };
  // SACO A MAIS NA CONTAGEM = SACO QUE SAIU DO PACOTE.
  //
  // "Peguei um pacote e fiz 4 sacos de 400 g — não deveria diminuir no pacote?"
  // Deveria. Saco não nasce sozinho: se a contagem achou mais sacos do que o
  // sistema sabia, é porque alguém abriu o pacote e ensacou sem apertar
  // "Separei". Sem tirar do pacote, a mesma batata ficava contada duas vezes
  // (7,1 kg fechados + 1,6 kg em sacos).
  if (inteira != null && bruto) {
    out.bruto = aplicarMovimentoItem(bruto, 'contagem', tresCasas(inteira));
  } else if (tirarDoPacote && bruto) {
    const aMais = tresCasas(l + s) - tresCasas(linhaDe(item) + salvaDe(item));
    const porSaco = consumoPorSaco(item, bruto);
    if (aMais > 0 && porSaco > 0) {
      const gasto = Math.round(aMais * porSaco * 1000) / 1000;
      out.bruto = aplicarMovimentoItem(bruto, 'saida', gasto, `Separado em ${q(aMais)} × ${item.nome || 'porção'} (contagem)${assina(quem)}`);
      out.gasto = gasto;
      const custoBruto = num(bruto.custo);
      if (custoBruto > 0) out.item = { ...out.item, custo: Math.round(porSaco * custoBruto * 10000) / 10000 };
    }
  }
  return out;
}

// Quantos sacos a contagem achou A MAIS do que o sistema sabia — e quanto isso
// tira do pacote. A tela usa pra perguntar antes de confirmar.
export function sacosAMais(item, bruto, linha, salva) {
  if (!ehPorcionado(item) || !bruto) return { sacos: 0, gasto: 0 };
  const aMais = tresCasas(linha) + tresCasas(salva) - (linhaDe(item) + salvaDe(item));
  const porSaco = consumoPorSaco(item, bruto);
  if (!(aMais > 0) || !(porSaco > 0)) return { sacos: 0, gasto: 0 };
  return { sacos: Math.round(aMais * 1000) / 1000, gasto: Math.round(aMais * porSaco * 1000) / 1000 };
}
