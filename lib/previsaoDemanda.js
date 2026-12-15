// Previsão de movimento dos próximos dias: quanto deve entrar (R$), quantas
// pessoas e mesas, o que deve sair de cada item e o que falta pro preparo —
// com data de verdade ("sábado 20/12"), reserva e feriado do dia.
//
// Como a conta é feita (testada com o histórico real do bar, set–dez/2026):
//   - olha o MESMO dia da semana nas últimas ~10 semanas, com mais peso pras
//     recentes (o peso cai pela metade a cada 2,5 semanas);
//   - corrige pela tendência: compara as últimas 4 semanas com as 4 de antes e
//     anda só metade do caminho (raiz quadrada). O bar cresceu de ~R$ 800/dia
//     (mai) pra ~R$ 1.600/dia (dez) e a média simples ficava sempre pra trás —
//     errava ~23% pra baixo; esta erra ~11% pra baixo e fica perto do real na
//     soma da semana;
//   - dia em que o bar não abriu não entra na média (fechado não é "dia fraco"),
//     e dia que ela costuma não abrir aparece como "costuma fechar";
//   - a faixa vem dos erros da própria previsão nos últimos 60 dias: em ~2 de
//     cada 3 dias o real caiu dentro dela.
//
// Tudo aqui é conta pura (sem tela, sem rede) — o teste roda no node.
import { num, addDays, limparNome, fiadoDaVenda, ehBalcao, FONTES_NAO_OPERACIONAL } from './util';
import { metaDoMes } from './meta';
import { qtdNaUnidadeDoItem, chaveNome } from './estoque';

export const MEIA_VIDA = 2.5; // semanas
export const SEMANAS = 10;
const ATRASADO = 'Recebimento Atrasado';
const lista = (v) => (Array.isArray(v) ? v : []);
const ehISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const r2 = (x) => Math.round(x * 100) / 100;

export const DIA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DIA_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const diaDaSemana = (iso) => new Date(iso + 'T12:00:00').getDay();
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// ---------- feriados e datas que mexem no movimento ----------

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher).
export function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const FIXOS = {
  '01-01': ['Ano Novo', 'feriado'],
  '03-23': ['Aniversário de Florianópolis', 'feriado'],
  '04-21': ['Tiradentes', 'feriado'],
  '05-01': ['Dia do Trabalho', 'feriado'],
  '06-12': ['Dia dos Namorados', 'data'],
  '09-07': ['Independência', 'feriado'],
  '10-12': ['Nossa Senhora Aparecida', 'feriado'],
  '11-02': ['Finados', 'feriado'],
  '11-15': ['Proclamação da República', 'feriado'],
  '11-20': ['Consciência Negra', 'feriado'],
  // Véspera de Natal e de Ano Novo não são "véspera de folga" comum: cada bar
  // vive de um jeito (família em casa, ou festa). Ficam como data à parte.
  '12-24': ['Véspera de Natal', 'especial'],
  '12-25': ['Natal', 'feriado'],
  '12-31': ['Véspera de Ano Novo', 'especial'],
};

