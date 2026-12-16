// ONDE BATERAM O PONTO.
//
// "Queria que ele conseguisse usar a localização no ponto, pra mim saber se as
// pessoas estão batendo o ponto no bar ou já fora do bar, fora do horário de
// trabalho."
//
// O medo dela é concreto: a saída batida de casa, uma hora depois de ir
// embora, vira uma hora paga a mais. A entrada batida no ônibus, idem.
//
// COMO FUNCIONA, E O QUE NÃO GUARDA:
//   - a dona marca UMA vez onde fica o bar (estando lá, com o celular);
//   - na hora de bater, o celular da pessoa diz onde ela está, o servidor
//     calcula a distância até o bar e guarda SÓ isso: "no bar", "fora do bar,
//     a 3,2 km", "incerto" ou "sem localização". As coordenadas da pessoa não
//     ficam em lugar nenhum — o ponto não vira um mapa de onde cada um mora;
//   - é só no instante da batida: nada de seguir a pessoa durante o turno;
//   - não impede de bater. Quem nega a localização bate igual, e aparece pra
//     dona como "sem localização". Ponto que não deixa bater é hora que some.
//
// O GPS ERRA, e às vezes erra muito dentro de casa de alvenaria. Cada leitura
// vem com a precisão ("estou aqui, com uns 40 m de folga"). A regra dá o
// benefício da dúvida pra quem está perto, e só acusa "fora" quando nem com a
// folga toda a pessoa caberia no bar.
import { trabalhaNoDia } from './ponto';

export const RAIO_PADRAO = 150; // metros em volta do ponto marcado
export const RAIOS = [100, 150, 300];
const FOLGA_MAX = 150;          // quanto da imprecisão do GPS conta a favor
const PRECISAO_RUIM = 1000;     // acima disso, a leitura não serve pra dizer "no bar"
export const MOTIVOS = ['negado', 'tempo', 'indisponivel', 'sem-suporte', 'invalido', 'sem-resposta'];

export const coordValida = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng)
  && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(lat === 0 && lng === 0);
export const raioValido = (r) => (RAIOS.includes(Number(r)) ? Number(r) : RAIO_PADRAO);
export const barValido = (bar) => !!(bar && typeof bar === 'object' && coordValida(Number(bar.lat), Number(bar.lng)));

