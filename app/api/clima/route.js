import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, acessoDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { lerNegocio } from '../../../lib/negocio';
import { barValido } from '../../../lib/localBar';
import { lerPrevisaoCPTEC, lerChuvaNasa, escolherCidade, capitalDe, pontoDaCidade } from '../../../lib/clima';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// O TEMPO, PRA PREVISÃO (só a dona: a Previsão é dela).
//
// Busca fora, guarda aqui. A linha 'clima' segura a previsão por 3 horas e a
// chuva dos dias passados por 12 — a tela abre várias vezes por dia e o
// CPTEC/NASA não precisam saber disso. Se a busca falhar, vale o que estava
// guardado (com a data de quando foi buscado); se nunca deu certo, a Previsão
// simplesmente aparece sem o tempo, como era antes.
//
// O QUE SAI DAQUI: o nome da cidade (pro CPTEC) e um ponto no mapa
// arredondado a 0,1°, uns 10 km (pra NASA). Nada do bar, nada de venda.
//
// Os endereços vêm de variável de ambiente só pra o laboratório poder trocar
// pelos de mentira; em produção valem os padrões.
const CPTEC = (process.env.CLIMA_CPTEC_URL || 'https://brasilapi.com.br/api/cptec/v1').replace(/\/+$/, '');
const NASA = (process.env.CLIMA_NASA_URL || 'https://power.larc.nasa.gov/api/temporal/daily/point').replace(/\/+$/, '');
const PREVISAO_MS = 3 * 3600e3;
const CHUVA_MS = 12 * 3600e3;
const DIAS_DE_CHUVA = 400;
// Deu erro? Espera meia hora antes de tentar de novo: sem isso, com o CPTEC
// fora do ar, cada vez que ela abre a Previsão esperaria 9 segundos à toa.
const ESPERA_ERRO_MS = 30 * 60e3;

const hojeBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

async function buscar(url) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(9000), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function ler(sb, chave) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', chave).maybeSingle();
  return data?.valor ?? null;
}

export async function GET() {
  if (acessoDaSessao(cookies().get(nomeCookie())?.value) !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const [painel, guardado, bar] = await Promise.all([ler(sb, 'painel'), ler(sb, 'clima'), ler(sb, 'localBar')]);
    const cidade = String(lerNegocio(painel || {}).cidade || '').trim();
    if (!cidade) return NextResponse.json({ ok: true, semCidade: true });
    const g = guardado && typeof guardado === 'object' ? guardado : {};
    const agora = Date.now();
    const hoje = hojeBrasil();
    const cap = capitalDe(cidade);
    // Onde medir a chuva: o bar marcado no Ponto, senão o centro da capital.
    const ponto = barValido(bar) ? pontoDaCidade(bar.lat, bar.lng) : cap ? pontoDaCidade(cap.lat, cap.lng) : null;
    const chavePonto = ponto ? `${ponto.lat.toFixed(1)},${ponto.lng.toFixed(1)}` : '';

    const novo = { ...g };
    let mudou = false;

    const tarefas = [];
    // A PREVISÃO (CPTEC)
    const prevVale = g.previsao && g.previsao.cidade === cidade && agora - (g.previsao.em || 0) < PREVISAO_MS;
    const prevEsperando = g.erroPrevisao && g.tentouPrevisao && g.tentouPrevisao.cidade === cidade && agora - (g.tentouPrevisao.em || 0) < ESPERA_ERRO_MS;
    if (!prevVale && !prevEsperando) {
      novo.tentouPrevisao = { cidade, em: agora };
      tarefas.push((async () => {
        let id = g.cptec && g.cptec.cidade === cidade ? g.cptec.id : null;
        if (!id) {
          const lista = await buscar(`${CPTEC}/cidade/${encodeURIComponent(semAcento(cidade))}`);
          const c = escolherCidade(lista, cidade, cap ? cap.uf : '');
          if (!c) throw new Error('cidade não encontrada no CPTEC');
          id = Number(c.id);
          novo.cptec = { cidade, id, nome: String(c.nome || '').slice(0, 60), estado: String(c.estado || '').slice(0, 2) };
        }
        const p = lerPrevisaoCPTEC(await buscar(`${CPTEC}/clima/previsao/${id}/6`));
        if (!p) throw new Error('previsão vazia');
        novo.previsao = { cidade, em: agora, atualizado: p.atualizado, dias: p.dias };
        mudou = true;
      })().catch((e) => { novo.erroPrevisao = String(e?.message || e).slice(0, 120); mudou = true; }));
    }
    // A CHUVA DOS DIAS QUE PASSARAM (NASA POWER). Os últimos 2–3 dias ainda não
    // têm dado lá; o pedido vai até ontem e a NASA devolve o que tiver.
    const chuvaVale = g.chuva && g.chuva.ponto === chavePonto && agora - (g.chuva.em || 0) < CHUVA_MS;
    const chuvaEsperando = g.erroChuva && g.tentouChuva && g.tentouChuva.ponto === chavePonto && agora - (g.tentouChuva.em || 0) < ESPERA_ERRO_MS;
    if (ponto && !chuvaVale && !chuvaEsperando) {
      novo.tentouChuva = { ponto: chavePonto, em: agora };
      tarefas.push((async () => {
        const ini = maisDias(hoje, -DIAS_DE_CHUVA).replace(/-/g, '');
        const fim = maisDias(hoje, -1).replace(/-/g, '');
        const url = `${NASA}?parameters=PRECTOTCORR&community=RE&longitude=${ponto.lng}&latitude=${ponto.lat}&start=${ini}&end=${fim}&format=JSON`;
        const dias = lerChuvaNasa(await buscar(url));
        if (!dias) throw new Error('chuva vazia');
        novo.chuva = { ponto: chavePonto, em: agora, dias };
        mudou = true;
      })().catch((e) => { novo.erroChuva = String(e?.message || e).slice(0, 120); mudou = true; }));
    }
    await Promise.all(tarefas);
    if (mudou) {
      if (novo.previsao && novo.previsao.em === agora) delete novo.erroPrevisao;
      if (novo.chuva && novo.chuva.em === agora) delete novo.erroChuva;
      await sb.from('pdm_dados').upsert({ chave: 'clima', valor: novo, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
    }

    // Previsão guardada da cidade certa vale mesmo velha (com a data), mas só
    // dos dias que ainda não passaram.
    const prev = novo.previsao && novo.previsao.cidade === cidade ? novo.previsao : null;
    const chuva = novo.chuva && novo.chuva.ponto === chavePonto ? novo.chuva : null;
    return NextResponse.json({
      ok: true,
      cidade,
      previsao: prev ? { em: prev.em, atualizado: prev.atualizado || '', dias: (prev.dias || []).filter((d) => d.data >= hoje) } : null,
      chuva: chuva ? { em: chuva.em, dias: chuva.dias } : null,
      ondeMede: ponto ? (barValido(bar) ? 'bar' : 'cidade') : null,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao buscar o tempo.' }, { status: 500 });
  }
}
