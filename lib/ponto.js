// Saldo de horas de quem bate ponto.
//
// O jeito antigo comparava duas coisas que não se encaixam: somava as horas
// trabalhadas em QUALQUER dia e punha contra as horas esperadas de TODOS os
// dias da escala do mês. Isso esconde o erro mais comum do bar:
//
//   A escala diz 16:00 → 00:00 (8h). A pessoa entra 15:53 e sai 22:00 (6h08),
//   toda vez. Pelo total do mês, se ela trabalhou num dia fora da escala, o
//   extra tapa o buraco dos outros e o saldo aparece POSITIVO — mesmo ela nunca
//   tendo fechado um turno inteiro.
//
// Aqui a conta é turno a turno: cada turno é comparado com o tamanho do turno
// da escala. E dia de escala em que ninguém bateu ponto conta como falta, com o
// sinal certo. Assim o número diz o que aconteceu, e dá pra apontar onde.

const parseHHMM = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  return m ? (+m[1] + (+m[2]) / 60) : null;
};

// Tamanho do turno da escala. 16:00 → 00:00 são 8h (vira a meia-noite).
export function horasJornada(j) {
  const e = parseHHMM(j && j.entrada);
  const s = parseHHMM(j && j.saida);
  if (e == null || s == null) return 0;
  let d = s - e;
  if (d <= 0) d += 24;
  return Math.round(d * 1000) / 1000;
}

// O TURNO QUE FICOU ABERTO E FOI ESQUECIDO.
//
// Ninguém trabalha 16 horas seguidas num turno de bar. Turno sem saída há mais
// que isso é ponto esquecido, não gente trabalhando — e tratar como "em
// trabalho" foi o que fez a Sarah, na terça, apertar "Registrar Saída" achando
// que abria o turno do dia e fechar o de domingo: três dias de turno. (A tela
// do Bar ao vivo já usava o mesmo teto.)
export const LIMITE_TURNO_HORAS = 16;
export const turnoEsquecido = (r, agora = Date.now()) => {
  if (!r || r.saida) return false;
  if (r.esquecido) return true;
  const t = Date.parse(r.entrada || '');
  return Number.isFinite(t) && agora - t > LIMITE_TURNO_HORAS * 3600000;
};

// Horas de um turno batido.
export function horasDoTurno(r) {
  if (!r || !r.entrada || !r.saida) return 0;
  const ms = new Date(r.saida) - new Date(r.entrada);
  return Number.isFinite(ms) ? Math.max(0, Math.round((ms / 3600000) * 1000) / 1000) : 0;
}

const r3 = (x) => Math.round(x * 1000) / 1000;
// Dia da semana de uma data YYYY-MM-DD, sem cair na armadilha do fuso: às 12h
// nenhum fuso do Brasil muda o dia.
export const diaSemanaDe = (iso) => {
  try { return new Date(String(iso) + 'T12:00:00').getDay(); } catch { return -1; }
};

// UM SIM, UM NÃO.
//
// "A Sarah trabalha de quarta a domingo, e folga dois sábados no mês: um sim,
// um não." Dia fixo da semana não dá conta disso: com o sábado marcado, os
// sábados de folga viravam falta; sem ele, os de trabalho viravam hora extra.
//
// `jornada.alternado = { dia: 6, base: '2026-11-21' }`: aquele dia da semana
// vale em semanas alternadas, contando a partir de um dia em que ela TRABALHA
// (a base). Duas semanas depois, trabalha de novo; uma semana depois, folga.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const diaUTC = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return Date.UTC(y, m - 1, d); };
export function alternadoValido(jornada) {
  const a = jornada && jornada.alternado;
  const dias = (jornada && Array.isArray(jornada.dias)) ? jornada.dias : [];
  if (!a || !ISO.test(String(a.base || ''))) return null;
  const dia = Number(a.dia);
  if (!dias.includes(dia) || diaSemanaDe(a.base) !== dia) return null;
  return { dia, base: a.base };
}
export function trabalhaNoDia(jornada, iso) {
  const dias = (jornada && Array.isArray(jornada.dias)) ? jornada.dias : [];
  const ds = diaSemanaDe(iso);
  if (!dias.includes(ds)) return false;
  const a = alternadoValido(jornada);
  if (!a || a.dia !== ds) return true;
  const semanas = Math.round((diaUTC(iso) - diaUTC(a.base)) / (7 * 864e5));
  return Math.abs(semanas) % 2 === 0;
}
// Dias de trabalho por semana, em média: o dia "um sim, um não" vale meio.
export function diasPorSemana(jornada) {
  const n = (jornada && Array.isArray(jornada.dias)) ? jornada.dias.length : 0;
  return alternadoValido(jornada) ? n - 0.5 : n;
}
// Os próximos dias "um sim, um não" em que ela trabalha — pra dona conferir
// na tela se marcou o sábado certo.
export function proximosAlternados(jornada, desdeISO, quantos = 3) {
  const a = alternadoValido(jornada);
  if (!a) return [];
  const out = [];
  let t = diaUTC(desdeISO);
  for (let i = 0; i < 70 && out.length < quantos; i += 1, t += 864e5) {
    const iso = new Date(t).toISOString().slice(0, 10);
    if (trabalhaNoDia(jornada, iso) && diaSemanaDe(iso) === a.dia) out.push(iso);
  }
  return out;
}

