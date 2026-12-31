// Lógica pura do estoque (sem React), pra ficar fácil de testar e reaproveitar
// no componente, no servidor (baixa ao fechar comanda) e na disponibilidade
// mostrada ao garçom.
import { num, limparNome, uid, todayISO, numQtd, diaOperacional, addDays } from './util';

export const UNIDADES = ['un', 'cx', 'fardo', 'pct', 'grf', 'kg', 'g', 'L', 'ml', 'saco', 'lata', 'dose'];
export const UNIDADES_CONTEUDO = ['ml', 'g', 'un']; // conteúdo por unidade: garrafa 1000 ml, saco 5000 g, pacote 50 un
// Quebrou e Congelou têm balde próprio no "Saiu sem vender".
export const MOTIVOS_SAIDA = ['Consumo da casa', 'Quebrou', 'Congelou', 'Desperdício', 'Vencido', 'Cortesia', 'Outro'];
// Quantos movimentos cada item guarda. Era 60, e num item de alto giro (gelo,
// chopp) isso cobria 2 ou 3 dias: cada venda gerava um movimento, e um sábado
// cheio sozinho estourava o limite. Aí o ritmo de consumo de 21 dias que avisa
// "está acabando" lia só metade do consumo e avisava tarde.
//
// Agora as baixas de venda do mesmo dia entram AGRUPADAS num movimento só (ver
// aplicarBaixasVendas), então 180 cobre uns 5 meses de histórico real sem
// inchar o banco.
export const MAX_MOV = 180;

// Nome comparável: sem acento, sem maiúscula, sem espaço sobrando. A nota do
// fornecedor escreve "Maracuja" e o estoque "Maracujá" — pra máquina eram dois
// produtos diferentes, e a compra não entrava.
export const chaveNome = (s) => limparNome(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const igualNome = (a, b) => chaveNome(a) === chaveNome(b);
export const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Um nome contém o outro como palavra inteira? "maracuja c/semente pct 1kg"
// contém "maracuja". Palavra inteira e 4 letras no mínimo, senão "uva" casaria
// com "luva" e "cha" com "chantilly".
const contemPalavra = (todo, parte) =>
  parte.length >= 4 && new RegExp(`(^|[^a-z0-9])${escaparRegex(parte)}([^a-z0-9]|$)`).test(todo);

// E quando as palavras estao TODAS la, mas embaralhadas?
//
// "coca cola zero" nao e pedaco contiguo de "coca cola lata zero 350ml" — tem
// um "lata" no meio. A regra de cima nao achava, a compra nao somava saldo, e
// o aviso de que nao somou durava trinta segundos na tela.
//
// Ninguem digita o nome do estoque inteiro ao comprar: digita o que identifica
// o produto. Entao vale tambem quando cada pedaco do que ela escreveu aparece
// no nome do item, em qualquer ordem.
const palavras = (s) => String(s || '').split(/[^a-z0-9]+/).filter(Boolean);
const contemTodasPalavras = (todo, parte) => {
  const alvo = palavras(parte);
  // Pelo menos uma palavra de verdade: so numero e medida ("350 ml") casaria
  // com meio estoque.
  if (!alvo.length || !alvo.some((w) => w.length >= 4)) return false;
  const tem = new Set(palavras(todo));
  return alvo.every((w) => tem.has(w));
};

// Qual item do estoque este produto comprado é?
//
// A nota do fornecedor vem com embalagem e peso grudados no nome —
// "Morango Fruta pct 1KG" — e o estoque tem só "Morango". Exigir o nome
// idêntico fazia a compra entrar em despesa e em contas a pagar, mas não somar
// nada no saldo: o produto simplesmente não existia pro sistema.
//
// Devolve null quando há empate (dois itens do estoque cabem no nome). Nesse
// caso é ela quem escolhe — chutar entre dois seria pior que não entrar.
export function sugerirItemEstoque(produto, estoque) {
  const alvo = chaveNome(produto);
  if (!alvo) return null;
  const itens = Array.isArray(estoque) ? estoque : [];
  const exato = itens.find((it) => it && chaveNome(it.nome) === alvo);
  if (exato) return { item: exato, exato: true };
  const cands = itens.filter((it) => {
    const n = chaveNome(it && it.nome);
    return !!n && (contemPalavra(alvo, n) || contemPalavra(n, alvo)
      || contemTodasPalavras(n, alvo) || contemTodasPalavras(alvo, n));
  });
  // Empate continua devolvendo null: casar com o item errado e pior do que nao
  // casar, porque o saldo errado ninguem vai conferir.
  if (cands.length !== 1) return null;

  // A PALAVRA QUE DISTINGUE DOIS PRODUTOS NAO PODE SER IGNORADA.
  //
  // "Coca Cola 310ml Zero" casava com o item "Coca Cola 310ml" — o nome do
  // item cabe inteiro dentro do que ela digitou, e sobra um "zero". Sobrar
  // "lata" ou "pct" nao muda nada; sobrar ZERO muda o produto, e a compra da
  // zero ia somar saldo na coca normal.
  //
  // O que diz se a palavra importa nao e uma lista minha de adjetivos: e o
  // proprio catalogo dela. Se "zero" aparece no nome de OUTRO item, entao ali
  // dentro ela separa produtos — e ignorar isso e escolher pela pessoa.
  const sobra = palavras(alvo).filter((w) => {
    if (w.length < 4 || /\d/.test(w)) return false;   // "pct", "1kg", "350ml"
    return !palavras(chaveNome(cands[0].nome)).includes(w);
  });
  if (sobra.length) {
    const separa = sobra.some((w) => itens.some((it) => it && it.id !== cands[0].id && palavras(chaveNome(it.nome)).includes(w)));
    if (separa) return null;
  }
  return { item: cands[0], exato: false };
}

// Onde esta compra vai cair no estoque. A ligação que ela escolheu na mão
// (estoqueId) manda sempre — foi ela que disse, não se discute.
export function resolverCompraNoEstoque(compra, estoque) {
  const itens = Array.isArray(estoque) ? estoque : [];
  const id = compra && compra.estoqueId;
  if (id === 'nenhum') return null;
  if (id) {
    const it = itens.find((x) => x && x.id === id);
    if (it) return { item: it, como: 'vinculo' };
  }
  const s = sugerirItemEstoque(compra && compra.produto, itens);
  return s ? { item: s.item, como: s.exato ? 'nome' : 'parecido' } : null;
}

// Grandezas conversíveis entre si (mesma família).
const MASSA = { g: 1, kg: 1000 };
const VOLUME = { ml: 1, l: 1000, L: 1000 };
function familia(u) { if (MASSA[u] != null) return 'massa'; if (VOLUME[u] != null) return 'volume'; return null; }
// Fator entre duas unidades da MESMA família (ou iguais). null se não dá.
function fatorMesmaFamilia(de, para) {
  if (de && para && de === para) return 1;
  const fd = familia(de), fp = familia(para);
  if (fd && fd === fp) { const base = fd === 'massa' ? MASSA : VOLUME; return base[de] / base[para]; }
  return null;
}

// Converte uma quantidade da RECEITA (qtd + unidade) para a unidade do ITEM de
// estoque. Trata o "conteúdo por unidade": ex.: a receita pede 50 ml e o item é
// uma garrafa de 1000 ml -> 50/1000 = 0,05 garrafa. Se nada casa, usa direto.
export function qtdNaUnidadeDoItem(qtd, unidadeReceita, item) {
  // numQtd, não num: isto é QUANTIDADE, e os dois leem o ponto diferente.
  // "0.385" kg de camarão virava 385 kg com num() (que trata 3 casas como
  // separador de milhar), e o custo do prato explodia — o produto aparecia no
  // prejuízo sem motivo. A tela da ficha já valida com essa mesma régua.
  const q = numQtd(qtd);
  if (q <= 0) return 0;
  const uItem = item?.unidade;
  // O SACO SEPARADO JÁ DIZ QUANTO TEM DENTRO.
  //
  // Um item porcionado carrega "cada saco leva 300 g" em `separar`. Isso é a
  // mesma informação que o "conteúdo por unidade", só escrita noutro campo —
  // e sem ligar os dois, uma ficha pedindo "100 g" de "Carne 300g" caía no
  // chute do fim da função e baixava CEM SACOS.
  //
  // O conteúdo explícito manda, se ela tiver preenchido os dois: foi ela que
  // digitou, e o campo existe justamente pra mandar.
  const sep = item && item.separar;
  const temConteudoProprio = num(item?.conteudo) > 0 && !!item?.conteudoUnid;
  const conteudo = temConteudoProprio ? num(item.conteudo)
    : (sep && num(sep.gramas) > 0 ? num(sep.gramas) : 0);
  const uConteudo = temConteudoProprio ? item.conteudoUnid
    : (sep && num(sep.gramas) > 0 ? (sep.unidade || 'g') : undefined);

  // 0) EMBALAGEM DE CONTÁVEIS: o item é um pacote e o conteúdo diz quantos
  // vêm dentro, na MESMA palavra de unidade ("pacote de 50 un").
  //
  // Isto vem antes do caminho direto porque "un" casa com "un" e o direto
  // devolveria o PACOTE INTEIRO: a folha de alumínio passava a custar os
  // R$ 11,90 do pacote de 50, e o prato aparecia com 793% de CMV. O texto de
  // ajuda da tela sempre prometeu que isso funcionava; era o código que não
  // cumpria, e sem nem sinalizar — a conversão se dizia "direta".
  //
  // A regra é estreita de propósito: só vale quando a unidade do item NÃO tem
  // grandeza (un, cx, pct — onde "conteúdo" só pode querer dizer embalagem) e
  // o conteúdo está escrito nessa mesma palavra. Em kg/L a aritmética manda,
  // e conteúdo que briga com ela é erro, não embalagem.
  if (conteudo > 0 && uConteudo && uConteudo === uItem && familia(uItem) == null
      && fatorMesmaFamilia(unidadeReceita, uConteudo) != null) {
    return (q * fatorMesmaFamilia(unidadeReceita, uConteudo)) / conteudo;
  }

  // 1) mesma unidade / mesma grandeza (kg<->g, L<->ml)
  const direto = fatorMesmaFamilia(unidadeReceita, uItem);
  if (direto != null) return q * direto;
  // 2) via "conteúdo por unidade" (ex.: 50 ml numa garrafa de 1000 ml)
  if (conteudo > 0 && uConteudo) {
    const fator = fatorMesmaFamilia(unidadeReceita, uConteudo);
    if (fator != null) return (q * fator) / conteudo;
  }
  // 3) sem conversão conhecida: assume mesma unidade
  return q;
}

// CINCO CASAS, E NÃO TRÊS.
//
// A porção leva 48 ml de óleo e o balde tem 14 litros: são 0,00343 balde. Com
// três casas virava 0,003 — a cada venda, 12% do óleo ficava pra trás; e o que
// pedisse menos de meio milésimo não saía nunca. A tela continua mostrando três.
const cincoCasas = (v) => Math.round(num(v) * 100000) / 100000;

// Quantos "pratos/taças" a ficha rende com o estoque atual: o menor entre todos
// os ingredientes (o que trava primeiro). Ingredientes não cadastrados são
// ignorados. Retorna 0 se a ficha estiver vazia.
// Quantos sacos o pacote fechado de um item porcionado ainda daria.
//
// O saldo de um saco conta só o que já está ensacado. Mas a caixa de carne na
// prateleira também é carne: antes do porcionamento ela contava (a ficha
// apontava pro pacote), e deixar de contar agora seria o sistema dizer que
// acabou o que está bem ali. O que muda é que alguém precisa pesar primeiro —
// e é isso que a tela diz, em vez de esconder.
function sacosNoPacote(item, byId) {
  if (!ehPorcionado(item)) return 0;
  const bruto = byId.get(item.separar.brutoId);
  if (!bruto) return 0;
  const porSaco = qtdNaUnidadeDoItem(num(item.separar.gramas), item.separar.unidade || 'g', bruto);
  if (!(porSaco > 0)) return 0;
  return Math.floor(num(bruto.saldo) / porSaco);
}

// O contrário: a ficha pede a carne solta e a carne já está ensacada. Quanto os
// sacos separados deste item somam, na unidade DELE.
function noFreezer(item, byId) {
  if (!item || ehPorcionado(item)) return 0;
  let soma = 0;
  for (const s of byId.values()) {
    if (!s || !ehPorcionado(s) || s.separar.brutoId !== item.id) continue;
    if (!conversaoDaReceita(s.separar.unidade || 'g', item).ok) continue;
    soma += num(s.saldo) * qtdNaUnidadeDoItem(num(s.separar.gramas), s.separar.unidade || 'g', item);
  }
  return cincoCasas(soma);
}

// Quanto do item dá pra usar numa receita: o que está pronto MAIS o que o
// pacote fechado ainda rende (ou o que já está ensacado, se a ficha pede solto).
function disponivelPraFicha(item, byId) {
  return num(item.saldo) + sacosNoPacote(item, byId) + noFreezer(item, byId);
}

export function podeProduzir(fichaItens, estoque) {
  const byId = new Map((estoque || []).map((it) => [it.id, it]));
  let min = Infinity;
  for (const ing of fichaItens || []) {
    const it = byId.get(ing.estoqueId);
    if (!it) continue;
    const precisa = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it);
    if (precisa <= 0) continue;
    const possivel = Math.floor(disponivelPraFicha(it, byId) / precisa);
    if (possivel < min) min = possivel;
  }
  return min === Infinity ? 0 : Math.max(0, min);
}