// Distância em metros entre dois pontos (fórmula de haversine).
export function distanciaM(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (Number(b.lat) - Number(a.lat)) * rad, dLng = (Number(b.lng) - Number(a.lng)) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(Number(a.lat) * rad) * Math.cos(Number(b.lat) * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Guardar a distância redonda: 10 em 10 m perto, 100 em 100 m longe. Basta
// pra dona e não vira um endereço.
const redonda = (d) => (d < 1000 ? Math.round(d / 10) * 10 : Math.round(d / 100) * 100);

// O que fica no registro do ponto. `bar` é o local marcado pela dona;
// `leitura` é o que o celular mandou: { lat, lng, precisao } ou { erro }.
// Sem local do bar marcado, não há o que avaliar (null).
export function avaliarBatida(bar, leitura) {
  if (!barValido(bar)) return null;
  if (!leitura || typeof leitura !== 'object') return { status: 'sem', motivo: 'sem-resposta' };
  if (leitura.erro) return { status: 'sem', motivo: MOTIVOS.includes(leitura.erro) ? leitura.erro : 'indisponivel' };
  const lat = Number(leitura.lat), lng = Number(leitura.lng);
  if (!coordValida(lat, lng)) return { status: 'sem', motivo: 'invalido' };
  const prec = Math.max(0, Math.min(100000, Number(leitura.precisao) || 0));
  const raio = raioValido(bar.raio);
  const d = distanciaM(bar, { lat, lng });
  let status;
  if (prec <= PRECISAO_RUIM && d <= raio + Math.min(prec, FOLGA_MAX)) status = 'bar';
  else if (d - prec > raio) status = 'fora';
  else status = 'incerto';
  return { status, dist: redonda(d), precisao: Math.round(prec) };
}

export function distTxt(m) {
  const d = Number(m) || 0;
  if (d < 1000) return `${Math.round(d / 10) * 10} m`;
  return `${(Math.round(d / 100) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

const PORQUE = {
  negado: 'não deixou o celular mostrar',
  tempo: 'o celular demorou pra achar',
  'sem-suporte': 'o celular não tem localização',
};
// Em palavras, do jeito que aparece pra dona.
export function textoDoLocal(local) {
  if (!local || typeof local !== 'object') return '';
  if (local.status === 'bar') return 'no bar';
  if (local.status === 'fora') return `fora do bar (a ${distTxt(local.dist)})`;
  if (local.status === 'incerto') return `local incerto (sinal fraco, ~${distTxt(local.precisao)})`;
  return `sem localização (${PORQUE[local.motivo] || 'o celular não achou'})`;
}
// O que pede atenção da dona: fora do bar e sem localização. "Incerto" é o GPS
// que não ajudou — aparece no turno, mas não vira alerta.
export const localPedeAtencao = (local) => !!(local && (local.status === 'fora' || local.status === 'sem'));

// ---------- fora do horário da escala ----------

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const TOLERANCIA_MIN = 30;

// A batida contra a escala do setor: entrou muito antes do começo? saiu muito
// depois do fim? (Com 30 min de tolerância: chegar 15:40 pra um turno das 16h é
// normal.) Dia fora da escala já tem o aviso dele no saldo ("contou tudo como
// extra") — aqui só marca.
export function horarioDaBatida(reg, jornada, tolMin = TOLERANCIA_MIN) {
  if (!reg || !jornada || !HHMM.test(String(jornada.entrada || '')) || !HHMM.test(String(jornada.saida || ''))) return null;
  if (!Array.isArray(jornada.dias) || !jornada.dias.length || !/^\d{4}-\d{2}-\d{2}$/.test(String(reg.data || ''))) return null;
  if (!trabalhaNoDia(jornada, reg.data)) return { foraDoDia: true };
  const ini = Date.parse(`${reg.data}T${jornada.entrada}:00-03:00`);
  let fim = Date.parse(`${reg.data}T${jornada.saida}:00-03:00`);
  if (fim <= ini) fim += 864e5; // 16:00 → 00:00 vira a meia-noite
  const out = { escalaEntrada: jornada.entrada, escalaSaida: jornada.saida };
  const e = Date.parse(reg.entrada || ''), s = Date.parse(reg.saida || '');
  if (Number.isFinite(e) && (ini - e) / 6e4 > tolMin) out.entrouAntes = Math.round((ini - e) / 6e4);
  if (Number.isFinite(s) && (s - fim) / 6e4 > tolMin) out.saiuDepois = Math.round((s - fim) / 6e4);
  return out;
}

export function minTxt(m) {
  const n = Math.max(0, Math.round(Number(m) || 0));
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60), r = n % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

// "45 min antes da escala (16:00)" / "1h12 depois da escala (00:00)". Longe
// demais (mais de 4h), contar minutos confunde: uma entrada à 1h30 da manhã
// não é "14h29 antes da escala das 16h", é fora do horário — e diz qual é.
export const LONGE_DA_ESCALA_MIN = 240;
export function horarioTxt(tipo, minutos, escalaEntrada, escalaSaida) {
  if (Number(minutos) > LONGE_DA_ESCALA_MIN && escalaEntrada && escalaSaida) return `fora do horário da escala (${escalaEntrada} às ${escalaSaida})`;
  const escala = tipo === 'entrada' ? escalaEntrada : escalaSaida;
  return `${minTxt(minutos)} ${tipo === 'entrada' ? 'antes' : 'depois'} da escala${escala ? ` (${escala})` : ''}`;
}

// O que vai no aviso do celular da dona, logo depois da hora da batida. Vazio
// quando está tudo normal — aí o aviso fica como sempre foi.
export function alertaDaBatida(reg, tipo, jornada) {
  if (!reg || typeof reg !== 'object') return '';
  const partes = [];
  const local = tipo === 'entrada' ? reg.localEntrada : reg.localSaida;
  if (localPedeAtencao(local)) partes.push(textoDoLocal(local));
  const h = reg.manual ? null : horarioDaBatida(reg, jornada);
  if (h && h.foraDoDia && tipo === 'entrada') partes.push('dia de folga na escala');
  if (h && tipo === 'entrada' && h.entrouAntes) partes.push(horarioTxt('entrada', h.entrouAntes, h.escalaEntrada, h.escalaSaida));
  if (h && tipo === 'saida' && h.saiuDepois) partes.push(horarioTxt('saida', h.saiuDepois, h.escalaEntrada, h.escalaSaida));
  return partes.join(' · ');
}

// O resumo da folha pra dona: quantas batidas foram no bar, fora, sem
// localização — e a lista do que pede um olhar: fora do bar, sem localização,
// muito antes/depois da escala, ou turno inteiro em dia de folga.
export function batidasPraOlhar(registros, jornadas) {
  const contagem = { bar: 0, fora: 0, incerto: 0, sem: 0 };
  const itens = [];
  for (const r of Array.isArray(registros) ? registros : []) {
    if (!r || typeof r !== 'object' || !r.entrada || r.papel === 'dona') continue;
    // Turno lançado à mão foi a dona quem digitou: não tem batida pra julgar.
    const h = r.manual ? null : horarioDaBatida(r, jornadas && jornadas[r.papel]);
    if (h && h.foraDoDia) itens.push({ id: `${r.id}:folga`, regId: r.id, nome: r.nome, data: r.data, tipo: 'folga', iso: r.entrada, local: null, minutos: 0, escalaEntrada: '', escalaSaida: '' });
    for (const tipo of ['entrada', 'saida']) {
      const iso = r[tipo];
      if (!iso) continue;
      const local = tipo === 'entrada' ? r.localEntrada : r.localSaida;
      if (local && typeof local === 'object' && contagem[local.status] != null) contagem[local.status] += 1;
      const min = h ? (tipo === 'entrada' ? h.entrouAntes : h.saiuDepois) || 0 : 0;
      if (localPedeAtencao(local) || min) {
        itens.push({ id: `${r.id}:${tipo}`, regId: r.id, nome: r.nome, data: r.data, tipo, iso, local: localPedeAtencao(local) ? local : null, minutos: min, escalaEntrada: min ? h.escalaEntrada : '', escalaSaida: min ? h.escalaSaida : '' });
      }
    }
  }
  itens.sort((a, b) => String(b.iso).localeCompare(String(a.iso)));
  return { contagem, itens, comLocal: contagem.bar + contagem.fora + contagem.incerto + contagem.sem };
}

// Lê onde o celular está, UMA vez. Nunca falha: devolve { lat, lng, precisao }
// ou { erro } — quem chama decide o que fazer (o ponto bate igual).
export function lerLocalDoCelular({ timeout = 8000, maximumAge = 60000 } = {}) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { resolve({ erro: 'sem-suporte' }); return; }
    let feito = false;
    const fim = (v) => { if (!feito) { feito = true; resolve(v); } };
    // Rede de segurança: tem celular que nunca chama nem o sucesso nem o erro.
    const t = setTimeout(() => fim({ erro: 'tempo' }), timeout + 2000);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => { clearTimeout(t); fim({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy }); },
        (e) => { clearTimeout(t); fim({ erro: e && e.code === 1 ? 'negado' : e && e.code === 3 ? 'tempo' : 'indisponivel' }); },
        { enableHighAccuracy: true, timeout, maximumAge },
      );
    } catch { clearTimeout(t); fim({ erro: 'indisponivel' }); }
  });
}
