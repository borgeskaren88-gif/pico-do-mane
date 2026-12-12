import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { paramsValidos, PARAMS_PADRAO } from '../../../lib/precificacao';

export const dynamic = 'force-dynamic';

// OS PARÂMETROS DA PRECIFICAÇÃO (as metas da planilha do Sebrae): faturamento
// ideal, despesas fixas, pró-labore, cartão, impostos e a meta de cada categoria.
// São números da casa — só a dona lê e muda. Ficam numa linha própria, que nenhuma
// outra tela regrava.
const CHAVE = 'precificacao';
const papel = () => papelDaSessao(cookies().get(nomeCookie())?.value);

export async function GET() {
  if (papel() !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const { data } = await bancoDaSessao().from('pdm_dados').select('valor').eq('chave', CHAVE).maybeSingle();
    return NextResponse.json({ ok: true, params: paramsValidos(data?.valor), salvo: !!data?.valor });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao ler os parâmetros.' }, { status: 500 });
  }
}

export async function POST(request) {
  if (papel() !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  const acao = String(body?.acao || '');
  try {
    const sb = bancoDaSessao();
    if (acao === 'padrao') {
      const { error } = await sb.from('pdm_dados').delete().eq('chave', CHAVE);
      if (error) throw error;
      return NextResponse.json({ ok: true, params: paramsValidos(PARAMS_PADRAO), salvo: false });
    }
    if (acao !== 'salvar') return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });
    const params = paramsValidos(body?.params);
    const { error } = await sb.from('pdm_dados').upsert({ chave: CHAVE, valor: params, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' });
    if (error) throw error;
    return NextResponse.json({ ok: true, params, salvo: true });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Não consegui salvar.' }, { status: 500 });
  }
}