// Detalha o "rende": pra cada ingrediente, quantas doses o saldo atual dá, e
// aponta o GARGALO (o que trava primeiro). Assim a dona vê exatamente qual
// ingrediente está segurando a produção. Ingredientes sem item no estoque
// entram como faltando (semItem).
export function detalheProducao(fichaItens, estoque) {
  const byId = new Map((estoque || []).map((it) => [it.id, it]));
  const linhas = [];
  for (const ing of fichaItens || []) {
    const it = byId.get(ing.estoqueId);
    if (!it) { linhas.push({ estoqueId: ing.estoqueId, nome: '(item removido)', possivel: 0, semItem: true }); continue; }
    const precisa = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it);
    // `prontos` é o que sai sem ninguém trabalhar; `aSeparar` é o que ainda
    // precisa ser pesado e ensacado. Somados dão o teto de verdade — mas a
    // tela mostra os dois, porque são coisas diferentes pra quem está no salão.
    const prontos = precisa > 0 ? Math.floor(cincoCasas(num(it.saldo) + noFreezer(it, byId)) / precisa) : Infinity;
    const aSeparar = precisa > 0 ? Math.floor(sacosNoPacote(it, byId) / precisa) : 0;
    const possivel = prontos === Infinity ? Infinity : prontos + aSeparar;
    linhas.push({ estoqueId: ing.estoqueId, nome: it.nome, possivel, prontos, aSeparar, saldo: num(it.saldo), unidade: it.unidade, aGosto: precisa <= 0 });
  }
  const contam = linhas.filter((l) => l.possivel !== Infinity);
  const rende = contam.length ? Math.max(0, Math.min(...contam.map((l) => l.possivel))) : 0;
  const gargalo = contam.length ? contam.reduce((a, b) => (b.possivel < a.possivel ? b : a)) : null;
  return { rende, gargalo, linhas };
}

// COMO a quantidade da receita vira quantidade do item — e, principalmente, se
// ela virou POR CHUTE.
//
// qtdNaUnidadeDoItem tem um último recurso: quando não conhece a conversão,
// "assume mesma unidade" e devolve a quantidade crua. Isso é silencioso e é a
// armadilha mais cara do sistema: uma receita que pede 300 ml de açaí, num item
// cadastrado como POTE (sem dizer quantos ml tem o pote), vira 300 POTES — e um
// prato de R$ 30 passa a custar vinte e um mil reais.
//
// O TAMANHO DA EMBALAGEM JÁ ESTÁ ESCRITO NO NOME DO ITEM.
//
// "Xarope Monin 700ml" numa ficha que pede 30 ml virou R$ 1.797,00 — trinta
// GARRAFAS, porque o cadastro não dizia que a garrafa tem 700 ml. E o aviso
// vermelho mandava ela ir no Estoque preencher o conteúdo.
//
// Só que o nome diz 700ml. Está na cara dela, na mesma tela. Cobrar que a dona
// do bar digite num campo uma informação que ela já digitou no nome do item é
// o app empurrando o próprio serviço pra quem usa.
//
// O cadastro dela é todo assim: "Gin Kalvelage 1L", "Morango Fruta pct 1KG",
// "Sprite mini 200ml", "Gelo 3kg", "Óleo de algodão 14,5L".
//
// Devolve já na sub-unidade que o conteúdo usa (L→ml, kg→g), que é como
// UNIDADES_CONTEUDO guarda. Null quando o nome não diz nada — ler "12 anos" de
// um whisky como doze de alguma coisa seria trocar um erro por outro.
const RE_TAMANHO = /(\d+(?:[.,]\d+)?)\s*(ml|l|kg|g)\b/gi;
export function tamanhoNoNome(nome) {
  const s = String(nome || '');
  let m, ultimo = null;
  RE_TAMANHO.lastIndex = 0;
  while ((m = RE_TAMANHO.exec(s)) != null) ultimo = m;
  if (!ultimo) return null;
  const q = numQtd(ultimo[1]);
  if (!(q > 0)) return null;
  const u = ultimo[2].toLowerCase();
  if (u === 'l') return { qtd: q * 1000, unid: 'ml', comoEstaEscrito: ultimo[0].trim() };
  if (u === 'kg') return { qtd: q * 1000, unid: 'g', comoEstaEscrito: ultimo[0].trim() };
  return { qtd: q, unid: u, comoEstaEscrito: ultimo[0].trim() };
}

// O tamanho do nome serve pra ESTA receita? Só oferece quando resolve de
// verdade: nome em ml não conserta ficha que pede grama — peso e volume são
// coisas diferentes, e preencher ali faria o custo mentir de outro jeito.
export function tamanhoQueResolve(unidadeReceita, item) {
  if (!item || conversaoDaReceita(unidadeReceita, item).ok) return null;
  const t = tamanhoNoNome(item.nome);
  if (!t) return null;
  return fatorMesmaFamilia(String(unidadeReceita || ''), t.unid) != null ? t : null;
}

// Aqui o chute deixa de ser silencioso: devolve ok=false e diz por quê.
export function conversaoDaReceita(unidadeReceita, item) {
  const u = String(unidadeReceita || '');
  if (fatorMesmaFamilia(u, item?.unidade) != null) return { ok: true, via: 'direto' };
  const conteudo = num(item?.conteudo);
  const uc = item?.conteudoUnid;
  if (conteudo > 0 && uc && fatorMesmaFamilia(u, uc) != null) return { ok: true, via: 'conteudo' };
  // O SACO SEPARADO tambem diz quanto tem dentro, so que em `separar`.
  //
  // qtdNaUnidadeDoItem ja converte por ali — "100 g" de um saco de 300 g da um
  // terco. Este diagnostico nao sabia, e acusava o item de estar sem conversao:
  // um alarme vermelho mandando ela "arrumar" o que ja estava certo. E o
  // conserto sugerido (trocar a unidade do item pra g) quebraria os dois
  // freezers, os minimos e a contagem inteira.
  const sep = item && item.separar;
  if (sep && num(sep.gramas) > 0 && fatorMesmaFamilia(u, sep.unidade || 'g') != null) {
    return { ok: true, via: 'porcao' };
  }
  return {
    ok: false,
    via: 'chute',
    // Diferencia "faltou preencher o conteúdo" de "o conteúdo está numa
    // grandeza que não casa" — o conserto é diferente em cada caso.
    temConteudo: conteudo > 0 && !!uc,
    conteudoUnid: uc || '',
    // A regra que resolve TODOS os casos, e a única que dá pra dizer sem
    // saber o produto: o conteúdo só serve se estiver na mesma medida que a
    // receita pede. Item em litro com receita em grama não se resolve
    // preenchendo mililitro — peso e volume são coisas diferentes, e o
    // conteúdo teria que estar em grama ("1 litro pesa tantos gramas").
    precisaConteudoEm: u,
  };
}

// O CUSTO DO SACO SEPARADO SAI DO PACOTE BRUTO.
//
// "Carne 300g" e "Batata 400g" não são coisas que ela compra: são o quilo da
// carne e a caixa de batata, porcionados pra linha de frente e pra salva-vidas.
// O custo deles é uma fatia do bruto e tem que andar junto com ele — chegou
// nota nova da carne, o saco já custa o preço novo. Antes o saco guardava o
// custo digitado um dia, a ficha da Favorita acusava "sem custo: Carne 300g,
// Batata 400g" e o prato saía com o custo por baixo.
//
// A CONVERSÃO PRECISA SER REAL. Se o bruto está em "caixa" sem dizer quantos
// kg vêm dentro, pedir "400 g" dele devolve 400 — e o saco passaria a custar
// 400 CAIXAS (a Batata Frita Clássica já apareceu custando R$ 2.484,36 assim).
// Nesse caso NÃO deriva: fica o custo que o saco tinha, e o motivo vai pra
// tela dizer o que falta preencher.
export function custoDoSaco(item, brutoPorId) {
  if (!ehPorcionado(item)) return { derivavel: false };
  const bruto = brutoPorId instanceof Map ? brutoPorId.get(item.separar.brutoId) : null;
  if (!bruto || bruto.id === item.id) return { derivavel: false, motivo: 'sem-bruto' };
  const un = item.separar.unidade || 'g';
  if (!conversaoDaReceita(un, bruto).ok) return { derivavel: false, motivo: 'sem-conversao', bruto };
  const porSaco = qtdNaUnidadeDoItem(num(item.separar.gramas), un, bruto);
  if (!(porSaco > 0)) return { derivavel: false, motivo: 'sem-conversao', bruto };
  if (!(num(bruto.custo) > 0)) return { derivavel: false, motivo: 'bruto-sem-custo', bruto };
  return { derivavel: true, custo: Math.round(porSaco * num(bruto.custo) * 10000) / 10000, bruto };
}

// A lista inteira com o custo dos sacos separados já derivado do bruto.
// Devolve a MESMA lista (mesma referência) quando nada mudou.
export function derivarCustosDosSacos(itens) {
  if (!Array.isArray(itens) || !itens.length) return itens;
  const porId = new Map(itens.map((it) => [it && it.id, it]));
  let mudou = false;
  const novo = itens.map((it) => {
    const r = custoDoSaco(it, porId);
    if (!r.derivavel || Math.abs(r.custo - num(it.custo)) < 0.00005) return it;
    mudou = true;
    return { ...it, custo: r.custo };
  });
  return mudou ? novo : itens;
}

// "1 litro contém 5000 ml" é impossível: 1 litro são 1000 ml.
//
// Quando o conteúdo está na MESMA família da unidade do item, dá pra conferir
// a aritmética — e conferir importa, porque um conteúdo contraditório fica
// guardado em silêncio e volta a morder quando alguém muda a unidade da ficha.
export function conteudoContradiz(item) {
  // Unidade sem grandeza (un, cx, pct) com conteúdo na mesma palavra é a
  // EMBALAGEM: "1 pacote contém 50 un" está certo e é justamente pra isso que
  // o campo serve. Só em kg/L a aritmética manda.
  if (familia(item?.unidade) == null) return null;
  const f = fatorMesmaFamilia(item?.conteudoUnid, item?.unidade);
  if (f == null) return null;
  const conteudo = num(item?.conteudo);
  if (!(conteudo > 0)) return null;
  const equivale = conteudo * f;
  if (Math.abs(equivale - 1) < 0.0001) return null; // bate certinho
  return {
    equivale: Math.round(equivale * 1000) / 1000,
    certo: Math.round((1 / f) * 1000) / 1000,
    unidade: item.unidade,
    conteudoUnid: item.conteudoUnid,
  };
}

// Varre TODAS as fichas atrás do chute de unidade.
//
// Devolve um produto por linha, com os ingredientes problemáticos e quanto
// cada um está inflando o custo do prato. Ordena pelo estrago em reais: é por
// onde consertar rende mais.
export function fichasComUnidadeSolta(fichas = [], estoque = [], cardapio = []) {
  const porId = new Map((estoque || []).map((it) => [it.id, it]));
  const doCardapio = new Map((cardapio || []).filter((c) => c && c.id).map((c) => [c.id, c]));
  const saida = [];
  for (const f of (fichas || [])) {
    if (!f || !f.cardapioId || !Array.isArray(f.itens)) continue;
    const problemas = [];
    for (const ing of f.itens) {
      const it = porId.get(ing && ing.estoqueId);
      if (!it) continue;
      const q = numQtd(ing.qtd);
      if (!(q > 0)) continue; // ingrediente "a gosto" não converte nada
      const c = conversaoDaReceita(ing.unidade, it);
      if (c.ok) continue;
      problemas.push({
        estoqueId: it.id,
        nome: it.nome,
        qtd: q,
        unidadeReceita: String(ing.unidade || '') || '(sem unidade)',
        unidadeItem: it.unidade || 'un',
        temConteudo: c.temConteudo,
        conteudoUnid: c.conteudoUnid,
        precisaConteudoEm: c.precisaConteudoEm,
        // O que este ingrediente está somando no custo do prato, com o chute.
        custoGerado: Math.round(q * num(it.custo) * 100) / 100,
      });
    }
    if (!problemas.length) continue;
    const c = doCardapio.get(f.cardapioId);
    problemas.sort((a, b) => b.custoGerado - a.custoGerado);
    saida.push({
      cardapioId: f.cardapioId,
      produto: (c && c.nome) || '(produto removido do cardápio)',
      preco: num(c && c.preco),
      problemas,
      custoGerado: Math.round(problemas.reduce((s, p) => s + p.custoGerado, 0) * 100) / 100,
    });
  }
  return saida.sort((a, b) => b.custoGerado - a.custoGerado);
}

