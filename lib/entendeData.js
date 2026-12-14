// "LIGAR PRO CONTADOR AMANHÃ 10H" — ENTENDER A DATA NO MEIO DA FRASE.
//
// No Brain ela escreve uma linha só, do jeito que fala, e o app separa o que
// é o quê: o que fazer, o dia, a hora e se repete. É o "Quick Add" do
// Todoist, em português de bar:
//
//   ligar pro contador amanhã 10h        → amanhã, 10:00
//   reunião com a cervejaria sexta 15h30 → a próxima sexta, 15:30
//   pagar aluguel todo dia 10            → todo mês, dia 10
//   pedido de chopp toda terça           → toda semana, terça
//   ideia: noite de samba                → vai pro caderno, sem data
//
// Sem servidor e sem relógio próprio: quem chama passa o "hoje" e a hora de
// agora. Assim o mesmo texto dá a mesma resposta no teste e na tela, e a
// conta não depende do fuso de quem roda.
//
// Na dúvida, NÃO entende. Um número solto ("comprar 10 caixas") não vira hora
// nem dia: hora só com "h", ":" ou "às"; dia só com "dia", barra ou o nome do
// dia. Errar pra menos deixa o texto como ela escreveu; errar pra mais muda o
// dia de uma conta sem ela perceber.

export const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const ABREV = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const ehISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const pad = (n) => String(n).padStart(2, '0');
export const somarDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + Number(n || 0)); return d.toISOString().slice(0, 10); };
export const diaDaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const diasNoMes = (ano, mes1) => new Date(Date.UTC(ano, mes1, 0)).getUTCDate();

// "segunda", "terca-feira", "sábado" → 0..6
const RE_DIA = '(segunda|ter[çc]a|quarta|quinta|sexta)(?:[- ]feiras?)?|s[áa]bados?|domingos?';
const numDia = (s) => {
  const t = String(s || '').toLowerCase();
  if (t.startsWith('dom')) return 0;
  if (t.startsWith('seg')) return 1;
  if (t.startsWith('ter')) return 2;
  if (t.startsWith('qua')) return 3;
  if (t.startsWith('qui')) return 4;
  if (t.startsWith('sex')) return 5;
  if (t.startsWith('s')) return 6;
  return -1;
};
const RE_MES = MESES.map((m) => m.replace('ç', '[çc]')).join('|');
// O \b do JavaScript só conhece letra sem acento: em "amanhã" ele não acha o
// fim da palavra, e em "às" não acha o começo. Esta borda conhece o português.
const BORDA = '(?:(?<![\\p{L}\\d])(?=[\\p{L}\\d])|(?<=[\\p{L}\\d])(?![\\p{L}\\d]))';
const re = (src, flags = 'i') => new RegExp(src.split('\\b').join(BORDA), `${flags}u`);
const PALAVRA_HORA = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
const numMes = (s) => MESES.findIndex((m) => m.replace('ç', 'c') === String(s || '').toLowerCase().replace('ç', 'c'));

// ---- repetição -----------------------------------------------------------
//
// Três jeitos, que cobrem a vida do bar: todo dia, toda semana num dia, todo
// mês num dia. Guardado assim no compromisso:
//   { tipo: 'diario' } · { tipo: 'semanal', dia: 0..6 } · { tipo: 'mensal', dia: 1..31 }

export function normalizarRepete(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.tipo === 'diario') return { tipo: 'diario' };
  const d = Math.round(Number(r.dia));
  if (r.tipo === 'semanal' && d >= 0 && d <= 6) return { tipo: 'semanal', dia: d };
  if (r.tipo === 'mensal' && d >= 1 && d <= 31) return { tipo: 'mensal', dia: d };
  return null;
}

export function textoRepete(r) {
  const x = normalizarRepete(r);
  if (!x) return '';
  if (x.tipo === 'diario') return 'todo dia';
  if (x.tipo === 'semanal') return x.dia === 0 || x.dia === 6 ? `todo ${NOMES_DIA[x.dia]}` : `toda ${NOMES_DIA[x.dia]}`;
  return `todo dia ${x.dia}`;
}

// A primeira vez, A PARTIR de `iso` (contando o próprio dia).
export function proximaVez(r, iso) {
  const x = normalizarRepete(r);
  if (!x || !ehISO(iso)) return '';
  if (x.tipo === 'diario') return iso;
  if (x.tipo === 'semanal') return somarDias(iso, (x.dia - diaDaSemana(iso) + 7) % 7);
  // Mensal: dia 31 em mês de 30 cai no último dia — conta de aluguel não pula
  // um mês inteiro porque fevereiro é curto.
  let ano = Number(iso.slice(0, 4));
  let mes = Number(iso.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const d = Math.min(x.dia, diasNoMes(ano, mes));
    const c = `${ano}-${pad(mes)}-${pad(d)}`;
    if (c >= iso) return c;
    mes += 1; if (mes > 12) { mes = 1; ano += 1; }
  }
  return '';
}

