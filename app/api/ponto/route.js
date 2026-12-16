import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, acessoDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { notificarPonto } from '../../../lib/push';
import { num } from '../../../lib/util';
import { alternadoValido, fechamentoValido, turnoEsquecido } from '../../../lib/ponto';
import { avaliarBatida, barValido, coordValida, raioValido, alertaDaBatida } from '../../../lib/localBar';

export const dynamic = 'force-dynamic';

// Ponto da equipe: cada registro é um turno { id, nome, entrada, saida, data }.
// Guardado em linhas próprias (chave 'ponto:<id>'), separado do painel — assim
// bater ponto nunca colide com um salvamento do resto do sistema.
const PREFIXO = 'ponto:';
const txt = (v, max) => String(v == null ? '' : v).slice(0, max).trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = (s) => (s || '').trim().toLowerCase();
// Padroniza o nome pra NÃO virar "duas pessoas" por causa de maiúscula/espaço:
// "FRANCINE", "francine", " Francine " -> "Francine". Assim as horas somam certo.
const nomeCanonico = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|\s)([\p{L}])/gu, (m, sp, c) => sp + c.toUpperCase());
const hojeBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// A cozinha e o atendimento batem o ponto; a dona também vê e pode corrigir.
//
// AQUI A PERGUNTA É "POR QUAL PORTA ENTROU", NÃO "O QUE PODE FAZER".
//
// No resto do app o extra é tratado como atendimento, e está certo: ele faz o
// mesmo trabalho. No ponto é diferente — o turno dele sai carimbado 'extra'.
// Sem isso, a hora do extra cairia no mesmo balde do atendimento fixo: entraria
// na escala deles, viraria "falta" nos dias em que ele não veio, e o banco de
// horas de quem trabalha lá todo dia sairia torto por causa de quem veio um
// sábado. E ela pediu exatamente o contrário: separado dos fixos.
//
// A privacidade vem de graça com o mesmo carimbo: o extra só enxerga o ponto
// dos extras, e não as horas da equipe fixa.
function papel() {
  const p = acessoDaSessao(cookies().get(nomeCookie())?.value);
  return p === 'dona' || p === 'cozinha' || p === 'garcom' || p === 'extra' || p === 'gerente' || p === 'diretor' ? p : null;
}

// ONDE FICA O BAR (a dona marca uma vez, estando lá). Linha própria, fora do
// painel: só o servidor e a dona leem.
async function lerLocalBar(sb) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'localBar').maybeSingle();
  return barValido(data?.valor) ? data.valor : null;
}

// O aviso que vai junto no celular da dona quando a batida pede atenção:
// fora do bar, sem localização, ou muito fora do horário da escala.
async function textoDoAlerta(sb, reg, tipo) {
  try {
    const { data: jr } = await sb.from('pdm_dados').select('valor').eq('chave', 'jornadas').maybeSingle();
    return alertaDaBatida(reg, tipo, jr?.valor?.[reg.papel]);
  } catch { return alertaDaBatida(reg, tipo, null); }
}

async function lerRegistros(sb) {
  const { data, error } = await sb.from('pdm_dados').select('valor').like('chave', PREFIXO + '%');
  if (error) throw error;
  return (data || []).map((r) => r.valor).filter(Boolean);
}