// Os insumos culpados, do pior pro menos pior, sem repetir.
//
// Um item de estoque mal cadastrado costuma estragar VÁRIAS fichas de uma vez
// (o açaí aparece em toda tigela do cardápio). Consertar o item conserta todas,
// então é esta a lista que vale seguir — não a de produtos.
// O CUSTO DA NOTA BRIGANDO COM O CUSTO DO ITEM.
//
// O CMV nao usa o custo cadastrado no item: ele reconstroi o custo de cada mes
// pelas notas daquele mes, pra cada mes sair com o preco da epoca. Isso e o
// certo — mas criou um buraco: passou a existir um segundo custo, que ela nao
// via em lugar nenhum.
//
// Foi o que aconteceu com o chopp. O item dizia R$ 11,50 o litro (barril de
// R$ 345 dividido por 30). A nota estava lancada como "1 x R$ 345" sem dizer
// que o barril tem 30 L, entao a nota afirmava R$ 345 o LITRO. O CMV usou o da
// nota, o chopp apareceu custando trinta vezes mais, e a categoria inteira foi
// pra 218% — sem nenhuma tela mostrando de onde vinha o numero.
//
// Diferenca grande entre os dois quase sempre e embalagem faltando na compra.
// Por isso a lista vem com as notas sem embalagem junto: e nelas que se mexe.
export function comprasComCustoEstranho(estoque = [], compras = [], fator = 3) {
  const idx = indexarCompras(compras);
  const saida = [];
  for (const it of (estoque || [])) {
    if (!it || !it.nome) continue;
    const custoItem = num(it.custo);
    if (!(custoItem > 0)) continue; // sem custo cadastrado nao ha com o que brigar
    const doItem = idx.get(chaveNome(it.nome)) || [];
    if (!doItem.length) continue;
    const custoCompras = custoPelasCompras(it, doItem);
    if (custoCompras == null || !(custoCompras > 0)) continue;

    const vezes = custoCompras > custoItem ? custoCompras / custoItem : custoItem / custoCompras;
    // Exatamente no fator ainda passa — mesma regua do custo impossivel na
    // engenharia de cardapio, pra as duas telas nao discordarem na fronteira.
    if (!(vezes > fator)) continue;

    // As notas que provavelmente causaram: sem dizer o que vem na embalagem.
    const semEmbalagem = doItem
      .filter((c) => !(numQtd(c && c.conteudo) > 0) || !(c && c.conteudoUnid))
      .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));

    saida.push({
      estoqueId: it.id,
      nome: it.nome,
      unidade: it.unidade || 'un',
      custoItem: Math.round(custoItem * 100) / 100,
      custoCompras: Math.round(custoCompras * 100) / 100,
      vezes: Math.round(vezes * 10) / 10,
      // Pra cima: a nota diz que custa mais. Quase sempre embalagem faltando.
      notaMaisCara: custoCompras > custoItem,
      semEmbalagem: semEmbalagem.length,
      totalNotas: doItem.length,
      ultimaSemEmbalagem: semEmbalagem.length ? String(semEmbalagem[0].data || '') : '',
    });
  }
  // O maior disparate primeiro: e o que mais enverga o CMV.
  return saida.sort((a, b) => b.vezes - a.vezes);
}

export function insumosComUnidadeSolta(fichas = [], estoque = [], cardapio = []) {
  const m = new Map();
  for (const linha of fichasComUnidadeSolta(fichas, estoque, cardapio)) {
    for (const p of linha.problemas) {
      const g = m.get(p.estoqueId) || { ...p, produtos: [], custoGerado: 0 };
      g.produtos.push(linha.produto);
      g.custoGerado = Math.round((g.custoGerado + p.custoGerado) * 100) / 100;
      m.set(p.estoqueId, g);
    }
  }
  return [...m.values()].sort((a, b) => b.custoGerado - a.custoGerado);
}

// Custo de uma ficha técnica: soma o custo de cada ingrediente (quantidade da
// receita convertida pra unidade do item × custo unitário do item de estoque).
// `completo=false` se algum ingrediente não tem item/custo cadastrado (custo
// sai subestimado). Serve pra calcular a margem de cada produto do cardápio.
export function custoDaFicha(fichaItens, estoque) {
  // O saco separado custa o que o bruto custa — derivado aqui, na hora de ler,
  // pra TODA tela concordar (Preço Certo, Margem, Fichas, planilha do analista).
  const lista = derivarCustosDosSacos(estoque || []);
  const byId = new Map((lista || []).map((it) => [it.id, it]));
  let custo = 0;
  let completo = true;
  // QUAIS ingredientes estão sem custo, não só "algum".
  //
  // A tela dizia "algum ingrediente da ficha está sem custo" e parava aí. Ela
  // olhou a Favorita, sabia que paga R$ 48 no quilo da carne, viu R$ 12,39 de
  // custo total e não tinha como descobrir qual item estava furado. Aviso que
  // não diz onde é só um incômodo.
  const faltando = [];
  // CUSTO LINHA A LINHA, e quais linhas estão num chute de conversão.
  //
  // A tela mostrava um custo só. Quando a Batata Frita Clássica apareceu
  // custando R$ 2.484,36, nem ela nem eu tínhamos como ver QUAL ingrediente
  // trouxe o absurdo — foram quarenta minutos de caça pra achar o que esta
  // lista mostraria num relance.
  const detalhe = [];
  const chutes = [];
  for (const ing of fichaItens || []) {
    const it = byId.get(ing.estoqueId);
    if (!it) { completo = false; faltando.push('(item removido do estoque)'); continue; }
    const c = num(it.custo);
    if (!(c > 0)) {
      completo = false;
      // Saco separado sem custo: diz O QUE falta, que é quase sempre o bruto.
      const sc = custoDoSaco(it, byId);
      let por = '';
      if (sc.motivo === 'sem-conversao' && sc.bruto) por = ` (falta dizer quantos ${it.separar.unidade || 'g'} tem no(a) ${sc.bruto.unidade || 'embalagem'} de ${sc.bruto.nome || 'bruto'})`;
      else if (sc.motivo === 'bruto-sem-custo' && sc.bruto) por = ` (falta o preço de ${sc.bruto.nome || 'bruto'})`;
      faltando.push((it.nome || '—') + por);
    }
    const quanto = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it);
    const linha = Math.round(quanto * c * 100) / 100;
    custo += quanto * c;
    const conv = conversaoDaReceita(ing.unidade, it);
    if (!conv.ok) chutes.push({ id: it.id, nome: it.nome || '—', unidadeReceita: String(ing.unidade || '') });
    detalhe.push({ nome: it.nome || '—', qtd: ing.qtd, unidade: ing.unidade, custo: linha, chute: !conv.ok });
  }
  return {
    custo: Math.round(custo * 100) / 100, completo, faltando, chutes,
    detalhe: detalhe.sort((a, b) => b.custo - a.custo),
  };
}

// OS INGREDIENTES DE UM SABOR.
//
// "Nas caipira eu preciso adicionar um sabor que é maracujá com limão, e ali ele
// só deixa adicionar um sabor [uma fruta]." Cada sabor apontava pra UMA fruta do
// estoque. Agora ele tem a fruta principal e, se quiser, `mais`: outras frutas
// que saem junto na mesma venda (maracujá + limão). Quem baixa o estoque, quem
// calcula o custo e quem confere a ficha leem a MESMA lista, daqui.
export function ingredientesDoSabor(sabor) {
  if (!sabor) return [];
  const lista = [];
  if (sabor.estoqueId) lista.push({ estoqueId: String(sabor.estoqueId), qtd: sabor.qtd, unidade: sabor.unidade || '' });
  for (const m of Array.isArray(sabor.mais) ? sabor.mais : []) {
    if (m && m.estoqueId) lista.push({ estoqueId: String(m.estoqueId), qtd: m.qtd, unidade: m.unidade || '' });
  }
  return lista;
}

// Custo dos SABORES de um item (a fruta escolhida na venda: caipirinha de
// morango, maracujá…). Como cada sabor custa diferente, devolve a média, o
// mínimo e o máximo — pra compor a margem do item que tem seletor de sabor.
//
// `total` é o saboresTotal do item, e ELE FALTAVA AQUI.
//
// No modo combo, a quantidade escrita em cada sabor é a de UMA unidade — e a
// venda leva `total` delas (5 energéticos, 2 metades de essência). A margem
// somava o custo de uma só, então o combo de 5 latas aparecia custando 1 lata.
//
// Isso não é um errinho de centavo: é a margem inteira do item mentindo pra
// mais, no lugar exato onde ela decide preço. A baixa do estoque sempre esteve
// certa (a venda grava qtd × unidades); quem enganava era a projeção.
export function custoDosSabores(sabores, estoque, total = 0) {
  const byId = new Map((estoque || []).map((it) => [it.id, it]));
  const vezes = Math.max(1, Math.floor(Number(total) || 0));
  const custos = [];
  for (const s of sabores || []) {
    // Um sabor pode levar mais de uma fruta (maracujá COM limão): o custo dele
    // é a soma das frutas, não só da primeira.
    let soma = 0; let achou = false;
    for (const ing of ingredientesDoSabor(s)) {
      const it = byId.get(String(ing.estoqueId));
      if (!it) continue;
      achou = true;
      soma += qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it) * num(it.custo) * vezes;
    }
    if (achou) custos.push(soma);
  }
  if (!custos.length) return { medio: 0, min: 0, max: 0, n: 0, unidades: vezes };
  const r = (x) => Math.round(x * 100) / 100;
  return {
    medio: r(custos.reduce((a, b) => a + b, 0) / custos.length),
    min: r(Math.min(...custos)), max: r(Math.max(...custos)),
    n: custos.length, unidades: vezes,
  };
}

// Disponibilidade de cada item do cardápio a partir das fichas + estoque.
// Retorna { [cardapioId]: { disp, temFicha } }. disp = null significa "sem ficha"
// (não dá pra saber -> não avisa nada). disp = 0 é falta; disp baixo é acabando.
export function disponibilidadeCardapio(cardapio, fichas, estoque) {
  const fMap = new Map((fichas || []).filter((f) => f && f.cardapioId && Array.isArray(f.itens) && f.itens.length).map((f) => [f.cardapioId, f.itens]));
  const res = {};
  for (const c of cardapio || []) {
    const itens = fMap.get(c.id);
    res[c.id] = itens ? { disp: podeProduzir(itens, estoque), temFicha: true } : { disp: null, temFicha: false };
  }
  return res;
}

// ---------------------------------------------------------------------------
// COMPRAS QUE NÃO VIRARAM SALDO
// ---------------------------------------------------------------------------
// Compra registrada antes de o produto existir no estoque (ou com o nome da
// nota, que não casava) entrou em despesa e em contas a pagar e não somou nada
// na prateleira. Isto acha essas linhas pra ela lançar com um toque, em vez de
// digitar tudo de novo.
//
// O cuidado é não somar duas vezes. Dois freios:
//   1) estoqueEm: carimbo gravado na linha quando ela lança daqui.
//   2) o extrato do item: se já existe um movimento de compra no mesmo dia com
//      a mesma quantidade, aquela compra já entrou (foi automático, na hora).
// E só olha os últimos dias, porque o extrato guarda um número limitado de
// movimentos — mais pra trás não dá pra ter certeza, e na dúvida não oferece.
export function compraJaNoExtrato(compra, item, entrada) {
  const q = entrada ? entrada.qtd : numQtd(compra && compra.quantidade);
  const data = (compra && compra.data) || '';
  return (item.movimentos || []).some((m) =>
    m && m.tipo === 'compra' && m.data === data && Math.abs(numQtd(m.qtd) - q) < 0.0001);
}

export function comprasPendentesDeEstoque(compras, estoque, dias = 45, hoje = todayISO()) {
  const itens = Array.isArray(estoque) ? estoque : [];
  if (!itens.length) return [];
  const desde = addDays(hoje, -dias);
  const pend = [];
  for (const c of (Array.isArray(compras) ? compras : [])) {
    if (!c || c.estoqueEm || c.estoqueId === 'nenhum') continue;
    if (!(numQtd(c.qtdCompra || c.quantidade) > 0)) continue;
    if (!c.data || c.data < desde) continue;
    const r = resolverCompraNoEstoque(c, itens);
    // A compra que nao casou com NENHUM item era descartada aqui — e assim a
    // pior de todas ficava invisivel: nao somava saldo, o aviso durava trinta
    // segundos, e o painel que existe justamente pra pegar isso nao a listava.
    //
    // Agora ela entra sem item, pra tela poder pedir a ligacao. Achar o item
    // pelo nome e chute; ela sabe qual e.
    if (!r) { pend.push({ compra: c, item: null, entrada: null, semItem: true }); continue; }
    const entrada = entradaDaCompra(c, r.item);
    if (!entrada || compraJaNoExtrato(c, r.item, entrada)) continue;
    pend.push({ compra: c, item: r.item, entrada, semItem: false });
  }
  return pend.sort((a, b) => String(b.compra.data).localeCompare(String(a.compra.data)));
}

// ---------------------------------------------------------------------------
// PENTE FINO: produtos repetidos
// ---------------------------------------------------------------------------
// O mesmo produto acaba cadastrado duas vezes porque a nota de cada fornecedor
// escreve o nome de um jeito. Aí o saldo fica rachado entre os dois, a ficha
// técnica aponta pra um e a compra soma no outro, e nenhum dos dois diz a
// verdade.
//
// Isto aqui só APONTA os suspeitos. Juntar é decisão dela, item por item:
// "Coca Cola" e "Coca Cola Zero" são parecidos e NÃO são a mesma coisa.

// Quanto vale 1 unidade de `de` na unidade `para`. null quando não dá pra
// converter (não se soma caixa com quilo).
export function fatorEntre(de, para) {
  return fatorMesmaFamilia(String(de || ''), String(para || ''));
}

// A chave de um grupo, pra ela poder marcar "esses aí não são iguais" e o
// aviso não voltar toda vez.
export const chaveGrupo = (ids) => [...ids].sort().join('|');

