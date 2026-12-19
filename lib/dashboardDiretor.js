import { addDays, fiadoDaVenda } from './util';
import { montarCena } from './aoVivo';
import { analisarAbastecimento } from './abastecimento';

// O DASHBOARD DO DIRETOR OPERACIONAL — a conta, sem tela.
//
// "Vamos dar ao Diretor Operacional uma tela de Dashboard." Ele é operacional:
// precisa saber como o dia está andando, o que falta e quem está no salão. A
// regra que a dona deu continua valendo: do dinheiro ele vê SÓ o total do dia
// (e o de ontem, pra saber se o dia está melhor ou pior). Nada do mês, nenhum
// custo, lucro, despesa ou salário — e produto vendido entra só em QUANTIDADE,
// nunca em reais.
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const arr = (v) => (Array.isArray(v) ? v : []);

const horaBR = (iso) => {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)));
  return Number.isFinite(h) ? h : null;
};

const totalDoDia = (vendas, dia) => {
  const doDia = vendas.filter((v) => v && (v.data || '') === dia);
  return { doDia, total: r2(doDia.reduce((s, v) => s + n(v.total), 0)) };
};

// "Quanto vendeu hoje, mas também o que foi fiado e o que foi feito no
// total." O total de sempre, aberto em dois: o que entrou (dinheiro, cartão,
// Pix) e o que ficou no fiado. É a mesma divisão do resumo da manhã.
export const partesDoDia = (doDia, total) => {
  const fiado = r2(arr(doDia).reduce((s, v) => s + n(fiadoDaVenda(v)), 0));
  return { fiado, recebido: r2(total - fiado) };
};

export function montarDashboardDiretor({ vendas = [], comandas = [], registros = [], reservas = [], estoque = [], fichas = [], cardapio = [], mesasQtd = 0, hoje, agora = Date.now() } = {}) {
  const lista = arr(vendas);
  const { doDia, total } = totalDoDia(lista, hoje);
  const ontem = totalDoDia(lista, addDays(hoje, -1));

  // As pessoas atendidas só contam quando alguém contou de verdade na mesa.
  const pessoas = doDia.reduce((s, v) => s + (v.pessoasContadas ? Math.max(0, Math.floor(n(v.pessoas))) : 0), 0);
  const vs = ontem.total > 0 ? Math.round(((total - ontem.total) / ontem.total) * 100) : null;

  // O QUE MAIS SAIU: só a quantidade. O preço de cada coisa não vem.
  const porNome = new Map();
  for (const v of doDia) {
    for (const it of arr(v.itens)) {
      const nome = String((it && it.nome) || '').trim();
      const q = n(it && it.qtd);
      if (!nome || q <= 0) continue;
      porNome.set(nome, (porNome.get(nome) || 0) + q);
    }
  }
  const maisVendidos = [...porNome.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
    .slice(0, 5)
    .map(([nome, qtd]) => ({ nome, qtd: Math.round(qtd * 100) / 100 }));

  // O MOVIMENTO POR HORA: quantas comandas fecharam em cada hora (contagem,
  // não dinheiro).
  const porHora = {};
  for (const v of doDia) {
    const h = horaBR(v.fechadaEm);
    if (h != null) porHora[h] = (porHora[h] || 0) + 1;
  }
  const horas = Object.keys(porHora).map(Number).sort((a, b) => a - b);
  const movimento = horas.length
    ? Array.from({ length: horas[horas.length - 1] - horas[0] + 1 }, (_, i) => ({ hora: horas[0] + i, comandas: porHora[horas[0] + i] || 0 }))
    : [];

  // AGORA NO SALÃO: mesas, pessoas e quem está trabalhando (sem o dinheiro das
  // contas abertas).
  const cena = montarCena({ comandas: arr(comandas), registros: arr(registros), mesasQtd, agora });
  const ocupadas = (cena.mesas || []).filter((m) => m.ocupada);
  const salao = {
    mesasOcupadas: ocupadas.length,
    mesasTotal: (cena.mesas || []).length,
    pessoas: ocupadas.reduce((s, m) => s + (m.pessoas || 0), 0),
    equipe: (cena.equipe || []).length,
    maisAntiga: cena.maisAntiga || null,
  };

  // O QUE FALTA: o que já acabou e faz falta (mesma regra do Abastecimento).
  const an = analisarAbastecimento({ itens: arr(estoque), fichas: arr(fichas), cardapio: arr(cardapio), hoje });
  const falta = { total: an.comprar.length + an.acabando.length, comprar: an.comprar.length, nomes: an.comprar.concat(an.acabando).slice(0, 5).map((e) => e.nome) };

  // AS RESERVAS DE HOJE, em ordem de horário.
  const deHoje = arr(reservas).filter((r) => r && r.nome && r.data === hoje)
    .sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')))
    .map((r) => ({ hora: r.hora || '', nome: String(r.nome), pessoas: Math.max(1, Math.floor(n(r.pessoas)) || 1), ocasiao: r.ocasiao || '' }));

  return {
    hoje,
    vendido: { total, ...partesDoDia(doDia, total), comandas: doDia.length, ticketMedio: doDia.length ? r2(total / doDia.length) : 0, pessoas, ticketPorPessoa: pessoas > 0 ? r2(total / pessoas) : null },
    ontem: { total: ontem.total, comandas: ontem.doDia.length, vs },
    maisVendidos,
    movimento,
    salao,
    falta,
    reservas: { total: deHoje.length, pessoas: deHoje.reduce((s, r) => s + r.pessoas, 0), lista: deHoje.slice(0, 6) },
  };
}