export async function GET() {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    // Privacidade: cada setor vê só o próprio ponto (cozinha ↔ atendimento). A
    // dona vê todos. Registros antigos sem "papel" (feitos antes da privacidade)
    // aparecem pra qualquer setor, pra não sumir com turno aberto de ninguém.
    // ONDE cada um bateu é assunto da dona: o colega do mesmo setor vê o
    // horário, não a distância de onde o outro estava.
    const registros = (await lerRegistros(sb))
      .filter((r) => p === 'dona' || !r.papel || r.papel === p)
      .map((r) => {
        if (p === 'dona' || !r || (!r.localEntrada && !r.localSaida)) return r;
        const { localEntrada, localSaida, ...resto } = r; // eslint-disable-line no-unused-vars
        return resto;
      })
      .sort((a, b) => (b.entrada || '').localeCompare(a.entrada || ''));
    // Jornada esperada por setor (dona configura): { cozinha:{dias,entrada,saida}, garcom:{...} }.
    const { data: jr } = await sb.from('pdm_dados').select('valor').eq('chave', 'jornadas').maybeSingle();
    const todasJornadas = (jr?.valor && typeof jr.valor === 'object') ? jr.valor : {};
    // CADA UM VÊ SÓ A JORNADA DO SEU SETOR.
    //
    // A jornada guarda o salário e o valor da hora. Antes ia a de todo mundo
    // pra qualquer um que batesse ponto — a cozinha lia o salário do
    // atendimento sem que nenhuma tela mostrasse, bastava olhar o que chegava.
    // Agora que existe uma gerente, que ia receber o salário da equipe
    // inteira junto, a regra ficou explícita: a dona vê todas; o resto, a sua.
    const jornadas = p === 'dona' ? todasJornadas : (todasJornadas[p] ? { [p]: todasJornadas[p] } : {});

    // QUEM ESTÁ NO TURNO HOJE — só pra gerente.
    //
    // "Ver a equipe no ponto: quem está trabalhando agora e quem bateu o ponto
    // hoje. Sem ver salário nem horas dos outros." Vai o nome, o setor e o
    // horário de hoje. O mês dos outros, o saldo e o dinheiro, não.
    let equipeHoje;
    // O diretor operacional também enxerga quem está no turno (a gerente inclusa);
    // bater o ponto é que ele não faz por aqui.
    if (p === 'gerente' || p === 'diretor') {
      const hoje = hojeBrasil();
      equipeHoje = (await lerRegistros(sb))
        .filter((r) => r && (p === 'diretor' || r.papel !== 'gerente') && r.papel !== 'diretor' && (r.data === hoje || !r.saida))
        .map((r) => ({ nome: r.nome, setor: r.papel || '', entrada: r.entrada, saida: r.saida || null }))
        .sort((a, b) => (a.entrada || '').localeCompare(b.entrada || ''));
    }
    // O dia em que a folha fecha (1 = mês do calendário). Não é segredo: todo
    // mundo que bate ponto precisa dele pra saber de que folha está olhando.
    const { data: cf } = await sb.from('pdm_dados').select('valor').eq('chave', 'pontoConfig').maybeSingle();
    // localLigado: o celular de quem bate só pede a localização quando a dona
    // já marcou onde fica o bar.
    const bar = await lerLocalBar(sb);
    const config = { fechamentoDia: fechamentoValido(cf?.valor?.fechamentoDia), localLigado: !!bar };
    // A CHAVE PIX de cada pessoa: só a dona lê (e só ela escreve). Fica numa linha
    // à parte — a gerente e a equipe não recebem nem a própria, nem a dos outros.
    let pix;
    if (p === 'dona') {
      const { data: px } = await sb.from('pdm_dados').select('valor').eq('chave', 'pontoPix').maybeSingle();
      pix = (px?.valor && typeof px.valor === 'object') ? px.valor : {};
    }
    // Os pagamentos já marcados (só a dona).
    let pagamentos;
    if (p === 'dona') {
      const { data: pg } = await sb.from('pdm_dados').select('valor').eq('chave', 'pontoPagamentos').maybeSingle();
      pagamentos = Array.isArray(pg?.valor?.lista) ? pg.valor.lista : [];
    }
    const localBar = p === 'dona' && bar ? { lat: bar.lat, lng: bar.lng, raio: raioValido(bar.raio), precisao: bar.precisao || 0, em: bar.em || '' } : null;
    return NextResponse.json({ ok: true, registros, jornadas, config, papel: p, ...(localBar ? { localBar } : {}), ...(pix ? { pix } : {}), ...(pagamentos ? { pagamentos } : {}), ...(equipeHoje ? { equipeHoje } : {}) });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar o ponto.' }, { status: 500 });
  }
}