export function gruposDuplicados(estoque, fichas = [], ignorados = []) {
  const itens = (Array.isArray(estoque) ? estoque : []).filter((it) => it && it.id);
  if (itens.length < 2) return [];
  const chaves = itens.map((it) => chaveNome(it.nome));

  // Quem é parente de quem: mesmo nome normalizado, ou um nome cabendo dentro
  // do outro como palavra inteira ("Polenta" dentro de "Polenta 2kg").
  const pai = itens.map((_, i) => i);
  const raiz = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const juntar = (a, b) => { const ra = raiz(a), rb = raiz(b); if (ra !== rb) pai[rb] = ra; };
  // O saco separado e o pacote de onde ele sai NUNCA são repetição: são as duas
  // pontas do porcionamento, e o nome parecido é de propósito ("Polenta" e
  // "Polenta 300"). Sem esta exceção o pente fino acusava os dois toda vez, e
  // um alarme que sempre toca à toa é um alarme que se aprende a ignorar —
  // inclusive no dia em que ele estiver certo.
  const ehParDePorcao = (x, y) => (
    (ehPorcionado(x) && x.separar.brutoId === y.id) || (ehPorcionado(y) && y.separar.brutoId === x.id)
  );

  for (let i = 0; i < itens.length; i++) {
    for (let j = i + 1; j < itens.length; j++) {
      const a = chaves[i], b = chaves[j];
      if (!a || !b) continue;
      if (ehParDePorcao(itens[i], itens[j])) continue;
      if (a === b || contemPalavra(a, b) || contemPalavra(b, a)) juntar(i, j);
    }
  }

  // Quais itens a ficha técnica já usa: na dúvida, o principal é esse — junta
  // pra dentro de quem as receitas já apontam e nada precisa ser remendado.
  const emFicha = new Set();
  for (const f of (Array.isArray(fichas) ? fichas : [])) {
    for (const ing of (f && Array.isArray(f.itens) ? f.itens : [])) if (ing && ing.estoqueId) emFicha.add(ing.estoqueId);
  }

  const porRaiz = new Map();
  itens.forEach((it, i) => {
    const r = raiz(i);
    if (!porRaiz.has(r)) porRaiz.set(r, []);
    porRaiz.get(r).push(it);
  });

  const ign = new Set(ignorados || []);
  const grupos = [];
  for (const membros of porRaiz.values()) {
    if (membros.length < 2) continue;
    const chave = chaveGrupo(membros.map((m) => m.id));
    if (ign.has(chave)) continue;
    // Nomes idênticos depois de tirar acento e maiúscula: não tem o que
    // discutir. Nomes só parecidos: ela confere antes.
    const nivel = new Set(membros.map((m) => chaveNome(m.nome))).size === 1 ? 'certo' : 'provavel';
    // Sugestão de principal: quem a ficha usa; senão o nome mais curto (é o
    // nome limpo, sem a embalagem grudada); depois quem tem mais histórico.
    const principal = [...membros].sort((a, b) =>
      (emFicha.has(b.id) ? 1 : 0) - (emFicha.has(a.id) ? 1 : 0)
      || chaveNome(a.nome).length - chaveNome(b.nome).length
      || (b.movimentos || []).length - (a.movimentos || []).length
      || num(b.saldo) - num(a.saldo))[0];
    grupos.push({
      chave, nivel, itens: membros, principalId: principal.id,
      // Unidades diferentes e inconversíveis é o que impede a soma.
      unidadesBatem: membros.every((m) => m.unidade === principal.unidade || fatorEntre(m.unidade, principal.unidade) != null),
    });
  }
  return grupos.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'certo' ? -1 : 1));
}

// JUNTA vários itens em um só. Devolve estoque, fichas e compras já remendados
// — se as receitas continuassem apontando pro item apagado, o prato sumia da
// disponibilidade e a baixa parava de acontecer.
export function fundirItens(estoque, fichas, compras, principalId, absorvidosIds) {
  const itens = Array.isArray(estoque) ? estoque : [];
  const principal = itens.find((it) => it && it.id === principalId);
  const alvos = (absorvidosIds || []).filter((id) => id && id !== principalId);
  if (!principal || !alvos.length) return { estoque, fichas, compras, fundidos: 0, naoDeu: [] };

  const naoDeu = [];
  const absorvidos = [];
  for (const id of alvos) {
    const it = itens.find((x) => x && x.id === id);
    if (!it) continue;
    const fator = it.unidade === principal.unidade ? 1 : fatorEntre(it.unidade, principal.unidade);
    // Sem conversão possível, juntar inventaria saldo. Fica de fora e ela sabe.
    if (fator == null) { naoDeu.push({ nome: it.nome, motivo: `está em ${it.unidade || 'un'} e ${principal.nome} está em ${principal.unidade || 'un'}` }); continue; }
    absorvidos.push({ it, fator });
  }
  if (!absorvidos.length) return { estoque, fichas, compras, fundidos: 0, naoDeu };

  let saldo = num(principal.saldo);
  let minimo = num(principal.minimo);
  let custo = num(principal.custo);
  let validade = principal.validade || '';
  const movs = [];
  for (const { it, fator } of absorvidos) {
    const q = num(it.saldo) * fator;
    saldo += q;
    // Vendido no nome errado, com esse nome zerado: saiu da prateleira do certo.
    const vendido = cincoCasas(Math.min(saldo, semSaldoDe(it).reduce((s, x) => s + num(x.qtd), 0) * fator));
    if (vendido > 0) {
      saldo = cincoCasas(saldo - vendido);
      movs.push({ id: uid(), tipo: 'ajuste', qtd: vendido, saldoDepois: saldo, motivo: `Vendido como ${limparNome(it.nome)}`, data: todayISO(), ts: Date.now() });
    }
    minimo = Math.max(minimo, num(it.minimo) * fator);
    // Custo só vem junto quando a unidade é a MESMA: custo por caixa não é
    // custo por quilo, e herdar isso estouraria a margem de todo prato.
    // Juntar dois itens é juntar duas prateleiras: o custo do que fica é a
    // média ponderada dos dois, não o de um deles. Só entre unidades iguais —
    // custo por caixa não se mistura com custo por quilo.
    if (fator === 1 && num(it.custo) > 0) custo = custoMedio(saldo + vendido - q, custo, q, num(it.custo));
    // Validade: vale sempre a mais curta, que é a que manda usar primeiro.
    if (ehData(it.validade) && (!ehData(validade) || it.validade < validade)) validade = it.validade;
    for (const m of (it.movimentos || [])) movs.push({ ...m, motivo: `${m.motivo || 'Movimento'} (era ${limparNome(it.nome)})` });
  }

  const nomes = absorvidos.map(({ it }) => limparNome(it.nome)).join(', ');
  const marca = {
    id: uid(), tipo: 'contagem', qtd: saldo, saldoDepois: saldo,
    motivo: `Juntado com ${nomes}`, data: todayISO(), ts: Date.now(),
  };
  // Item porcionado: o saldo dele e a SOMA dos dois freezers, e juntar mexia so
  // no total. O item passava a dizer "tenho 18" com nove na frente e nove no
  // fundo — discordando de si mesmo justo depois de uma acao feita pra limpar
  // bagunca. O que veio do outro item entra no SALVA-VIDAS: e reserva ate
  // alguem levar pra frente.
  const extra = saldo - num(principal.saldo);
  const freezers = ehPorcionado(principal) && extra !== 0
    ? { linha: linhaDe(principal), salva: tresCasas(salvaDe(principal) + extra) }
    : null;

  const fundido = {
    ...principal,
    ...(freezers || {}),
    saldo: freezers ? tresCasas(freezers.linha + freezers.salva) : Math.round(saldo * 10000) / 10000,
    minimo: Math.round(minimo * 10000) / 10000,
    custo, validade,
    conteudo: num(principal.conteudo) > 0 ? principal.conteudo : (absorvidos.find(({ it }) => num(it.conteudo) > 0)?.it.conteudo || principal.conteudo),
    conteudoUnid: principal.conteudoUnid || (absorvidos.find(({ it }) => it.conteudoUnid)?.it.conteudoUnid || ''),
    categoria: principal.categoria || (absorvidos.find(({ it }) => it.categoria)?.it.categoria || ''),
    atualizadoEm: todayISO(),
    movimentos: [marca, ...movs, ...(principal.movimentos || [])]
      .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, MAX_MOV),
  };

  const mortos = new Set(absorvidos.map(({ it }) => it.id));
  const novoEstoque = itens.filter((it) => !mortos.has(it.id)).map((it) => {
    if (it.id === principalId) return fundido;
    // O saco que saía do pacote absorvido passa a sair do que ficou.
    return ehPorcionado(it) && mortos.has(it.separar.brutoId) ? { ...it, separar: { ...it.separar, brutoId: principalId } } : it;
  });

  const ids = [...mortos];
  return {
    estoque: novoEstoque,
    fichas: repontarFichas(fichas, ids, principalId),
    compras: repontarCompras(compras, ids, principalId),
    // Os ids absorvidos saem junto porque o servidor precisa REFAZER o reaponte
    // sobre a versão mais recente das listas, não sobre a cópia que veio aqui.
    absorvidos: ids,
    fundidos: absorvidos.length, naoDeu,
  };
}

// Receitas: aponta tudo pro principal. Duas linhas do mesmo item na MESMA
// unidade viram uma só somada; unidades diferentes ficam como estão, porque o
// cálculo já sabe somar linha por linha.
export function repontarFichas(fichas, absorvidos, principalId) {
  const mortos = new Set(absorvidos || []);
  if (!mortos.size) return Array.isArray(fichas) ? fichas : [];
  return (Array.isArray(fichas) ? fichas : []).map((f) => {
    if (!f || !Array.isArray(f.itens)) return f;
    if (!f.itens.some((ing) => ing && mortos.has(ing.estoqueId))) return f;
    const juntas = [];
    for (const ing of f.itens) {
      const alvo = { ...ing, estoqueId: mortos.has(ing.estoqueId) ? principalId : ing.estoqueId };
      const ja = juntas.find((x) => x.estoqueId === alvo.estoqueId && x.unidade === alvo.unidade);
      // Arredonda: 0,1 + 0,2 em ponto flutuante dá 0,30000000000000004, e isso
      // ia parar gravado na receita.
      if (ja) ja.qtd = String(Math.round((numQtd(ja.qtd) + numQtd(alvo.qtd)) * 10000) / 10000);
      else juntas.push(alvo);
    }
    return { ...f, itens: juntas };
  });
}

// Os nomes dos produtos do cardápio que usam um item do estoque na ficha.
export function pratosQueUsam(fichas, cardapio, estoqueId) {
  const nomes = new Map((Array.isArray(cardapio) ? cardapio : []).filter((c) => c && c.id).map((c) => [c.id, c.nome || '']));
  return (Array.isArray(fichas) ? fichas : [])
    .filter((f) => f && nomes.has(f.cardapioId) && Array.isArray(f.itens) && f.itens.some((x) => x && x.estoqueId === estoqueId))
    .map((f) => nomes.get(f.cardapioId)).filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
}

// INGREDIENTE QUE FOI APAGADO DO ESTOQUE E FICOU NA FICHA.
//
// A receita continua dizendo "1.000 g de (alguma coisa)", mas a coisa não
// existe mais: a venda não baixa nada e o custo sai menor. Devolve um grupo por
// ingrediente apagado, com os produtos que pedem ele — é pela lista de produtos
// que ela reconhece qual era. Ficha de produto que saiu do cardápio não conta.
export function ingredientesApagados(fichas, cardapio, estoque) {
  const vivos = new Set((Array.isArray(estoque) ? estoque : []).filter(Boolean).map((x) => x.id));
  const nomes = new Map((Array.isArray(cardapio) ? cardapio : []).filter((c) => c && c.id).map((c) => [c.id, c.nome || '']));
  const grupos = new Map();
  for (const f of (Array.isArray(fichas) ? fichas : [])) {
    if (!f || !nomes.has(f.cardapioId)) continue;
    for (const ing of (Array.isArray(f.itens) ? f.itens : [])) {
      if (!ing || !ing.estoqueId || vivos.has(ing.estoqueId)) continue;
      if (!grupos.has(ing.estoqueId)) grupos.set(ing.estoqueId, []);
      grupos.get(ing.estoqueId).push({ cardapioId: f.cardapioId, nome: nomes.get(f.cardapioId), qtd: String(ing.qtd ?? ''), unidade: ing.unidade || '', sozinho: f.itens.length === 1 });
    }
  }
  return [...grupos.entries()].map(([estoqueId, usos]) => ({ estoqueId, usos })).sort((a, b) => b.usos.length - a.usos.length);
}

// Tira um ingrediente de todas as fichas (ele não é mais usado).
export function tirarDasFichas(fichas, estoqueId) {
  return (Array.isArray(fichas) ? fichas : []).map((f) => (
    f && Array.isArray(f.itens) && f.itens.some((x) => x && x.estoqueId === estoqueId)
      ? { ...f, itens: f.itens.filter((x) => !(x && x.estoqueId === estoqueId)) } : f))
    .filter((f) => !f || !Array.isArray(f.itens) || f.itens.length > 0 || String(f.preparo || '').trim());
}

// Compras já ligadas na mão a um item que deixou de existir.
export function repontarCompras(compras, absorvidos, principalId) {
  const mortos = new Set(absorvidos || []);
  if (!mortos.size) return Array.isArray(compras) ? compras : [];
  return (Array.isArray(compras) ? compras : []).map((c) =>
    (c && mortos.has(c.estoqueId) ? { ...c, estoqueId: principalId } : c));
}

// ---------------------------------------------------------------------------
// DA NOTA PRO SALDO: quanto uma compra vira de verdade no estoque
// ---------------------------------------------------------------------------
// A nota fala em EMBALAGEM e o estoque fala em UNIDADE DE USO. "3 × Polenta
// 2kg a R$ 11,90" são 3 pacotes na nota e 6 kg na prateleira — e o custo é
// R$ 5,95 o quilo, não R$ 11,90. Somar 3 e gravar custo 11,90 põe o dobro no
// preço de cada prato, e o prato aparece no prejuízo sem motivo.
//
// Por isso a linha da compra pode dizer o conteúdo de cada embalagem. Sem isso
// preenchido, nada muda: 1 comprado = 1 no estoque, como sempre foi.
function porUnidadeDaCompra(compra, item) {
  const conteudo = numQtd(compra && compra.conteudo);
  const u = String((compra && compra.conteudoUnid) || '');
  if (!(conteudo > 0) || !u || !item) return { fator: 1, convertido: false };
  // Direto: a embalagem está na mesma grandeza do item (kg num item em kg/g).
  const direto = fatorEntre(u, item.unidade);
  if (direto != null) return { fator: conteudo * direto, convertido: true };
  // Ou pelo "conteúdo por unidade" do item (garrafa de 1000 ml, lata de 300 ml).
  const cItem = num(item.conteudo), uItem = item.conteudoUnid;
  if (cItem > 0 && uItem) {
    const f = fatorEntre(u, uItem);
    if (f != null) return { fator: (conteudo * f) / cItem, convertido: true };
  }
  return { fator: 1, convertido: false, erro: `não dá pra transformar ${u} em ${item.unidade || 'un'}` };
}

