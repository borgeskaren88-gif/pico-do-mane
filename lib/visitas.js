// QUEM ABRIU A PÁGINA DO PicoOS — a conta, sem banco.
//
// "Você consegue saber se alguém já fez o teste grátis no PicoOS?"
//
// Dava pra saber que ninguém tinha se cadastrado, mas não dava pra saber POR
// QUÊ: se ninguém chegava na página, ou se chegavam e desistiam. São problemas
// diferentes — o primeiro se resolve divulgando, o segundo mexendo na página.
//
// Cada linha do banco é UMA pessoa, em UM dia, em UMA página, e tudo o que
// interessa está no nome dela:
//
//     visita:2027-01-02:3fa9c1d27b08-1k:criar
//
// Uma linha por pessoa, e não um número somado, porque duas pessoas abrindo no
// mesmo segundo somariam uma só. E abrir dez vezes no mesmo dia cai sempre na
// mesma linha: conta uma.
//
// O "quem" não identifica ninguém: é um embaralhado que muda todo dia, então
// nem dá pra seguir a mesma pessoa de um dia pro outro.

export const PAGINAS = ['conheca', 'flyer', 'criar'];
export const PREFIXO_VISITA = 'visita:';
// O dia em que a contagem entrou no ar. Antes disso não é "zero": é "não sei".
export const CONTANDO_DESDE = '2027-01-02';
export const GUARDA_DIAS = 60;

const DIA_MS = 24 * 60 * 60 * 1000;
export const diaBrasil = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
export const menosDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * DIA_MS).toISOString().slice(0, 10);

export const chaveDaVisita = (dia, quem, pagina) => `${PREFIXO_VISITA}${dia}:${quem}:${pagina}`;

// Robô de busca, prévia de link e vigia de site abrem a página e não são gente.
// (Cubot é marca de celular, não robô.)
export const ehRobo = (ua) => !String(ua || '').trim()
  || /(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp\/|monitor|curl|wget|python|axios|node-fetch/i.test(String(ua));

const PERIODOS = [['hoje', 1], ['semana', 7], ['mes', 30]];

// chaves: os nomes das linhas. cadastros: as datas (ISO) de quem criou pelo site.
// Devolve, pra hoje / 7 dias / 30 dias: quantos abriram qualquer página,
// quantos chegaram no formulário e quantos criaram.
export function resumirVisitas(chaves, cadastros, hoje = diaBrasil()) {
  const linhas = [];
  for (const c of (Array.isArray(chaves) ? chaves : [])) {
    const m = /^visita:(\d{4}-\d{2}-\d{2}):([a-z0-9-]+):([a-z]+)$/.exec(String(c || ''));
    if (m && PAGINAS.includes(m[3])) linhas.push({ dia: m[1], quem: `${m[1]}|${m[2]}`, pagina: m[3] });
  }
  const dias = (Array.isArray(cadastros) ? cadastros : []).map((iso) => Date.parse(iso || '')).filter(Number.isFinite).map((ms) => diaBrasil(ms));
  const out = { desde: CONTANDO_DESDE };
  for (const [nome, n] of PERIODOS) {
    const de = menosDias(hoje, n - 1);
    const dentro = (d) => d >= de && d <= hoje;
    const no = linhas.filter((l) => dentro(l.dia));
    out[nome] = {
      abriram: new Set(no.map((l) => l.quem)).size,
      formulario: new Set(no.filter((l) => l.pagina === 'criar').map((l) => l.quem)).size,
      criaram: dias.filter(dentro).length,
    };
  }
  return out;
}

// As linhas velhas, que já não entram em conta nenhuma.
export function visitasVencidas(chaves, hoje = diaBrasil()) {
  const corte = menosDias(hoje, GUARDA_DIAS);
  return (Array.isArray(chaves) ? chaves : []).filter((c) => /^visita:\d{4}-\d{2}-\d{2}:/.test(String(c)) && String(c).slice(PREFIXO_VISITA.length, PREFIXO_VISITA.length + 10) < corte);
}

// O que os números querem dizer, numa frase.
export function leituraDasVisitas(r) {
  const m = r && r.mes;
  if (!m) return '';
  if (!m.abriram && !m.criaram) return 'Ninguém abriu a página ainda. O que falta é divulgar.';
  if (m.criaram) return '';
  if (!m.formulario) return 'Estão abrindo a página, mas ninguém foi até o formulário.';
  return 'Chegaram no formulário, mas ninguém terminou o cadastro.';
}