export async function POST(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  const acao = txt(body?.acao, 20);
  const nome = txt(body?.nome, 60);
  // O diretor operacional não bate ponto: a hora dele não entra na escala de ninguém.
  if (p === 'diretor') return NextResponse.json({ ok: false, erro: 'O Diretor Operacional não bate ponto por aqui.' }, { status: 403 });
  try {
    const sb = bancoDaSessao();

    if (acao === 'entrada') {
      if (!nome) return NextResponse.json({ ok: false, erro: 'Diga o nome de quem está entrando.' }, { status: 400 });
      const abertos = (await lerRegistros(sb)).filter((v) => !v.saida && norm(v.nome) === norm(nome) && (!v.papel || v.papel === p));
      // Turno aberto há mais de 16h é esquecimento: não vale como "já está em
      // trabalho". Fica marcado (a dona corrige a saída) e o de hoje abre normal.
      const esquecidos = abertos.filter((v) => turnoEsquecido(v));
      const vivos = abertos.filter((v) => !turnoEsquecido(v));
      if (vivos.length) return NextResponse.json({ ok: true, jaAberto: true, registro: vivos[0] });
      for (const v of esquecidos) {
        if (!v.esquecido) await sb.from('pdm_dados').upsert({ chave: PREFIXO + v.id, valor: { ...v, esquecido: true }, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      }
      const reg = { id: uid(), nome: nomeCanonico(nome), entrada: new Date().toISOString(), saida: null, data: hojeBrasil(), papel: p };
      const local = avaliarBatida(await lerLocalBar(sb), body?.local);
      if (local) reg.localEntrada = local;
      const { error } = await sb.from('pdm_dados').upsert({ chave: PREFIXO + reg.id, valor: reg, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      // A dona recebe na hora quem bateu o ponto. Quando é ela mesma batendo,
      // não faz sentido avisar.
      if (p !== 'dona') await notificarPonto(sb, reg, 'entrada', await textoDoAlerta(sb, reg, 'entrada'));
      const { localEntrada: _le, ...regSemLocal } = reg; // eslint-disable-line no-unused-vars
      return NextResponse.json({ ok: true, registro: p === 'dona' ? reg : regSemLocal, ...(local ? { local } : {}), ...(esquecidos.length ? { esqueceuAntes: esquecidos.map((v) => ({ id: v.id, data: v.data, entrada: v.entrada })) } : {}) });
    }

    if (acao === 'saida') {
      if (!nome) return NextResponse.json({ ok: false, erro: 'Diga o nome de quem está saindo.' }, { status: 400 });
      const abertos = (await lerRegistros(sb)).filter((v) => !v.saida && norm(v.nome) === norm(nome) && (!v.papel || v.papel === p));
      if (!abertos.length) return NextResponse.json({ ok: false, erro: 'Não há entrada aberta com esse nome.' }, { status: 400 });
      // A saída só fecha um turno de HOJE. O que ficou aberto de outro dia é
      // esquecimento: fechar com a hora de agora fez um turno de três dias.
      const vivos = abertos.filter((v) => !turnoEsquecido(v));
      if (!vivos.length) {
        const velho = [...abertos].sort((a, b) => (b.entrada || '').localeCompare(a.entrada || ''))[0];
        const dd = String(velho.data || '').slice(8, 10) + '/' + String(velho.data || '').slice(5, 7);
        return NextResponse.json({ ok: false, esquecido: true, erro: `O turno de ${dd} ficou sem saída. Registra a ENTRADA de hoje, e a dona corrige a saída daquele dia.` }, { status: 409 });
      }
      vivos.sort((a, b) => (b.entrada || '').localeCompare(a.entrada || ''));
      const reg = { ...vivos[0], saida: new Date().toISOString() };
      const local = avaliarBatida(await lerLocalBar(sb), body?.local);
      if (local) reg.localSaida = local;
      const { error } = await sb.from('pdm_dados').upsert({ chave: PREFIXO + reg.id, valor: reg, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      if (p !== 'dona') await notificarPonto(sb, reg, 'saida', await textoDoAlerta(sb, reg, 'saida'));
      // Quem bateu recebe de volta só o próprio "onde"; o turno dos outros, não.
      const { localEntrada, localSaida, ...semLocal } = reg; // eslint-disable-line no-unused-vars
      return NextResponse.json({ ok: true, registro: p === 'dona' ? reg : semLocal, ...(local ? { local } : {}) });
    }

    // MARCAR COMO PAGO (só a dona): guarda quem, de qual folha, quanto foi pago, quanto
    // foi ABATIDO (em produto, por exemplo) e quando. Pode ter mais de um por folha.
    // Editar muda o valor e o abatimento de um pagamento que já existe; desfazer o apaga.
    if (acao === 'pagar' || acao === 'editarPagamento' || acao === 'desfazerPagamento') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona marca pagamento.' }, { status: 403 });
      const { data: pg } = await sb.from('pdm_dados').select('valor').eq('chave', 'pontoPagamentos').maybeSingle();
      let lista = Array.isArray(pg?.valor?.lista) ? [...pg.valor.lista] : [];
      let achado = null;
      const dinheiro = (v) => Math.round(num(v) * 100) / 100;
      // valor e abatido: um dos dois precisa existir; nenhum pode ser negativo nem absurdo.
      const lerValores = () => {
        const valor = dinheiro(body?.valor);
        const abatido = dinheiro(body?.abatido);
        if (valor < 0 || abatido < 0 || valor > 1000000 || abatido > 1000000) return { erro: 'Valor inválido.' };
        if (!(valor > 0) && !(abatido > 0)) return { erro: 'Escreve o valor que tu pagou (ou o que foi abatido).' };
        return { valor, abatido, motivo: abatido > 0 ? txt(body?.motivo, 80) : '' };
      };
      if (acao === 'pagar') {
        const chavePessoa = norm(nome);
        const folha = txt(body?.folha, 7);
        if (!chavePessoa) return NextResponse.json({ ok: false, erro: 'Diga quem foi pago.' }, { status: 400 });
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(folha)) return NextResponse.json({ ok: false, erro: 'Folha inválida.' }, { status: 400 });
        const v = lerValores();
        if (v.erro) return NextResponse.json({ ok: false, erro: v.erro }, { status: 400 });
        // Duplo toque: o mesmo pagamento nos últimos 15 segundos é o mesmo toque.
        achado = lista.find((x) => x && x.chave === chavePessoa && x.folha === folha && x.valor === v.valor && (x.abatido || 0) === v.abatido && Date.now() - Date.parse(x.em || '') < 15000);
        if (!achado) {
          lista.push({ id: uid(), chave: chavePessoa, nome: nomeCanonico(nome), folha, valor: v.valor, abatido: v.abatido, ...(v.motivo ? { motivo: v.motivo } : {}), data: hojeBrasil(), em: new Date().toISOString() });
          lista = lista.slice(-1000);
        }
      } else if (acao === 'editarPagamento') {
        const id = txt(body?.id, 40);
        if (!id || !lista.some((x) => x && x.id === id)) return NextResponse.json({ ok: false, erro: 'Pagamento não encontrado.' }, { status: 404 });
        const v = lerValores();
        if (v.erro) return NextResponse.json({ ok: false, erro: v.erro }, { status: 400 });
        lista = lista.map((x) => {
          if (!(x && x.id === id)) return x;
          const novo = { ...x, valor: v.valor, abatido: v.abatido, editadoEm: new Date().toISOString() };
          if (v.motivo) novo.motivo = v.motivo; else delete novo.motivo;
          return novo;
        });
      } else {
        const id = txt(body?.id, 40);
        if (!id || !lista.some((x) => x && x.id === id)) return NextResponse.json({ ok: false, erro: 'Pagamento não encontrado.' }, { status: 404 });
        lista = lista.filter((x) => !(x && x.id === id));
      }
      if (!achado) {
        const { error } = await sb.from('pdm_dados').upsert({ chave: 'pontoPagamentos', valor: { lista }, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
        if (error) throw error;
      }
      return NextResponse.json({ ok: true, pagamentos: lista });
    }

    // Guardar (ou apagar) a chave PIX de uma pessoa — só a dona. A chave é
    // texto livre (CPF, telefone, e-mail, chave aleatória): aqui só se limpa o
    // que não é texto de gente. Vazio apaga.
    if (acao === 'pix') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona guarda a chave PIX.' }, { status: 403 });
      const chavePessoa = norm(nome);
      if (!chavePessoa) return NextResponse.json({ ok: false, erro: 'Diga de quem é a chave.' }, { status: 400 });
      const chave = String(body?.chave == null ? '' : body.chave).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 140);
      const { data: px } = await sb.from('pdm_dados').select('valor').eq('chave', 'pontoPix').maybeSingle();
      const mapa = (px?.valor && typeof px.valor === 'object') ? { ...px.valor } : {};
      if (chave) mapa[chavePessoa] = { nome: nomeCanonico(nome), chave, atualizadoEm: new Date().toISOString() };
      else delete mapa[chavePessoa];
      const { error } = await sb.from('pdm_dados').upsert({ chave: 'pontoPix', valor: mapa, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, pix: mapa });
    }

    // ONDE FICA O BAR (só a dona): ela marca estando lá. Também muda o raio, ou
    // desliga (aí ninguém mais tem a localização pedida na hora de bater).
    if (acao === 'local') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona marca onde fica o bar.' }, { status: 403 });
      if (body?.desligar) {
        const { error } = await sb.from('pdm_dados').delete().eq('chave', 'localBar');
        if (error) throw error;
        return NextResponse.json({ ok: true, localBar: null });
      }
      const atual = await lerLocalBar(sb);
      const temCoord = body?.lat != null || body?.lng != null;
      const lat = Number(body?.lat), lng = Number(body?.lng);
      const precisao = Math.round(Math.max(0, Number(body?.precisao) || 0));
      if (temCoord && !coordValida(lat, lng)) return NextResponse.json({ ok: false, erro: 'Não consegui ler a localização. Tenta de novo.' }, { status: 400 });
      if (temCoord && precisao > 1000) return NextResponse.json({ ok: false, erro: 'O sinal do celular está fraco demais pra marcar o bar. Chega perto da porta e tenta de novo.' }, { status: 400 });
      if (!temCoord && !atual) return NextResponse.json({ ok: false, erro: 'Marca primeiro onde fica o bar.' }, { status: 400 });
      const novo = temCoord
        ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, precisao, raio: raioValido(body?.raio ?? atual?.raio), em: new Date().toISOString() }
        : { ...atual, raio: raioValido(body?.raio) };
      const { error } = await sb.from('pdm_dados').upsert({ chave: 'localBar', valor: novo, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, localBar: novo });
    }

    // O dia em que a folha fecha (só a dona). 1 = mês do calendário; de 2 a 28,
    // a folha vai do dia N do mês anterior ao dia N-1 deste (ver lib/ponto.js).
    if (acao === 'config') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona muda o fechamento da folha.' }, { status: 403 });
      const config = { fechamentoDia: fechamentoValido(body?.fechamentoDia) };
      const { error } = await sb.from('pdm_dados').upsert({ chave: 'pontoConfig', valor: config, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, config });
    }

    // Salvar a jornada esperada por setor (só a dona). Valida dias (0=Dom..6=Sáb)
    // e horários HH:MM. Guarda na linha 'jornadas' (fora do prefixo 'ponto:').
    if (acao === 'jornadas') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona configura a jornada.' }, { status: 403 });
      const entra = (body?.jornadas && typeof body.jornadas === 'object') ? body.jornadas : {};
      const hhmm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return ''; const h = Math.min(23, Math.max(0, +m[1])); const mi = Math.min(59, Math.max(0, +m[2])); return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`; };
      const limpo = {};
      for (const key of ['cozinha', 'garcom', 'gerente', 'dona']) {
        const j = entra[key];
        if (!j || typeof j !== 'object') continue;
        const nome = nomeCanonico(txt(j.nome, 60));
        const dias = Array.isArray(j.dias) ? [...new Set(j.dias.map(Number).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b) : [];
        const entrada = hhmm(j.entrada), saida = hhmm(j.saida);
        // Valor da hora do setor, pra traduzir o banco de horas em dinheiro.
        // Aceita "35" e "35,50"; zero (ou vazio) significa "não informado", e aí
        // a tela mostra só as horas em vez de fingir um valor.
        // Pelo `num` da casa: a régua própria apagava todo ponto antes de
        // ler, e salário digitado no iPad como "1800.50" virava cento e
        // oitenta mil. Mesma família do combo que fechou comanda em R$ 32.998,90.
        const dinheiro = (v) => { const n = num(v); return n > 0 ? Math.round(n * 100) / 100 : 0; };
        const salarioMes = dinheiro(j.salarioMes);
        const vh = dinheiro(j.valorHora);
        const temJornada = dias.length && entrada && saida;
        if (!nome && !temJornada && !vh && !salarioMes) continue;
        limpo[key] = {};
        if (nome) limpo[key].nome = nome;
        if (salarioMes) limpo[key].salarioMes = salarioMes;
        if (vh) limpo[key].valorHora = vh;
        if (temJornada) { limpo[key].dias = dias; limpo[key].entrada = entrada; limpo[key].saida = saida; }
        // "Um sim, um não" (ex.: sábados alternados). Só vale se o dia está na
        // escala e a data-base cai mesmo nesse dia da semana — senão a conta
        // de folga e falta sairia trocada sem ninguém perceber.
        if (temJornada && j.alternado && typeof j.alternado === 'object') {
          const alt = alternadoValido({ dias, alternado: { dia: Number(j.alternado.dia), base: String(j.alternado.base || '') } });
          if (alt) limpo[key].alternado = alt;
        }
      }
      const { error } = await sb.from('pdm_dados').upsert({ chave: 'jornadas', valor: limpo, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, jornadas: limpo });
    }

    // Lançar um turno passado à mão (só a dona): pra registrar os dias que a
    // equipe trabalhou antes de começar a bater ponto. Recebe data (YYYY-MM-DD)
    // e horários HH:MM; monta os horários no fuso do Brasil (UTC-3, sem horário
    // de verão). Se a saída for <= entrada, a saída cai no dia seguinte (vira a
    // meia-noite, ex.: 16:00 → 00:00).
    if (acao === 'lancar') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona lança turno à mão.' }, { status: 403 });
      const setor = ['cozinha', 'garcom', 'dona', 'extra', 'gerente'].includes(body?.setor) ? body.setor : '';
      const data = txt(body?.data, 10);
      const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; return `${String(Math.min(23, Math.max(0, +m[1]))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, +m[2]))).padStart(2, '0')}`; };
      const eHM = hm(body?.entrada), sHM = hm(body?.saida);
      if (!nome || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !eHM || !sHM) return NextResponse.json({ ok: false, erro: 'Preencha nome, dia e horários.' }, { status: 400 });
      const mins = (x) => (+x.slice(0, 2)) * 60 + (+x.slice(3, 5));
      const proxDia = (d) => { const dt = new Date(d + 'T12:00:00-03:00'); dt.setDate(dt.getDate() + 1); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt); };
      const dataSaida = mins(sHM) <= mins(eHM) ? proxDia(data) : data;
      const entradaISO = new Date(`${data}T${eHM}:00-03:00`).toISOString();
      const saidaISO = new Date(`${dataSaida}T${sHM}:00-03:00`).toISOString();
      const reg = { id: uid(), nome: nomeCanonico(nome), entrada: entradaISO, saida: saidaISO, data, papel: setor, manual: true };
      const { error } = await sb.from('pdm_dados').upsert({ chave: PREFIXO + reg.id, valor: reg, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
      if (error) throw error;
      return NextResponse.json({ ok: true, registro: reg });
    }

    // Apagar um registro de ponto (só a dona) — pra corrigir um ponto errado.
    if (acao === 'excluir') {
      if (p !== 'dona') return NextResponse.json({ ok: false, erro: 'Só a dona pode apagar um ponto.' }, { status: 403 });
      const id = txt(body?.id, 40);
      if (!id) return NextResponse.json({ ok: false, erro: 'Registro não informado.' }, { status: 400 });
      const { error } = await sb.from('pdm_dados').delete().eq('chave', PREFIXO + id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao registrar o ponto.' }, { status: 500 });
  }
}
