import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { criarEvento, atualizarEvento, apagarEvento } from '../../../lib/google';
import { normalizarRepete, avancar } from '../../../lib/entendeData';
import { todayISO } from '../../../lib/util';

export const dynamic = 'force-dynamic';

// Os compromissos da agenda da Karen, guardados no PicoOS.
//
// Antes o "+ Novo compromisso" escrevia direto no Google Agenda — e quando a
// conexão com o Google caía (ou o token vencia), marcar na agenda simplesmente
// não ia: o compromisso não era salvo em lugar nenhum. Agora é o contrário: o
// compromisso é sempre salvo aqui, e o Google é bônus — se estiver conectado,
// o mesmo compromisso também vai pro celular dela.
const PREFIXO = 'compromisso:';

const txt = (v, max) => String(v == null ? '' : v).slice(0, max).trim();
const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const ehHora = (s) => /^\d{2}:\d{2}$/.test(String(s || ''));

const papel = () => papelDaSessao(cookies().get(nomeCookie())?.value);

export async function GET() {
  if (papel() !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const { data, error } = await sb.from('pdm_dados').select('valor').like('chave', PREFIXO + '%');
    if (error) throw error;
    const compromissos = (data || [])
      .map((r) => r.valor)
      .filter((c) => c && c.data)
      .sort((a, b) => `${a.data} ${a.hora || ''}`.localeCompare(`${b.data} ${b.hora || ''}`));
    return NextResponse.json({ ok: true, compromissos });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar a agenda.' }, { status: 500 });
  }
}

export async function POST(request) {
  if (papel() !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });

  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  const acao = txt(body?.acao, 20);

  try {
    const sb = bancoDaSessao();

    if (acao === 'excluir') {
      const id = txt(body?.id, 40);
      if (!id) return NextResponse.json({ ok: false, erro: 'Compromisso não informado.' }, { status: 400 });
      const { data: antigo } = await sb.from('pdm_dados').select('valor').eq('chave', PREFIXO + id).maybeSingle();
      const gid = antigo?.valor?.googleId;
      if (gid) { try { await apagarEvento(gid); } catch { /* sem Google: some do PicoOS do mesmo jeito */ } }
      const { error } = await sb.from('pdm_dados').delete().eq('chave', PREFIXO + id);
      if (error) throw error;
      return NextResponse.json({ ok: true, excluido: true });
    }

    // Riscar/desriscar. Mexe só nesse campo — não esbarra no resto.
    if (acao === 'concluir') {
      const id = txt(body?.id, 40);
      if (!id) return NextResponse.json({ ok: false, erro: 'Compromisso não informado.' }, { status: 400 });
      const { data: atual } = await sb.from('pdm_dados').select('valor').eq('chave', PREFIXO + id).maybeSingle();
      if (!atual?.valor) return NextResponse.json({ ok: false, erro: 'Compromisso não encontrado.' }, { status: 404 });
      const marcar = body?.concluida !== false;
      let compromisso = { ...atual.valor, concluida: marcar, atualizadoEm: new Date().toISOString() };
      // O QUE REPETE NÃO FICA RISCADO: pula pra próxima vez. "Pedido de chopp
      // toda terça" riscado hoje volta a aparecer na terça que vem — é o que
      // ela espera de um lembrete que se repete (Todoist faz igual).
      const repete = normalizarRepete(atual.valor.repete);
      let pulouPara = '';
      if (marcar && repete) {
        const hoje = todayISO();
        const proxima = avancar(repete, atual.valor.data, hoje);
        if (proxima) {
          pulouPara = proxima;
          compromisso = { ...compromisso, data: proxima, concluida: false, ultimaVez: hoje };
          if (compromisso.googleId) {
            try { await atualizarEvento(compromisso.googleId, { titulo: compromisso.titulo, data: proxima, hora: compromisso.hora || '', diaTodo: !compromisso.hora, ate: '' }); } catch { /* sem Google: segue aqui */ }
          }
        }
      }
      const { error } = await sb.from('pdm_dados').upsert(
        { chave: PREFIXO + id, valor: compromisso, atualizado_em: new Date().toISOString() },
        { onConflict: 'chave' },
      );
      if (error) throw error;
      return NextResponse.json({ ok: true, compromisso, ...(pulouPara ? { pulouPara } : {}) });
    }

    const id = txt(body?.id, 40) || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const titulo = txt(body?.titulo, 200);
    const data = txt(body?.data, 10);
    if (!titulo) return NextResponse.json({ ok: false, erro: 'Escreve o que é o compromisso.' }, { status: 400 });
    if (!ehData(data)) return NextResponse.json({ ok: false, erro: 'Escolhe o dia do compromisso.' }, { status: 400 });
    // COMPROMISSO DE VÁRIOS DIAS ("Seg–Qua"): `ate` é o último dia. Antes dele
    // vir antes do começo, é erro de digitação — melhor dizer do que gravar um
    // período que nunca aparece. Período de vários dias é sempre "dia todo".
    const ateBruto = txt(body?.ate, 10);
    if (ateBruto && !ehData(ateBruto)) return NextResponse.json({ ok: false, erro: 'Dia final inválido.' }, { status: 400 });
    if (ateBruto && ateBruto < data) return NextResponse.json({ ok: false, erro: 'O último dia não pode vir antes do primeiro.' }, { status: 400 });
    // REPETE (opcional): todo dia, toda semana num dia, todo mês num dia.
    // Quem não manda o campo (tela antiga) não apaga a repetição que já existia.
    const { data: antes } = await sb.from('pdm_dados').select('valor').eq('chave', PREFIXO + id).maybeSingle();
    const repete = body && 'repete' in body ? normalizarRepete(body.repete) : normalizarRepete(antes?.valor?.repete);
    // O que repete é de um dia só a cada vez — período de vários dias não
    // combina com "toda terça".
    const ate = !repete && ateBruto && ateBruto > data ? ateBruto : '';
    const diaTodo = !!body?.diaTodo || !!ate;
    const hora = diaTodo ? '' : txt(body?.hora, 5);
    if (hora && !ehHora(hora)) return NextResponse.json({ ok: false, erro: 'Hora inválida.' }, { status: 400 });

    const compromisso = {
      id, titulo, data, hora, diaTodo,
      ...(ate ? { ate } : {}),
      ...(repete ? { repete } : {}),
      googleId: antes?.valor?.googleId || '',
      concluida: !!antes?.valor?.concluida,
      criadoEm: antes?.valor?.criadoEm || new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    // O Google é bônus: se der errado (não conectado, token vencido, fora do
    // ar), o compromisso é salvo aqui do mesmo jeito. `noGoogle` volta pra tela
    // só pra avisar que dessa vez não foi pro celular.
    const naAgenda = { titulo, data, hora, diaTodo: diaTodo || !hora, ate };
    let noGoogle = false;
    try {
      if (compromisso.googleId) {
        await atualizarEvento(compromisso.googleId, naAgenda);
      } else {
        const ev = await criarEvento(naAgenda);
        if (ev && ev.id) compromisso.googleId = ev.id;
      }
      noGoogle = true;
    } catch { /* segue sem o Google */ }

    const { error } = await sb.from('pdm_dados').upsert(
      { chave: PREFIXO + id, valor: compromisso, atualizado_em: new Date().toISOString() },
      { onConflict: 'chave' },
    );
    if (error) throw error;

    return NextResponse.json({ ok: true, compromisso, noGoogle });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao salvar o compromisso.' }, { status: 500 });
  }
}