// Segundo domingo do mês (Dia das Mães = maio, Dia dos Pais = agosto).
function segundoDomingo(ano, mes) {
  const primeiro = new Date(`${ano}-${String(mes).padStart(2, '0')}-01T12:00:00`).getDay();
  const dia = 1 + ((7 - primeiro) % 7) + 7;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Todas as datas especiais de um ano: data → { nome, tipo }.
// tipo: 'feriado' | 'vespera' (o dia seguinte é folga, costuma encher) |
// 'especial' (24/12 e 31/12) | 'data'
// (data comercial: Dia das Mães, Namorados…).
const cacheAno = new Map();
export function datasEspeciais(ano) {
  if (cacheAno.has(ano)) return cacheAno.get(ano);
  const m = new Map();
  for (const [md, [nome, tipo]] of Object.entries(FIXOS)) m.set(`${ano}-${md}`, { nome, tipo });
  const p = pascoa(ano);
  const moveis = [
    [addDays(p, -48), 'Carnaval', 'feriado'],
    [addDays(p, -47), 'Carnaval', 'feriado'],
    [addDays(p, -46), 'Quarta de Cinzas', 'data'],
    [addDays(p, -2), 'Sexta-feira Santa', 'feriado'],
    [p, 'Páscoa', 'data'],
    [addDays(p, 60), 'Corpus Christi', 'feriado'],
    [segundoDomingo(ano, 5), 'Dia das Mães', 'data'],
    [segundoDomingo(ano, 8), 'Dia dos Pais', 'data'],
  ];
  for (const [d, nome, tipo] of moveis) if (!m.has(d)) m.set(d, { nome, tipo });
  // Véspera de feriado (quando ela mesma não é uma data especial).
  for (const [d, f] of [...m]) {
    if (f.tipo !== 'feriado') continue;
    const antes = addDays(d, -1);
    if (antes.slice(0, 4) === String(ano) && !m.has(antes)) m.set(antes, { nome: `Véspera de ${f.nome}`, tipo: 'vespera' });
  }
  cacheAno.set(ano, m);
  return m;
}

export function feriadoDe(iso) {
  if (!ehISO(iso)) return null;
  return datasEspeciais(Number(iso.slice(0, 4))).get(iso) || null;
}

// A mesma data especial no ano anterior (Páscoa muda de dia todo ano).
export function mesmaDataAnoPassado(iso) {
  const f = feriadoDe(iso);
  if (!f) return '';
  for (const [d, g] of datasEspeciais(Number(iso.slice(0, 4)) - 1)) {
    if (g.nome !== f.nome) continue;
    // Carnaval tem 2 dias (e a véspera dele também): pega o de mesmo dia da semana.
    if (f.nome.includes('Carnaval') && diaDaSemana(d) !== diaDaSemana(iso)) continue;
    return d;
  }
  return '';
}

// ---------- a série do dia a dia ----------

// Junta o que ela lança (receitas) com as comandas, por dia.
//   valor   = caixa lançado (sem Recebimento Atrasado e sem aporte) + fiado das
//             comandas — o mesmo critério do Darci, do Log e do relatório;
//             se o caixa do dia ainda não foi lançado, vale o total das comandas.
//   mesas   = comandas de mesa (sem balcão)
//   pessoas = só quando o garçom informou de verdade (1 por mesa em todas é o
//             padrão do sistema, não contagem)
export function montarSerie({ receitas = [], vendas = [], cardapio = [] } = {}) {
  const dias = new Map();
  const dia = (d) => {
    if (!dias.has(d)) dias.set(d, { caixa: 0, temCaixa: false, fiado: 0, comandas: 0, mesas: 0, pessoas: 0 });
    return dias.get(d);
  };
  const fora = new Set([ATRASADO, ...FONTES_NAO_OPERACIONAL]);
  for (const r of lista(receitas)) {
    if (!r || !ehISO(r.data) || fora.has(r.categoria || '')) continue;
    const x = dia(r.data);
    x.caixa += num(r.valor);
    x.temCaixa = true;
  }
  const nomeCardapio = new Map(lista(cardapio).filter((c) => c && c.id).map((c) => [c.id, c.nome]));
  const itens = new Map(); // chave → Map(data → qtd)
  const nomes = new Map();
  const turnos = new Map(); // data → [{ ab, fe, total }] em minutos desde as 6h
  const addTurno = (v) => {
    const fe = minutoDoTurno(v.fechadaEm);
    if (fe == null) return;
    const ab = v.abertaEm ? minutoDoTurno(v.abertaEm) : null;
    if (!turnos.has(v.data)) turnos.set(v.data, []);
    turnos.get(v.data).push({ ab, fe, total: num(v.total) });
  };
  for (const v of lista(vendas)) {
    if (!v || v.cancelada || !ehISO(v.data)) continue;
    const x = dia(v.data);
    x.fiado += fiadoDaVenda(v);
    x.comandas += num(v.total);
    if (!ehBalcao(v)) x.mesas += 1;
    x.pessoas += num(v.pessoas) || 0;
    if (v.fechadaEm) addTurno(v);
    for (const it of lista(v.itens)) {
      if (!it) continue;
      const chave = it.cardapioId ? 'id:' + it.cardapioId : 'nm:' + chaveNome(it.nome);
      if (chave === 'nm:') continue;
      if (!itens.has(chave)) itens.set(chave, new Map());
      const m = itens.get(chave);
      m.set(v.data, (m.get(v.data) || 0) + num(it.qtd));
      const nomeBom = (it.cardapioId && nomeCardapio.get(it.cardapioId)) || limparNome(it.nome);
      if (nomeBom && nomeBom.length >= (nomes.get(chave) || '').length) nomes.set(chave, nomeBom);
    }
  }
  const valor = new Map(), comandas = new Map(), mesas = new Map(), pessoas = new Map();
  for (const [d, x] of dias) {
    const v = x.temCaixa ? x.caixa + x.fiado : x.comandas;
    valor.set(d, r2(Math.max(0, v)));
    if (x.comandas > 0) comandas.set(d, r2(x.comandas));
    if (x.mesas > 0) mesas.set(d, x.mesas);
    if (x.pessoas > 0 && !(x.pessoas === x.mesas && x.mesas > 1)) pessoas.set(d, x.pessoas);
  }
  const datas = [...valor.keys()].filter((d) => valor.get(d) > 0).sort();
  const datasComanda = [...comandas.keys()].sort();
  return {
    valor, comandas, mesas, pessoas, itens, nomes, turnos,
    primeiro: datas[0] || '', primeiroComanda: datasComanda[0] || '',
    diasComanda: new Set(datasComanda),
  };
}

// ---------- o modelo ----------

// Fator de tendência: últimas 4 semanas ÷ as 4 de antes (só com dados de antes
// da origem), meio caminho (raiz), entre 0,5 e 2 antes da raiz. Sem 8 semanas
// de histórico não dá pra comparar: fica 1.
export function tendencia(mapa, origem, primeiro) {
  if (!primeiro || primeiro > addDays(origem, -56)) return { fator: 1, mudanca: 0 };
  let a = 0, p = 0;
  for (const [d, v] of mapa) {
    if (d >= origem) continue;
    if (d >= addDays(origem, -28)) a += v;
    else if (d >= addDays(origem, -56)) p += v;
  }
  if (!(p > 0) || !(a > 0)) return { fator: 1, mudanca: 0 };
  const bruto = a / p;
  return { fator: Math.sqrt(Math.max(0.5, Math.min(2, bruto))), mudanca: bruto - 1 };
}

// Previsão de um número (R$, pessoas, mesas, quantidade de um item) pro dia
// `alvo`, usando só o que aconteceu antes de `origem`. `abertos` (opcional):
// as datas em que o bar funcionou — nelas, "não vendeu" conta como zero (vale
// pros itens); fora delas, a data é ignorada.
export function preverNumero(mapa, origem, alvo, { tend = null, abertos = null, meiaVida = MEIA_VIDA, semanas = SEMANAS } = {}) {
  const base = [];
  for (let k = 1; base.length < semanas && k <= semanas + 8; k++) {
    const d = addDays(alvo, -7 * k);
    if (d >= origem) continue;
    const v = mapa.get(d) || 0;
    if (abertos ? abertos.has(d) : v > 0) base.push({ data: d, valor: v, k });
  }
  if (!base.length) return null;
  const pesos = base.map((b) => 0.5 ** ((b.k - 1) / meiaVida));
  const soma = pesos.reduce((s, w) => s + w, 0);
  const media = base.reduce((s, b, i) => s + pesos[i] * b.valor, 0) / soma;
  const vari = base.reduce((s, b, i) => s + pesos[i] * (b.valor - media) ** 2, 0) / soma;
  const f = tend ? tend.fator : 1;
  return {
    esperado: media * f,
    dp: Math.sqrt(vari) * f,
    base: base.map((b, i) => ({ data: b.data, valor: b.valor, peso: pesos[i] / soma })),
  };
}

// O bar costuma abrir nesse dia da semana? Olha as últimas 4 vezes (antes da
// origem e depois do primeiro dia com dado). null = ainda não dá pra saber.
export function costumaAbrir(mapa, origem, alvo, primeiro) {
  let vistos = 0, abertos = 0;
  for (let k = 1; vistos < 4 && k <= 12; k++) {
    const d = addDays(alvo, -7 * k);
    if (d >= origem) continue;
    if (!primeiro || d < primeiro) break;
    vistos += 1;
    if ((mapa.get(d) || 0) > 0) abertos += 1;
  }
  if (!vistos) return { abre: null, vistos, abertos };
  return { abre: abertos >= Math.min(2, vistos), vistos, abertos };
}

// Quantil com interpolação.
function quantil(xs, p) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

// Como a previsão (feita na véspera, só com o que se sabia até ali) se saiu
// nos dias em que o bar abriu. Serve pra ela confiar (ou não) no número, e
// pra faixa: os erros recentes dizem quão largo o "entre X e Y" precisa ser.
export function acertos(mapa, hoje, { dias = 60, primeiro = '' } = {}) {
  const out = [];
  for (let i = dias; i >= 1; i--) {
    const d = addDays(hoje, -i);
    const real = mapa.get(d) || 0;
    if (!(real > 0)) continue;
    if (costumaAbrir(mapa, d, d, primeiro).abre !== true) continue;
    const p = preverNumero(mapa, d, d, { tend: tendencia(mapa, d, primeiro) });
    if (!p || !(p.esperado > 0)) continue;
    out.push({ data: d, previsto: p.esperado, real });
  }
  return out;
}

export function resumoAcertos(lst) {
  if (!lst.length) return null;
  const real = lst.reduce((s, x) => s + x.real, 0);
  const prev = lst.reduce((s, x) => s + x.previsto, 0);
  const erro = lst.reduce((s, x) => s + Math.abs(x.previsto - x.real), 0);
  // Por semana (seg–dom): soma prevista × soma real.
  const semanas = new Map();
  for (const x of lst) {
    const wd = (diaDaSemana(x.data) + 6) % 7;
    const seg = addDays(x.data, -wd);
    const s = semanas.get(seg) || { previsto: 0, real: 0, dias: 0 };
    s.previsto += x.previsto; s.real += x.real; s.dias += 1;
    semanas.set(seg, s);
  }
  const sem = [...semanas.values()].filter((s) => s.dias >= 3);
  const erroSemana = sem.length ? sem.reduce((s, x) => s + Math.abs(x.previsto - x.real), 0) / sem.reduce((s, x) => s + x.real, 0) : null;
  const dentro = lst.filter((x) => Math.abs(x.previsto - x.real) <= 0.2 * x.real).length;
  return { dias: lst.length, erroDia: erro / real, vies: (prev - real) / real, erroSemana, semanas: sem.length, perto: dentro / lst.length };
}

// A faixa: quantis 20% e 80% de real÷previsto nos dias recentes (2 de cada 3
// dias caem dentro). Com poucos dias, usa ±1 desvio da própria média.
export function faixaPelosErros(lst) {
  const rs = lst.filter((x) => x.previsto > 0).map((x) => x.real / x.previsto);
  if (rs.length < 8) return null;
  return { baixo: quantil(rs, 0.2), alto: quantil(rs, 0.8) };
}

// ---------- os próximos dias ----------

const ativa = (r) => r && ehISO(r.data) && r.status !== 'cancelada' && !r.cancelada;

export function rotuloDoDia(iso, hoje) {
  if (iso === hoje) return 'Hoje';
  if (iso === addDays(hoje, 1)) return 'Amanhã';
  return `${DIA_CURTO[diaDaSemana(iso)]} ${ddmm(iso)}`;
}

// Os próximos `dias` dias a partir de hoje (hoje incluído: o dia de hoje ainda
// não tem caixa lançado, então não entra no histórico).
export function preverDias({ serie, reservas = [], hoje, dias = 7, ajustes = {} }) {
  const { valor, pessoas, mesas, comandas, primeiro } = serie;
  const tV = tendencia(valor, hoje, primeiro);
  const tP = tendencia(pessoas, hoje, serie.primeiroComanda);
  const tM = tendencia(mesas, hoje, serie.primeiroComanda);
  const hist = acertos(valor, hoje, { primeiro });
  const faixa = faixaPelosErros(hist);
  const res = lista(reservas).filter(ativa);
  const out = [];
  for (let i = 0; i < dias; i++) {
    const d = addDays(hoje, i);
    const aberto = costumaAbrir(valor, hoje, d, primeiro);
    const p = preverNumero(valor, hoje, d, { tend: tV });
    const pp = preverNumero(pessoas, hoje, d, { tend: tP });
    const pm = preverNumero(mesas, hoje, d, { tend: tM });
    const doDia = res.filter((r) => r.data === d).sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')));
    // O faro dela: "vou fechar", "vou abrir", "+20% (tem jogo)".
    const aj = ajusteDoDia(ajustes, d);
    const fator = aj.fator;
    const conta = p ? p.esperado : 0;
    const esperado = conta * fator;
    let baixo = 0, alto = 0;
    if (p) {
      if (faixa) { baixo = conta * faixa.baixo; alto = conta * faixa.alto; }
      else { baixo = conta - p.dp; alto = conta + p.dp; }
      baixo = Math.max(0, Math.min(baixo, conta)) * fator;
      alto = Math.max(alto, conta) * fator;
    }
    out.push({
      data: d,
      rotulo: rotuloDoDia(d, hoje),
      diaSemana: DIA_LONGO[diaDaSemana(d)],
      abre: aj.fechado ? false : (aj.abrir ? true : aberto.abre),
      costuma: aberto.abre,
      ajuste: aj.existe ? aj : null,
      conta,
      esperado, baixo, alto,
      base: p ? p.base : [],
      pessoas: pp ? pp.esperado * fator : 0,
      mesas: pm ? pm.esperado * fator : 0,
      reservas: { n: doDia.length, pessoas: doDia.reduce((s, r) => s + (num(r.pessoas) || 1), 0), lista: doDia },
      feriado: feriadoDe(d),
      anoPassado: (() => { const a = mesmaDataAnoPassado(d); return a ? { data: a, valor: valor.get(a) || 0 } : null; })(),
      agora: i === 0 ? (comandas.get(d) || 0) : 0,
    });
  }
  // Os 7 dias anteriores, pra comparar a semana que vem com a que passou.
  let ultimos7 = 0;
  for (let i = 1; i <= 7; i++) ultimos7 += valor.get(addDays(hoje, -i)) || 0;
  const conta = out.filter((x) => x.abre !== false);
  return {
    dias: out,
    total: conta.reduce((s, x) => s + x.esperado, 0),
    totalBaixo: conta.reduce((s, x) => s + x.baixo, 0),
    totalAlto: conta.reduce((s, x) => s + x.alto, 0),
    ultimos7,
    tendencia: tV,
    acertos: hist,
    resumo: resumoAcertos(hist.filter((x) => x.data >= addDays(hoje, -28))),
    faixa,
  };
}

// O que deve sair de cada item nos dias pedidos (somados).
export function preverItens({ serie, hoje, datas, ajustes = {} }) {
  const { itens, nomes, diasComanda, comandas, primeiroComanda } = serie;
  const tend = tendencia(comandas, hoje, primeiroComanda);
  const out = [];
  for (const [chave, mapa] of itens) {
    let esperado = 0, baixo = 0, alto = 0, tem = false;
    for (const d of datas) {
      const p = preverNumero(mapa, hoje, d, { tend, abertos: diasComanda });
      if (!p) continue;
      tem = true;
      const f = ajusteDoDia(ajustes, d).fator;
      esperado += p.esperado * f; baixo += Math.max(0, p.esperado - p.dp) * f; alto += (p.esperado + p.dp) * f;
    }
    if (!tem || esperado < 0.5) continue;
    out.push({ chave, cid: chave.startsWith('id:') ? chave.slice(3) : null, nome: nomes.get(chave) || '?', esperado, baixo, alto });
  }
  return out.sort((a, b) => b.esperado - a.esperado);
}

// Ingredientes que os itens previstos vão gastar, contra o que tem no estoque.
export function preparoDosItens(previstos, { fichas = [], estoque = [] } = {}) {
  const fichaPorCardapio = new Map(lista(fichas).filter((f) => f && f.cardapioId).map((f) => [f.cardapioId, lista(f.itens)]));
  const estPorId = new Map(lista(estoque).filter((e) => e && e.id).map((e) => [e.id, e]));
  const precisa = new Map();
  for (const p of lista(previstos)) {
    if (!p.cid) continue;
    for (const ing of fichaPorCardapio.get(p.cid) || []) {
      const it = ing && estPorId.get(ing.estoqueId);
      if (!it) continue;
      const porUn = qtdNaUnidadeDoItem(ing.qtd, ing.unidade, it);
      if (!(porUn > 0)) continue;
      const g = precisa.get(it.id) || { id: it.id, nome: it.nome, unidade: it.unidade || '', categoria: it.categoria || '', precisa: 0, usadoEm: new Set() };
      g.precisa += porUn * p.esperado;
      g.usadoEm.add(p.nome);
      precisa.set(it.id, g);
    }
  }
  return [...precisa.values()].map((g) => {
    const saldo = num(estPorId.get(g.id)?.saldo);
    return { ...g, usadoEm: [...g.usadoEm], saldo, falta: Math.max(0, g.precisa - saldo) };
  }).filter((x) => x.precisa > 0).sort((a, b) => (b.falta > 0.001) - (a.falta > 0.001) || b.falta - a.falta || b.precisa - a.precisa);
}

// "3 kg", "2 un", "1,5 L" — arredonda pra cima (comprar 2,3 garrafas não dá).
const INTEIRAS = new Set(['un', 'cx', 'fardo', 'pct', 'grf', 'saco', 'lata', 'dose', 'g', 'ml']);
export function quantidadeParaLista(falta, unidade) {
  const u = limparNome(unidade);
  if (!(falta > 0)) return '';
  const q = INTEIRAS.has(u) || !u ? Math.ceil(falta - 1e-9) : Math.ceil(falta * 10 - 1e-9) / 10;
  return [String(q).replace('.', ','), u].filter(Boolean).join(' ');
}

// ---------- o faro dela ----------

// ajustes = { 'AAAA-MM-DD': { fator: 1.2, fechado, abrir, nota, previstoAntes, em } }
// previstoAntes guarda o número da conta na hora do ajuste: depois dá pra ver
// quem chegou mais perto do real — a conta ou o faro.
export function ajusteDoDia(ajustes, iso) {
  const a = ajustes && typeof ajustes === 'object' ? ajustes[iso] : null;
  if (!a || typeof a !== 'object') return { existe: false, fator: 1, fechado: false, abrir: false, nota: '', previstoAntes: 0 };
  const fechado = !!a.fechado;
  const bruto = Number(a.fator) > 0 ? Math.min(5, Math.max(0.1, Number(a.fator))) : 1;
  const fator = fechado ? 1 : bruto;
  const nota = limparNome(a.nota).slice(0, 80);
  return { existe: fechado || !!a.abrir || fator !== 1 || !!nota, fator, fechado, abrir: !!a.abrir && !fechado, nota, previstoAntes: num(a.previstoAntes) };
}

// Quando ela ajustou um dia que já passou: a conta ou o faro chegou mais perto?
export function acertosDoFaro(ajustes, valor, hoje) {
  const out = [];
  for (const [d, a] of Object.entries(ajustes && typeof ajustes === 'object' ? ajustes : {})) {
    if (!(d < hoje) || !a || a.fechado) continue;
    const f = Number(a.fator);
    if (!(f > 0) || f === 1) continue;
    const conta = num(a.previstoAntes);
    const real = valor.get(d) || 0;
    if (!(conta > 0) || !(real > 0)) continue;
    const faro = conta * f;
    out.push({ data: d, conta, faro, real, nota: limparNome(a.nota), faroMelhor: Math.abs(faro - real) < Math.abs(conta - real) });
  }
  out.sort((a, b) => a.data.localeCompare(b.data));
  return { lista: out, n: out.length, faroMelhor: out.filter((x) => x.faroMelhor).length };
}

// ---------- o horário: quando a casa enche, e o ritmo de hoje ----------

const relogioSP = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// Minutos desde as 6h da manhã (o "dia do bar" vira às 6h): 0 = 06:00, 720 =
// 18:00, 1080 = meia-noite.
export function minutoDoTurno(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return null;
  const [h, m] = relogioSP.format(new Date(t)).split(':').map(Number);
  return ((((h - 6) % 24) + 24) % 24) * 60 + m;
}
export const horaDoSlot = (i) => (i + 6) % 24; // slot 0 = 6h

// Os últimos (até 8) dias iguais ao `alvo` que tiveram comandas:
//   - fechadoAte(min): que parte do movimento do dia costuma estar fechada até
//     esse minuto (pro ritmo de hoje);
//   - ocupacao[slot]: quantas mesas ficam abertas ao mesmo tempo em cada hora
//     (média dos dias) — "quando a casa enche".
export function perfilHorario({ serie, alvo, hoje, semanas = 8 }) {
  const dias = [];
  for (let k = 1; dias.length < semanas && k <= semanas + 8; k++) {
    const d = addDays(alvo, -7 * k);
    if (d >= hoje) continue;
    const t = serie.turnos && serie.turnos.get(d);
    if (t && t.length) dias.push(t);
  }
  if (dias.length < 3) return null;
  const porHora = Array(24).fill(0);
  let total = 0;
  for (const t of dias) for (const c of t) { porHora[Math.min(23, Math.floor(c.fe / 60))] += c.total; total += c.total; }
  const fechadoAte = (min) => {
    if (!(total > 0)) return 0;
    const h = Math.max(0, Math.min(24, Math.floor(min / 60)));
    let soma = 0;
    for (let i = 0; i < h; i++) soma += porHora[i];
    if (h < 24) soma += porHora[h] * ((min - h * 60) / 60);
    return Math.min(1, soma / total);
  };
  const ocup = Array(24).fill(0);
  let diasComAbertura = 0;
  for (const t of dias) {
    const cs = t.filter((c) => c.ab != null && c.fe >= c.ab);
    if (cs.length < Math.max(1, t.length * 0.6)) continue; // dia sem a hora de abertura: não conta
    diasComAbertura += 1;
    for (let i = 0; i < 24; i++) {
      const ini = i * 60, fim = ini + 60;
      ocup[i] += cs.filter((c) => c.ab < fim && Math.max(c.fe, c.ab + 1) > ini).length;
    }
  }
  let ocupacao = null, pico = null, janela = null, comeca = null;
  if (diasComAbertura >= 3) {
    ocupacao = ocup.map((x) => x / diasComAbertura);
    const max = Math.max(...ocupacao);
    if (max > 0) {
      const ip = ocupacao.indexOf(max);
      pico = { slot: ip, hora: horaDoSlot(ip), mesas: max };
      let a = ip, b = ip;
      while (a > 0 && ocupacao[a - 1] >= 0.7 * max) a--;
      while (b < 23 && ocupacao[b + 1] >= 0.7 * max) b++;
      janela = { de: horaDoSlot(a), ate: horaDoSlot(b + 1) };
      comeca = horaDoSlot(ocupacao.findIndex((x) => x >= 0.25 * max));
    }
  }
  return { dias: dias.length, diasComAbertura, total, fechadoAte, ocupacao, pico, janela, comeca };
}

// O ritmo de hoje: o que já fechou nas comandas + o que, num dia normal, ainda
// falta depois desta hora. Testado no histórico do bar: às 20h o erro cai de
// ~50% (a previsão da manhã) pra ~38%; às 21h, pra ~32%.
export function ritmoDeHoje({ serie, hoje, agora = Date.now(), perfil, esperadoComandas }) {
  if (!perfil || !(esperadoComandas > 0)) return null;
  const min = minutoDoTurno(agora);
  if (min == null) return null;
  const feito = serie.comandas.get(hoje) || 0;
  const fatia = perfil.fechadoAte(min);
  if (!(feito > 0) || !(fatia >= 0.15)) return { feito, fatia, resto: 0, projecao: null };
  const resto = (1 - fatia) * esperadoComandas;
  return { feito, fatia, resto, projecao: feito + resto };
}

// A previsão das comandas (não do caixa) pra um dia — é a régua do ritmo.
export function esperadoDasComandas({ serie, hoje, alvo, ajustes = {} }) {
  const p = preverNumero(serie.comandas, hoje, alvo, { tend: tendencia(serie.comandas, hoje, serie.primeiroComanda) });
  return p ? p.esperado * ajusteDoDia(ajustes, alvo).fator : 0;
}

// ---------- feriados que ela já viveu ----------

// As datas do mesmo tipo (véspera, feriado, data comercial) no histórico dela:
// abriu? quanto entrou, perto do que um dia normal daria?
export function datasPassadas({ serie, hoje, tipo, dias = 400 }) {
  const out = [];
  for (let i = dias; i >= 1; i--) {
    const d = addDays(hoje, -i);
    if (!serie.primeiro || d < serie.primeiro) continue;
    const f = feriadoDe(d);
    if (!f || f.tipo !== tipo) continue;
    const valor = serie.valor.get(d) || 0;
    const diaDeAbrir = costumaAbrir(serie.valor, d, d, serie.primeiro).abre === true;
    const p = preverNumero(serie.valor, d, d, { tend: tendencia(serie.valor, d, serie.primeiro) });
    out.push({ data: d, nome: f.nome, valor, abriu: valor > 0, diaDeAbrir, normal: p ? p.esperado : 0 });
  }
  const razoes = out.filter((x) => x.abriu && x.normal > 0).map((x) => x.valor / x.normal);
  const emDiaDeAbrir = out.filter((x) => x.diaDeAbrir);
  return {
    lista: out,
    emDiaDeAbrir: emDiaDeAbrir.length,
    abriuEmDiaDeAbrir: emDiaDeAbrir.filter((x) => x.abriu).length,
    n: razoes.length,
    mediana: razoes.length >= 3 ? quantil(razoes, 0.5) : null,
  };
}

// ---------- o mês ----------

// Como o mês deve fechar: o que já entrou (o mesmo número do medidor da meta:
// receitas do mês sem aporte) + a previsão de cada dia que falta.
export function projecaoDoMes({ serie, receitas = [], metas = null, hoje, reservas = [], ajustes = {} }) {
  const ym = hoje.slice(0, 7);
  const doMes = lista(receitas).filter((r) => r && String(r.data || '').slice(0, 7) === ym && !FONTES_NAO_OPERACIONAL.includes(r.categoria));
  const realizado = doMes.reduce((s, r) => s + num(r.valor), 0);
  const lancouHoje = doMes.some((r) => r.data === hoje);
  const ultimo = addDays(addDays(`${ym}-01`, 40).slice(0, 7) + '-01', -1);
  const inicio = lancouHoje ? addDays(hoje, 1) : hoje;
  let futuro = 0, diasAbertos = 0;
  if (inicio <= ultimo) {
    const n = Math.round((Date.parse(ultimo + 'T12:00:00Z') - Date.parse(hoje + 'T12:00:00Z')) / 864e5) + 1;
    for (const d of preverDias({ serie, reservas, hoje, dias: n, ajustes }).dias) {
      if (d.data < inicio || d.abre === false) continue;
      futuro += d.esperado;
      diasAbertos += 1;
    }
  }
  const meta = metaDoMes(metas, ym);
  const total = realizado + futuro;
  return {
    ym, realizado, futuro, total, diasAbertos, lancouHoje, meta,
    falta: meta > 0 ? Math.max(0, meta - total) : 0,
    sobra: meta > 0 ? Math.max(0, total - meta) : 0,
    porDiaAMais: meta > 0 && diasAbertos > 0 && total < meta ? (meta - total) / diasAbertos : 0,
  };
}