const arred = (v, casas = 4) => Math.round(v * 10 ** casas) / 10 ** casas;

// QUANTAS UNIDADES VÊM NESSA EMBALAGEM — a pergunta, no momento certo.
//
// "Ele pega o valor que está na compra, que é 18 e pouco, porém no
// abastecimento o valor está 3 e pouco, porque 18 e pouco é o valor do pacote
// que vem com 5 unidades."
//
// A nota diz "1 × Pão de alho × R$ 18,40". O estoque diz que o pão de alho
// custa R$ 3,68. Os DOIS estão certos: um fala do pacote, o outro da unidade.
// O que falta é a frase que liga os dois — "neste pacote vêm 5".
//
// Sem ela, o custo reconstruído pelas notas afirma que cada pão custa R$
// 18,40, e o Preço Certo manda cobrar cinco vezes o que devia.
//
// Os campos pra dizer isso já existiam ("Cada um tem" / "De quê"). O que não
// existia era a tela PERGUNTAR. E a hora de perguntar é esta: lançando a nota,
// com o pacote na mão pra contar. Depois, ninguém lembra.
//
// SÓ QUANDO A NOTA É MAIOR. Nota mais barata que o item é outro problema (o
// custo cadastrado é que está errado), e quem cuida dele é o aviso do Estoque.
export function embalagemQueFalta(linha, item, fator = 1.8) {
  if (!linha || !item) return null;
  // Já disse o que vem dentro: não tem o que perguntar.
  if (numQtd(linha.conteudo) > 0 && linha.conteudoUnid) return null;
  const naNota = num(linha.precoCheio || linha.valorUnit);
  const noItem = num(item.custo);
  if (!(naNota > 0) || !(noItem > 0)) return null;
  const vezes = naNota / noItem;
  if (!(vezes > fator)) return null;
  // Arredonda pro inteiro mais perto: embalagem vem com 5, 6, 12 — não com
  // 5,1. E 1 não é embalagem nenhuma.
  const sugerido = Math.round(vezes);
  if (!(sugerido > 1)) return null;
  return {
    naNota: Math.round(naNota * 100) / 100,
    noItem: Math.round(noItem * 100) / 100,
    vezes: Math.round(vezes * 10) / 10,
    sugerido,
    unidade: item.unidade || 'un',
    // A conta de volta, pra ela conferir com o olho: se vierem N, cada um sai
    // por isto — e tem que bater com o que o estoque já diz.
    cadaUm: Math.round((naNota / sugerido) * 100) / 100,
    nome: item.nome || '',
  };
}

// O que esta linha de compra vira no estoque: quantidade na unidade do item e
// custo na unidade do item.
export function entradaDaCompra(compra, item) {
  // qtdCompra: numa compra parcelada a linha vira "1 × o valor da parcela",
  // pra o dinheiro fechar em centavos. A quantidade de verdade fica aqui.
  const qtd = numQtd((compra && compra.qtdCompra) || (compra && compra.quantidade));
  if (!(qtd > 0) || !item) return null;
  const { fator, convertido, erro } = porUnidadeDaCompra(compra, item);
  // precoCheio: numa compra parcelada, valorUnit carrega só a fatia daquela
  // parcela (é assim que o dinheiro fecha nas somas). O CUSTO do produto é o
  // preço inteiro — senão o ingrediente entraria valendo um terço e a margem
  // de todo prato ficaria linda e mentirosa.
  const preco = num((compra && compra.precoCheio) || (compra && compra.valorUnit));
  return {
    qtd: arred(qtd * fator),
    custo: preco > 0 && fator > 0 ? arred(preco / fator) : preco,
    fator, convertido, erro: erro || '',
  };
}

// Custo médio ponderado móvel: mistura o que já tem na prateleira com o que
// está entrando, cada um pesando pela sua quantidade.
//
// Sem saldo anterior (ou sem custo anterior) não há o que misturar: vale o
// preço da compra. Compra sem preço não mexe no custo — preço zero não é
// informação, é campo em branco.
export function custoMedio(saldoAtual, custoAtual, qtdEntra, custoEntra) {
  const q = num(qtdEntra), ce = num(custoEntra);
  if (!(q > 0) || !(ce > 0)) return num(custoAtual);
  const sa = Math.max(0, num(saldoAtual)), ca = num(custoAtual);
  if (!(sa > 0) || !(ca > 0)) return Math.round(ce * 10000) / 10000;
  return Math.round(((sa * ca + q * ce) / (sa + q)) * 10000) / 10000;
}

// ENTRADAS de compra no estoque (soma no saldo dos itens já cadastrados e
// atualiza o custo). Compra que não acha item nenhum é ignorada aqui — quem
// avisa é a tela, que mostra o destino ANTES de registrar.
export function aplicarEntradasEstoque(estoque, comprasNovas) {
  const itens = Array.isArray(estoque) ? estoque : [];
  const novas = Array.isArray(comprasNovas) ? comprasNovas : [];
  if (!itens.length || !novas.length) return estoque;

  // Agrupa por item de destino primeiro: duas linhas da mesma nota podem cair
  // no mesmo item, e cada uma tem que somar no saldo já atualizado pela outra.
  const porItem = new Map();
  for (const c of novas) {
    if (!c || numQtd(c.qtdCompra || c.quantidade) <= 0) continue;
    const r = resolverCompraNoEstoque(c, itens);
    if (!r) continue;
    if (!porItem.has(r.item.id)) porItem.set(r.item.id, []);
    porItem.get(r.item.id).push({ compra: c, como: r.como });
  }
  if (!porItem.size) return estoque;

  return derivarCustosDosSacos(itens.map((it) => {
    const lista = porItem.get(it.id);
    if (!lista) return it;
    let saldo = num(it.saldo);
    let custo = num(it.custo);
    let lotes = garantirLotes(it);
    let semSaldo = semSaldoDe(it);
    const movs = [];
    for (const { compra: c, como } of lista) {
      // A embalagem vira unidade de uso aqui: 3 pacotes de 2 kg somam 6 kg, e
      // o custo gravado é o do quilo, não o do pacote.
      const e = entradaDaCompra(c, it);
      if (!e) continue;
      const q = e.qtd;
      // CUSTO MÉDIO PONDERADO MÓVEL.
      //
      // Antes o custo era simplesmente TROCADO pelo preço da nota nova. Bastava
      // uma compra cara de emergência (2 kg no mercado a R$ 60) pra todo o
      // estoque parado (10 kg comprados a R$ 40) passar a valer R$ 60 — e a
      // margem de todo prato com aquele ingrediente despencava num dia, sem
      // nada ter mudado no bar.
      //
      // O certo é diluir: o que já está na prateleira continua valendo o que
      // custou, e a compra nova entra pesando pela quantidade dela.
      custo = custoMedio(saldo, custo, q, e.custo);
      saldo += q;
      // Quando o nome da nota é diferente do nome do item, guarda o da nota no
      // movimento — assim uma entrada que casou "por parecido" dá pra auditar.
      const daNota = como === 'nome' ? '' : ` · ${limparNome(c.produto)}`;
      lotes = entrarLote(lotes, q, c.validade);
      movs.push({
        id: uid(), tipo: 'compra', qtd: q, saldoDepois: saldo,
        motivo: (c.fornecedor ? `Compra · ${limparNome(c.fornecedor)}` : 'Compra') + daNota,
        data: c.data || todayISO(), ts: Date.now(),
      });
      // COMPRA LANÇADA DEPOIS: o que já foi vendido dela sai agora.
      //
      // Comprou 10 na sexta, vendeu 6 no sábado, lançou a nota na segunda. A
      // venda de sábado achou a prateleira zerada e não tinha de onde tirar; se
      // a nota entrasse cheia, o sistema diria 10 e o freezer teria 4.
      // Só conta venda do dia da compra em diante: a de antes não saiu dela.
      const dia = c.data || todayISO();
      let jaSaiu = 0;
      semSaldo = semSaldo.map((s) => {
        if (s.data < dia) return s;
        const tira = cincoCasas(Math.min(num(s.qtd), q - jaSaiu));
        jaSaiu = cincoCasas(jaSaiu + tira);
        return { ...s, qtd: cincoCasas(num(s.qtd) - tira) };
      }).filter((s) => num(s.qtd) > 0);
      if (jaSaiu > 0) {
        saldo = cincoCasas(saldo - jaSaiu);
        lotes = baixarLotes(lotes, jaSaiu);
        // 'ajuste', e não 'venda': o consumo já foi contado no dia da venda.
        movs.push({
          id: uid(), tipo: 'ajuste', qtd: jaSaiu, saldoDepois: saldo,
          motivo: 'Já tinha sido vendido antes de a compra ser lançada', data: todayISO(), ts: Date.now(),
        });
      }
    }
    // movs.reverse(): o extrato do item é do mais novo pro mais velho. Duas
    // linhas da mesma nota caindo no mesmo item entravam na ordem em que foram
    // digitadas, e o saldo aparecia descendo (4 e depois 6) em vez de subindo.
    const atualizado = { ...it, saldo, custo, lotes, atualizadoEm: todayISO(), movimentos: [...movs.reverse(), ...(it.movimentos || [])].slice(0, MAX_MOV) };
    atualizado.validade = validadeDoItem(atualizado);
    return comSemSaldo(atualizado, semSaldo);
  }));
}