// Quantos dias tem um mês (YYYY-MM).
const diasNoMes = (mes) => {
  const [yy, mm] = String(mes).split('-').map(Number);
  return new Date(yy, mm, 0).getDate();
};

// A FOLHA QUE FECHA NO DIA 10.
//
// "Preciso que a folha dela feche do dia 10 ao 10 do mês seguinte." O ponto
// sempre contou por mês do calendário (dia 1 ao último). Agora a folha pode
// fechar em outro dia: com `fech` = 10, a folha de DEZEMBRO vai de 10/11 a 09/12
// — o dia 10 abre a folha nova, então nenhum dia conta nas duas. A folha leva o
// nome do mês em que TERMINA (é o mês em que ela é paga).
//
// `fech` = 1 (ou nada) é o mês do calendário, exatamente como sempre foi:
// nenhuma conta antiga muda de resultado.
export const fechamentoValido = (d) => {
  const n = Math.floor(Number(d));
  return Number.isFinite(n) && n >= 2 && n <= 28 ? n : 1;
};
const pad2 = (n) => String(n).padStart(2, '0');
const mesMais = (mes, n) => {
  const [y, m] = String(mes).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
};
const maisUmDia = (iso) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d + 1)); return `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}`; };

// Primeiro e último dia da folha `mes` (YYYY-MM).
export function limitesDoPeriodo(mes, fech = 1) {
  const f = fechamentoValido(fech);
  if (f === 1) return { ini: `${mes}-01`, fim: `${mes}-${pad2(diasNoMes(mes))}` };
  return { ini: `${mesMais(mes, -1)}-${pad2(f)}`, fim: `${mes}-${pad2(f - 1)}` };
}

// Todos os dias da folha, em ISO.
export function diasDoPeriodo(mes, fech = 1) {
  const { ini, fim } = limitesDoPeriodo(mes, fech);
  const out = [];
  for (let d = ini; d <= fim && out.length < 40; d = maisUmDia(d)) out.push(d);
  return out;
}

