import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { lerNegocio } from '../../../lib/negocio';
import { diaOperacional } from '../../../lib/util';
import { montarPlanilhaFichas } from '../../../lib/fichasPlanilha';
import { escreverXlsx } from '../../../lib/pacoteXlsx';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

// AS FICHAS TÉCNICAS EM EXCEL (com custo, preço, CMV e modo de preparo).
// Só a dona baixa: é o custo e a margem de cada prato.
export async function GET() {
  if (papelDaSessao(cookies().get(nomeCookie())?.value) !== 'dona') {
    return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  }
  try {
    const sb = bancoDaSessao();
    const [painel, prec] = await Promise.all([
      sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle(),
      sb.from('pdm_dados').select('valor').eq('chave', 'precificacao').maybeSingle(),
    ]);
    const dados = (painel && painel.data && painel.data.valor) || {};
    const hoje = diaOperacional();
    const pacote = montarPlanilhaFichas({ dados, params: (prec && prec.data && prec.data.valor) || {}, hoje, nomeNegocio: lerNegocio(dados).nome });
    const arquivo = await escreverXlsx(pacote, { titulo: 'Fichas técnicas' });
    return new NextResponse(arquivo, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="fichas-tecnicas-${hoje}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Não consegui montar a planilha.' }, { status: 500 });
  }
}