// CORRIGE os custos do estoque usando as Compras como fonte da verdade. Para
// cada item, pega o valor unitário da compra mais recente com o mesmo nome. Serve
// pra consertar custos que ficaram inflados por um bug antigo de leitura de
// número — as Compras guardam o preço como texto puro, então parseiam certo com
// o num() atual. Itens sem compra correspondente ficam como estão.
// As compras agrupadas pelo nome do produto, pra não varrer a lista inteira
// uma vez por item.
//
// Sem isto, reconstruir 6 meses de custo era itens × compras comparações, e
// cada comparação normaliza acento (NFD) — dá milhões de chamadas e trava o
// celular dela. Indexando uma vez, cada item só olha as compras dele.
export function indexarCompras(compras) {
  const m = new Map();
  for (const c of (Array.isArray(compras) ? compras : [])) {
    if (!c) continue;
    const k = chaveNome(c.produto);
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}

// Quanto ESTE item custava, pelas compras, numa data qualquer.
//
// `ate` é a data de corte: só entram compras feitas até ela. Passando o último
// dia de um mês, dá o custo que o item tinha NAQUELE mês — é assim que o CMV
// de meses passados é calculado com o preço da época, e não com o de hoje.
//
// Devolve null quando não há nenhuma compra desse item até a data (aí quem
// chama decide: manter o custo atual, ou avisar que não tem base).
export function custoPelasCompras(item, compras, ate = todayISO(), dias = 90) {
  const precoDe = (c) => num(c.precoCheio || c.valorUnit); // parcelada: o preço inteiro
  const doItem = (Array.isArray(compras) ? compras : [])
    .filter((c) => c && igualNome(c.produto, item.nome) && precoDe(c) > 0 && (c.data || '') <= ate);
  if (!doItem.length) return null;
  doItem.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  // Média ponderada das compras dos últimos `dias`, e não o preço da última.
  // Pegar só a última faria esta conta desfazer o custo médio: bastava uma
  // compra cara de emergência pra reprecificar tudo de novo.
  const desde = addDays(ate, -dias);
  const janela = doItem.filter((c) => (c.data || '') >= desde);
  const base = janela.length ? janela : [doItem[0]];
  let pesoTotal = 0, valorTotal = 0;
  for (const c of base) {
    const e = entradaDaCompra(c, item);
    const q = e && e.qtd > 0 ? e.qtd : numQtd(c.qtdCompra || c.quantidade) || 1;
    const preco = e && e.custo > 0 ? e.custo : precoDe(c);
    if (!(q > 0) || !(preco > 0)) continue;
    pesoTotal += q; valorTotal += q * preco;
  }
  const custo = pesoTotal > 0 ? Math.round((valorTotal / pesoTotal) * 10000) / 10000 : precoDe(doItem[0]);
  return custo > 0 ? custo : null;
}

export function recalcularCustosPelasCompras(estoque, compras) {
  if (!Array.isArray(estoque) || !estoque.length) return { estoque, corrigidos: 0 };
  let corrigidos = 0;
  const novo = estoque.map((it) => {
    const novoCusto = custoPelasCompras(it, compras);
    if (novoCusto != null && Math.abs(novoCusto - num(it.custo)) > 0.005) { corrigidos += 1; return { ...it, custo: novoCusto, atualizadoEm: todayISO() }; }
    return it;
  });
  // Os sacos separados seguem o bruto que acabou de ser corrigido.
  const comSacos = derivarCustosDosSacos(novo);
  if (comSacos !== novo) corrigidos += 1;
  return { estoque: corrigidos ? comSacos : estoque, corrigidos };
}

// DE ONDE SAI, DE VERDADE.
//
// "Preciso que os produtos da ficha técnica realmente saiam do estoque quando um
// produto é vendido." Em 15/12 ela ensacou 8,1 kg de carne em 27 sacos de 300 g.
// A ficha da A Favorita pede "300 g de Carne em tiras" — a carne SOLTA, que
// ficou em zero. Vendeu 29 porções e nenhum saco saiu: a conta batia no zero do
// pacote e morria ali. E o contrário também: a Batata Frita pede o saco, o saco
// acabou porque ninguém apertou "Separei", e a caixa de batata não descia.
//
// Saco e pacote são a MESMA comida em dois lugares. Então a venda procura nos
// dois:
//   · a ficha pede o saco → sai do saco; faltou, sai do pacote de onde ele vem;
//   · a ficha pede o solto → se existe saco do tamanho exato da porção, é ele
//     que foi pra frigideira; senão sai do pacote, e o que faltar, dos sacos.
//
// O que nem um nem outro tem vira `falta`, anotada no PACOTE (é ele que se
// compra). Devolve [{ i, qtd, falta }], na unidade de cada item.
export function repartirSaida(estoque, ing, vezes = 1) {
  const i = estoque.findIndex((x) => x && x.id === (ing && ing.estoqueId));
  if (i < 0) return [];
  const item = estoque[i];
  const precisa = cincoCasas(num(vezes) * qtdNaUnidadeDoItem(ing.qtd, ing.unidade, item));
  if (!(precisa > 0)) return [];
  // `cada` = quanto deste item vai em UMA unidade vendida. É o que deixa a venda
  // corrigida devolver a unidade certa, e não um pedaço de cada lugar.
  const umaPorcao = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, item);
  const partes = [];
  const tirar = (k, quer, cada) => {
    const q = cincoCasas(Math.min(Math.max(0, num(estoque[k].saldo)), quer));
    if (!(q > 0)) return 0;
    partes.push({ i: k, qtd: q, falta: 0, cada });
    return q;
  };
  // Um terço de saco não fecha em três casas; a poeira que sobra não é falta.
  const semPoeira = (x) => (x < precisa * 0.005 ? 0 : cincoCasas(x));
  // Quanto do pacote vai num saco. Zero = não dá pra converter, e aí não chuta.
  const porSaco = (saco, bruto) => (conversaoDaReceita(saco.separar.unidade || 'g', bruto).ok
    ? qtdNaUnidadeDoItem(num(saco.separar.gramas), saco.separar.unidade || 'g', bruto) : 0);

  let dono = i;      // onde a falta fica anotada
  let resta = precisa; // na unidade do dono
  let cadaDono = umaPorcao;

  if (ehPorcionado(item)) {
    resta = semPoeira(resta - tirar(i, resta, umaPorcao));
    const b = estoque.findIndex((x) => x && x.id === item.separar.brutoId);
    const cada = b >= 0 ? porSaco(item, estoque[b]) : 0;
    if (resta > 0 && cada > 0) {
      dono = b;
      cadaDono = umaPorcao * cada;
      resta = cincoCasas(resta * cada);
      resta = cincoCasas(resta - tirar(b, resta, cadaDono));
    }
  } else {
    const sacos = estoque.map((s, k) => ({ s, k }))
      .filter(({ s }) => s && ehPorcionado(s) && s.separar.brutoId === item.id && num(s.saldo) > 0)
      .map(({ s, k }) => ({ k, cada: porSaco(s, item) }))
      .filter((x) => x.cada > 0)
      .map((x) => { const n = umaPorcao / x.cada; return { ...x, exato: n > 0.999 && Math.abs(n - Math.round(n)) < 0.001 }; });
    const doSaco = (x) => {
      if (!(resta > 0)) return;
      resta = semPoeira(resta - tirar(x.k, resta / x.cada, umaPorcao / x.cada) * x.cada);
    };
    sacos.filter((x) => x.exato).forEach(doSaco);
    if (resta > 0) resta = semPoeira(resta - tirar(i, resta, umaPorcao));
    sacos.filter((x) => !x.exato).forEach(doSaco);
  }
  // Receita em ml e item em "pote" sem dizer quanto cabe: a conta é chute (300 ml
  // viram 300 potes). Anotar 299 potes "vendidos sem saldo" comeria a próxima
  // compra inteira. Aí quem avisa é o "Falta dizer o conteúdo".
  if (familia(ing.unidade) && !conversaoDaReceita(ing.unidade, item).ok) resta = 0;
  if (resta > 0) {
    const ja = partes.find((x) => x.i === dono);
    if (ja) ja.falta = resta; else partes.push({ i: dono, qtd: 0, falta: resta, cada: cadaDono });
  }
  return partes;
}

// VENDEU COM O ESTOQUE ZERADO: ANOTA, EM VEZ DE ESQUECER.
//
// O saldo não fica negativo (prateleira não tem -3), mas o que foi vendido a
// mais precisa ser lembrado: quando a compra daquele dia for lançada atrasada,
// ela já chega descontada (ver aplicarEntradasEstoque). A contagem apaga: contou,
// é aquilo e pronto.
export const semSaldoDe = (item) => (Array.isArray(item && item.semSaldo) ? item.semSaldo : []).filter((x) => x && num(x.qtd) > 0);
function anotarSemSaldo(item, data, qtd) {
  const lista = semSaldoDe(item);
  const ja = lista.find((x) => x.data === data);
  const nova = ja ? lista.map((x) => (x === ja ? { ...x, qtd: cincoCasas(num(x.qtd) + qtd) } : x)) : [...lista, { data, qtd: cincoCasas(qtd) }];
  return nova.filter((x) => num(x.qtd) > 0).sort((a, b) => String(a.data).localeCompare(String(b.data))).slice(-30);
}
// No extrato: esta linha tirou do saldo?
export const tirouDoSaldo = (m) => !!m && (m.tipo === 'saida' || m.tipo === 'venda' || m.tipo === 'ajuste');
const comSemSaldo = (item, lista) => { const n = { ...item }; if (lista.length) n.semSaldo = lista; else delete n.semSaldo; return n; };

// Uma parte da venda saindo de UM item. Devolve o item novo.
function baixarVenda(item, { qtd, falta }, data) {
  let n = { ...item, movimentos: [...(item.movimentos || [])], atualizadoEm: todayISO() };
  n.saldo = cincoCasas(Math.max(0, num(item.saldo) - qtd));
  // Item porcionado: além do saldo total, a venda tira da LINHA DE FRENTE. É
  // essa baixa que faz o aviso de "abastece a linha" nascer sozinho, no meio do
  // serviço, em vez de alguém descobrir a falta com a frigideira na mão.
  if (ehPorcionado(item)) {
    const f = baixarDosFreezers(item, qtd);
    n.linha = f.linha;
    n.salva = f.salva;
    n.saldo = tresCasas(n.saldo);
  }
  // A venda come do lote que vence primeiro.
  n.lotes = baixarLotes(garantirLotes(item), qtd);
  n.validade = validadeDoItem(n);
  if (falta > 0) n = comSemSaldo(n, anotarSemSaldo(n, data, falta));
  // AGRUPA as baixas de venda do MESMO DIA num movimento só.
  //
  // Uma linha por venda enchia o extrato: num sábado cheio, o gelo fazia 40
  // movimentos e empurrava pra fora o histórico das semanas anteriores. Quanto
  // mais importante o item, menos passado ele tinha — justo o contrário do que
  // serve. O que se perde é a mesa de cada baixa; o que se ganha é o consumo
  // diário sobrevivendo meses.
  //
  // `qtd` é tudo que foi VENDIDO (é dela que sai o consumo por dia); `semSaldo`
  // é quanto disso não tinha de onde sair.
  const vendido = cincoCasas(qtd + falta);
  const iHoje = n.movimentos.findIndex((m) => m && m.tipo === 'venda' && m.data === data);
  if (iHoje >= 0) {
    // Troca o objeto em vez de mexer nele: o array foi copiado, mas os
    // movimentos dentro ainda são os de quem chamou.
    const ant = n.movimentos[iHoje];
    const sem = cincoCasas(num(ant.semSaldo) + falta);
    n.movimentos[iHoje] = { ...ant, qtd: cincoCasas(num(ant.qtd) + vendido), ...(sem > 0 ? { semSaldo: sem } : {}), saldoDepois: n.saldo, ts: Date.now() };
  } else {
    n.movimentos = [{ id: uid(), tipo: 'venda', qtd: vendido, ...(falta > 0 ? { semSaldo: falta } : {}), saldoDepois: n.saldo, motivo: 'Venda', data, ts: Date.now() }, ...n.movimentos].slice(0, MAX_MOV);
  }
  return n;
}

// A VENDA FOI CORRIGIDA: devolve ao lugar de onde saiu.
//
// `bilhete` é o que aplicarBaixasVendas anotou no fechamento; `tirados` diz
// quantas unidades saíram de cada linha da venda, na mesma ordem dos itens.
//
// Desfaz de trás pra frente: primeiro o que foi vendido SEM saldo — isso não
// volta pra prateleira (nunca saiu dela), só apaga a anotação — e depois o que
// saiu por último. Devolve { estoque, devolvidos, bilhete } já corrigidos.
export function devolverVenda(estoque, bilhete, tirados, motivo, extra) {
  const lista = [...(estoque || [])];
  const devolvidos = [];
  const itens = (bilhete.itens || []).map((linha, k) => {
    const tirou = Math.min(num(linha.qtd), num(tirados[k]));
    if (!(tirou > 0)) return linha;
    const saiu = (linha.saiu || []).map((x) => ({ ...x }));
    const restaDe = new Map(); // por ingrediente: quantas unidades ainda voltam
    for (const x of [...saiu].reverse()) {
      let resta = restaDe.has(x.g) ? restaDe.get(x.g) : tirou;
      const cada = num(x.cada);
      if (!(cada > 0) || !(resta > 0)) continue;
      const i = lista.findIndex((it) => it && it.id === x.id);
      const f = cincoCasas(Math.min(num(x.falta), resta * cada));
      if (f > 0) {
        resta -= f / cada;
        x.falta = cincoCasas(num(x.falta) - f);
        if (i >= 0) lista[i] = comSemSaldo(lista[i], anotarSemSaldo(lista[i], bilhete.data, -f));
      }
      const q = cincoCasas(Math.min(num(x.qtd), Math.max(0, resta) * cada));
      if (q > 0) {
        resta -= q / cada;
        x.qtd = cincoCasas(num(x.qtd) - q);
        if (i >= 0) {
          lista[i] = aplicarMovimentoItem(lista[i], 'entrada', q, motivo, undefined, extra);
          devolvidos.push({ id: x.id, nome: limparNome(lista[i].nome), qtd: q, unidade: lista[i].unidade || 'un' });
        }
      }
      restaDe.set(x.g, resta > 0.0001 ? resta : 0);
    }
    return { ...linha, qtd: cincoCasas(num(linha.qtd) - tirou), saiu };
  });
  return { estoque: lista, devolvidos, bilhete: { ...bilhete, itens: itens.filter((l) => num(l.qtd) > 0) } };
}

// BAIXA automática pelas vendas do salão (comandas fechadas). Idempotente via
// `jaBaixadas` (ids de venda). Vendas sem ficha só são marcadas como vistas, e
// as antigas nunca são descontadas retroativamente. Usa a conversão com
// conteúdo, então taça de garrafa e porção de tábua baixam certinho.
// Retorna { estoque, baixadas, mudou, bilhetes, resumo } — o bilhete diz de onde
// saiu cada coisa de cada venda (ver devolverVenda).
// `podar` remove das "já baixadas" os ids de vendas que sumiram (foram
// apagadas) — só faz sentido quando recebe TODAS as vendas (reconciliação).
// No fechamento de UMA comanda passa-se só a venda nova, então podar=false,
// senão a lista de baixadas seria zerada e as vendas antigas seriam descontadas
// de novo (bug que zerava o estoque "do nada").
export function aplicarBaixasVendas(estoque, fichas, vendas, jaBaixadas, podar = true) {
  const baixadasSet = new Set(Array.isArray(jaBaixadas) ? jaBaixadas : []);
  const vendasValidas = (Array.isArray(vendas) ? vendas : []).filter((v) => v && v.id);
  const idsPresentes = new Set(vendasValidas.map((v) => v.id));
  const naoVistas = vendasValidas.filter((v) => !baixadasSet.has(v.id));
  const baixadasPodadas = podar ? [...baixadasSet].filter((id) => idsPresentes.has(id)) : [...baixadasSet];
  const houvePoda = podar && baixadasPodadas.length !== baixadasSet.size;

  if (!naoVistas.length) {
    return houvePoda
      ? { estoque, baixadas: baixadasPodadas, mudou: false, bilhetes: [], resumo: { vendas: 0, itens: 0 } }
      : { estoque, baixadas: jaBaixadas, mudou: false, bilhetes: [], resumo: { vendas: 0, itens: 0 } };
  }

  const fichaPorCardapio = new Map();
  for (const f of (Array.isArray(fichas) ? fichas : [])) {
    if (f && f.cardapioId && Array.isArray(f.itens) && f.itens.length) fichaPorCardapio.set(f.cardapioId, f.itens);
  }

  const novoEstoque = [...(estoque || [])];
  let mudouEstoque = false;
  let itensBaixados = 0;
  const bilhetes = [];

  for (const v of naoVistas) {
    const linhas = [];
    for (const item of (v.itens || [])) {
      const qtdVendida = num(item.qtd) || 0;
      // Ingredientes = ficha do prato + "extras" do item (ex.: a fruta do sabor
      // escolhido numa caipirinha). Assim o sabor baixa a fruta certa.
      const ficha = fichaPorCardapio.get(item.cardapioId) || [];
      const extras = Array.isArray(item.extras) ? item.extras : [];
      const saiu = [];
      const ingredientes = qtdVendida > 0 ? [...ficha, ...extras] : [];
      for (let g = 0; g < ingredientes.length; g += 1) {
        for (const parte of repartirSaida(novoEstoque, ingredientes[g], qtdVendida)) {
          novoEstoque[parte.i] = baixarVenda(novoEstoque[parte.i], parte, v.data || todayISO());
          saiu.push({ g, id: novoEstoque[parte.i].id, qtd: parte.qtd, cada: parte.cada, ...(parte.falta > 0 ? { falta: parte.falta } : {}) });
          mudouEstoque = true;
          itensBaixados += 1;
        }
      }
      linhas.push({ cardapioId: item.cardapioId || '', qtd: qtdVendida, saiu });
    }
    if (linhas.some((l) => l.saiu.length)) bilhetes.push({ id: v.id, data: v.data || todayISO(), itens: linhas });
    baixadasSet.add(v.id);
  }

  const baixadasFinal = podar ? [...baixadasSet].filter((id) => idsPresentes.has(id)) : [...baixadasSet];
  return {
    estoque: mudouEstoque ? novoEstoque : estoque,
    baixadas: baixadasFinal,
    mudou: mudouEstoque,
    bilhetes,
    resumo: { vendas: naoVistas.length, itens: itensBaixados },
  };
}

