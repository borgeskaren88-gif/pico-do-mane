import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { criarContasDoMes } from '../../../lib/contasFixas';

export const dynamic = 'force-dynamic';

// Cria as contas fixas deste mês que ainda faltam. Quem faz isso todo dia de
// manhã é o despertador (/api/push/cron); esta porta é pra quando ela abre o
// app antes dele, ou num dia em que ele falhou. Chamar duas vezes não cria duas.
export async function POST() {
  if (papelDaSessao(cookies().get(nomeCookie())?.value) !== 'dona') return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const r = await criarContasDoMes(bancoDaSessao());
    return NextResponse.json({ ok: true, criadas: r.criadas, compras: r.compras });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Não consegui criar as contas fixas.' }, { status: 500 });
  }
}
