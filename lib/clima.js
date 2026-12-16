// O CLIMA NA PREVISÃO.
//
// Duas fontes, as duas públicas e gratuitas (inclusive pra uso comercial):
//   - a PREVISÃO dos próximos dias vem do CPTEC/INPE (pela BrasilAPI), pela
//     cidade do negócio. Só o nome da cidade sai daqui;
//   - a CHUVA DOS DIAS QUE JÁ PASSARAM vem da NASA (POWER), por um ponto no
//     mapa arredondado a 0,1° (uns 10 km — o tamanho de um bairro grande). É ela
//     que deixa comparar o movimento de cada dia com a chuva daquele dia.
//
// O que a conta com o histórico dela mostrou (jun–dez/2026): chuva fraca não
// mexe no movimento; chuva forte (15 mm ou mais) derruba quase pela metade,
// mais ainda no fim de semana. Só que a previsão do CPTEC diz "Chuva", não
// quantos milímetros — então a tela mostra o que costuma acontecer e deixa a
// decisão com ela ("Usar isso"), em vez de mexer no número sozinha.
import { addDays } from './util';
import { preverNumero, tendencia, feriadoDe } from './previsaoDemanda';

// Os códigos do CPTEC. nivel: 0 = seco, 1 = pode chover / chuva isolada,
// 2 = chuva, 3 = tempestade.
export const CONDICOES = {
  cl: ['Céu claro', 0], ps: ['Predomínio de sol', 0], pn: ['Parcialmente nublado', 0], n: ['Nublado', 0],
  e: ['Encoberto', 0], vn: ['Variação de nebulosidade', 0], nv: ['Nevoeiro', 0], g: ['Geada', 0], ne: ['Neve', 0],
  ci: ['Chuvas isoladas', 1], ec: ['Encoberto com chuvas isoladas', 1], in: ['Instável', 1], cv: ['Chuvisco', 1],
  pp: ['Possibilidade de pancadas de chuva', 1], psc: ['Possibilidade de chuva', 1], pcm: ['Possibilidade de chuva pela manhã', 1],
  pct: ['Possibilidade de chuva à tarde', 1], pcn: ['Possibilidade de chuva à noite', 1], npp: ['Nublado com possibilidade de chuva', 1],
  ncm: ['Nublado com possibilidade de chuva pela manhã', 1], nct: ['Nublado com possibilidade de chuva à tarde', 1],
  ncn: ['Nublado com possibilidade de chuva à noite', 1], ppm: ['Possibilidade de pancadas pela manhã', 1],
  ppt: ['Possibilidade de pancadas à tarde', 1], ppn: ['Possibilidade de pancadas à noite', 1],
  c: ['Chuva', 2], ch: ['Chuvoso', 2], cm: ['Chuva pela manhã', 2], ct: ['Chuva à tarde', 2], cn: ['Chuva à noite', 2],
  pc: ['Pancadas de chuva', 2], pm: ['Pancadas de chuva pela manhã', 2], pt: ['Pancadas de chuva à tarde', 2],
  pnt: ['Pancadas de chuva à noite', 2], np: ['Nublado e pancadas de chuva', 2], npm: ['Nublado com pancadas pela manhã', 2],
  npt: ['Nublado com pancadas à tarde', 2], npn: ['Nublado com pancadas à noite', 2],
  t: ['Tempestade', 3],
};

export const ICONE_DO_NIVEL = ['☀️', '🌦️', '🌧️', '⛈️'];
export function iconeDoTempo(dia) {
  if (!dia) return '';
  if (dia.nivel > 0) return ICONE_DO_NIVEL[dia.nivel];
  return ['n', 'e', 'nv'].includes(dia.codigo) ? '☁️' : dia.codigo === 'pn' || dia.codigo === 'vn' ? '⛅' : '☀️';
}

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Código desconhecido: lê a descrição (o CPTEC às vezes inventa código novo).
export function nivelDaCondicao(codigo, desc = '') {
  const c = CONDICOES[String(codigo || '').toLowerCase()];
  if (c) return c[1];
  const d = semAcento(desc);
  if (/tempestade|temporal/.test(d)) return 3;
  if (/possib|isolad|chuvisco|instavel/.test(d)) return 1;
  if (/chuv|pancada/.test(d)) return 2;
  return 0;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const numOuNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// A resposta da BrasilAPI (/cptec/v1/clima/previsao/{id}/{dias}), conferida.
export function lerPrevisaoCPTEC(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.clima)) return null;
  const dias = [];
  for (const x of json.clima) {
    if (!x || !ISO.test(String(x.data || ''))) continue;
    const codigo = String(x.condicao || '').toLowerCase().slice(0, 6);
    const desc = (CONDICOES[codigo] && CONDICOES[codigo][0]) || String(x.condicao_desc || '').slice(0, 60) || 'Sem previsão';
    let min = numOuNull(x.min), max = numOuNull(x.max);
    if (min != null && (min < -30 || min > 50)) min = null;
    if (max != null && (max < -30 || max > 50)) max = null;
    dias.push({ data: x.data, codigo, desc, nivel: nivelDaCondicao(codigo, x.condicao_desc), min, max });
  }
  dias.sort((a, b) => a.data.localeCompare(b.data));
  return dias.length ? { cidade: String(json.cidade || '').slice(0, 60), estado: String(json.estado || '').slice(0, 2), atualizado: ISO.test(String(json.atualizado_em || '')) ? json.atualizado_em : '', dias } : null;
}