// ---------------------------------------------------------------------------
// OS DOIS FREEZERS
// ---------------------------------------------------------------------------
// Um item porcionado (o saco de 400 g já separado) mora em dois lugares: a
// LINHA DE FRENTE, que a noite come, e o SALVA-VIDAS, a reserva atrás. O
// `saldo` continua sendo a soma dos dois — é ele que a ficha técnica, o custo e
// o CMV enxergam, e nada disso precisa saber que existem duas portas.
//
// Estas quatro funções moram aqui, e não em porcoes.js, porque a baixa de venda
// acontece aqui. O contrário — estoque.js importando porcoes.js, que já importa
// a conversão daqui — fecharia um círculo entre os dois arquivos.
export function ehPorcionado(item) {
  const s = item && item.separar;
  return !!(s && s.brutoId && num(s.gramas) > 0);
}
// Saco é coisa inteira, e é assim que a cozinha conta. Mas a ficha pode dizer
// que uma porção usa meio saco, e aí arredondar aqui inventaria — ou comeria —
// meio saco a cada venda. Guarda o número honesto; quem arredonda é a tela.
const tresCasas = (v) => Math.max(0, Math.round(num(v) * 1000) / 1000);
export function linhaDe(item) { return tresCasas(item && item.linha); }
export function salvaDe(item) { return tresCasas(item && item.salva); }

// A venda come da LINHA DE FRENTE primeiro, e só encosta na reserva quando a
// frente acabou. É o que acontece de verdade na cozinha — e é o que faz o aviso
// de "abastece a linha" aparecer na hora certa, em vez de no fim da semana.
export function baixarDosFreezers(item, qtd) {
  const q = num(qtd);
  if (!ehPorcionado(item) || !(q > 0)) return item;
  const linha = linhaDe(item);
  const salva = salvaDe(item);
  const daLinha = Math.min(linha, q);
  const doSalva = Math.min(salva, q - daLinha);
  return { ...item, linha: tresCasas(linha - daLinha), salva: tresCasas(salva - doSalva) };
}

// ---- Helpers atômicos usados pela API /api/estoque (servidor) ----

// A unidade do conteúdo, limpa antes de ir pro banco.
//
// Este filtro aceitava só `ml` e `g`. O `un` — o pacote de 50 folhas, a caixa
// de 24 latas — era jogado fora EM SILÊNCIO: ela escolhia "50 un", salvava, o
// campo voltava vazio e nada dizia o porquê. Ela refazia o mesmo cadastro
// achando que estava errando, e o custo continuava cobrando o pacote inteiro
// por folha.
//
// Agora a lista é UMA só: a mesma que a tela oferece. Duas listas que
// precisam concordar sempre acabam discordando, e quem paga é quem digita.
const limparConteudoUnid = (u) => (UNIDADES_CONTEUDO.includes(String(u || '')) ? String(u) : '');

// A regra de porcionamento de um item, limpa antes de ir pro banco. Sem item
// bruto ou sem tamanho do saco não é uma regra — é meio cadastro, e meio
// cadastro aqui viraria aviso errado na cozinha. Então ou vem inteiro, ou não vem.
const limparSeparar = (v) => {
  if (!v || typeof v !== 'object') return null;
  const brutoId = String(v.brutoId || '');
  const gramas = num(v.gramas);
  if (!brutoId || !(gramas > 0)) return null;
  return {
    brutoId,
    gramas,
    unidade: limparConteudoUnid(v.unidade) || 'g',
    minLinha: Math.max(0, Math.round(num(v.minLinha))),
    minSalva: Math.max(0, Math.round(num(v.minSalva))),
    // Quanto vem no pacote inteiro, na unidade do bruto (batata: 2 kg). Só pra
    // mostrar "2 pacotes" em vez de "4,2 kg"; a carne não tem, cada peça é um peso.
    ...(num(v.pacote) > 0 ? { pacote: num(v.pacote) } : {}),
  };
};

// Cria um item novo do catálogo, com saldo inicial (se houver) já como
// movimento de "contagem".
export function novoItemEstoque(campos) {
  const saldo = num(campos?.saldo);
  const item = {
    id: uid(),
    nome: limparNome(campos?.nome),
    categoria: String(campos?.categoria || ''),
    unidade: String(campos?.unidade || 'un'),
    saldo,
    minimo: num(campos?.minimo),
    custo: num(campos?.custo),
    conteudo: num(campos?.conteudo),
    conteudoUnid: limparConteudoUnid(campos?.conteudoUnid),
    validade: ehData(campos?.validade) ? campos.validade : '',
    atualizadoEm: todayISO(),
    movimentos: saldo > 0 ? [{ id: uid(), tipo: 'contagem', qtd: saldo, saldoDepois: saldo, motivo: 'Saldo inicial', data: todayISO(), ts: Date.now() }] : [],
  };
  item.lotes = saldo > 0 ? entrarLote([], saldo, item.validade) : [];
  // Item porcionado nasce com os dois freezers. O saldo continua sendo a soma
  // dos dois — quem cadastra diz onde os sacos estão, não quantos existem.
  const sep = limparSeparar(campos?.separar);
  if (sep) {
    item.separar = sep;
    item.linha = tresCasas(campos?.linha);
    item.salva = tresCasas(campos?.salva);
    item.saldo = tresCasas(item.linha + item.salva);
  }
  return item;
}

// ---------------------------------------------------------------------------
// VALIDADE
// O "hoje" daqui é o DIA OPERACIONAL (a madrugada ainda conta como a noite de
// ontem), o mesmo que o Darci usa. Se um usasse o dia do calendário e o outro
// não, das 00h às 6h — bem na hora em que ela fecha o bar — a tela diria "vence
// hoje" e o Darci diria "vence amanhã".
//
// Uma data por produto, que a Karen atualiza quando abastece. Quando há lote
// misturado (uma lata de agosto e três de dezembro), vale a data mais próxima:
// é a que vai estragar primeiro, e é dela que ela precisa saber.
//
// Controle por lote seria mais exato, mas depende de alguém lembrar de marcar
// "esse lote acabou" toda vez. Num bar isso morre em dois meses, e aí o
// controle vira mentira — pior que não ter. Uma data só é honesta.

// Quantos dias faltam (negativo = já venceu). null se o item não tem data.
export function diasParaVencer(item, hoje = diaOperacional()) {
  if (!item || !ehData(item.validade)) return null;
  const a = new Date(item.validade + 'T12:00:00');
  const b = new Date(hoje + 'T12:00:00');
  return Math.round((a - b) / 86400000);
}

// O quanto isso é urgente. Os cortes são de bar: 3 dias é "usa agora ou perde",
// 7 dias dá pra planejar uma promoção ou encaixar num prato.
export function nivelValidade(dias) {
  if (dias == null) return null;
  if (dias < 0) return 'vencido';
  if (dias <= 3) return 'urgente';
  if (dias <= 7) return 'atencao';
  return 'ok';
}

// Só o que tem saldo: item zerado não estraga. Vem do mais urgente pro menos.
export function itensVencendo(estoque, hoje = diaOperacional(), ateDias = 7) {
  const out = [];
  for (const it of (estoque || [])) {
    if (!it || num(it.saldo) <= 0) continue;
    const dias = diasParaVencer(it, hoje);
    if (dias == null || dias > ateDias) continue;
    // Quanto vence NESTA data. Antes o aviso levava o saldo inteiro junto:
    // "14 latas vencem amanhã" quando eram 2 — e as outras 12 só em dezembro.
    const lotes = ordenarLotes(it.lotes);
    const qtdNoLote = lotes.length ? numQtd(lotes[0].qtd) : num(it.saldo);
    out.push({ item: it, dias, nivel: nivelValidade(dias), qtd: qtdNoLote, temOutrosLotes: lotes.length > 1 });
  }
  return out.sort((a, b) => a.dias - b.dias);
}

// "venceu ontem", "vence hoje", "vence amanhã", "vence em 5 dias"
export function textoValidade(dias) {
  if (dias == null) return '';
  if (dias < -1) return `venceu há ${Math.abs(dias)} dias`;
  if (dias === -1) return 'venceu ontem';
  if (dias === 0) return 'vence hoje';
  if (dias === 1) return 'vence amanhã';
  return `vence em ${dias} dias`;
}

// Aplica um movimento (entrada/saida/contagem) num item, devolvendo o item novo.
// `extra` guarda o que não cabe no motivo: hoje, QUEM pegou e quem lançou.
//
// O nome vai num campo próprio, e não só colado no texto do motivo, porque
// motivo é frase pra ler e campo é coisa pra agrupar. Com o nome dentro da
// frase, "saber quem pegou o que" dependeria de ficar lendo linha por linha —
// que é exatamente o trabalho que ela quer não ter.
export function aplicarMovimentoItem(item, tipo, qtd, motivo, validade, extra) {
  const saldoAtual = num(item.saldo);
  const q = numQtd(qtd); // ponto digitado no teclado do celular é decimal, não milhar
  let saldoNovo = saldoAtual, mov;
  if (tipo === 'entrada') { saldoNovo = saldoAtual + q; mov = { tipo: 'entrada', qtd: q, motivo: motivo || 'Entrada manual' }; }
  else if (tipo === 'saida') { saldoNovo = Math.max(0, saldoAtual - q); mov = { tipo: 'saida', qtd: q, motivo: motivo || 'Saída' }; }
  else { const dif = q - saldoAtual; saldoNovo = q; mov = { tipo: 'contagem', qtd: q, motivo: `Contagem${dif !== 0 ? ` (${dif > 0 ? '+' : ''}${Math.round(dif * 1000) / 1000})` : ''}` }; }
  saldoNovo = cincoCasas(saldoNovo);
  const movimento = { id: uid(), ...mov, saldoDepois: saldoNovo, data: todayISO(), ts: Date.now(), ...(extra && typeof extra === 'object' ? extra : {}) };
  const novo = { ...item, saldo: saldoNovo, atualizadoEm: todayISO(), movimentos: [movimento, ...(item.movimentos || [])].slice(0, MAX_MOV) };
  // Contou, é aquilo: o que foi vendido sem saldo antes já está dentro da conta.
  if (tipo === 'contagem') delete novo.semSaldo;
  // ITEM PORCIONADO: o saldo e a SOMA dos dois freezers, entao mexer so no
  // total deixa o item discordando de si mesmo.
  //
  // A baixa de VENDA ja fazia isso certo. Faltava todo o resto — cortesia,
  // consumo da casa, perda, desperdicio — que passa por aqui: a batata saia do
  // saldo e a Linha de Frente continuava dizendo que tinha cinco sacos.
  if (ehPorcionado(item)) {
    const linha = linhaDe(item);
    const salva = salvaDe(item);
    if (tipo === 'saida') {
      const f = baixarDosFreezers(item, q);
      novo.linha = f.linha;
      novo.salva = f.salva;
    } else if (tipo === 'entrada') {
      // Saco que chega pronto e reserva ate alguem levar pra frente.
      novo.linha = linha;
      novo.salva = tresCasas(salva + q);
    } else {
      // Contagem: o total contado manda. Mantem o que estiver na frente ate
      // onde o total permitir, e o resto vira reserva.
      novo.linha = Math.min(linha, saldoNovo);
      novo.salva = tresCasas(Math.max(0, saldoNovo - novo.linha));
    }
    novo.saldo = tresCasas(novo.linha + novo.salva);
  }
  // Os lotes seguem o saldo: entrada cria (ou engorda) um lote com a data
  // informada, saída come do que vence primeiro, contagem acerta o total.
  const lotes = garantirLotes(item);
  novo.lotes = tipo === 'entrada' ? entrarLote(lotes, q, validade)
    : tipo === 'saida' ? baixarLotes(lotes, q)
      : ajustarLotes(lotes, saldoNovo);
  // `validade` continua existindo como a data do lote mais próximo, pra tudo
  // que já lê esse campo seguir funcionando sem saber de lote.
  novo.validade = validadeDoItem(novo);
  return novo;
}

