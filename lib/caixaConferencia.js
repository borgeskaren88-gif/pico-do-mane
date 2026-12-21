// A CONFERÊNCIA DO CAIXA, FORMA POR FORMA — e o "detetive" da diferença.
//
// "Tem sido bem difícil achar os furos na hora de fechar o caixa, tem sempre
// fechado com mais e eu acabo não achando aonde está o erro. Procure sistemas
// que têm caixa e se inspire nos melhores."
//
// O que os melhores fazem (Toast, Square, e os brasileiros que fecham por forma
// de pagamento) e que o PicoOS não fazia:
//
//  1. CONFERIR CADA FORMA, NÃO SÓ A GAVETA. Aqui só se contava o dinheiro — e
//     no Pico o dinheiro é a menor parte (a maioria é Pix e cartão). Uma sobra
//     no Pix com uma falta igual no Débito não é sobra nenhuma: é um pagamento
//     marcado na forma errada. Só dá pra ver isso olhando as formas lado a lado:
//     o que o sistema diz × o que a maquininha e o banco dizem.
//  2. REGISTRAR O QUE ENTRA E SAI DA GAVETA FORA DAS VENDAS (sangria e
//     suprimento). Pagar o gelo com o dinheiro da gaveta, ou pôr mais troco,
//     sem registrar, vira falta ou sobra "misteriosa" no fim da noite.
//  3. UM EXTRATO LINHA POR LINHA, pra comparar com o relatório da maquininha e
//     o extrato do banco: o que está lá e não está aqui é a sobra.
//  4. E, em vez de deixar ela caçar sozinha, o app aponta onde olhar primeiro:
//     a diferença tem exatamente o valor de alguma conta? de um fiado em aberto?
//     dos 10% de uma mesa que fechou sem serviço? do fundo de troco?
//
// Tudo aqui é função pura (sem banco, sem tela): o servidor chama na hora de
// fechar, a tela mostra, e o laboratório testa as regras uma por uma.

// Com ".js" no fim de propósito: o laboratório importa este arquivo direto no
// Node, que não adivinha a extensão como o Next.
import { num } from './util.js';

