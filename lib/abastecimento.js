import { num, addDays, diaOperacional, limparNome } from './util';
import { consumoPorDia, ingredientesDoSabor } from './estoque';

// O ABASTECIMENTO, EM LINGUAGEM DE QUEM NÃO ENTENDE DE ESTOQUE.
//
// "A lista de estoque zerado me confunde muito. Quero que seja inteligente a
// ponto de quem não entende, entender."
//
// Dos 130 itens dela, 34 estavam zerados — mas só 7 tinham mínimo, 21 não
// saíam há mais de 60 dias e 15 nunca tiveram movimento nenhum. A lista juntava
// "acabou o que eu vendo hoje" com "item que cadastrei há meses e nunca usei",
// tudo com o mesmo "0". Quem olha não sabe o que é urgente.
//
// A pergunta certa não é "quanto tem?", é "o que eu faço hoje?". Cada item cai
// em UMA resposta:
//
//   comprar  — zerou E faz falta (tem mínimo, saiu há pouco ou entra em prato)
//   acabando — ainda tem, mas está no mínimo ou dura poucos dias no ritmo atual
//   parado   — zerou e NADA depende dele: não precisa comprar, só esconder
//   ok       — está tudo certo
//   escondido— ela mesma tirou da lista (arquivado)
//
// Sem banco e sem tela: dá pra conferir sozinho.

const JANELA_USO = 30;      // dias olhados pra medir o ritmo
const SEM_USO_DIAS = 60;    // sem saída há mais que isso = parado
const POUCOS_DIAS = 3;      // dura menos que isso no ritmo atual = acabando

const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const fmt = (v) => Number(r1(v)).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ddmm = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const lista = (a) => (Array.isArray(a) ? a : []);

// Quais pratos (ativos) dependem de cada item de estoque: pela ficha, pelos
// sabores (a fruta da caipirinha) e pelos adicionais. E o pacote fechado de um
// item porcionado depende dos pratos que usam o saco.
export function pratosPorItem({ itens = [], fichas = [], cardapio = [] } = {}) {
  const ativos = new Map(lista(cardapio).filter((c) => c && c.id && c.ativo !== false).map((c) => [c.id, limparNome(c.nome)]));
  const mapa = new Map();
  const poe = (estoqueId, nome) => {
    if (!estoqueId || !nome) return;
    const k = String(estoqueId);
    if (!mapa.has(k)) mapa.set(k, new Set());
    mapa.get(k).add(nome);
  };
  for (const f of lista(fichas)) {
    if (!f || !ativos.has(f.cardapioId)) continue;
    for (const ing of lista(f.itens)) poe(ing && ing.estoqueId, ativos.get(f.cardapioId));
  }
  for (const c of lista(cardapio)) {
    if (!c || !ativos.has(c.id)) continue;
    for (const s of lista(c.sabores)) for (const g of ingredientesDoSabor(s)) poe(g.estoqueId, ativos.get(c.id));
    for (const a of lista(c.adicionais)) poe(a && a.estoqueId, ativos.get(c.id));
  }
  for (const it of lista(itens)) {
    if (it && it.separar && it.separar.brutoId && mapa.has(String(it.id))) {
      for (const n of mapa.get(String(it.id))) poe(it.separar.brutoId, n);
    }
  }
  return new Map([...mapa.entries()].map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b, 'pt-BR'))]));
}

function ultimaSaidaDe(item) {
  let max = '';
  let achou = false;
  for (const m of lista(item && item.movimentos)) {
    if (m && (m.tipo === 'saida' || m.tipo === 'venda') && m.data) { achou = true; if (m.data > max) max = m.data; }
  }
  return achou ? max : '';
}

