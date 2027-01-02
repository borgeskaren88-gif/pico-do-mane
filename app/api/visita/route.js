import crypto from 'crypto';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, nomeCookieAdmin, papelDaSessao, ehAdmin, consoleLigado } from '../../../lib/auth';
import { bancoAdmin } from '../../../lib/banco';
import { PAGINAS, chaveDaVisita, diaBrasil, ehRobo } from '../../../lib/visitas';

export const dynamic = 'force-dynamic';

// ALGUÉM ABRIU A PÁGINA. Anota e esquece: nunca dá erro na cara de quem visita.
//
// Endereço aberto pra internet, então o que ele grava tem teto: a linha é
// dia + rede + uma de 64 gavetas do aparelho + página. Quem ficar batendo aqui
// de uma rede só não passa de 64 pessoas por dia, e não enche o banco.
//
// As gavetas existem porque o Wi-Fi de um bar (e o 4G das operadoras) põe muita
// gente na mesma rede: só pela rede, dez clientes virariam um.
const GAVETAS = 64;
const resposta = (contou) => NextResponse.json({ ok: true, contou });

export async function POST(request) {
  if (!consoleLigado()) return NextResponse.json({ ok: false }, { status: 404 });
  let b = {};
  try { b = await request.json(); } catch { return resposta(false); }
  const pagina = String(b?.pagina || '');
  if (!PAGINAS.includes(pagina)) return resposta(false);

  const h = headers();
  if (ehRobo(h.get('user-agent'))) return resposta(false);
  // Quem já usa o PicoOS (ela, a equipe, outro bar) não é visita.
  const c = cookies();
  if (papelDaSessao(c.get(nomeCookie())?.value) || ehAdmin(c.get(nomeCookieAdmin())?.value)) return resposta(false);

  const dia = diaBrasil();
  const ip = String(h.get('x-forwarded-for') || h.get('x-real-ip') || '').split(',')[0].trim() || 'sem-ip';
  const embaralha = (t) => crypto.createHash('sha256').update(`visita:${process.env.SESSION_SECRET || ''}:${dia}:${t}`).digest();
  const rede = embaralha(ip).toString('hex').slice(0, 12);
  const gaveta = embaralha(`a:${String(b?.aparelho || '').slice(0, 40)}`).readUInt32BE(0) % GAVETAS;
  try {
    const { error } = await bancoAdmin().from('pdm_dados').upsert(
      { chave: chaveDaVisita(dia, `${rede}-${gaveta.toString(36)}`, pagina), valor: {}, atualizado_em: new Date().toISOString() },
      { onConflict: 'chave' },
    );
    return resposta(!error);
  } catch { return resposta(false); }
}
