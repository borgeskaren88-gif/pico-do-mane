import webpush from 'web-push';
import { num, brl, todayISO, addDays, limparNome, fiadoDaVenda, abertoDaVenda, diaOperacional, classificarFiado, agruparContasAbertas, qtd3 } from './util';
import { diasDoEvento } from './agendaSemana';
import { resumoDaReserva, pedePreparo, etiquetasDaReserva } from './reservas';
import { listarEventos } from './google';
import { itensVencendo, textoValidade } from './estoque';
import { lerNegocio } from './negocio';

// Push (avisos no celular) do PicoOS. Estratégia pensada pra dona não precisar
// mexer em configuração nenhuma (nem variável de ambiente na Vercel):
//   - As chaves VAPID (assinatura do push) são geradas UMA vez e guardadas na
//     nuvem, na linha 'pushConfig'. Depois é só ler de lá.
//   - Cada aparelho que ativa as notificações vira uma linha 'push:<id>'. Mandar
//     push é ler todas essas linhas e disparar. Se um aparelho expira (a pessoa
//     desinstalou / limpou), a linha é apagada sozinha (erro 404/410).
// Tudo fica no mesmo banco dos outros dados — mesmo nível de confiança.

const CHAVE_CONFIG = 'pushConfig';
const CHAVE_AVISOS = 'avisos';
const PREFIXO_SUB = 'push:';
export const SUBJECT = 'mailto:borgeskaren88@gmail.com';

// O que a dona quer ser avisada na hora. Fica numa linha própria ('avisos') pra
// ela ligar e desligar cada um pela tela de Notificações, sem mexer em nada.
export const AVISOS_PADRAO = {
  comandaFiado: true,   // toda comanda que sai no fiado
  comandaValor: 200,    // comanda a partir desse valor (0 = não avisa por valor)
  caixa: true,          // caixa aberto e fechado
  perda: true,          // perda, quebra e cortesia lançadas
  ponto: true,          // entrada e saída da equipe
  estoque: true,        // item que acabou ou bateu o mínimo
  agenda: true,         // reserva/compromisso da agenda, na hora marcada
};

export async function lerAvisos(sb) {
  try {
    const { data } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_AVISOS).maybeSingle();
    const v = (data && data.valor && typeof data.valor === 'object') ? data.valor : {};
    return { ...AVISOS_PADRAO, ...v };
  } catch { return { ...AVISOS_PADRAO }; }
}