// Em que folha cai um dia. Com o mês do calendário é o próprio mês; com
// fechamento no dia 10, do dia 10 em diante o dia já é da folha do mês que vem.
export function periodoDaData(iso, fech = 1) {
  const s = String(iso || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return '';
  const f = fechamentoValido(fech);
  const mes = s.slice(0, 7);
  if (f === 1) return mes;
  return Number(s.slice(8, 10)) >= f ? mesMais(mes, 1) : mes;
}

// "10/11 a 09/12" — vazio quando é o mês do calendário (não precisa explicar).
export function rotuloDoPeriodo(mes, fech = 1) {
  if (fechamentoValido(fech) === 1) return '';
  const { ini, fim } = limitesDoPeriodo(mes, fech);
  return `${ini.slice(8, 10)}/${ini.slice(5, 7)} a ${fim.slice(8, 10)}/${fim.slice(5, 7)}`;
}

// Os dias de escala da folha que já passaram.
//
// Na folha em andamento vai até ONTEM: o turno de hoje ainda pode acontecer, e
// cobrar por ele seria injusto. Em folha já fechada conta tudo. Folha no futuro
// não tem nada a cobrar.
export function diasDeEscala(jornada, mes, hojeISO, fech = 1) {
  const dias = (jornada && Array.isArray(jornada.dias)) ? jornada.dias : [];
  if (!dias.length) return [];
  return diasDoPeriodo(mes, fech).filter((d) => d < String(hojeISO) && trabalhaNoDia(jornada, d));
}

// TODOS os dias de escala da folha, tenham passado ou não. É a base do valor da
// hora: o salário paga a folha inteira, não só o que já aconteceu.
export function diasDeEscalaDoMes(jornada, mes, fech = 1) {
  const dias = (jornada && Array.isArray(jornada.dias)) ? jornada.dias : [];
  if (!dias.length) return 0;
  return diasDoPeriodo(mes, fech).filter((d) => trabalhaNoDia(jornada, d)).length;
}

// Quanto vale UMA hora naquele mês.
//
// Quem recebe por mês tem valor de hora VARIÁVEL, e isso não é detalhe: a
// cozinha (sex/sáb/dom, 8h) faz 96h em setembro e 112h em outubro pelo mesmo
// R$ 1.500. A hora vale R$ 15,63 num mês e R$ 13,39 no outro. Usar uma média
// fixa faria o desconto não fechar com o salário.
//
// Quem recebe por hora (valorHora) continua com o valor dela, fixo.
export function valorHoraDoMes(jornada, mes, fech = 1) {
  const sal = Number((jornada && jornada.salarioMes) || 0);
  if (sal > 0) {
    const horasMes = diasDeEscalaDoMes(jornada, mes, fech) * horasJornada(jornada);
    return horasMes > 0 ? sal / horasMes : 0;
  }
  return Number((jornada && jornada.valorHora) || 0);
}

// O saldo de uma pessoa no mês, com o detalhe de onde ele se formou.
//
// `turnos`: registros de ponto da pessoa no mês (com data, entrada, saida).
// `jornada`: { dias: [0..6], entrada: 'HH:MM', saida: 'HH:MM' } do setor dela.
export function saldoDaPessoa(turnos, jornada, mes, hojeISO, fech = 1) {
  const lista = (Array.isArray(turnos) ? turnos : []).filter((r) => r && r.data);
  const trabalhado = r3(lista.reduce((s, r) => s + horasDoTurno(r), 0));
  const hd = horasJornada(jornada);
  const temEscala = hd > 0 && jornada && Array.isArray(jornada.dias) && jornada.dias.length > 0;

  // Sem escala configurada não há com o que comparar — e dizer "saldo zero"
  // seria pior que dizer "não sei".
  if (!temEscala) {
    return {
      trabalhado, esperado: null, saldo: null, temEscala: false,
      porTurno: lista.map((r) => ({ id: r.id, data: r.data, horas: horasDoTurno(r), esperado: null, diff: null, extra: false })),
      faltas: [], extras: 0, turnosCurtos: 0,
    };
  }

  const porTurno = lista.map((r) => {
    const horas = horasDoTurno(r);
    // Sábado de folga (no "um sim, um não") conta como dia fora da escala.
    const extra = !trabalhaNoDia(jornada, r.data);
    // Turno em dia fora da escala é hora extra inteira: não havia nada
    // esperado dele.
    const esperado = extra ? 0 : hd;
    return { id: r.id, data: r.data, horas, esperado, diff: r3(horas - esperado), extra, aberto: !r.saida };
  });

  // Dia de escala que passou sem ninguém bater ponto: falta.
  const comTurno = new Set(lista.map((r) => r.data));
  const faltas = diasDeEscala(jornada, mes, hojeISO, fech).filter((d) => !comTurno.has(d));

  const esperado = r3(porTurno.reduce((s, t) => s + t.esperado, 0) + faltas.length * hd);
  return {
    trabalhado, esperado, saldo: r3(trabalhado - esperado), temEscala: true,
    porTurno, faltas, horasDia: hd,
    extras: porTurno.filter((t) => t.extra).length,
    turnosCurtos: porTurno.filter((t) => !t.extra && t.diff < -0.02).length,
  };
}

// O BANCO DE HORAS: o saldo somado dos meses, não só o do mês aberto.
//
// Zerar todo dia 1º faria a conta perder o sentido, porque é assim que isso é
// usado de verdade: quem sai 2h mais cedo no domingo paga entrando mais cedo
// depois, ou cobrindo um turno que a dona precisar — e "depois" quase sempre
// cai no mês seguinte.
//
// Só entram meses em que a pessoa TEM registro. Mês em que ela não apareceu
// nenhuma vez (férias, afastamento, ainda não trabalhava aqui) não vira uma
// pilha de faltas retroativas — isso seria uma dívida inventada pelo sistema.
export function saldoAcumulado(turnos, jornada, hojeISO, fech = 1) {
  const lista = (Array.isArray(turnos) ? turnos : []).filter((r) => r && r.data);
  const meses = [...new Set(lista.map((r) => periodoDaData(r.data, fech)))].sort();
  const porMes = meses.map((mes) => ({
    mes,
    s: saldoDaPessoa(lista.filter((r) => periodoDaData(r.data, fech) === mes), jornada, mes, hojeISO, fech),
  }));
  const comEscala = porMes.filter((x) => x.s.temEscala);
  // O dinheiro é somado MÊS A MÊS, cada um pela hora daquele mês. Converter o
  // total de horas por uma taxa só daria errado quando os meses têm números
  // diferentes de dias de escala — que é o normal.
  const emDinheiro = comEscala.map((x) => emReais(x.s.saldo, jornada, x.mes, fech)).filter((v) => v != null);
  return {
    meses: porMes,
    temEscala: comEscala.length > 0,
    trabalhado: r3(porMes.reduce((s, x) => s + x.s.trabalhado, 0)),
    esperado: comEscala.length ? r3(comEscala.reduce((s, x) => s + x.s.esperado, 0)) : null,
    saldo: comEscala.length ? r3(comEscala.reduce((s, x) => s + x.s.saldo, 0)) : null,
    reais: emDinheiro.length === comEscala.length && comEscala.length
      ? Math.round(emDinheiro.reduce((s, v) => s + v, 0) * 100) / 100
      : null,
  };
}

// O recado em uma frase: o que o saldo esconde.
export function recadoDoSaldo(s) {
  if (!s || !s.temEscala) return '';
  const partes = [];
  if (s.turnosCurtos > 0) {
    const perdidas = r3(s.porTurno.filter((t) => !t.extra && t.diff < 0).reduce((sum, t) => sum + -t.diff, 0));
    partes.push(`${s.turnosCurtos} turno(s) saíram antes da hora, somando ${fmtHoras(perdidas)} a menos.`);
  }
  if (s.faltas.length) partes.push(`${s.faltas.length} dia(s) de escala sem ponto batido.`);
  if (s.extras > 0) partes.push(`${s.extras} turno(s) em dia fora da escala contaram como extra.`);
  return partes.join(' ');
}

// O banco de horas em dinheiro. Só responde quando o setor tem valor da hora
// configurado — sem ele, devolve null, e a tela mostra só as horas em vez de
// inventar um valor que ela usaria pra pagar alguém.
export function emReais(horas, jornada, mes, fech = 1) {
  const vh = valorHoraDoMes(jornada, mes, fech);
  if (!(vh > 0) || horas == null || !Number.isFinite(horas)) return null;
  const v = horas * vh;
  // Arredonda pelo TAMANHO, não pelo sinal. Math.round() joga o meio centavo
  // sempre pra cima, então −85,245 virava −85,24 e +85,245 virava +85,25: a
  // mesma dívida valia diferente dependendo de quem devia a quem.
  const sinal = v < 0 ? -1 : 1;
  return sinal * (Math.round(Math.abs(v) * 100) / 100);
}

// QUANTO PAGAR PELO QUE JÁ FOI FEITO.
//
// A tela sabia dizer horas ("54h") e saldo ("+2h em haver"), e não sabia dizer a
// única coisa que ela pergunta quando chega o dia de pagar: quanto é. Ela ficava
// fazendo a conta de cabeça, e conta de cabeça com hora quebrada dá errado.
//
// A conta é a mais honesta que existe: o que a pessoa TRABALHOU, pela hora
// daquele mês. Não é o salário cheio dividido no olho — se a Francine saiu duas
// horas antes em cinco turnos, isso já sai daqui sozinho, sem ninguém precisar
// lembrar. E turno em dia fora da escala entra como trabalho igual, porque foi.
//
// Uma propriedade que vale conhecer: quem cumpre a escala inteira do mês chega
// no fim do mês com exatamente o salário combinado — porque a hora vem do
// salário dividido pelas horas da escala daquele mês. Não é aproximação.
//
// Devolve null quando não dá pra saber (sem salário e sem valor da hora
// configurados). Null é resposta: mostrar R$ 0,00 ali seria pior que calar.
export function aPagarNoMes(turnos, jornada, mes, fech = 1) {
  const valorHora = valorHoraDoMes(jornada, mes, fech);
  if (!(valorHora > 0)) return null;
  const lista = (Array.isArray(turnos) ? turnos : []).filter((r) => r && periodoDaData(r.data, fech) === mes);
  const horas = r3(lista.reduce((s, r) => s + horasDoTurno(r), 0));
  return { horas, valorHora, total: Math.round(horas * valorHora * 100) / 100, turnos: lista.length };
}

// O banco de horas que veio de ANTES do mês olhado.
//
// Fica separado de propósito. Somar no valor a pagar seria decidir por ela uma
// política de pagamento que ela nunca me disse ter — se desconta na folha, se
// compensa cobrindo turno, se releva. O que o app pode fazer é avisar que existe
// e deixar a decisão com quem paga.
export function saldoAntesDoMes(turnos, jornada, mes, hojeISO, fech = 1) {
  const antes = (Array.isArray(turnos) ? turnos : []).filter((r) => r && r.data && periodoDaData(r.data, fech) < mes);
  if (!antes.length) return null;
  const a = saldoAcumulado(antes, jornada, hojeISO, fech);
  if (!a.temEscala || a.saldo == null) return null;
  return { horas: a.saldo, reais: a.reais };
}

// MARCAR COMO PAGO.
//
// Quanto da folha já foi pago a uma pessoa, e quanto falta. Pagamentos ficam
// numa lista à parte (só a dona vê); cada um diz de quem, de qual folha e quanto.
// Pode haver mais de um por folha (um adiantamento, um acerto), e a folha em
// andamento continua crescendo depois de paga — então o que importa é a
// diferença: `falta` = o que já foi trabalhado menos o que já foi pago.
const money2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
export const chaveDaPessoa = (nome) => String(nome || '').trim().toLowerCase();
export function pagoNaFolha(pagamentos, nome, folha) {
  const k = chaveDaPessoa(nome);
  return money2((Array.isArray(pagamentos) ? pagamentos : [])
    .filter((x) => x && x.chave === k && x.folha === folha)
    .reduce((s, x) => s + (Number(x.valor) || 0), 0));
}
// O ABATIMENTO: às vezes se paga um valor diferente porque algo foi abatido em
// produto (consumo da casa, por exemplo). O que foi abatido não foi pago em
// dinheiro, mas também não falta: entra na conta da folha como "quitado".
export function abatidoNaFolha(pagamentos, nome, folha) {
  const k = chaveDaPessoa(nome);
  return money2((Array.isArray(pagamentos) ? pagamentos : [])
    .filter((x) => x && x.chave === k && x.folha === folha)
    .reduce((s, x) => s + (Number(x.abatido) || 0), 0));
}
export function situacaoDoPagamento(total, pago, abatido = 0) {
  const t = money2(total);
  const p = money2(pago);
  const a = money2(abatido);
  const falta = Math.max(0, money2(t - p - a));
  return { pago: p, abatido: a, falta, quitado: t > 0 && falta <= 0.005, sobrou: p + a > t + 0.005 ? money2(p + a - t) : 0 };
}

export function fmtHoras(h) {
  const t = Math.round(Math.abs(h) * 60);
  const hh = Math.floor(t / 60), mm = t % 60;
  return `${hh}h${mm > 0 ? ` ${mm}min` : ''}`;
}
