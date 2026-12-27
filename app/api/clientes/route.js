import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { nomeCookie, papelDaSessao } from '../../../lib/auth';
import { bancoDaSessao } from '../../../lib/negocioAtual';
import { mudarPainel } from '../../../lib/painelSeguro';
import { num, uid, limparNome, abertoDaVenda } from '../../../lib/util';

export const dynamic = 'force-dynamic';

// OS CLIENTES, PARA QUEM NÃO É A DONA.
//
// "Quero a aba Clientes dentro da Central de Operações" — pro Diretor de Criação
// (o acesso de Reservas, promovido). A dona continua usando o cadastro dela pelo
// painel; aqui entra quem a dona liberou, com as regras dela:
//   - cadastra e edita (nome, telefone, limite de fiado, bloqueio);
//   - NÃO apaga (apagar quem deve fiado é da dona);
//   - e o que vê de dinheiro é só o fiado em aberto de cada cliente, calculado
//     aqui — as vendas em si não descem pro aparelho.
const PAINEL = 'painel';
const arr = (v) => (Array.isArray(v) ? v : []);
const norm = (s) => limparNome(s).toLowerCase();

const papel = () => {
  const p = papelDaSessao(cookies().get(nomeCookie())?.value);
  return p === 'dona' || p === 'reservas' ? p : null;
};

async function lerPainel(sb) {
  const { data, error } = await sb.from('pdm_dados').select('valor').eq('chave', PAINEL).maybeSingle();
  if (error) throw error;
  return (data?.valor && typeof data.valor === 'object') ? data.valor : {};
}

async function resposta(sb, blob) {
  const { data } = await sb.from('pdm_dados').select('valor').like('chave', 'venda:%');
  const fiadoAberto = {};
  for (const r of data || []) {
    const v = r.valor;
    if (!v || v.pago) continue;
    const f = abertoDaVenda(v);
    const k = norm(v.nome);
    if (f > 0.005 && k) fiadoAberto[k] = Math.round(((fiadoAberto[k] || 0) + f) * 100) / 100;
  }
  const clientes = arr(blob.clientes).filter((c) => c && c.id && c.nome)
    .map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone || '', limite: c.limite || '', bloquear: !!c.bloquear, semFiado: !!c.semFiado }));
  return { ok: true, clientes, fiadoAberto };
}

export async function GET() {
  if (!papel()) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  try {
    const sb = bancoDaSessao();
    return NextResponse.json(await resposta(sb, await lerPainel(sb)));
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Erro ao ler os clientes.' }, { status: 500 });
  }
}

export async function POST(request) {
  const p = papel();
  if (!p) return NextResponse.json({ ok: false, erro: 'Não autorizado.' }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido.' }, { status: 400 }); }
  if (String(body?.acao || '') !== 'salvar') return NextResponse.json({ ok: false, erro: 'Ação inválida.' }, { status: 400 });

  const nome = limparNome(body?.nome).slice(0, 60);
  if (nome.length < 2) return NextResponse.json({ ok: false, erro: 'Escreve o nome do cliente (pelo menos 2 letras).' }, { status: 400 });
  const telefone = String(body?.telefone == null ? '' : body.telefone).trim().slice(0, 30);
  // O limite pelo `num` da casa (aceita "300", "1.500,50"); zero ou vazio é "sem limite".
  const lim = num(body?.limite);
  const limite = lim > 0 && lim <= 1000000 ? String(Math.round(lim * 100) / 100) : '';
  const bloquear = !!body?.bloquear && !!limite;
  const id = String(body?.id || '').slice(0, 40);

  try {
    const sb = bancoDaSessao();
    // Relê o painel na hora de gravar: o que a dona salvou em outra tela não some.
    let recusa = null;
    const novoId = uid();
    const { painel } = await mudarPainel(sb, (blob) => {
      recusa = null;
      const lista = arr(blob.clientes);
      if (lista.some((c) => c && c.id !== id && norm(c.nome) === norm(nome))) {
        recusa = { erro: `Já existe um cliente chamado "${nome}".`, status: 400 };
        return null;
      }
      if (!id) return { clientes: [{ id: novoId, nome, telefone, limite, bloquear, criadoPor: p }, ...lista] };
      if (!lista.some((c) => c && c.id === id)) { recusa = { erro: 'Cliente não encontrado.', status: 404 }; return null; }
      // `liberarFiado` é um pedido explícito: corrigir um telefone não pode, sem
      // querer, abrir fiado pra quem nasceu da pulseira.
      return {
        clientes: lista.map((c) => {
          if (!c || c.id !== id) return c;
          const r = { ...c, nome, telefone, limite, bloquear };
          if (body?.liberarFiado === true && p === 'dona') delete r.semFiado;
          return r;
        }),
      };
    });
    if (recusa) return NextResponse.json({ ok: false, erro: recusa.erro }, { status: recusa.status });
    return NextResponse.json(await resposta(sb, painel));
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e?.message || 'Não consegui salvar o cliente.' }, { status: 500 });
  }
}