export async function salvarAvisos(sb, entra) {
  const limpo = {
    comandaFiado: !!entra?.comandaFiado,
    comandaValor: Math.max(0, Math.round(Number(entra?.comandaValor) || 0)),
    caixa: !!entra?.caixa,
    perda: !!entra?.perda,
    ponto: !!entra?.ponto,
    estoque: !!entra?.estoque,
    agenda: !!entra?.agenda,
  };
  await sb.from('pdm_dados').upsert({ chave: CHAVE_AVISOS, valor: limpo, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  return limpo;
}

// Lê (ou cria na primeira vez) as chaves VAPID guardadas na nuvem.
export async function obterConfigPush(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_CONFIG).maybeSingle();
  const cfg = data?.valor;
  if (cfg && cfg.publicKey && cfg.privateKey) return cfg;
  // Primeira vez: gera o par de chaves e guarda.
  const chaves = webpush.generateVAPIDKeys();
  const novo = { publicKey: chaves.publicKey, privateKey: chaves.privateKey, subject: SUBJECT, criadoEm: new Date().toISOString() };
  await sb.from('pdm_dados').upsert({ chave: CHAVE_CONFIG, valor: novo, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  return novo;
}

// Id estável por aparelho, derivado do endereço da inscrição (não guarda dado sensível em claro).
function idDaSub(sub) {
  const ep = (sub && sub.endpoint) || '';
  let h = 0;
  for (let i = 0; i < ep.length; i++) { h = (h * 31 + ep.charCodeAt(i)) | 0; }
  return PREFIXO_SUB + (h >>> 0).toString(36) + '-' + ep.length.toString(36);
}

export async function salvarInscricao(sb, sub, apelido, papel) {
  if (!sub || !sub.endpoint) throw new Error('Inscrição inválida.');
  const chave = idDaSub(sub);
  const valor = { sub, apelido: apelido || '', papel: papel || 'dona', criadoEm: new Date().toISOString() };
  await sb.from('pdm_dados').upsert({ chave, valor, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  return chave;
}

export async function removerInscricao(sb, sub) {
  if (!sub || !sub.endpoint) return;
  await sb.from('pdm_dados').delete().eq('chave', idDaSub(sub));
}

async function lerInscricoes(sb) {
  const { data } = await sb.from('pdm_dados').select('chave, valor').like('chave', PREFIXO_SUB + '%');
  return (data || []).map((r) => ({ chave: r.chave, sub: r.valor?.sub, papel: r.valor?.papel || 'dona' })).filter((x) => x.sub && x.sub.endpoint);
}

// Decide se uma inscrição entra na audiência. 'todos' = qualquer papel; um papel
// específico casa com ele (inscrições antigas sem papel contam como 'dona').
// A audiência pode ser uma lista: o lembrete de confirmar a reserva vai pra
// quem anota as reservas E pra gerente.
function naAudiencia(papel, audiencia) {
  if (!audiencia || audiencia === 'todos') return true;
  if (Array.isArray(audiencia)) return audiencia.includes(papel || 'dona');
  return (papel || 'dona') === audiencia;
}

// Manda um push pros aparelhos inscritos (filtrando por audiência, se informada).
// Best-effort: nunca lança — devolve um resumo. Aparelho morto (404/410) é apagado.
// `excluirChave` deixa UMA inscrição de fora: a de quem disparou o aviso.
// Quem acabou de apertar o botão não precisa que o próprio celular avise que o
// botão foi apertado — e num bar pequeno, onde a pessoa que aperta está do lado
// de quem recebe, esse toque a mais é o que faz alguém desligar as notificações.
export async function enviarPush(sb, { titulo, corpo, url = '/', tag, dados, audiencia, excluirChave } = {}) {
  let cfg;
  try { cfg = await obterConfigPush(sb); } catch { return { ok: false, enviados: 0, erro: 'sem config' }; }
  webpush.setVapidDetails(cfg.subject || SUBJECT, cfg.publicKey, cfg.privateKey);
  const inscricoes = (await lerInscricoes(sb))
    .filter((x) => naAudiencia(x.papel, audiencia))
    .filter((x) => !excluirChave || x.chave !== excluirChave);
  if (!inscricoes.length) return { ok: true, enviados: 0, total: 0 };
  const payload = JSON.stringify({ title: titulo || 'PicoOS', body: corpo || '', url, tag, dados: dados || {} });
  let enviados = 0;
  const mortas = [];
  await Promise.all(inscricoes.map(async ({ chave, sub }) => {
    try { await webpush.sendNotification(sub, payload); enviados += 1; }
    catch (e) { const s = e?.statusCode; if (s === 404 || s === 410) mortas.push(chave); }
  }));
  if (mortas.length) { try { await sb.from('pdm_dados').delete().in('chave', mortas); } catch { /* ignora */ } }
  return { ok: true, enviados, total: inscricoes.length, removidas: mortas.length };
}

const arr = (v) => (Array.isArray(v) ? v : []);
const norm = (s) => limparNome(s).toLowerCase();

// Avisa a COZINHA quando a dona cria tarefa(s) nova(s). Compara a lista nova com
// a anterior (por id) e manda push só das que apareceram e ainda não estão feitas.
// Best-effort — nunca lança.
export async function notificarNovasTarefasCozinha(sb, tarefasNovas, tarefasAntigas) {
  try {
    const antigos = new Set(arr(tarefasAntigas).map((t) => t && t.id).filter(Boolean));
    const novas = arr(tarefasNovas).filter((t) => t && t.id && t.texto && !t.feito && !antigos.has(t.id));
    if (!novas.length) return { enviados: 0 };
    const corpo = novas.length === 1 ? novas[0].texto : novas.slice(0, 4).map((t) => '• ' + t.texto).join('\n');
    const titulo = novas.length === 1 ? '👩‍🍳 Nova tarefa da cozinha' : `👩‍🍳 ${novas.length} novas tarefas`;
    return await enviarPush(sb, { titulo, corpo, url: '/', tag: 'tarefa-cozinha', audiencia: 'cozinha' });
  } catch { return { enviados: 0 }; }
}

// Tarefa nova da dona pra gerente: vai pro celular dela, igual à da cozinha.
export async function notificarNovasTarefasGerente(sb, tarefasNovas, tarefasAntigas) {
  try {
    const antigos = new Set(arr(tarefasAntigas).map((t) => t && t.id).filter(Boolean));
    const novas = arr(tarefasNovas).filter((t) => t && t.id && t.texto && !t.feito && !antigos.has(t.id));
    if (!novas.length) return { enviados: 0 };
    const corpo = novas.length === 1 ? novas[0].texto : novas.slice(0, 4).map((t) => '• ' + t.texto).join('\n');
    const titulo = novas.length === 1 ? '📅 Nova tarefa' : `📅 ${novas.length} novas tarefas`;
    return await enviarPush(sb, { titulo, corpo, url: '/', tag: 'tarefa-gerente', audiencia: 'gerente' });
  } catch { return { enviados: 0 }; }
}

// Avisa NA HORA quando um item do estoque "cruza" pra zero (acabou) ou pro
// mínimo, comparando o saldo antes x depois de uma baixa (venda, perda, saída).
// Só dispara na transição — não fica repetindo a cada venda enquanto está baixo.
// Best-effort — nunca lança.
export async function notificarEstoqueCritico(sb, estoqueAntes, estoqueDepois) {
  try {
    if (!(await lerAvisos(sb)).estoque) return { enviados: 0 };
    const antes = new Map(arr(estoqueAntes).map((it) => [it.id, num(it.saldo)]));
    const avisos = [];
    for (const it of arr(estoqueDepois)) {
      const sAntes = antes.get(it.id);
      if (sAntes == null) continue;
      const sDepois = qtd3(num(it.saldo));
      const min = num(it.minimo);
      const limite = min > 0 ? min : 0; // sem mínimo definido, avisa quando zera
      if (sAntes > limite && sDepois <= limite) {
        avisos.push({ nome: limparNome(it.nome), un: it.unidade || 'un', saldo: sDepois, acabou: sDepois <= 0.0001 });
      }
    }
    if (!avisos.length) return { enviados: 0 };
    const desc = (a) => (a.acabou ? `${a.nome} (acabou)` : `${a.nome} (${a.saldo} ${a.un})`);
    let titulo, corpo;
    if (avisos.length === 1) {
      titulo = avisos[0].acabou ? `Acabou: ${avisos[0].nome}` : `Estoque baixo: ${avisos[0].nome}`;
      corpo = avisos[0].acabou ? 'Chegou a zero no estoque. Repor.' : `Está no mínimo (${avisos[0].saldo} ${avisos[0].un}).`;
    } else {
      const zerados = avisos.filter((a) => a.acabou).length;
      titulo = zerados ? `${zerados} item(ns) acabaram no estoque` : `${avisos.length} itens no mínimo`;
      corpo = avisos.slice(0, 6).map(desc).join(', ');
    }
    return await enviarPush(sb, { titulo, corpo, url: '/', tag: 'estoque-critico-' + Date.now(), audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Avisa a DONA na hora em que alguém bate o ponto — entrada ou saída. Na saída
// vai junto quanto tempo a pessoa ficou. Best-effort — nunca lança, e um ponto
// nunca deixa de ser registrado por causa de um push que falhou.
const SETORES = { cozinha: 'Cozinha', garcom: 'Atendimento', dona: 'Dona', extra: 'Extra', gerente: 'Gerente' };
const horaBR = (iso) => {
  try {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  } catch { return ''; }
};
const duracao = (entrada, saida) => {
  const ms = new Date(saida).getTime() - new Date(entrada).getTime();
  if (!(ms > 0)) return '';
  const min = Math.round(ms / 60000);
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}min`;
};

// `alerta`: "fora do bar (a 3,2 km)", "sem localização", "1h12 depois da
// escala (00:00)" — vai logo depois da hora, que é o que ela lê primeiro.
export async function notificarPonto(sb, registro, tipo, alerta = '') {
  try {
    if (!registro || !registro.nome) return { enviados: 0 };
    if (!(await lerAvisos(sb)).ponto) return { enviados: 0 };
    const nome = limparNome(registro.nome);
    // O nome que a dona deu ao acesso ("CEO"), quando existe; senão o genérico.
    let setor = SETORES[registro.papel] || '';
    try {
      const { data: pn } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
      const nomeado = lerNegocio((pn && pn.valor) || {}).papeis[registro.papel];
      if (nomeado) setor = nomeado;
    } catch { /* fica com o nome genérico */ }
    const entrou = tipo === 'entrada';
    const hora = horaBR(entrou ? registro.entrada : registro.saida);
    const titulo = entrou ? `${nome} bateu o ponto` : `${nome} encerrou o turno`;
    const tempo = entrou ? '' : duracao(registro.entrada, registro.saida);
    const corpo = [
      entrou ? `Entrada às ${hora}` : `Saída às ${hora}`,
      alerta ? String(alerta).slice(0, 140) : '',
      tempo ? `${tempo} de turno` : '',
      setor,
    ].filter(Boolean).join(' · ');
    return await enviarPush(sb, { titulo, corpo, url: '/', tag: `ponto-${registro.id}-${tipo}`, audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Avisa quando uma comanda fecha. Pra não virar chuva de aviso numa noite
// cheia, só dispara no que interessa: comanda no fiado (dinheiro que sai da
// mão) ou acima do valor que a dona escolher. Best-effort — nunca lança.
export async function notificarComandaFechada(sb, venda) {
  try {
    if (!venda) return { enviados: 0 };
    const av = await lerAvisos(sb);
    const total = num(venda.total);
    const fiado = fiadoDaVenda(venda);
    const porFiado = av.comandaFiado && fiado > 0.005;
    const porValor = num(av.comandaValor) > 0 && total >= num(av.comandaValor);
    if (!porFiado && !porValor) return { enviados: 0 };
    const quem = limparNome(venda.nome) || (venda.mesa ? `${venda.pulseira ? 'Pulseira' : 'Mesa'} ${venda.mesa}` : 'Balcão');
    const formas = Array.isArray(venda.pagamentos) && venda.pagamentos.length
      ? venda.pagamentos.map((x) => `${x.forma} ${brl(num(x.valor))}`).join(' · ')
      : (venda.pagamento || '');
    const titulo = porFiado ? `Fiado: ${quem} — ${brl(fiado)}` : `Comanda fechada: ${brl(total)}`;
    const corpo = [
      porFiado ? `Comanda de ${brl(total)}` : quem,
      formas,
    ].filter(Boolean).join(' · ');
    return await enviarPush(sb, { titulo, corpo, url: '/', tag: 'comanda-' + venda.id, audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Avisa quando o caixa abre e quando fecha (com o resultado do fechamento).
export async function notificarCaixa(sb, caixa, tipo) {
  try {
    if (!caixa) return { enviados: 0 };
    if (!(await lerAvisos(sb)).caixa) return { enviados: 0 };
    if (tipo === 'abrir') {
      return await enviarPush(sb, { titulo: 'Caixa aberto', corpo: `Fundo de troco: ${brl(num(caixa.saldoInicial))}.`, url: '/', tag: 'caixa-abrir-' + caixa.id, audiencia: 'dona' });
    }
    // Fechado às cegas pela equipe, este aviso é onde o resultado aparece
    // primeiro: a diferença de cada forma e, se tiver, a pista mais forte.
    const linhas = Array.isArray(caixa.conferenciaFormas) ? caixa.conferenciaFormas.filter((l) => l && l.dif != null) : [];
    let linhaDif = '';
    if (linhas.length) {
      const difs = linhas.filter((l) => Math.abs(num(l.dif)) > 0.005);
      linhaDif = difs.length
        ? ' · ' + difs.map((l) => `${l.forma} ${num(l.dif) > 0 ? '+' : '−'}${brl(Math.abs(num(l.dif)))}`).join(' · ')
        : ` · bateu (${linhas.map((l) => l.forma).join(', ')})`;
      const pista = (caixa.pistasCaixa || []).find((x) => x && x.forte);
      if (difs.length && pista) linhaDif += ` — ${pista.titulo}`;
    } else if (caixa.diferenca != null && Math.abs(num(caixa.diferenca)) > 0.005) {
      linhaDif = ` · ${num(caixa.diferenca) < 0 ? 'faltou' : 'sobrou'} ${brl(Math.abs(num(caixa.diferenca)))}`;
    }
    const naoContou = caixa.contado == null ? ' · gaveta não contada' : '';
    const quem = caixa.fechadoAcesso === 'diretor' ? 'pelo Diretor Operacional' : caixa.fechadoPor === 'gerente' ? 'pela gerência' : caixa.fechadoPor === 'garcom' ? 'pelo atendimento' : '';
    const corpo = `Recebido ${brl(num(caixa.recebido))} · gaveta ${brl(num(caixa.dinheiroFinal))}${linhaDif}${naoContou}`.slice(0, 220);
    return await enviarPush(sb, { titulo: `Caixa fechado${quem ? ` ${quem}` : ''}${caixa.aCegas ? ' (às cegas)' : ''}`, corpo, url: '/', tag: 'caixa-' + caixa.id, audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Dinheiro que saiu da gaveta (sangria), entrou fora das vendas (suprimento)
// ou foi trocado por Pix/cartão (troca).
// Ela pediu pra achar os furos do caixa: dinheiro que sai da gaveta sem ela
// saber é o furo clássico. Vai na mesma chave de avisos do caixa.
export async function notificarMovimentoCaixa(sb, mov, quem) {
  try {
    if (!mov) return { enviados: 0 };
    if (!(await lerAvisos(sb)).caixa) return { enviados: 0 };
    const tit = mov.tipo === 'troca' ? `Trocaram ${brl(num(mov.valor))} da gaveta por ${mov.forma}`
      : mov.tipo === 'sangria' ? `Tiraram ${brl(num(mov.valor))} da gaveta` : `Puseram ${brl(num(mov.valor))} de troco na gaveta`;
    const corpo = `${mov.motivo || (mov.tipo === 'troca' ? 'cliente pagou e levou em dinheiro' : 'sem motivo')}${quem ? ` · ${quem}` : ''}`;
    return await enviarPush(sb, { titulo: tit, corpo, url: '/', tag: 'caixa-mov-' + mov.id, audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Avisa o resultado da conferência do fechamento: saiu produto que ninguém
// cobrou? Só manda quando tem o que dizer — aviso de "está tudo certo" todo dia
// vira barulho e ela para de abrir.
//
// E só entra no aviso o que o sistema pode AFIRMAR (item contável, vendido
// direto). O duvidoso fica na tela, onde tem espaço pra explicar o porquê; num
// push de duas linhas ele viraria acusação sem defesa.
export async function notificarConferencia(sb, caixa) {
  try {
    const c = caixa && caixa.conferencia;
    if (!c || !c.totais) return { enviados: 0 };
    if (!(await lerAvisos(sb)).caixa) return { enviados: 0 };
    const certas = (c.faltas || []).filter((x) => x && x.nivel === 'certo' && num(x.falta) > 0);
    const faltaCaixa = num(c.totais.faltaNoCaixa);
    if (!certas.length && faltaCaixa <= 0.005) return { enviados: 0 };

    const partes = [];
    if (certas.length) {
      partes.push(certas.slice(0, 2).map((x) => `${x.falta} ${x.unidade} de ${x.nome}`).join(', ')
        + (certas.length > 2 ? ` e mais ${certas.length - 2}` : ''));
      const perdida = num(c.totais.receitaPerdidaCerta);
      if (perdida > 0.005) partes.push(`${brl(perdida)} que não entraram`);
    }
    if (faltaCaixa > 0.005) partes.push(`faltam ${brl(faltaCaixa)} na gaveta`);

    return await enviarPush(sb, {
      titulo: certas.length ? 'Saiu sem ser cobrado' : 'Diferença no caixa',
      corpo: partes.join(' · '),
      url: '/', tag: 'conferencia-' + caixa.id, audiencia: 'dona',
    });
  } catch { return { enviados: 0 }; }
}

// ALGUÉM CRIOU O TESTE GRÁTIS. Vai pro celular da dona do bar da casa, na hora:
// é a única hora em que dá pra chamar a pessoa enquanto ela ainda está mexendo.
// O WhatsApp dela não vai escrito aqui (aviso aparece com a tela bloqueada);
// tocar abre a sala de máquinas, onde ele está.
// `sb` é o banco do bar da casa, não o do bar novo. Nunca lança, e desiste em
// poucos segundos: quem está se cadastrando não pode ficar esperando por isto.
export async function notificarCadastroNovo(sb, { codigo, nome, dona, cidade, testeAte } = {}) {
  const ate = testeAte ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(testeAte)) : '';
  const corpo = [[dona, cidade].filter(Boolean).join(', '), ate && `teste grátis até ${ate}`, 'toca pra ver o WhatsApp'].filter(Boolean).join(' · ');
  let relogio;
  try {
    return await Promise.race([
      enviarPush(sb, { titulo: `Cadastro novo no PicoOS: ${nome}`, corpo, url: '/admin', tag: 'cadastro-' + codigo, audiencia: 'dona' }),
      new Promise((ok) => { relogio = setTimeout(() => ok({ enviados: 0 }), 5000); }),
    ]);
  } catch { return { enviados: 0 }; } finally { clearTimeout(relogio); }
}

// Avisa quando alguém lança perda, quebra ou cortesia — saída sem venda é a que
// mais come margem sem aparecer.
export async function notificarSaidaSemVenda(sb, { titulo, descricao, valor } = {}) {
  try {
    if (!(await lerAvisos(sb)).perda) return { enviados: 0 };
    if (!descricao) return { enviados: 0 };
    const corpo = valor > 0.005 ? `${descricao} · ${brl(valor)}` : descricao;
    return await enviarPush(sb, { titulo: titulo || 'Saída sem venda', corpo, url: '/', tag: 'saida-' + Date.now(), audiencia: 'dona' });
  } catch { return { enviados: 0 }; }
}

// Avisa NA HORA da reserva/compromisso da agenda — a dona e o atendimento.
// Roda sempre que alguém com o app aberto pede (a cada poucos minutos) e no
// cron da manhã. Guarda o que já avisou, pra não repetir o mesmo evento.
// Mesa reservada: assim que a pessoa das reservas anota, TODO mundo sabe. A
// cozinha precisa se preparar, o atendimento precisa guardar a mesa e a dona
// precisa saber que o dia vai ter movimento.
export async function notificarReservaNova(sb, reserva) {
  if (!reserva || !reserva.data) return null;
  const [, mes, dia] = String(reserva.data).split('-');
  const quando = `${dia}/${mes}${reserva.hora ? ` às ${reserva.hora}` : ''}`;
  const quantos = Number(reserva.pessoas) || 1;
  const corpo = `${quando} · ${reserva.nome} · ${quantos} ${quantos === 1 ? 'pessoa' : 'pessoas'}`
    + (reserva.obs ? ` · ${String(reserva.obs).slice(0, 90)}` : '');
  try {
    return await enviarPush(sb, {
      titulo: '📅 Mesa reservada',
      corpo,
      url: '/',
      tag: 'reserva-' + reserva.id,
      audiencia: 'todos',
    });
  } catch { return null; }
}

// Lembrete de confirmar a mesa: na VÉSPERA, a Mari recebe um aviso pra cada
// reserva que ainda não foi confirmada. Um aviso por reserva, uma vez só — a
// linha `avisosReservas` guarda o que já saiu.
//
// Sai a partir das 10h da manhã: reserva do dia seguinte avisada à meia-noite e
// cinco não serve pra nada, e ninguém confirma mesa de madrugada.
const CHAVE_RESERVAS = 'avisosReservas';
const HORA_MINIMA = 10;

const agoraBR = () => {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
  } catch {
    const d = new Date();
    return { dia: d.toISOString().slice(0, 10), hora: d.getHours() };
  }
};

export async function notificarReservasAmanha(sb) {
  const { dia, hora } = agoraBR();
  if (hora < HORA_MINIMA) return { ok: true, enviados: 0, motivo: 'cedo demais' };
  const amanha = addDays(dia, 1);

  const { data } = await sb.from('pdm_dados').select('valor').like('chave', 'reserva:%');
  const doDia = (data || []).map((r) => r.valor).filter((r) => r && r.data === amanha && !r.confirmada);
  if (!doDia.length) return { ok: true, enviados: 0, motivo: 'nada amanhã' };

  const { data: jaVisto } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_RESERVAS).maybeSingle();
  const marcados = (jaVisto?.valor && typeof jaVisto.valor === 'object') ? { ...jaVisto.valor } : {};

  let enviados = 0;
  for (const r of doDia) {
    const chave = `${r.id}:${amanha}`;
    if (marcados[chave]) continue;
    // O corpo já traz as etiquetas (aniversário, bolo, alergia): a Mari escreve
    // a mensagem de confirmação a partir daqui, sem ter que abrir pra saber.
    const corpo = `${r.hora ? `${r.hora} · ` : ''}${resumoDaReserva(r)}`
      + (r.obs ? ` · ${String(r.obs).slice(0, 80)}` : '');
    try {
      await enviarPush(sb, {
        titulo: '📞 Confirmar a mesa de amanhã',
        corpo,
        // Leva direto na reserva, com o botão do WhatsApp à mão. Cair na tela
        // inicial e ter que procurar é o que faz o aviso virar barulho.
        url: '/?reserva=' + encodeURIComponent(r.id),
        tag: 'reserva-confirmar-' + r.id,
        // "Quero que ela tenha notificação de reservas." A reserva NOVA já ia
        // pra todo mundo; o lembrete de confirmar ia só pra quem anota.
        audiencia: ['reservas', 'gerente'],
      });
      marcados[chave] = new Date().toISOString();
      enviados += 1;
    } catch { /* um aviso que falhou não pode travar os outros */ }
  }
  if (enviados) {
    // Guarda só o que ainda interessa: o que é de ontem pra trás não volta.
    const limpos = {};
    for (const [k, v] of Object.entries(marcados)) { if (k.slice(-10) >= dia) limpos[k] = v; }
    await sb.from('pdm_dados').upsert({ chave: CHAVE_RESERVAS, valor: limpos, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  }
  return { ok: true, enviados };
}

// Avisa a DONA, na véspera, das mesas de amanhã que precisam de preparo:
// aniversário, bolo, alergia. Não é sobre confirmar a reserva (isso é da Mari)
// — é sobre dar tempo de comprar vela, separar espaço, avisar a cozinha.
//
// UM aviso por dia com todas juntas, não um por reserva: cinco pushes numa
// tarde fazem ela silenciar o app, e aí perde os que importam.
export async function notificarPreparoAmanha(sb) {
  const { dia, hora } = agoraBR();
  if (hora < HORA_MINIMA) return { ok: true, enviados: 0, motivo: 'cedo demais' };
  // 'agenda' é a chave que já liga/desliga reserva e compromisso na tela de
  // Notificações. Inventar uma nova aqui criaria um aviso que ela não consegue
  // desligar, porque nada na tela mexeria nele.
  if (!(await lerAvisos(sb)).agenda) return { ok: true, enviados: 0, motivo: 'desligado' };
  const amanha = addDays(dia, 1);

  const { data } = await sb.from('pdm_dados').select('valor').like('chave', 'reserva:%');
  const pedem = (data || []).map((r) => r.valor)
    .filter((r) => r && r.data === amanha && pedePreparo(r))
    .sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')));
  if (!pedem.length) return { ok: true, enviados: 0, motivo: 'nada pra preparar' };

  const { data: jaVisto } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_RESERVAS).maybeSingle();
  const marcados = (jaVisto?.valor && typeof jaVisto.valor === 'object') ? { ...jaVisto.valor } : {};
  const chave = `preparo:${amanha}`;
  if (marcados[chave]) return { ok: true, enviados: 0, motivo: 'já avisei hoje' };

  const linhas = pedem.map((r) => {
    const etq = etiquetasDaReserva(r).map((e) => e.texto).join(', ');
    return `${r.hora ? `${r.hora} ` : ''}${r.nome}${etq ? ` — ${etq}` : ''}`;
  });
  const r = await enviarPush(sb, {
    titulo: pedem.length === 1 ? 'Amanhã tem mesa pra preparar' : `Amanhã tem ${pedem.length} mesas pra preparar`,
    corpo: linhas.join(' · ').slice(0, 300),
    url: '/?reserva=' + encodeURIComponent(pedem[0].id),
    tag: 'preparo-' + amanha,
    audiencia: 'dona',
  });
  marcados[chave] = new Date().toISOString();
  const limpos = {};
  for (const [k, v] of Object.entries(marcados)) { if (k.slice(-10) >= dia) limpos[k] = v; }
  await sb.from('pdm_dados').upsert({ chave: CHAVE_RESERVAS, valor: limpos, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  return { ok: true, enviados: r.enviados || 0, mesas: pedem.length };
}

// ---------------------------------------------------------------------------
// VALIDADE: um aviso por dia do que está vencendo. Vai pra dona e pra cozinha,
// que é quem mexe na geladeira.
//
// Um aviso por item por dia (a chave leva a data), pra não repetir o mesmo
// produto a cada vez que o app abre.
const CHAVE_VALIDADE = 'avisosValidade';

export async function notificarValidade(sb) {
  const { dia, hora } = agoraBR();
  if (hora < HORA_MINIMA) return { ok: true, enviados: 0, motivo: 'cedo demais' };

  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
  const estoque = Array.isArray(data?.valor?.estoque) ? data.valor.estoque : [];
  const lista = itensVencendo(estoque, dia, 3); // só o que aperta: 3 dias
  if (!lista.length) return { ok: true, enviados: 0, motivo: 'nada vencendo' };

  const { data: jaVisto } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_VALIDADE).maybeSingle();
  const marcados = (jaVisto?.valor && typeof jaVisto.valor === 'object') ? { ...jaVisto.valor } : {};

  // Um aviso só, com tudo dentro: três avisos seguidos viram barulho e ela
  // aprende a ignorar.
  const novos = lista.filter((v) => !marcados[`${v.item.id}:${dia}`]);
  if (!novos.length) return { ok: true, enviados: 0, motivo: 'já avisei hoje' };

  const venceu = novos.filter((v) => v.dias < 0);
  const titulo = venceu.length ? '⚠️ Item vencido no estoque' : '⏳ Vencendo no estoque';
  // Diz QUANTO vence, não só o quê: "2 de Leite" é acionável, "Leite" faz ela
  // abrir o app pra descobrir se são 2 ou 20.
  const corpo = novos.slice(0, 4).map((v) => {
    const q = Number(v.qtd) > 0 ? `${Number(v.qtd)} ${v.item.unidade || 'un'} de ` : '';
    return `${q}${v.item.nome} ${textoValidade(v.dias)}`;
  }).join(' · ')
    + (novos.length > 4 ? ` · e mais ${novos.length - 4}` : '');

  let enviados = 0;
  try {
    await enviarPush(sb, { titulo, corpo, url: '/', tag: 'validade-' + dia, audiencia: 'dona' });
    await enviarPush(sb, { titulo, corpo, url: '/', tag: 'validade-' + dia, audiencia: 'cozinha' });
    enviados = 1;
    for (const v of novos) marcados[`${v.item.id}:${dia}`] = new Date().toISOString();
  } catch { /* aviso é bônus */ }

  if (enviados) {
    const limpos = {};
    for (const [k, val] of Object.entries(marcados)) { if (k.slice(-10) >= dia) limpos[k] = val; }
    await sb.from('pdm_dados').upsert({ chave: CHAVE_VALIDADE, valor: limpos, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
  }
  return { ok: true, enviados };
}

const CHAVE_AGENDA = 'avisosAgenda';
const ANTES_MS = 15 * 60 * 1000; // avisa até 15 min antes de começar
const DEPOIS_MS = 20 * 60 * 1000; // e ainda avisa se ninguém abriu o app na hora

export async function notificarAgenda(sb) {
  try {
    if (!(await lerAvisos(sb)).agenda) return { enviados: 0 };
    const eventos = await listarEventos();
    if (!Array.isArray(eventos) || !eventos.length) return { enviados: 0 };
    const agora = Date.now();
    const naJanela = eventos.filter((e) => {
      if (!e || e.diaTodo || e.tarefa || !e.inicio) return false;
      const t = Date.parse(e.inicio);
      if (!t) return false;
      return (t - agora) <= ANTES_MS && (agora - t) <= DEPOIS_MS;
    });
    if (!naJanela.length) return { enviados: 0 };

    const { data } = await sb.from('pdm_dados').select('valor').eq('chave', CHAVE_AGENDA).maybeSingle();
    const jaAvisei = (data && data.valor && typeof data.valor === 'object') ? data.valor : {};
    const novos = naJanela.filter((e) => !jaAvisei[e.id]);
    if (!novos.length) return { enviados: 0 };

    let enviados = 0;
    for (const e of novos) {
      const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(e.inicio));
      const falta = Math.round((Date.parse(e.inicio) - agora) / 60000);
      const corpo = falta > 1 ? `Começa às ${hora} — daqui a ${falta} min.` : `Começa agora, ${hora}.`;
      const aviso = { titulo: `Agenda: ${e.titulo}`, corpo, url: '/', tag: 'agenda-' + e.id };
      // Vai pros dois lados: quem atende no salão e a dona.
      const a = await enviarPush(sb, { ...aviso, audiencia: 'garcom' });
      const b = await enviarPush(sb, { ...aviso, audiencia: 'dona' });
      enviados += (a.enviados || 0) + (b.enviados || 0);
      jaAvisei[e.id] = agora;
    }
    // Guarda só os últimos 120 avisados, pra linha não crescer sem fim.
    const podado = Object.fromEntries(Object.entries(jaAvisei).sort((x, y) => y[1] - x[1]).slice(0, 120));
    await sb.from('pdm_dados').upsert({ chave: CHAVE_AGENDA, valor: podado, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
    return { enviados, eventos: novos.length };
  } catch { return { enviados: 0 }; }
}

// Monta o resumo diário: estoque no mínimo, fiado no limite, conta vencendo hoje
// e quanto vendeu ontem. Devolve { titulo, corpo, url } ou null se não há nada
// que valha um aviso. Só leitura.
export async function montarResumoDiario(sb) {
  const { data: painelRow } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
  const painel = painelRow?.valor || {};
  const hoje = todayISO(); // calendário (pra contas vencendo e agenda de hoje)
  // "Ontem" no dia operacional do bar: a madrugada conta como o dia anterior.
  const ontem = addDays(diaOperacional(new Date()), -1);

  // Estoque no mínimo (saldo <= mínimo, com mínimo definido).
  const baixos = arr(painel.estoque).filter((it) => { const min = num(it.minimo); return min > 0 && num(it.saldo) <= min; });

  // Contas a pagar: por BOLETO (a nota com três itens é um pagamento só), igual
  // à tela de Contas a Pagar e ao Brain — antes contava item, e uma nota virava
  // "3 contas vencendo hoje".
  const gruposContas = agruparContasAbertas(arr(painel.compras).filter((c) => c && c.pago !== 'Sim' && c.vencimento));
  const contasHoje = gruposContas.filter((g) => g.vencimento === hoje);
  const contasVencidas = gruposContas.filter((g) => g.vencimento < hoje);
  const somaG = (l) => l.reduce((s, g) => s + g.total, 0);

  // Fiados no limite: soma por cliente vs. limite cadastrado.
  const { data: vrows } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
  const vendas = (vrows || []).map((r) => r.valor).filter(Boolean);
  const abertos = vendas.filter((v) => !v.pago && abertoDaVenda(v) > 0.005);
  const porCliente = new Map();
  for (const v of abertos) { const k = norm(v.nome); if (!k) continue; porCliente.set(k, { nome: limparNome(v.nome), total: (porCliente.get(k)?.total || 0) + abertoDaVenda(v) }); }
  const limitePorNome = new Map(arr(painel.clientes).map((c) => [norm(c.nome), num(c.limite)]));
  const noLimite = [...porCliente.values()].filter((g) => { const lim = limitePorNome.get(norm(g.nome)) || 0; return lim > 0 && g.total >= lim - 0.005; });

  // Caixa de ontem: soma o "recebido" dos caixas fechados ontem (mesmo número do
  // widget). Se não fechou caixa ontem, cai nas comandas de ontem como aproximação.
  const { data: cxrows } = await sb.from('pdm_dados').select('valor').like('chave', 'caixa:%');
  const caixasOntem = (cxrows || []).map((r) => r.valor).filter((c) => c && !c.aberto && c.fechadoEm && diaOperacional(c.fechadoEm) === ontem);
  const caixaRecebidoOntem = Math.round(caixasOntem.reduce((s, c) => s + num(c.recebido), 0) * 100) / 100;

  // Quanto vendeu ontem (vendas fechadas de ontem).
  const vendasOntem = vendas.filter((v) => (v.data || '') === ontem);
  const totalOntem = vendasOntem.reduce((s, v) => s + num(v.total), 0);

  // O DIA DO BRAIN. "Hoje: 3 na agenda · 2 mesas · 1 ficou pra trás · 1 conta
  // vence": antes de abrir o app, ela sabe o tamanho do dia. A agenda vinha só
  // do Google — sem o Google conectado, o resumo não sabia de compromisso
  // nenhum. Agora é a do PicoOS, com o que só existe no Google junto.
  let agendaHoje = [];
  let atrasados = 0;
  let mesasHoje = [];
  try {
    const { data: crows } = await sb.from('pdm_dados').select('valor').like('chave', 'compromisso:%');
    const comps = (crows || []).map((r) => r.valor).filter((c) => c && c.data);
    const { data: rrows } = await sb.from('pdm_dados').select('valor').like('chave', 'reserva:%');
    const reservas = (rrows || []).map((r) => r.valor).filter(Boolean);
    mesasHoje = reservas.filter((r) => r.data === hoje);
    const doDia = comps.filter((c) => !c.concluida && diasDoEvento(c).includes(hoje))
      .map((c) => ({ hora: c.data === hoje ? (c.hora || '') : '', titulo: c.titulo }));
    // O mesmo "ficou pra trás" da aba Hoje: até 7 dias, sem riscar.
    atrasados = comps.filter((c) => !c.concluida && c.data < hoje && c.data >= addDays(hoje, -7) && !(c.ate && c.ate >= hoje)).length;
    let doGoogle = [];
    try {
      const eventos = await listarEventos();
      if (Array.isArray(eventos)) {
        // O que foi daqui pro Google não conta duas vezes — nem o compromisso,
        // nem o boleto e a tarefa que o PicoOS manda pro Google Tarefas.
        const ids = new Set([...comps, ...reservas].map((x) => x && x.googleId).filter(Boolean));
        doGoogle = eventos
          .filter((e) => (e.inicio || '').slice(0, 10) === hoje && !e.concluida && !ids.has(e.id)
            && !(e.tarefa && /^(?:Boleto|Tarefa):\s/.test(String(e.titulo || ''))))
          .map((e) => ({ hora: !e.diaTodo && (e.inicio || '').length >= 16 ? e.inicio.slice(11, 16) : '', titulo: e.titulo }));
      }
    } catch { /* o Google é opcional */ }
    agendaHoje = [...doDia, ...doGoogle]
      .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
      .map((x) => `${x.hora ? `${x.hora} ` : ''}${x.titulo}`);
  } catch { /* agenda é opcional */ }
  const aFazer = arr(painel.tarefas).filter((t) => t && !t.feito).length;

  const fiadoOntem = vendasOntem.reduce((s, v) => s + fiadoDaVenda(v), 0);
  const recebidoOntem = Math.round((totalOntem - fiadoOntem) * 100) / 100;

  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const linhas = [];
  const panorama = [];
  if (agendaHoje.length) panorama.push(`${agendaHoje.length} na agenda`);
  if (mesasHoje.length) {
    const pessoas = mesasHoje.reduce((s, r) => s + (Number(r.pessoas) || 0), 0);
    panorama.push(`${plural(mesasHoje.length, 'mesa', 'mesas')}${pessoas ? ` (${plural(pessoas, 'pessoa', 'pessoas')})` : ''}`);
  }
  if (contasVencidas.length) panorama.push(`${plural(contasVencidas.length, 'conta vencida', 'contas vencidas')} (${brl(somaG(contasVencidas))})`);
  if (contasHoje.length) panorama.push(`${contasHoje.length === 1 ? '1 conta vence' : `${contasHoje.length} contas vencem`} (${brl(somaG(contasHoje))})`);
  if (atrasados) panorama.push(`${atrasados} ${atrasados === 1 ? 'ficou' : 'ficaram'} pra trás`);
  if (aFazer) panorama.push(`${aFazer} a fazer`);
  if (panorama.length) linhas.push(`Hoje: ${panorama.join(' · ')}`);
  if (agendaHoje.length) linhas.push(`Agenda: ${agendaHoje.slice(0, 5).join(' · ')}${agendaHoje.length > 5 ? ' …' : ''}`);
  // Caixa de ontem PELO QUE A DONA LANÇA NA FINANÇAS (soma das receitas do dia,
  // sem "Recebimento Atrasado"), pra bater com Finanças/Log. Só se não lançou é
  // que cai no caixa fechado / comandas como aproximação.
  const receitaOntem = Math.round(arr(painel.receitas).filter((r) => r && (r.data || '') === ontem && (r.categoria || '') !== 'Recebimento Atrasado').reduce((s, r) => s + num(r.valor), 0) * 100) / 100;
  const temCaixa = caixasOntem.length > 0;
  let dinheiroOntem = temCaixa ? caixaRecebidoOntem : recebidoOntem;
  if (receitaOntem > 0) dinheiroOntem = receitaOntem;
  if (dinheiroOntem > 0 || fiadoOntem > 0.005) {
    linhas.push(`Caixa de ontem: ${brl(dinheiroOntem)}`);
    if (fiadoOntem > 0.005) {
      linhas.push(`Fiado de ontem: ${brl(fiadoOntem)}`);
      const totalDia = Math.round((dinheiroOntem + fiadoOntem) * 100) / 100;
      linhas.push(`Total do dia: ${brl(totalDia)} (caixa + fiado)`);
    }
  }
  // Quanta gente esteve no bar ontem (vem do contador de pessoas da comanda).
  // Se deu exatamente uma por mesa, ninguém contou — melhor não dizer nada do
  // que dar número errado.
  const pessoasOntem = vendasOntem.reduce((s, v) => s + (num(v.pessoas) || 0), 0);
  if (pessoasOntem > 0 && !(pessoasOntem === vendasOntem.length && vendasOntem.length > 1)) {
    const porPessoa = totalOntem > 0 ? totalOntem / pessoasOntem : 0;
    linhas.push(`Ontem: ${pessoasOntem} ${pessoasOntem === 1 ? 'pessoa' : 'pessoas'}${porPessoa > 0 ? ` · ${brl(porPessoa)} por pessoa` : ''}`);
  }
  if (baixos.length) linhas.push(`Estoque no mínimo: ${baixos.slice(0, 4).map((it) => it.nome).join(', ')}${baixos.length > 4 ? `, +${baixos.length - 4}` : ''}`);
  if (noLimite.length) linhas.push(`Fiados no limite: ${noLimite.slice(0, 4).map((g) => g.nome).join(', ')}${noLimite.length > 4 ? `, +${noLimite.length - 4}` : ''}`);

  // Ciclo de cobrança: do dia 01 ao 10 é quando o fiado do mês passado se paga.
  // No começo e na reta final, o resumo lembra — com o total e quantos faltam.
  const diaDoMes = Number(hoje.slice(8, 10)) || 0;
  // Só entra na cobrança o consumo de MESES PASSADOS — o deste mês ainda nem
  // venceu (o ciclo é do dia 01 ao 10 do mês seguinte).
  const ymHoje = hoje.slice(0, 7);
  const idadeFiado = classificarFiado(vendas, ymHoje);
  const venceuAgora = abertos.filter((v) => idadeFiado.balde.get(v.id) !== 'proximo');
  const porClienteVencido = new Set(venceuAgora.map((v) => norm(v.nome)).filter(Boolean));
  const totalAberto = Math.round(venceuAgora.reduce((s, v) => s + abertoDaVenda(v), 0) * 100) / 100;
  if (diaDoMes >= 1 && diaDoMes <= 10 && totalAberto > 0.005) {
    const quantos = porClienteVencido.size;
    if (diaDoMes <= 3) linhas.push(`Começou a semana de cobrança: ${brl(totalAberto)} em ${plural(quantos, 'cliente', 'clientes')} (vence dia 10)`);
    else if (diaDoMes >= 8) linhas.push(`Faltam ${plural(11 - diaDoMes, 'dia', 'dias')} pro fim do prazo: ${brl(totalAberto)} em ${plural(quantos, 'cliente', 'clientes')} sem pagar`);
    else linhas.push(`Fiado a receber neste ciclo: ${brl(totalAberto)} em ${plural(quantos, 'cliente', 'clientes')}`);
  }

  if (!linhas.length) return null;
  const marca = lerNegocio(painel).nome;
  // Com o dia do Brain no aviso, tocar nele abre o Brain na aba Hoje.
  return { titulo: marca ? `Resumo do dia — ${marca}` : 'Resumo do dia', corpo: linhas.join('\n'), url: panorama.length ? '/?tela=brain' : '/' };
}

// Throttle: garante no máximo um envio do resumo por dia (mesmo que o cron bata
// mais de uma vez). Guarda a data do último envio na config.
export async function jaMandouResumoHoje(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'pushConfig').maybeSingle();
  return (data?.valor?.ultimoResumo || '') === todayISO();
}
export async function marcarResumoEnviado(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'pushConfig').maybeSingle();
  const cfg = data?.valor || {};
  await sb.from('pdm_dados').upsert({ chave: 'pushConfig', valor: { ...cfg, ultimoResumo: todayISO() }, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
}
