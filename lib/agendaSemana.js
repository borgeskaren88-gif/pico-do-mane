import { addDays } from './util';

// A SEMANA DO CALENDÁRIO — a conta de agrupar, sem tela.
//
// "Quero deixar meu calendário assim": a semana começando na segunda, com
// bolinhas embaixo de cada dia, e os compromissos juntos por período
// ("Seg–Qua (2–4)" com a lista ao lado, "Qui (4)" com a viagem).

export const SEM_ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const LETRAS_SEMANA_SEG = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']; // segunda a domingo

export const diaDaSemana = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
// 0 = segunda … 6 = domingo
export const posNaSemana = (iso) => (diaDaSemana(iso) + 6) % 7;
// Os 7 dias (segunda a domingo) em que o dia escolhido cai.
export const semanaSegunda = (iso) => { const ini = addDays(iso, -posNaSemana(iso)); return Array.from({ length: 7 }, (_, i) => addDays(ini, i)); };

const MAX_DIAS = 62; // um período maior que isso é erro de digitação, não agenda
const dia = (s) => String(s || '').slice(0, 10);

// Todos os dias que o compromisso ocupa (um só, quando não tem fim).
export function diasDoEvento(ev) {
  const ini = dia(ev && (ev.data || ev.inicio));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ini)) return [];
  const fim = dia(ev && (ev.ate || ev.fim));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fim) || fim <= ini) return [ini];
  const out = [];
  for (let d = ini; d <= fim && out.length < MAX_DIAS; d = addDays(d, 1)) out.push(d);
  return out;
}

const ddmm = (iso) => Number(String(iso).slice(8));
// "Qui (4)" · "Seg–Qua (2–4)"
export function rotuloDoPeriodo(ini, fim) {
  if (ini === fim) return { dias: SEM_ABREV[diaDaSemana(ini)], datas: `(${ddmm(ini)})` };
  return { dias: `${SEM_ABREV[diaDaSemana(ini)]}–${SEM_ABREV[diaDaSemana(fim)]}`, datas: `(${ddmm(ini)}–${ddmm(fim)})` };
}

// Junta os compromissos da semana por PERÍODO. Quem ocupa exatamente os mesmos
// dias fica no mesmo grupo; os grupos saem na ordem do calendário. Um
// compromisso que vem da semana passada ou vai pra próxima é cortado nas
// pontas — o grupo mostra só o pedaço que cai nesta semana.
//   eventos: [{ id, titulo, data|inicio, ate|fim, ... }]
export function agruparSemana(semana, eventos) {
  const primeiro = semana[0];
  const ultimo = semana[semana.length - 1];
  const grupos = new Map();
  const vistos = new Set();
  for (const ev of Array.isArray(eventos) ? eventos : []) {
    if (!ev || vistos.has(ev.id)) continue;
    vistos.add(ev.id);
    const dias = diasDoEvento(ev);
    if (!dias.length) continue;
    const ini = dias[0] < primeiro ? primeiro : dias[0];
    const fim = dias[dias.length - 1] > ultimo ? ultimo : dias[dias.length - 1];
    if (ini > ultimo || fim < primeiro) continue;
    const chave = `${ini}|${fim}`;
    if (!grupos.has(chave)) grupos.set(chave, { chave, ini, fim, ...rotuloDoPeriodo(ini, fim), itens: [] });
    grupos.get(chave).itens.push(ev);
  }
  const lista = [...grupos.values()].sort((a, b) => a.ini.localeCompare(b.ini) || a.fim.localeCompare(b.fim));
  for (const g of lista) g.itens.sort((a, b) => String(a.inicio || a.data || '').localeCompare(String(b.inicio || b.data || '')) || String(a.titulo).localeCompare(String(b.titulo), 'pt-BR'));
  return lista;
}

// Quantas bolinhas embaixo do dia: uma por compromisso, no máximo três.
export const bolinhas = (n) => Math.max(0, Math.min(3, Number(n) || 0));

// Pra cada dia da semana, onde ele fica numa faixa de vários dias:
// 'ini' | 'meio' | 'fim' | 'um' (período de um dia só não desenha faixa) | null.
export function faixasDaSemana(semana, eventos) {
  const faixa = {};
  for (const ev of Array.isArray(eventos) ? eventos : []) {
    const dias = diasDoEvento(ev);
    if (dias.length < 2) continue;
    for (const d of dias) {
      if (!semana.includes(d)) continue;
      const comeca = d === dias[0] || d === semana[0];
      const termina = d === dias[dias.length - 1] || d === semana[semana.length - 1];
      const pos = comeca && termina ? 'um' : comeca ? 'ini' : termina ? 'fim' : 'meio';
      // Duas faixas no mesmo dia: a que cobre mais fica (a união vira 'meio').
      faixa[d] = faixa[d] && faixa[d] !== pos ? 'meio' : pos;
    }
  }
  return faixa;
}

// O ÍCONE, escolhido pelo que o nome diz. Sem acento e sem caixa.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const REGRAS = [
  ['aviao', /(viagem|viajar|voo|aeroporto|embarque|passagem|hospedagem|hotel)/],
  ['pessoas', /(reuniao|reunioes|equipe|entrevista|treinamento|alinhamento|encontro|conversa|time\b|almoco com|jantar com)/],
  ['grafico', /(dashboard|relatorio|resultado|meta\b|metas\b|indicador|analise|analista|financeir|faturamento|dre\b)/],
  ['notebook', /(execucao|imersao|trabalho|curso|aula|workshop|planejamento|consultoria|mentoria|estudo)/],
  ['camadas', /(produto|projeto|organizacao|organizar|novo |cardapio|lancamento|implementa)/],
  ['cifrao', /(boleto|pagar|pagamento|imposto|fatura|vencimento|das\b)/],
];
export function iconeDoEvento(ev) {
  if (ev && ev.reserva) return 'reserva';
  const t = norm(ev && ev.titulo);
  for (const [nome, re] of REGRAS) if (re.test(t)) return nome;
  return ev && ev.tarefa ? 'check' : 'calendario';
}
