import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao, acessoDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { lerNegocio, nomeDoPapel } from '../../../lib/negocio';
import { montarCena } from '../../../lib/aoVivo';

export const dynamic = 'force-dynamic';

// O BAR AO VIVO: comandas abertas + quem está no turno, numa resposta leve,
// pra tela que se atualiza sozinha a cada poucos segundos. A conta está em
// lib/aoVivo.js. Quem olha: a dona ("põe só no meu perfil") e, depois, o
// Diretor Operacional ("quero que o diretor operacional tenha o bar ao vivo
// também") — que já vê as comandas abertas e quem está no turno. A Gerente e
// o resto da equipe, não.
export async function GET() {
  const ck = cookies().get(nomeCookie())?.value;
  const p = papelDaSessao(ck);
  const diretor = p === 'gerente' && acessoDaSessao(ck) === 'diretor';
  if (p !== 'dona' && !diretor) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    const [painel, cmd, pto] = await Promise.all([
      sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle(),
      sb.from('pdm_dados').select('valor').like('chave', 'comanda:%'),
      sb.from('pdm_dados').select('valor').like('chave', 'ponto:%'),
    ]);
    const blob = (painel.data && painel.data.valor) || {};
    const n = Math.floor(Number(blob.mesasQtd));
    const cena = montarCena({
      comandas: (cmd.data || []).map((r) => r.valor).filter(Boolean),
      registros: (pto.data || []).map((r) => r.valor).filter(Boolean),
      // Na pulseira não existe mesa "livre": só aparecem as comandas abertas.
      mesasQtd: blob.modoComanda === 'pulseira' ? 0 : (n >= 1 && n <= 80 ? n : 20),
      // "CEO" no lugar de "Dona", como a dona configurou.
      nomes: Object.fromEntries(['dona', 'cozinha', 'garcom', 'reservas'].map((id) => [id, nomeDoPapel(lerNegocio(blob), id)])),
    });
    return NextResponse.json({ ok: true, negocio: lerNegocio(blob).nome || '', ...cena, agora: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao carregar.' }, { status: 500 });
  }
}