// Atualiza só os METADADOS de um item (nome, categoria, unidade, mínimo, custo,
// conteúdo) — nunca o saldo (que só muda por movimento). Assim uma edição da
// dona não sobrescreve uma baixa feita por uma venda ao mesmo tempo.
export function editarMetadadosItem(item, campos) {
  const novo = { ...item };
  if ('nome' in campos) novo.nome = limparNome(campos.nome);
  if ('categoria' in campos) novo.categoria = String(campos.categoria || '');
  if ('unidade' in campos) novo.unidade = String(campos.unidade || 'un');
  if ('minimo' in campos) novo.minimo = num(campos.minimo);
  if ('custo' in campos) novo.custo = num(campos.custo);
  if ('conteudo' in campos) novo.conteudo = num(campos.conteudo);
  if ('conteudoUnid' in campos) novo.conteudoUnid = limparConteudoUnid(campos.conteudoUnid);
  if ('validade' in campos) novo.validade = ehData(campos.validade) ? campos.validade : '';
  // A foto que ela mesma tirou do item (miniatura JPEG em data URL, já encolhida
  // pelo app). Vazio tira a foto e volta pro desenho. O que não for imagem, ou
  // for grande demais, é ignorado — a foto não pode inchar o estoque inteiro.
  if ('foto' in campos) {
    const f = String(campos.foto || '');
    if (!f) delete novo.foto;
    else if (f.length <= 60000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f)) novo.foto = f;
  }
  // A regra de porcionamento. Mandar `separar: null` desliga: o item volta a ser
  // um item comum, e os sacos que estavam nos freezers viram saldo simples.
  if ('separar' in campos) {
    const sep = limparSeparar(campos.separar);
    if (sep) {
      // Item que só agora virou porcionado: o que ele já tinha de saldo são
      // sacos que existem de verdade, e eles estão no fundo. Zerar aqui seria o
      // sistema apagando comida que está no freezer.
      const jaTinhaFreezer = novo.linha != null || novo.salva != null;
      novo.separar = sep;
      novo.linha = linhaDe(novo);
      novo.salva = jaTinhaFreezer ? salvaDe(novo) : tresCasas(novo.saldo);
      novo.saldo = tresCasas(novo.linha + novo.salva);
    } else {
      delete novo.separar;
      delete novo.linha;
      delete novo.salva;
    }
  }
  return novo;
}

// ---------------------------------------------------------------------------
// LOTES DE VALIDADE
// ---------------------------------------------------------------------------
// Antes cada item tinha UMA data de validade. Duas latas vencendo amanhã e doze
// vencendo em três meses viravam "vence amanhã" — e continuavam assim mesmo
// depois de ela jogar as duas fora, até o saldo zerar.
//
// Aviso falso repetido tem um custo preciso: ela para de olhar o aviso. E aí o
// dia que for verdade, passa batido.
//
// Agora cada entrada com data vira um LOTE. A saída come do lote que vence
// primeiro (PEPS — que é como se usa na prática: o mais velho na frente). O
// campo `validade` continua existindo como a data do lote mais próximo, pra
// tudo que já lia ele continuar funcionando.
const lotesDe = (item) => (Array.isArray(item && item.lotes) ? item.lotes : []).filter((l) => l && numQtd(l.qtd) > 0);

// Ordem canônica dos lotes: quem vence primeiro na frente, sem data no fim.
// Fixar a ordem importa porque a tela lista nessa ordem e a baixa segue ela —
// deixar o array na ordem em que as coisas aconteceram daria telas diferentes
// pro mesmo estoque.
const CHAVE_SEM_DATA = '9999-99-99';
export const ordenarLotes = (lotes) => [...(Array.isArray(lotes) ? lotes : [])]
  .filter((l) => l && numQtd(l.qtd) > 0)
  .sort((a, b) => (ehData(a.validade) ? a.validade : CHAVE_SEM_DATA).localeCompare(ehData(b.validade) ? b.validade : CHAVE_SEM_DATA));

// A data que vale pro item: a do lote que vence primeiro.
export function validadeDoItem(item) {
  const comData = lotesDe(item).filter((l) => ehData(l.validade)).sort((a, b) => a.validade.localeCompare(b.validade));
  return comData.length ? comData[0].validade : '';
}

// Entra quantidade num lote. Sem data, entra como "sem validade" — e isso é
// informação: não dá pra avisar do que ela não anotou.
export function entrarLote(lotes, qtd, validade) {
  const q = numQtd(qtd);
  const base = (Array.isArray(lotes) ? lotes : []).filter((l) => l && numQtd(l.qtd) > 0);
  if (!(q > 0)) return base;
  const data = ehData(validade) ? validade : '';
  // Mesma data = mesmo lote: não adianta criar uma linha por compra.
  const igual = base.find((l) => (l.validade || '') === data);
  if (igual) return ordenarLotes(base.map((l) => (l === igual ? { ...l, qtd: cincoCasas(numQtd(l.qtd) + q) } : l)));
  return ordenarLotes([...base, { id: uid(), qtd: cincoCasas(q), validade: data }]);
}

// Tira quantidade dos lotes, começando pelo que vence primeiro. Lote sem data
// vai por último: o que tem prazo é o que corre risco de estragar.
export function baixarLotes(lotes, qtd) {
  let resta = numQtd(qtd);
  if (!(resta > 0)) return (Array.isArray(lotes) ? lotes : []).filter((l) => l && numQtd(l.qtd) > 0);
  const ordem = ordenarLotes(lotes);
  const out = [];
  for (const l of ordem) {
    const tem = numQtd(l.qtd);
    if (resta <= 0) { out.push(l); continue; }
    const tira = Math.min(tem, resta);
    resta = cincoCasas(resta - tira);
    const sobra = cincoCasas(tem - tira);
    if (sobra > 0) out.push({ ...l, qtd: sobra });
  }
  return ordenarLotes(out);
}

// Depois de uma CONTAGEM, os lotes têm que somar o que ela contou. Sobrando,
// tira do que vence por último (o mais velho é o que ela usou). Faltando, a
// diferença entra sem data — não dá pra inventar validade pra o que apareceu.
export function ajustarLotes(lotes, saldoReal) {
  const alvo = numQtd(saldoReal);
  const atuais = (Array.isArray(lotes) ? lotes : []).filter((l) => l && numQtd(l.qtd) > 0);
  const soma = atuais.reduce((s, l) => s + numQtd(l.qtd), 0);
  if (!(alvo > 0)) return [];
  const dif = cincoCasas(alvo - soma);
  if (Math.abs(dif) < 0.0005) return ordenarLotes(atuais);
  if (dif > 0) return entrarLote(atuais, dif, '');
  // Contou menos: come do fim da fila (o que vence por último).
  const ordem = ordenarLotes(atuais).reverse();
  let resta = -dif;
  const out = [];
  for (const l of ordem) {
    const tem = numQtd(l.qtd);
    if (resta <= 0) { out.push(l); continue; }
    const tira = Math.min(tem, resta);
    resta = cincoCasas(resta - tira);
    const sobra = cincoCasas(tem - tira);
    if (sobra > 0) out.push({ ...l, qtd: sobra });
  }
  return ordenarLotes(out);
}

// Traz um item antigo (só com `validade`) pro mundo dos lotes, sem perder o que
// já estava lá.
export function garantirLotes(item) {
  if (Array.isArray(item && item.lotes)) return lotesDe(item);
  const saldo = num(item && item.saldo);
  if (!(saldo > 0)) return [];
  return [{ id: uid(), qtd: cincoCasas(saldo), validade: ehData(item && item.validade) ? item.validade : '' }];
}

// ---------------------------------------------------------------------------
// CONSUMO, PONTO DE REPOSIÇÃO E COBERTURA
// ---------------------------------------------------------------------------
// O "mínimo" do item era um número digitado à mão. Isso é chute: o ponto certo
// de repor depende de quanto sai por dia E de quanto o fornecedor demora pra
// entregar. Repor cedo demais deixa dinheiro parado; tarde demais falta no
// sábado, que é quando dói.

export const JANELA_CONSUMO = 21; // dias olhados pra medir o ritmo

// Quanto sai por dia, pelo extrato do item. Devolve null quando não há saída
// nenhuma na janela — sem consumo não há ritmo, e fingir zero faria o item
// parecer eterno.
export function consumoPorDia(item, hoje = diaOperacional(), janela = JANELA_CONSUMO) {
  const movs = Array.isArray(item && item.movimentos) ? item.movimentos : [];
  const desde = addDays(hoje, -janela);
  const saidas = movs.filter((m) => m && (m.tipo === 'saida' || m.tipo === 'venda') && (m.data || '') >= desde);
  const total = saidas.reduce((s, m) => s + numQtd(m.qtd), 0);
  if (!(total > 0)) return null;
  // Item recém-cadastrado: divide pelos dias de vida dele, senão o ritmo sai
  // menor do que é e o aviso chega tarde.
  const maisAntigo = movs.map((m) => (m && m.data) || '').filter(Boolean).sort()[0] || desde;
  const inicio = maisAntigo > desde ? maisAntigo : desde;
  const dias = Math.max(3, Math.round((new Date(hoje + 'T12:00:00') - new Date(inicio + 'T12:00:00')) / 864e5) || janela);
  return Math.round((total / dias) * 10000) / 10000;
}

// Em quantos dias o saldo acaba, no ritmo atual. null quando não dá pra saber.
export function coberturaEmDias(item, hoje = diaOperacional()) {
  const porDia = consumoPorDia(item, hoje);
  if (!(porDia > 0)) return null;
  return Math.floor(num(item.saldo) / porDia);
}

// Quanto deveria ser o mínimo deste item.
//
//   ponto de reposição = consumo por dia × (dias de entrega + dias de folga)
//
// A folga existe porque o fornecedor atrasa e o fim de semana vende mais que a
// média. Sem ela, o ponto de reposição acerta na média e erra sempre que a
// semana foge dela — que é metade das semanas.
export function minimoSugerido(item, prazoEntrega, hoje = diaOperacional(), folga = 2) {
  const porDia = consumoPorDia(item, hoje);
  if (!(porDia > 0)) return null;
  const dias = Math.max(0, num(prazoEntrega)) + Math.max(0, num(folga));
  if (!(dias > 0)) return null;
  return Math.round(porDia * dias * 1000) / 1000;
}

// A leitura de reposição de um item: o que ele tem, quanto dura, e se o mínimo
// cadastrado bate com o que o consumo pede.
export function leituraDeReposicao(item, prazoEntrega, hoje = diaOperacional()) {
  const porDia = consumoPorDia(item, hoje);
  const sugerido = minimoSugerido(item, prazoEntrega, hoje);
  const atual = num(item.minimo);
  const cobertura = coberturaEmDias(item, hoje);
  let estado = 'sem-dados';
  if (sugerido != null) {
    if (!(atual > 0)) estado = 'sem-minimo';
    else if (atual < sugerido * 0.7) estado = 'baixo';   // repõe tarde: vai faltar
    else if (atual > sugerido * 2) estado = 'alto';      // repõe cedo: dinheiro parado
    else estado = 'ok';
  }
  return { porDia, sugerido, atual, cobertura, estado };
}

// ---------------------------------------------------------------------------
// CURVA ABC: onde o dinheiro está de verdade
// ---------------------------------------------------------------------------
// Num bar de capital curto, a pergunta útil não é "o que é caro", é "o que come
// meu dinheiro". Classifica pelo valor CONSUMIDO no período (saiu × custo):
//   A = os que somam os primeiros 80% do consumo — são poucos e mandam no caixa
//   B = os 15% seguintes
//   C = o resto — muitos itens, pouco dinheiro
// Item parado (sem consumo) fica de fora da curva e aparece à parte: ele não
// tem classe, tem um problema.
export function curvaABC(estoque, hoje = diaOperacional(), janela = JANELA_CONSUMO) {
  const itens = Array.isArray(estoque) ? estoque : [];
  const linhas = [];
  const parados = [];
  for (const it of itens) {
    if (!it || !it.id) continue;
    const porDia = consumoPorDia(it, hoje, janela);
    const custo = num(it.custo);
    const parado = num(it.saldo) * custo;
    if (!(porDia > 0)) {
      if (num(it.saldo) > 0) parados.push({ id: it.id, nome: limparNome(it.nome), saldo: num(it.saldo), unidade: it.unidade || 'un', parado: Math.round(parado * 100) / 100 });
      continue;
    }
    linhas.push({
      id: it.id, nome: limparNome(it.nome), unidade: it.unidade || 'un',
      porDia, saldo: num(it.saldo), custo,
      consumoValor: Math.round(porDia * janela * custo * 100) / 100,
      parado: Math.round(parado * 100) / 100,
      cobertura: coberturaEmDias(it, hoje),
    });
  }
  linhas.sort((a, b) => b.consumoValor - a.consumoValor);
  const total = linhas.reduce((s, l) => s + l.consumoValor, 0);
  let acum = 0;
  for (const l of linhas) {
    // A classe sai do acumulado ANTES deste item. Olhando o acumulado depois,
    // um item que sozinho passa de 80% (acontece sempre que um ingrediente
    // domina o consumo) cairia em B — e o maior de todos tem que ser A.
    const antes = total > 0 ? acum / total : 1;
    acum += l.consumoValor;
    l.classe = antes < 0.8 ? 'A' : antes < 0.95 ? 'B' : 'C';
    l.acumulado = Math.round((total > 0 ? acum / total : 1) * 1000) / 10;
  }
  parados.sort((a, b) => b.parado - a.parado);
  return {
    linhas, parados,
    total: Math.round(total * 100) / 100,
    janela,
    porClasse: ['A', 'B', 'C'].map((c) => {
      const doGrupo = linhas.filter((l) => l.classe === c);
      return {
        classe: c, itens: doGrupo.length,
        valor: Math.round(doGrupo.reduce((s, l) => s + l.consumoValor, 0) * 100) / 100,
        parado: Math.round(doGrupo.reduce((s, l) => s + l.parado, 0) * 100) / 100,
      };
    }),
    paradoTotal: Math.round(parados.reduce((s, p) => s + p.parado, 0) * 100) / 100,
  };
}