// Ela riscou: o compromisso que repete pula pra próxima vez. Conta a partir
// do dia seguinte ao mais tarde entre "o dia marcado" e "hoje" — riscado
// atrasado (o pedido de terça feito na quinta) vai pra próxima terça, e não
// pra uma terça que já passou; riscado adiantado não repete a mesma semana.
export function avancar(r, dataAtual, hoje) {
  const base = [dataAtual, hoje].filter(ehISO).sort().pop();
  if (!base) return '';
  return proximaVez(r, somarDias(base, 1));
}

// ---- a frase -------------------------------------------------------------

const limparBordas = (s) => {
  let t = s.replace(/\s+/g, ' ').trim();
  const CONECTOR = /^(?:,|-|–|—|\.|na|no|nas|nos|em|de|do|da|às|as|a|pra|para|dia|e|até|ate)$/i;
  for (let i = 0; i < 6; i++) {
    const palavras = t.split(' ');
    let mudou = false;
    while (palavras.length > 1 && CONECTOR.test(palavras[palavras.length - 1])) { palavras.pop(); mudou = true; }
    while (palavras.length > 1 && CONECTOR.test(palavras[0])) { palavras.shift(); mudou = true; }
    t = palavras.join(' ').replace(/\s+([,.;!?])/g, '$1').replace(/[,;.\-–—]+$/, '').trim();
    if (!mudou) break;
  }
  return t;
};
const maiuscula = (s) => (s ? s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1) : s);

// Tira um pedaço reconhecido da frase e anota o que era.
function tirar(estado, re, fazer) {
  const m = estado.resto.match(re);
  if (!m) return false;
  const ok = fazer(m);
  if (ok === false) return false;
  estado.resto = `${estado.resto.slice(0, m.index)} ${estado.resto.slice(m.index + m[0].length)}`;
  return true;
}