export function analisarAbastecimento({ itens = [], fichas = [], cardapio = [], hoje = diaOperacional() } = {}) {
  const pratos = pratosPorItem({ itens, fichas, cardapio });
  const porId = new Map(lista(itens).map((it) => [it && it.id, it]));
  const limiteUso = addDays(hoje, -SEM_USO_DIAS);
  const grupos = { comprar: [], acabando: [], parado: [], escondido: [], ok: [] };

  for (const it of lista(itens)) {
    if (!it || !it.id) continue;
    const nome = limparNome(it.nome) || '(sem nome)';
    const unidade = it.unidade || 'un';
    const saldo = num(it.saldo);
    const minimo = num(it.minimo);
    const usoDia = consumoPorDia(it, hoje, JANELA_USO) || 0;
    const usoSemana = r1(usoDia * 7);
    const ult = ultimaSaidaDe(it);
    const dePratos = pratos.get(String(it.id)) || [];
    const base = { id: it.id, nome, unidade, categoria: it.categoria || '', saldo, minimo, usoSemana, ultimaSaida: ult, pratos: dePratos, dias: null, nivel: 'ok', motivo: '', detalhe: '' };

    if (it.arquivado) { grupos.escondido.push({ ...base, nivel: 'escondido', motivo: 'Escondido da lista' }); continue; }

    // Saco separado zerado, mas com pacote fechado: é separar, não comprar —
    // a tela das Porções já cuida disso.
    const bruto = it.separar && it.separar.brutoId ? porId.get(it.separar.brutoId) : null;
    if (saldo <= 0 && bruto && num(bruto.saldo) > 0) { grupos.ok.push({ ...base, motivo: 'Falta separar (tem no pacote fechado)' }); continue; }

    if (saldo <= 0) {
      const saiuRecente = ult && ult >= limiteUso;
      if (minimo > 0 || saiuRecente || dePratos.length) {
        const partes = [];
        if (dePratos.length) partes.push(`Entra em ${dePratos.length === 1 ? 'um prato' : `${dePratos.length} pratos`} do cardápio: ${dePratos.slice(0, 3).join(', ')}${dePratos.length > 3 ? '…' : ''}.`);
        if (usoSemana > 0) partes.push(`Saía uns ${fmt(usoSemana)} ${unidade} por semana.`);
        else if (saiuRecente) partes.push(`Saiu pela última vez em ${ddmm(ult)}.`);
        if (minimo > 0) partes.push(`Tem mínimo de ${fmt(minimo)} ${unidade}.`);
        grupos.comprar.push({ ...base, nivel: 'comprar', motivo: 'Acabou', detalhe: partes.join(' ') || 'Acabou.' });
      } else {
        const detalhe = ult ? `Não sai desde ${ddmm(ult)} e nenhum prato usa. Não precisa comprar.` : 'Nunca teve movimento e nenhum prato usa. Não precisa comprar.';
        grupos.parado.push({ ...base, nivel: 'parado', motivo: 'Zerado e parado', detalhe });
      }
      continue;
    }

    const dias = usoDia > 0 ? Math.floor(saldo / usoDia) : null;
    const noMinimo = minimo > 0 && saldo <= minimo;
    const durapouco = dias != null && dias <= POUCOS_DIAS;
    if (noMinimo || durapouco) {
      const motivo = noMinimo ? `Está no mínimo (${fmt(saldo)} de ${fmt(minimo)} ${unidade})` : `Dura só uns ${dias <= 0 ? 'poucas horas' : `${dias} dia(s)`} no ritmo de agora`;
      const detalhe = [
        dias != null && noMinimo ? `No ritmo de agora dura uns ${dias} dia(s).` : '',
        dePratos.length ? `Entra em: ${dePratos.slice(0, 3).join(', ')}${dePratos.length > 3 ? '…' : ''}.` : '',
      ].filter(Boolean).join(' ');
      grupos.acabando.push({ ...base, nivel: 'acabando', dias, motivo, detalhe });
    } else {
      grupos.ok.push({ ...base, dias });
    }
  }

  // Do mais importante pro menos: o que trava mais pratos e sai mais vem primeiro.
  grupos.comprar.sort((a, b) => (b.pratos.length - a.pratos.length) || (b.usoSemana - a.usoSemana) || a.nome.localeCompare(b.nome, 'pt-BR'));
  grupos.acabando.sort((a, b) => ((a.dias == null ? 1e9 : a.dias) - (b.dias == null ? 1e9 : b.dias)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  grupos.parado.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  grupos.escondido.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  // O selo de cada item, pra lista inteira poder mostrar o mesmo que o painel.
  const nivelDe = new Map();
  for (const g of ['comprar', 'acabando', 'parado', 'escondido']) for (const x of grupos[g]) nivelDe.set(x.id, x);
  return { ...grupos, nivelDe, total: lista(itens).length };
}
