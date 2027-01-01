import { addDays, daysBetween, diaOperacional } from './util';

// AS VENDAS ESTÃO SUBINDO OU DESCENDO?
//
// "Quero que acima da meta eu consiga ver as vendas, se está subindo ou
// descendo." Três recortes: hoje, ontem e este mês, cada um contra o período
// que dá pra comparar de verdade:
//   - um dia se compara com o MESMO DIA DA SEMANA (quinta com quinta). Contra
//     ontem, toda segunda pareceria um desastre e todo sábado um milagre;
//   - o que ainda está correndo só se compara ATÉ A MESMA HORA. Meio dia de
//     hoje contra um dia inteiro diria "descendo" toda tarde;
//   - o mês se compara com os mesmos dias do mês passado (1 a 15 com 1 a 15), e
//     com o ano passado também, assim que existir venda daquela época.
const DIA_MS = 86400000;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

const semanaDe = (iso) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const curto = (iso) => `${semanaDe(iso)}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ultimoDia = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes: 1 a 12
const isoDe = (ano, mes, dia) => `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
const trecho = (mes, dia, ano) => `${dia > 1 ? `1 a ${dia}` : '1'} de ${MESES[mes - 1]}${ano ? `/${ano}` : ''}`;

// Soma de `de` até `ate`. Com `corte` (um instante), o último dia só conta o que
// já tinha fechado naquela hora.
const somar = (vendas, de, ate, corte = null) => {
  let total = 0; let qtd = 0;
  for (const v of vendas) {
    const d = (v && v.data) || '';
    if (d < de || d > ate || !d) continue;
    if (corte != null && d === ate && Date.parse(v.fechadaEm || '') > corte) continue;
    total += Number(v.total) || 0; qtd += 1;
  }
  return { total: r2(total), qtd };
};

const contra = (atual, base, rotulo) => ({
  total: base.total, rotulo,
  // Sem nada do outro lado não existe porcentagem — só "acima".
  vs: base.total > 0 ? Math.round(((atual.total - base.total) / base.total) * 1000) / 10 : null,
});

export function compararVendas({ vendas = [], periodo = 'mes', agora = Date.now() } = {}) {
  const lista = Array.isArray(vendas) ? vendas : [];
  const hoje = diaOperacional(new Date(agora));

  if (periodo === 'hoje' || periodo === 'ontem') {
    const dia = periodo === 'hoje' ? hoje : addDays(hoje, -1);
    const atual = somar(lista, dia, dia);
    // O mesmo dia da semana mais recente em que o bar abriu de verdade. Feriado
    // com uma venda perdida (24/12) não serve de régua; aí olha a semana antes.
    let ref = null;
    for (let s = 1; s <= 4 && !ref; s += 1) {
      const d = addDays(dia, -7 * s);
      if (somar(lista, d, d).qtd >= 2) ref = d;
    }
    const corte = periodo === 'hoje' && ref ? agora - daysBetween(ref, dia) * DIA_MS : null;
    return {
      ...atual, quando: curto(dia),
      comparacoes: ref ? [contra(atual, somar(lista, ref, ref, corte), `${curto(ref)}${corte != null ? ' até esta hora' : ''}`)] : [],
    };
  }

  const [ano, mes, dia] = hoje.split('-').map(Number);
  const atual = somar(lista, isoDe(ano, mes, 1), hoje);
  const primeira = lista.reduce((m, v) => (v && v.data && (!m || v.data < m) ? v.data : m), '');
  const mesmosDias = (a, m, comAno) => {
    const de = isoDe(a, m, 1);
    // O sistema não estava lá desde o dia 1? Compararia um mês com um pedaço.
    if (!primeira || primeira > de) return null;
    const ultimo = ultimoDia(a, m);
    const ate = isoDe(a, m, Math.min(dia, ultimo));
    // Dia 31 contra um mês de 30: o mês inteiro, sem cortar a última noite.
    const corte = dia <= ultimo ? agora - daysBetween(ate, hoje) * DIA_MS : null;
    return contra(atual, somar(lista, de, ate, corte), trecho(m, Math.min(dia, ultimo), comAno ? a : 0));
  };
  return {
    ...atual, quando: trecho(mes, dia),
    comparacoes: [mes === 1 ? mesmosDias(ano - 1, 12, true) : mesmosDias(ano, mes - 1, false), mesmosDias(ano - 1, mes, true)].filter(Boolean),
  };
}
