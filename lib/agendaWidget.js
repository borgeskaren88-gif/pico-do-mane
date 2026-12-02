import { addDays, brl, agruparContasAbertas } from './util';
import { diasDoEvento } from './agendaSemana';

// A AGENDA NO WIDGET DO IPHONE — a conta de juntar, sem tela.
//
// "Quero adicionar um widget com a minha agenda do PicoOS." O widget (Scriptable)
// só lê um endereço com token; este arquivo monta o que vai nele: tudo que está
// marcado nos próximos dias, na ordem, com um tipo pra o desenho escolher a cor.
//
// O que entra (o mesmo que ela vê na agenda e no calendário do celular):
//   - os compromissos que ela marca (um dia ou vários) — menos os já riscados;
//   - as mesas reservadas;
//   - as tarefas com data;
//   - os boletos a vencer (não pagos).
// O Google não entra: o widget não tem como entrar na conta dela.
export const DIAS_NO_WIDGET = 7;
export const MAX_EVENTOS = 12;

const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const ehHora = (s) => /^\d{2}:\d{2}$/.test(String(s || ''));

export function montarAgendaWidget({ compromissos = [], reservas = [], tarefas = [], compras = [], hoje, dias = DIAS_NO_WIDGET } = {}) {
  const fim = addDays(hoje, dias - 1);
  const fora = (ini, ate) => !ehData(ini) || ate < hoje || ini > fim;
  const eventos = [];
  const poe = (e) => {
    const lista = diasDoEvento({ data: e.data, ate: e.ate });
    if (!lista.length) return;
    const ate = lista[lista.length - 1];
    if (fora(lista[0], ate)) return;
    // Um período já em andamento aparece hoje (não no dia em que começou).
    eventos.push({ ...e, data: lista[0] < hoje ? hoje : lista[0], ...(ate > lista[0] ? { ate } : {}), hora: ehHora(e.hora) ? e.hora : '' });
  };

  for (const c of Array.isArray(compromissos) ? compromissos : []) {
    if (!c || c.concluida || !c.titulo) continue;
    poe({ tipo: 'compromisso', titulo: String(c.titulo), data: c.data, ate: c.ate, hora: c.diaTodo ? '' : c.hora });
  }
  for (const r of Array.isArray(reservas) ? reservas : []) {
    if (!r || !r.nome) continue;
    const q = Number(r.pessoas) || 1;
    poe({ tipo: 'reserva', titulo: `${r.ocasiao === 'Aniversário' ? '🎂 ' : ''}Reserva: ${r.nome} · ${q} ${q === 1 ? 'pessoa' : 'pessoas'}`, data: r.data, hora: r.hora });
  }
  for (const t of Array.isArray(tarefas) ? tarefas : []) {
    if (!t || t.feito || !t.data) continue;
    poe({ tipo: 'tarefa', titulo: `Tarefa: ${t.texto || ''}`, data: t.data });
  }
  const abertas = (Array.isArray(compras) ? compras : []).filter((c) => c && c.pago !== 'Sim' && c.vencimento);
  for (const g of agruparContasAbertas(abertas)) {
    if (!g.vencimento) continue;
    const nome = (g.fornecedor && g.fornecedor.trim()) || (g.itens[0] && g.itens[0].produto) || 'Conta';
    // Boleto vencido há dias não vira "hoje": já passou, e é assunto de Contas a Pagar.
    if (g.vencimento < hoje) continue;
    poe({ tipo: 'boleto', titulo: `Boleto: ${nome} — ${brl(g.total)}`, data: g.vencimento });
  }

  eventos.sort((a, b) => a.data.localeCompare(b.data) || (a.hora || '99:99').localeCompare(b.hora || '99:99') || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  return { hoje, ate: fim, total: eventos.length, eventos: eventos.slice(0, MAX_EVENTOS) };
}