// entender('ligar pro contador amanhã 10h', { hoje: '2026-12-14', agora: '21:30' })
//   → { titulo: 'Ligar pro contador', data: '2026-12-15', hora: '10:00', repete: null, destino: '' }
// destino: 'caderno' / 'gerente' quando ela começa com "ideia:" / "gerente:";
// vazio quando a frase não diz (aí quem decide é a tela).
export function entender(texto, { hoje, agora = '' } = {}) {
  const original = String(texto || '').replace(/\s+/g, ' ').trim();
  const est = { resto: ` ${original} ` };
  let destino = '';
  let data = '';
  let hora = '';
  let repete = null;
  let semanaSemDia = false;
  let mesSemDia = false;

  // Pra onde vai, quando ela diz.
  tirar(est, re('^\\s*(?:ideia|nota|anota[çc][ãa]o)\\s*[:\\-–]\\s*'), () => { destino = 'caderno'; });
  // FALADO NÃO TEM DOIS-PONTOS. No microfone ela diz "ideia noite de samba" e
  // "pede pra gerente comprar gelo" — sem pontuação nenhuma. "Ideia" puxando a
  // frase é ideia; "nota" não entra aqui, porque "nota fiscal do fornecedor" é
  // coisa de agenda, não de caderno.
  if (!destino) tirar(est, re('^\\s*(?:ideia\\b|anot(?:a|ar|e)\\s+no\\s+caderno\\b)\\s*[,:\\-–]?\\s*'), () => { destino = 'caderno'; });
  if (!destino) tirar(est, re('^\\s*(?:pra |p\\/ |para (?:a )?)?gerente\\s*[:\\-–]\\s*'), () => { destino = 'gerente'; });
  if (!destino) tirar(est, re('^\\s*(?:(?:pede|manda|avisa|passa|fala)\\s+)?(?:pra|para)\\s+(?:a\\s+)?gerente\\b\\s*[,:\\-–]?\\s*'), () => { destino = 'gerente'; });
  if (!destino) tirar(est, re('(?:^|\\s)@gerente\\b'), () => { destino = 'gerente'; });
  // No caderno a frase fica inteira: "noite de samba na quinta" é a ideia, não
  // um compromisso na quinta.
  if (destino === 'caderno') {
    return { titulo: maiuscula(limparBordas(est.resto)), data: '', hora: '', repete: null, destino };
  }

  const hojeOk = ehISO(hoje) ? hoje : '';

  // --- repete (antes do dia: "toda segunda" não é "segunda") ---
  tirar(est, re('\\btodo(?:s os)?\\s+m[êe]s(?:\\s+(?:no\\s+)?dia\\s+(\\d{1,2}))?\\b'), (m) => {
    if (m[1]) { const d = Number(m[1]); if (d < 1 || d > 31) return false; repete = { tipo: 'mensal', dia: d }; } else mesSemDia = true;
  });
  if (!repete && !mesSemDia) tirar(est, re('\\btodo(?:s os)?\\s+dias?\\s+(\\d{1,2})\\b(?!\\s*(?:\\/|:|h\\b))'), (m) => {
    const d = Number(m[1]); if (d < 1 || d > 31) return false; repete = { tipo: 'mensal', dia: d };
  });
  if (!repete && !mesSemDia) tirar(est, re('\\b(?:todos os dias|todo dia|diariamente)\\b'), () => { repete = { tipo: 'diario' }; });
  if (!repete && !mesSemDia) tirar(est, re(`\\b(?:todas? (?:as |os )?|tod[oa]s? )(${RE_DIA})\\b`), (m) => {
    repete = { tipo: 'semanal', dia: numDia(m[1]) };
  });
  if (!repete && !mesSemDia) tirar(est, re('\\b(?:toda semana|todas as semanas|semanalmente)\\b'), () => { semanaSemDia = true; });

  // --- o dia ---
  const achouDia = () => !!data;
  if (hojeOk) {
    tirar(est, re('\\bdepois de amanh[ãa]\\b'), () => { data = somarDias(hojeOk, 2); });
    if (!achouDia()) tirar(est, re('\\bamanh[ãa]\\b'), () => { data = somarDias(hojeOk, 1); });
    if (!achouDia()) tirar(est, re('\\b(?:hoje|hj)\\b'), () => { data = hojeOk; });
    if (!achouDia()) tirar(est, re('\\b(?:daqui a|em)\\s+(\\d{1,2})\\s+dias?\\b'), (m) => { data = somarDias(hojeOk, Number(m[1])); });
    if (!achouDia()) tirar(est, re('\\b(?:semana que vem|pr[óo]xima semana)\\b'), () => { data = somarDias(hojeOk, ((1 - diaDaSemana(hojeOk) + 7) % 7) || 7); });
    if (!achouDia()) tirar(est, re('\\b(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?\\b', ''), (m) => {
      const d = Number(m[1]); const mes = Number(m[2]);
      if (mes < 1 || mes > 12) return false;
      let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(hojeOk.slice(0, 4));
      if (d < 1 || d > diasNoMes(ano, mes)) return false;
      let c = `${ano}-${pad(mes)}-${pad(d)}`;
      if (!m[3] && c < hojeOk) { ano += 1; c = `${ano}-${pad(mes)}-${pad(d)}`; }
      data = c;
    });
    if (!achouDia()) tirar(est, re(`\\bdia\\s+(\\d{1,2})(?:\\s+de\\s+(${RE_MES}))?\\b(?!\\s*(?:\\/|:|h\\b))`), (m) => {
      const d = Number(m[1]);
      let ano = Number(hojeOk.slice(0, 4));
      let mes = m[2] ? numMes(m[2]) + 1 : Number(hojeOk.slice(5, 7));
      if (d < 1 || d > 31 || mes < 1) return false;
      let c = `${ano}-${pad(mes)}-${pad(Math.min(d, diasNoMes(ano, mes)))}`;
      if (c < hojeOk) {
        if (m[2]) ano += 1; else { mes += 1; if (mes > 12) { mes = 1; ano += 1; } }
        c = `${ano}-${pad(mes)}-${pad(Math.min(d, diasNoMes(ano, mes)))}`;
      }
      data = c;
    });
    if (!achouDia()) tirar(est, re(`\\b(?:(?:na|no|nesta|nessa|neste|nesse)\\s+)?(pr[óo]xim[ao]\\s+)?(${RE_DIA})\\b`), (m) => {
      const alvo = numDia(m[2]);
      if (alvo < 0) return false;
      let n = (alvo - diaDaSemana(hojeOk) + 7) % 7;
      if (m[1] && n === 0) n = 7;
      data = somarDias(hojeOk, n);
    });
  }

  // --- a hora ---
  const poeHora = (h, min, periodo) => {
    let hh = Number(h); const mm = Number(min || 0);
    if (/tarde|noite/i.test(periodo || '') && hh < 12) hh += 12;
    if (/manh/i.test(periodo || '') && hh === 12) hh = 0;
    if (hh > 23 || mm > 59) return false;
    hora = `${pad(hh)}:${pad(mm)}`;
    return true;
  };
  const PERIODO = '(?:\\s+(?:da|de)\\s+(manh[ãa]|tarde|noite))?';
  const FIM = '(?=\\s*(?:$|[,.;!?]|\\s(?:da|de)\\s+(?:manh|tarde|noite)))';
  // O ditado escreve do jeito que se fala: "às duas da tarde", "às 10 horas",
  // "10 e meia". Com "às" na frente, a palavra vira número (sem o "às", "duas
  // caixas" continua duas caixas).
  est.resto = est.resto.replace(re('\\b(às)\\s+(uma|um|duas|dois|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\\b', 'gi'),
    (_, a, w) => `${a} ${PALAVRA_HORA[w.toLowerCase().replace('ê', 'e')]}`);
  tirar(est, re('(?:\\b[àa]o?\\s+)?\\bmeio[- ]dia(\\s+e\\s+meia)?\\b'), (m) => { hora = m[1] ? '12:30' : '12:00'; });
  if (!hora) tirar(est, re('(?:\\b[àa]\\s+)?\\bmeia[- ]noite\\b'), () => { hora = '00:00'; });
  if (!hora) tirar(est, re(`(?:\\b[àa]s?\\s+)?\\b(\\d{1,2})\\s?(?::|h)\\s?(\\d{2})\\b${PERIODO}`), (m) => poeHora(m[1], m[2], m[3]));
  if (!hora) tirar(est, re(`(?:^|\\s)(?:às|as)\\s+(\\d{1,2})(?:\\s+horas?)?\\s+e\\s+meia\\b${PERIODO}`), (m) => poeHora(m[1], 30, m[2]));
  if (!hora) tirar(est, re(`\\b(\\d{1,2})(?:\\s+horas?)?\\s+e\\s+meia${FIM}${PERIODO}`), (m) => poeHora(m[1], 30, m[2]));
  if (!hora) tirar(est, re(`(?:^|\\s)(?:às|as)\\s+(\\d{1,2})\\s+horas?(?:\\s+e\\s+(\\d{1,2})(?:\\s+minutos?)?)?\\b${PERIODO}`), (m) => poeHora(m[1], m[2] || 0, m[3]));
  if (!hora) tirar(est, re(`(?:\\b[àa]s?\\s+)?\\b(\\d{1,2})\\s?(?:h|hs)\\b${PERIODO}`), (m) => poeHora(m[1], 0, m[2]));
  if (!hora) tirar(est, re(`(?:^|\\s)(?:às|as)\\s+(\\d{1,2})${FIM}${PERIODO}`), (m) => poeHora(m[1], 0, m[2]));
  // "Reunião amanhã 10 horas": sem o "às", só quando ela já disse o dia — e
  // nunca depois de "de", "por", "em"…, que é duração ("reunião de 2 horas").
  if (!hora && data) tirar(est, re(`(?<!(?:^|\\s)(?:de|por|em|durante|a|há|ha|faz|umas?|uns|mais|menos)\\s)\\b(\\d{1,2})\\s+horas?\\b${PERIODO}`), (m) => poeHora(m[1], 0, m[2]));

  // --- juntando ---
  if (semanaSemDia) repete = { tipo: 'semanal', dia: diaDaSemana(data || hojeOk || '2000-01-02') };
  if (mesSemDia) repete = { tipo: 'mensal', dia: Number((data || hojeOk || '2000-01-01').slice(8)) };
  if (repete && hojeOk) {
    // A primeira vez: a partir do dia que ela disse, ou de hoje.
    data = proximaVez(repete, data && data > hojeOk ? data : hojeOk);
  }
  if (!data && hora && hojeOk) {
    // Só a hora: hoje — a não ser que essa hora já tenha passado faz tempo
    // ("ligar 9h" escrito às 22h é amanhã de manhã).
    const [ah, am] = String(agora || '').split(':').map(Number);
    const [hh, mm] = hora.split(':').map(Number);
    const passou = Number.isFinite(ah) && (hh * 60 + mm) < (ah * 60 + (am || 0)) - 60;
    data = passou ? somarDias(hojeOk, 1) : hojeOk;
  }

  const titulo = maiuscula(limparBordas(est.resto)) || maiuscula(original);
  return { titulo, data, hora, repete: normalizarRepete(repete), destino };
}

// "Hoje", "Amanhã", "Ontem", "Sex 19/12" — o dia em palavra de gente.
export function nomeDoDia(iso, hoje) {
  if (!ehISO(iso)) return '';
  if (ehISO(hoje)) {
    if (iso === hoje) return 'Hoje';
    if (iso === somarDias(hoje, 1)) return 'Amanhã';
    if (iso === somarDias(hoje, -1)) return 'Ontem';
    if (iso === somarDias(hoje, -2)) return 'Anteontem';
  }
  const ab = ABREV[diaDaSemana(iso)];
  return `${ab.charAt(0).toUpperCase()}${ab.slice(1)} ${iso.slice(8)}/${iso.slice(5, 7)}`;
}