export const FORMAS_CONF = ['Dinheiro', 'Pix', 'Crédito', 'Débito'];
const n2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const arr = (v) => (Array.isArray(v) ? v : []);
// Duas quantias "são a mesma" se a diferença for de até 10 centavos: cobre
// arredondamento de 10% e de divisão de conta, sem casar valores diferentes.
const TOL = 0.1;
const igual = (a, b) => Math.abs(n2(a) - n2(b)) <= TOL;
const brl = (v) => `R$ ${n2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const horaBR = (iso) => {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return ''; }
};
export const diaBR = (iso) => {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch { return String(iso).slice(0, 10); }
};

// Como a conta aparece pra quem está conferindo: "Mesa 5", "Pulseira 101 ·
// Ana", "Balcão".
export function rotuloVenda(v) {
  if (!v) return '';
  const base = v.balcao || v.mesa === 'Balcão' ? 'Balcão' : v.pulseira ? `Pulseira ${v.mesa}` : `Mesa ${v.mesa}`;
  return v.nome ? `${base} · ${v.nome}` : base;
}

// A TROCA: o cliente manda Pix (ou passa o cartão) e leva o valor em
// dinheiro. Não é venda nem despesa — o dinheiro só muda de lugar: sai da
// gaveta e entra no Pix. No caixa de 19/12, registrada como "Tirar dinheiro",
// ela virou R$ 20 de sobra no Pix que ninguém achava.
export const FORMAS_TROCA = ['Pix', 'Crédito', 'Débito'];

// Como cada registro da gaveta aparece pra quem confere.
export function rotuloMovimento(m) {
  if (!m) return '';
  const base = m.tipo === 'troca' ? `Troca: dinheiro por ${m.forma}` : m.tipo === 'sangria' ? 'Tirou da gaveta' : 'Pôs troco';
  return m.motivo ? `${base} · ${m.motivo}` : base;
}

// Sangria (tirou dinheiro da gaveta), suprimento (pôs troco) e trocas
// (dinheiro que saiu da gaveta e entrou no Pix/cartão).
export function somaMovimentos(movimentos) {
  let sangria = 0; let suprimento = 0;
  const troca = { Pix: 0, 'Crédito': 0, 'Débito': 0 };
  for (const m of arr(movimentos)) {
    if (!m) continue;
    if (m.tipo === 'sangria') sangria = n2(sangria + n2(m.valor));
    else if (m.tipo === 'suprimento') suprimento = n2(suprimento + n2(m.valor));
    else if (m.tipo === 'troca' && FORMAS_TROCA.includes(m.forma)) troca[m.forma] = n2(troca[m.forma] + n2(m.valor));
  }
  const trocaTotal = n2(troca.Pix + troca['Crédito'] + troca['Débito']);
  return { sangria, suprimento, troca, trocaTotal };
}

// O que o SISTEMA diz que entrou em cada forma neste caixa.
// Dinheiro = o que tem que estar na gaveta (fundo + vendas + fiado recebido +
// suprimento − sangria − trocas). As outras = vendas + fiado recebido + trocas
// naquela forma.
export function esperadoPorForma(caixa, entradas, fiadoRecebido) {
  const e = entradas || {};
  const fr = fiadoRecebido || {};
  const { sangria, suprimento, troca, trocaTotal } = somaMovimentos(caixa && caixa.movimentos);
  return {
    Dinheiro: n2(n2(caixa && caixa.saldoInicial) + n2(e.Dinheiro) + n2(fr.Dinheiro) + suprimento - sangria - trocaTotal),
    Pix: n2(n2(e.Pix) + n2(fr.Pix) + troca.Pix),
    'Crédito': n2(n2(e['Crédito']) + n2(fr['Crédito']) + troca['Crédito']),
    'Débito': n2(n2(e['Débito']) + n2(fr['Débito']) + troca['Débito']),
  };
}

// Só o que foi digitado entra na conferência: forma em branco é forma não
// conferida (e não "zero"). Fechar o caixa nunca trava por falta de número.
//
// "No conferir na maquininha tens que acrescentar a vírgula, porque não tem,
// só ponto, aí dá erro." O teclado do iPhone dela só tem ponto: ela digita
// 981.18, e a régua antiga apagava TODO ponto antes de ler — virava 98.118.
// (O mesmo furo que já tinha fechado uma comanda de R$ 299,99 em R$ 32.998,90.)
// Agora é o `num` da casa, o mesmo que a tela usa pra mostrar a diferença:
// "981.18" e "981,18" são 981,18; "3.968,42" e "3968.42" são 3.968,42.
export function limparConferido(c) {
  const out = {};
  for (const f of FORMAS_CONF) {
    const v = c && c[f];
    if (v == null || String(v).trim() === '') continue;
    if (!/\d/.test(String(v))) continue;
    const n = num(v);
    if (Number.isFinite(n) && n >= 0 && n < 10000000) out[f] = n2(n);
  }
  return out;
}

export function compararFormas(esperado, conferido) {
  const linhas = FORMAS_CONF.map((forma) => {
    const sistema = n2(esperado && esperado[forma]);
    const tem = conferido && conferido[forma] != null;
    const conf = tem ? n2(conferido[forma]) : null;
    const dif = tem ? n2(conf - sistema) : null;
    return { forma, sistema, conferido: conf, dif };
  });
  const conferidas = linhas.filter((l) => l.dif != null);
  const total = n2(conferidas.reduce((s, l) => s + l.dif, 0));
  return { linhas, total, conferidas: conferidas.length };
}

// Cada pagamento do caixa, pra procurar quem tem o valor da diferença.
function pagamentosDoCaixa(vendas) {
  const out = [];
  for (const v of arr(vendas)) {
    const pags = Array.isArray(v.pagamentos) ? v.pagamentos : (v.pagamento ? [{ forma: v.pagamento, valor: v.total }] : []);
    for (const p of pags) {
      if (!p || !(n2(p.valor) > 0)) continue;
      out.push({ forma: p.forma, valor: n2(p.valor), rotulo: rotuloVenda(v), hora: horaBR(v.fechadaEm), parcial: !!p.parcial, vendaId: v.id });
    }
  }
  return out;
}

const listaCurta = (xs, n = 4) => xs.slice(0, n);
const itemPag = (p) => ({ rotulo: p.rotulo, hora: p.hora, valor: p.valor, forma: p.forma });

// Retirada da gaveta que foi, na verdade, uma TROCA: o cliente mandou Pix (ou
// passou o cartão) e levou o valor em dinheiro. Devolve a forma por onde o
// dinheiro voltou ("cartão" quando não diz qual), ou '' se não é troca.
export function formaDaTroca(motivo) {
  const t = String(motivo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bpix\b/.test(t)) return 'Pix';
  if (/\bcredito\b/.test(t)) return 'Crédito';
  if (/\bdebito\b/.test(t)) return 'Débito';
  if (/\bcartao\b|\bmaquin/.test(t)) return 'cartão';
  return '';
}

// O DETETIVE. Recebe as linhas da conferência e o que o servidor sabe do
// turno, e devolve onde olhar primeiro — do mais certeiro pro mais genérico.
//
// Cada pista diz o PORQUÊ ("a sobra tem exatamente o valor de…"), e não acusa
// ninguém: é um lugar pra conferir, não uma conclusão.
export function pistasDoCaixa({
  linhas = [], vendas = [], saldoInicial = 0, fiadosAbertos = [], recebidosForaDoCaixa = [], comandasComParcial = [], movimentos = [],
} = {}) {
  const pistas = [];
  const difs = {};
  for (const l of linhas) if (l && l.dif != null && Math.abs(l.dif) > 0.009) difs[l.forma] = l.dif;
  if (!Object.keys(difs).length) return pistas;
  const pags = pagamentosDoCaixa(vendas);
  const retiradas = arr(movimentos).filter((m) => m && m.tipo === 'sangria' && n2(m.valor) > 0);
  // Tudo o que saiu da gaveta registrado: retiradas e trocas.
  const saidas = arr(movimentos).filter((m) => m && (m.tipo === 'sangria' || m.tipo === 'troca') && n2(m.valor) > 0);
  const trocasRegistradas = arr(movimentos).filter((m) => m && m.tipo === 'troca' && n2(m.valor) > 0);

  // 0. TROCA DE DINHEIRO POR PIX (ou cartão). No caixa de 19/12 sobravam
  // R$ 121,39 e ela não achava onde. Um pedaço estava no próprio caixa: às
  // 22:29, "Tirar dinheiro" de R$ 20, motivo "Trocado por pix". O cliente
  // mandou R$ 20 no Pix e levou R$ 20 em dinheiro: o sistema registrou a saída
  // da gaveta, mas não a entrada no Pix, e o Pix aparecia R$ 20 a mais.
  // Quando o motivo da retirada fala em Pix (ou cartão) e essa forma sobrou
  // pelo menos isso, essa pista vem primeiro e as outras procuram só o resto.
  const trocas = {};
  for (const m of retiradas) {
    const alvo = formaDaTroca(m.motivo);
    if (!alvo) continue;
    const f = (alvo === 'cartão' ? ['Crédito', 'Débito'] : [alvo]).find((o) => difs[o] > 0 && n2(m.valor) <= difs[o] + TOL);
    if (!f) continue;
    difs[f] = n2(difs[f] - n2(m.valor));
    (trocas[f] = trocas[f] || []).push(m);
  }
  for (const [f, ms] of Object.entries(trocas)) {
    const soma = n2(ms.reduce((s, m) => s + n2(m.valor), 0));
    const resto = difs[f];
    const onde = f === 'Pix' ? 'no Pix' : `no ${f}`;
    pistas.push({
      id: `troca-dinheiro-${f}`, tipo: 'troca-por-dinheiro', forte: true,
      titulo: `${brl(soma)} da sobra ${onde} ${ms.length === 1 ? 'é a troca' : 'são as trocas'} por dinheiro`,
      detalhe: `Tiraram ${brl(soma)} da gaveta pra dar a quem pagou ${onde}. O dinheiro saiu e o ${f} entrou, então isso não é sobra de verdade. `
        + (Math.abs(resto) <= TOL ? `Com isso, o ${f} bate.` : `Tirando a troca, sobra ${brl(resto)} ${onde} — as pistas abaixo procuram esse resto.`)
        + ' Da próxima vez, registra no botão "Troca por Pix/cartão", que já faz essa conta.',
      itens: listaCurta(ms).map((m) => ({ rotulo: rotuloMovimento(m), hora: horaBR(m.em), valor: n2(m.valor), forma: '' })),
    });
    if (Math.abs(resto) <= TOL) delete difs[f];
  }
  const formasComDif = Object.keys(difs);
  const explicada = new Set();

  // 1. FORMA TROCADA: sobra numa forma e falta do mesmo tamanho noutra.
  for (const a of formasComDif) {
    for (const b of formasComDif) {
      if (a === b || explicada.has(a) || explicada.has(b)) continue;
      if (difs[a] > 0 && difs[b] < 0 && igual(difs[a], -difs[b])) {
        const x = difs[a];
        const candidatos = pags.filter((p) => p.forma === b && igual(p.valor, x));
        pistas.push({
          id: `troca-${a}-${b}`, tipo: 'forma-trocada', forte: true,
          titulo: `Sobrou ${brl(x)} no ${a} e faltou ${brl(x)} no ${b}`,
          detalhe: `Quase certo que um pagamento de ${brl(x)} foi marcado como ${b} mas entrou no ${a}. No total, não falta nem sobra nada.`,
          itens: listaCurta(candidatos).map(itemPag),
        });
        explicada.add(a); explicada.add(b);
      }
    }
  }

  for (const f of formasComDif) {
    if (explicada.has(f)) continue;
    const d = difs[f];
    const x = Math.abs(d);
    const naGaveta = f === 'Dinheiro';
    const ondeEntra = naGaveta ? 'na gaveta' : f === 'Pix' ? 'no Pix' : `na maquininha (${f})`;

    if (d > 0) {
      // 1b. Gaveta: uma retirada registrada que talvez não tenha saído. No
      // 19/12 a gaveta sobrou R$ 21,21 com a troca de R$ 20 registrada — se
      // os R$ 20 ficaram lá, sobra só R$ 1,21 (moeda, troco).
      if (naGaveta) {
        const ficou = saidas.filter((m) => n2(m.valor) <= x + TOL && x - n2(m.valor) <= 5 + TOL);
        if (ficou.length) {
          const exata = ficou.some((m) => igual(m.valor, x));
          const m0 = ficou.find((m) => igual(m.valor, x)) || ficou[0];
          const resto = n2(x - n2(m0.valor));
          pistas.push({
            id: 'retirada-ficou', tipo: 'retirada-nao-saiu', forte: exata,
            titulo: exata ? `A sobra na gaveta tem o valor exato de uma retirada registrada` : `A sobra na gaveta é quase o valor de uma retirada registrada`,
            detalhe: `Se esse dinheiro acabou não saindo da gaveta (ou voltou pra ela), ele aparece como sobra${resto > 0.009 ? ` — e aí sobra só ${brl(resto)}` : ''}. Pergunta pra quem registrou.`,
            itens: listaCurta(ficou).map((m) => ({ rotulo: rotuloMovimento(m), hora: horaBR(m.em), valor: n2(m.valor), forma: '' })),
          });
        }
      }
      // 2. O valor exato de um pagamento marcado em OUTRA forma.
      const outra = pags.filter((p) => p.forma !== f && p.forma !== 'Fiado' && p.forma !== 'Reserva' && igual(p.valor, x));
      if (outra.length) {
        pistas.push({
          id: `outra-${f}`, tipo: 'mesmo-valor-outra-forma', forte: true,
          titulo: `A sobra de ${brl(x)} ${ondeEntra} tem o valor exato de ${outra.length === 1 ? 'um pagamento' : 'pagamentos'} de outra forma`,
          detalhe: `Pode ter sido pago no ${f} e marcado errado. Confere ${outra.length === 1 ? 'essa conta' : 'essas contas'} no ${f === 'Dinheiro' ? 'relatório da maquininha e no banco' : 'outro lugar'}:`,
          itens: listaCurta(outra).map(itemPag),
        });
      }
      // 3. Uma conta deste turno que foi pro fiado com esse valor.
      const fiadoHoje = pags.filter((p) => p.forma === 'Fiado' && igual(p.valor, x));
      if (fiadoHoje.length) {
        pistas.push({
          id: `fiado-hoje-${f}`, tipo: 'fiado-pago-na-hora', forte: true,
          titulo: `${brl(x)} foi pro fiado hoje — e é o tamanho da sobra`,
          detalhe: `Se o cliente acabou pagando na hora (${f}), a conta continua como fiado e o dinheiro sobra ${ondeEntra}.`,
          itens: listaCurta(fiadoHoje).map(itemPag),
        });
      }
      // 4. Um fiado em aberto (de qualquer dia) com esse valor.
      const fiadoAberto = arr(fiadosAbertos).filter((fa) => fa && igual(fa.aberto, x));
      if (fiadoAberto.length) {
        pistas.push({
          id: `fiado-aberto-${f}`, tipo: 'fiado-em-aberto', forte: true,
          titulo: `${fiadoAberto.length === 1 ? `${fiadoAberto[0].nome} devia` : 'Tem fiado em aberto de'} exatamente ${brl(x)}`,
          detalhe: `Pode ter pagado hoje (${f}) e ninguém registrou o recebimento. Se foi isso, é só marcar como recebido em Fiados.`,
          itens: listaCurta(fiadoAberto).map((fa) => ({ rotulo: fa.nome, hora: fa.desde ? `desde ${fa.desde.split('-').reverse().slice(0, 2).join('/')}` : '', valor: fa.aberto, forma: 'Fiado' })),
        });
      }
      // 5. Mesa que fechou SEM os 10%, e os 10% dela são a sobra.
      const semServico = arr(vendas).filter((v) => v && !(n2(v.servico) > 0) && n2(v.subtotal) > 0 && igual(n2(v.subtotal) * 0.1, x));
      if (semServico.length) {
        pistas.push({
          id: `servico-${f}`, tipo: 'servico', forte: true,
          titulo: `A sobra é o 10% de uma conta que fechou sem serviço`,
          detalhe: 'Se o serviço foi tirado no sistema mas o cliente pagou com os 10% (ou passou com 10% na maquininha), sobra exatamente isso.',
          itens: listaCurta(semServico).map((v) => ({ rotulo: rotuloVenda(v), hora: horaBR(v.fechadaEm), valor: n2(n2(v.subtotal) * 0.1), forma: '10%' })),
        });
      }
      // 6. Passou duas vezes na maquininha / mandou o Pix duas vezes.
      if (!naGaveta) {
        const repetido = pags.filter((p) => p.forma === f && igual(p.valor, x));
        if (repetido.length) {
          pistas.push({
            id: `duas-vezes-${f}`, tipo: 'cobrou-duas-vezes', forte: true,
            titulo: `Tem conta de ${brl(x)} no ${f} — o tamanho da sobra`,
            detalhe: f === 'Pix' ? 'O cliente pode ter mandado o Pix duas vezes. Procura dois Pix iguais no extrato.' : 'Pode ter passado duas vezes na maquininha. Procura duas transações iguais no relatório dela.',
            itens: listaCurta(repetido).map(itemPag),
          });
        }
      }
      // 7. Fiado recebido hoje, mas registrado com o caixa fechado.
      const fora = arr(recebidosForaDoCaixa).filter((r) => r && (r.forma === f));
      const foraSoma = n2(fora.reduce((s, r) => s + n2(r.valor), 0));
      if (fora.length && (fora.some((r) => igual(r.valor, x)) || igual(foraSoma, x))) {
        pistas.push({
          id: `fora-${f}`, tipo: 'recebido-fora-do-caixa', forte: true,
          titulo: `Fiado recebido hoje no ${f} ficou fora do caixa`,
          detalhe: 'Foi registrado quando não tinha caixa aberto, então o dinheiro entrou mas o caixa não somou.',
          itens: listaCurta(fora).map((r) => ({ rotulo: r.nome || 'Fiado', hora: '', valor: n2(r.valor), forma: r.forma })),
        });
      }
      // 8. Conta ainda aberta que já recebeu parte.
      const parciais = arr(comandasComParcial).filter((c) => c && arr(c.formas).includes(f));
      if (parciais.length) {
        pistas.push({
          id: `parcial-${f}`, tipo: 'parcial-em-aberto', forte: false,
          titulo: 'Tem conta aberta que já recebeu uma parte',
          detalhe: 'Esse dinheiro já entrou, mas só soma no caixa quando a conta fecha. Fecha as contas antes de fechar o caixa.',
          itens: listaCurta(parciais).map((c) => ({ rotulo: c.rotulo, hora: '', valor: n2(c.valor), forma: f })),
        });
      }
      // 9. Gaveta: fundo de troco não informado / troco posto sem registrar.
      if (naGaveta && !(n2(saldoInicial) > 0)) {
        pistas.push({
          id: 'fundo-zero', tipo: 'fundo-de-troco', forte: false,
          titulo: 'O caixa abriu com fundo de troco R$ 0,00',
          detalhe: 'Se já tinha troco na gaveta quando abriu, ele aparece como sobra. Na próxima, digita o troco na abertura.',
          itens: [],
        });
      }
      if (naGaveta && x >= 10 && Math.abs(x - Math.round(x / 5) * 5) < 0.01) {
        pistas.push({
          id: 'suprimento', tipo: 'suprimento-sem-registro', forte: false,
          titulo: `${brl(x)} é um valor redondo`,
          detalhe: 'Alguém pode ter posto troco na gaveta sem registrar. Da próxima vez, usa "Pôr troco".',
          itens: [],
        });
      }
      // 10. Pouquinho: troco deixado, gorjeta.
      if (x <= Math.max(5, n2(linhas.find((l) => l.forma === f)?.sistema) * 0.01)) {
        pistas.push({
          id: `gorjeta-${f}`, tipo: 'gorjeta', forte: false,
          titulo: `Sobra pequena (${brl(x)})`,
          detalhe: naGaveta ? 'Costuma ser troco que o cliente deixou ou arredondamento.' : f === 'Pix' ? 'Costuma ser gorjeta ou cliente que mandou a mais.' : 'Costuma ser gorjeta digitada na maquininha.',
          itens: [],
        });
      }
      // 11. O genérico: venda que não passou pelo sistema.
      pistas.push({
        id: `fora-do-sistema-${f}`, tipo: 'venda-sem-comanda', forte: false,
        titulo: naGaveta ? 'Dinheiro que entrou sem conta no sistema' : `Venda cobrada direto ${f === 'Pix' ? 'no Pix' : 'na maquininha'} sem conta no sistema`,
        detalhe: naGaveta
          ? 'Venda no balcão sem comanda, entrada, couvert. Abre o extrato abaixo e confere as contas em dinheiro.'
          : `Abre o extrato abaixo e compara linha por linha com ${f === 'Pix' ? 'o extrato do banco' : 'o relatório da maquininha'}: o que estiver lá e não estiver aqui é a sobra.`,
        itens: [],
      });
    } else {
      // FALTA.
      // Troca registrada, mas o Pix (ou o cartão) não caiu: o dinheiro saiu da
      // gaveta e não entrou nada no lugar.
      const naoCaiu = naGaveta ? [] : trocasRegistradas.filter((m) => m.forma === f && igual(m.valor, x));
      if (naoCaiu.length) {
        pistas.push({
          id: `troca-nao-caiu-${f}`, tipo: 'troca-nao-caiu', forte: true,
          titulo: `A falta de ${brl(x)} ${ondeEntra} é o valor de uma troca registrada`,
          detalhe: `Confere se ${f === 'Pix' ? 'o Pix da troca caiu mesmo no banco' : 'a troca passou mesmo na maquininha'}. Se não caiu, o dinheiro saiu da gaveta e não entrou nada no lugar.`,
          itens: listaCurta(naoCaiu).map((m) => ({ rotulo: rotuloMovimento(m), hora: horaBR(m.em), valor: n2(m.valor), forma: '' })),
        });
      }
      if (naGaveta && n2(saldoInicial) > 0 && igual(x, saldoInicial)) {
        pistas.push({
          id: 'fundo-esquecido', tipo: 'fundo-de-troco', forte: true,
          titulo: `Faltou exatamente o fundo de troco (${brl(saldoInicial)})`,
          detalhe: 'É o erro mais comum de todos: o troco do começo da noite não foi contado junto (ou já foi guardado separado).',
          itens: [],
        });
      }
      const mesmo = pags.filter((p) => p.forma === f && igual(p.valor, x));
      if (mesmo.length) {
        pistas.push({
          id: `nao-cobrou-${f}`, tipo: 'pagamento-nao-entrou', forte: true,
          titulo: `A falta de ${brl(x)} tem o valor exato de ${mesmo.length === 1 ? 'uma conta' : 'contas'} no ${f}`,
          detalhe: naGaveta ? 'Pode ter sido paga de outro jeito (Pix, cartão) e marcada como dinheiro.' : `Confere se ela aparece ${f === 'Pix' ? 'no extrato do banco' : 'no relatório da maquininha'} — pode ter sido paga de outra forma, ou não ter passado.`,
          itens: listaCurta(mesmo).map(itemPag),
        });
      }
      if (naGaveta && x >= 10 && Math.abs(x - Math.round(x / 5) * 5) < 0.01) {
        pistas.push({
          id: 'sangria', tipo: 'sangria-sem-registro', forte: false,
          titulo: `${brl(x)} é um valor redondo`,
          detalhe: 'Alguém pode ter tirado dinheiro da gaveta (gelo, motoboy, vale) sem registrar. Da próxima vez, usa "Tirar dinheiro".',
          itens: [],
        });
      }
      pistas.push({
        id: `falta-extrato-${f}`, tipo: 'conferir-extrato', forte: false,
        titulo: `Falta ${ondeEntra}`,
        detalhe: naGaveta
          ? 'Confere se alguém tirou dinheiro da gaveta e se todo pagamento marcado como dinheiro foi mesmo em dinheiro.'
          : `Compara o extrato abaixo com ${f === 'Pix' ? 'o do banco' : 'o relatório da maquininha'}: o que estiver aqui e não estiver lá é a falta.`,
        itens: [],
      });
    }
  }
  return pistas;
}

// O EXTRATO DO CAIXA: tudo o que mexeu nele, na ordem em que aconteceu.
// É a lista pra pôr do lado do relatório da maquininha e do extrato do banco.
export function extratoDoCaixa(caixa, vendasDoCaixa, todas) {
  const linhas = [];
  if (!caixa) return linhas;
  linhas.push({ em: caixa.abertoEm || '', hora: horaBR(caixa.abertoEm), tipo: 'abertura', rotulo: 'Abriu o caixa · fundo de troco', formas: [{ forma: 'Dinheiro', valor: n2(caixa.saldoInicial) }] });
  for (const v of arr(vendasDoCaixa)) {
    const pags = Array.isArray(v.pagamentos) ? v.pagamentos : (v.pagamento ? [{ forma: v.pagamento, valor: v.total }] : []);
    linhas.push({
      em: v.fechadaEm || '', hora: horaBR(v.fechadaEm), tipo: 'venda', rotulo: rotuloVenda(v),
      formas: pags.filter((p) => p && n2(p.valor) > 0).map((p) => ({ forma: p.forma, valor: n2(p.valor), parcial: !!p.parcial })),
      total: n2(v.total), servico: n2(v.servico),
    });
  }
  for (const v of arr(todas)) {
    for (const rc of arr(v && v.recebimentos)) {
      if (!rc || rc.caixaId !== caixa.id || !(n2(rc.valor) > 0)) continue;
      linhas.push({ em: rc.em || '', hora: rc.em ? horaBR(rc.em) : '', tipo: 'fiado', rotulo: `Fiado recebido · ${v.nome || rotuloVenda(v)}`, formas: [{ forma: rc.forma, valor: n2(rc.valor) }] });
    }
  }
  for (const m of arr(caixa.movimentos)) {
    if (!m) continue;
    linhas.push({
      em: m.em || '', hora: horaBR(m.em), tipo: m.tipo, id: m.id,
      rotulo: rotuloMovimento(m),
      // A troca mexe em duas formas: sai da gaveta, entra no Pix (ou cartão).
      formas: m.tipo === 'troca'
        ? [{ forma: 'Dinheiro', valor: -n2(m.valor) }, { forma: m.forma, valor: n2(m.valor) }]
        : [{ forma: 'Dinheiro', valor: m.tipo === 'sangria' ? -n2(m.valor) : n2(m.valor) }],
      por: m.por || '',
    });
  }
  // Na ordem do relógio; o que não tem hora (fiado antigo sem carimbo) vai pro fim.
  // A abertura é sempre a primeira linha (é o ponto de partida), mesmo que
  // alguma conta tenha sido lançada antes de abrir.
  const peso = (l) => (l.tipo === 'abertura' ? 0 : l.em ? 1 : 2);
  return linhas.sort((a, b) => peso(a) - peso(b) || String(a.em).localeCompare(String(b.em)));
}

// Fiados que ainda estão em aberto: quanto cada um ainda deve.
export function fiadosEmAberto(todas) {
  const out = [];
  for (const v of arr(todas)) {
    if (!v || v.pago) continue;
    const fiado = n2(v.fiado != null ? v.fiado : (v.pagamento === 'Fiado' ? v.total : 0));
    if (!(fiado > 0)) continue;
    // "abatido" é o que já foi baixado (recebido ou perdoado); vendas antigas
    // sem ele somam os recebimentos.
    const recebido = v.abatido != null ? n2(v.abatido) : n2(arr(v.recebimentos).reduce((s, r) => s + n2(r && r.valor), 0));
    const aberto = n2(fiado - recebido);
    if (aberto > 0.009) out.push({ nome: v.nome || rotuloVenda(v), aberto, desde: v.data || '' });
  }
  return out;
}

// Fiado recebido nos dias do caixa, mas registrado sem caixa aberto (o
// dinheiro de verdade entrou, o caixa não somou). "Sem dinheiro" (desconto no
// salário, troca) não conta: esse não entrou em lugar nenhum.
export function recebidosForaDoCaixa(todas, dias) {
  const ds = new Set(arr(dias).filter(Boolean));
  const out = [];
  for (const v of arr(todas)) {
    for (const rc of arr(v && v.recebimentos)) {
      if (!rc || rc.caixaId || rc.semDinheiro || !ds.has(rc.data) || !FORMAS_CONF.includes(rc.forma)) continue;
      if (!(n2(rc.valor) > 0)) continue;
      out.push({ nome: v.nome || rotuloVenda(v), valor: n2(rc.valor), forma: rc.forma });
    }
  }
  return out;
}

// O PADRÃO das últimas noites conferidas: a sobra mora sempre na mesma forma?
export function padraoDasDiferencas(historico = []) {
  const noites = arr(historico).filter((c) => c && Array.isArray(c.conferenciaFormas) && c.conferenciaFormas.some((l) => l && l.dif != null));
  const porForma = {};
  let sobras = 0; let faltas = 0; let somaSobra = 0; let somaFalta = 0;
  for (const c of noites) {
    let total = 0;
    for (const l of c.conferenciaFormas) {
      if (!l || l.dif == null || Math.abs(l.dif) < 0.01) continue;
      total = n2(total + l.dif);
      const pf = porForma[l.forma] || (porForma[l.forma] = { forma: l.forma, sobras: 0, faltas: 0, soma: 0 });
      if (l.dif > 0) pf.sobras += 1; else pf.faltas += 1;
      pf.soma = n2(pf.soma + l.dif);
    }
    if (total > 0.009) { sobras += 1; somaSobra = n2(somaSobra + total); } else if (total < -0.009) { faltas += 1; somaFalta = n2(somaFalta + total); }
  }
  const formas = Object.values(porForma).sort((a, b) => (b.sobras + b.faltas) - (a.sobras + a.faltas) || Math.abs(b.soma) - Math.abs(a.soma));
  return { noites: noites.length, sobras, faltas, somaSobra, somaFalta, formas, principal: formas[0] || null };
}
