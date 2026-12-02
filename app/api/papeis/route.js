import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { lerNegocio, nomeDoPapel } from '../../../lib/negocio';

export const dynamic = 'force-dynamic';

// COMO CADA ACESSO SE CHAMA NA TELA, para quem já entrou.
//
// A dona pode chamar o acesso dela de "CEO" (Meu negócio → "Quem manda"). A tela
// de entrada já lia isso, mas listas como "lançado por Dona", o relatório do
// ponto e a Gerência traziam a palavra escrita no código. Este endereço entrega
// os nomes configurados a qualquer tela de quem está logado — e só os nomes.
export async function GET() {
  const p = papelDaSessao(cookies().get(nomeCookie())?.value);
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
    const n = lerNegocio((data && data.valor) || {});
    const nomes = {};
    for (const id of ['dona', 'cozinha', 'garcom', 'reservas']) nomes[id] = nomeDoPapel(n, id);
    return NextResponse.json({ ok: true, nomes });
  } catch {
    // Sem o nome configurado, as telas ficam com o nome genérico. Nunca quebra por um rótulo.
    return NextResponse.json({ ok: false, nomes: {} });
  }
}