// A resposta da NASA POWER (PRECTOTCORR, mm por dia). -999 é "sem dado".
export function lerChuvaNasa(json) {
  const p = json && json.properties && json.properties.parameter && json.properties.parameter.PRECTOTCORR;
  if (!p || typeof p !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (!/^\d{8}$/.test(k)) continue;
    const mm = Number(v);
    if (!Number.isFinite(mm) || mm < 0 || mm > 500) continue;
    out[`${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`] = Math.round(mm * 10) / 10;
  }
  return Object.keys(out).length ? out : null;
}

// Qual cidade procurar no CPTEC: a que tem o mesmo nome (sem acento) e, se der,
// do mesmo estado.
export function escolherCidade(lista, nome, uf = '') {
  if (!Array.isArray(lista)) return null;
  const alvo = semAcento(nome);
  const ok = lista.filter((c) => c && Number.isFinite(Number(c.id)) && semAcento(c.nome) === alvo);
  if (!ok.length) return null;
  return ok.find((c) => uf && String(c.estado || '').toUpperCase() === uf.toUpperCase()) || ok[0];
}

// As capitais, pra ter onde medir a chuva antes de a dona marcar o bar no
// Ponto. (Marcado o bar, vale o ponto dele — arredondado do mesmo jeito.)
const CAPITAIS = {
  'rio branco': ['AC', -9.97, -67.81], maceio: ['AL', -9.67, -35.74], macapa: ['AP', 0.03, -51.07], manaus: ['AM', -3.12, -60.02],
  salvador: ['BA', -12.97, -38.5], fortaleza: ['CE', -3.73, -38.52], brasilia: ['DF', -15.79, -47.88], vitoria: ['ES', -20.32, -40.34],
  goiania: ['GO', -16.68, -49.25], 'sao luis': ['MA', -2.53, -44.3], cuiaba: ['MT', -15.6, -56.1], 'campo grande': ['MS', -20.47, -54.62],
  'belo horizonte': ['MG', -19.92, -43.94], belem: ['PA', -1.46, -48.49], 'joao pessoa': ['PB', -7.12, -34.86], curitiba: ['PR', -25.43, -49.27],
  recife: ['PE', -8.05, -34.88], teresina: ['PI', -5.09, -42.8], 'rio de janeiro': ['RJ', -22.91, -43.17], natal: ['RN', -5.79, -35.21],
  'porto alegre': ['RS', -30.03, -51.23], 'porto velho': ['RO', -8.76, -63.9], 'boa vista': ['RR', 2.82, -60.67], florianopolis: ['SC', -27.6, -48.55],
  'sao paulo': ['SP', -23.55, -46.63], aracaju: ['SE', -10.91, -37.07], palmas: ['TO', -10.18, -48.33],
};
export function capitalDe(cidade) {
  const c = CAPITAIS[semAcento(cidade).replace(/\s*[-/,(].*$/, '')];
  return c ? { uf: c[0], lat: c[1], lng: c[2] } : null;
}
// Ponto no mapa com uns 10 km de folga: é o que sai pra NASA.
export const pontoDaCidade = (lat, lng) => ({ lat: Math.round(Number(lat) * 10) / 10, lng: Math.round(Number(lng) * 10) / 10 });

// ---------- o que a chuva fez no movimento dela ----------

export const FAIXAS = [['seco', 0, 1], ['fraca', 1, 5], ['moderada', 5, 15], ['forte', 15, Infinity]];
export const faixaDaChuva = (mm) => (FAIXAS.find(([, a, b]) => mm >= a && mm < b) || FAIXAS[0])[0];
export const MIN_DIAS = 4;

const mediana = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
};

// Pra cada dia passado com chuva medida e bar aberto: quanto entrou, perto do
// que um dia normal daria (a mesma conta da previsão, só com o que veio antes).
// Feriado e véspera ficam de fora: já fogem do normal por si.
export function efeitoDaChuva({ serie, hoje, chuva }) {
  const vazio = { faixas: {}, dias: 0 };
  if (!serie || !serie.primeiro || !serie.valor || !chuva || typeof chuva !== 'object') return vazio;
  const grupos = { seco: [], fraca: [], moderada: [], forte: [] };
  const lista = [];
  // O "dia normal" sai das semanas anteriores SEM os dias de chuva de verdade
  // (5 mm ou mais): com eles dentro, o normal ficava puxado pra baixo pela
  // própria chuva, e a chuva parecia tirar menos do que tira.
  const limpo = new Map(serie.valor);
  for (const [d, mm] of Object.entries(chuva)) if (Number(mm) >= 5) limpo.delete(d);
  for (const [d, mm] of Object.entries(chuva)) {
    if (!ISO.test(d) || d >= hoje || d < addDays(serie.primeiro, 28)) continue;
    const valor = serie.valor.get(d) || 0;
    if (!(valor > 0) || feriadoDe(d)) continue;
    const p = preverNumero(limpo, d, d, { tend: tendencia(serie.valor, d, serie.primeiro) });
    if (!p || !(p.esperado > 0)) continue;
    const f = faixaDaChuva(Number(mm));
    grupos[f].push(valor / p.esperado);
    lista.push({ data: d, mm: Number(mm), faixa: f, valor, normal: p.esperado });
  }
  const faixas = {};
  for (const [f, rs] of Object.entries(grupos)) faixas[f] = { n: rs.length, mediana: rs.length >= MIN_DIAS ? mediana(rs) : null };
  lista.sort((a, b) => a.data.localeCompare(b.data));
  return { faixas, dias: lista.length, lista, desde: lista.length ? lista[0].data : '' };
}
