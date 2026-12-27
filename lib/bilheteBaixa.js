// O BILHETE DA BAIXA: de onde saiu cada coisa de cada venda.
//
// A porção pode ter saído do saco, do pacote ou um pouco de cada, e a ficha
// técnica muda com o tempo. Se a venda for corrigida depois, refazer a conta pela
// ficha de hoje devolveria pro lugar errado. O bilhete diz o que foi feito.
//
// Mora numa linha própria ("baixa:<id da venda>"), fora do painel e fora da
// venda: ninguém precisa dele pra abrir o app, só pra desfazer.
const PREFIXO = 'baixa:';
const linha = (b) => ({ chave: PREFIXO + b.id, valor: b, atualizado_em: new Date().toISOString() });

// Nunca quebra a venda: sem bilhete, a correção usa a ficha técnica.
export async function guardarBilhetes(sb, bilhetes) {
  const lista = (Array.isArray(bilhetes) ? bilhetes : []).filter((b) => b && b.id);
  if (!lista.length) return;
  try { await sb.from('pdm_dados').upsert(lista.map(linha), { onConflict: 'chave' }); } catch (e) { /* segue */ }
}

// Só devolve se ainda conta a MESMA história que a venda: mesmos itens, na mesma
// ordem, com a mesma quantidade.
export async function lerBilhete(sb, venda) {
  const { data } = await sb.from('pdm_dados').select('valor').eq('chave', PREFIXO + venda.id).maybeSingle();
  const b = data?.valor;
  const itens = Array.isArray(venda.itens) ? venda.itens : [];
  if (!b || !Array.isArray(b.itens) || b.itens.length !== itens.length) return null;
  const bate = b.itens.every((l, k) => (l.cardapioId || '') === (itens[k].cardapioId || '') && Math.abs((Number(l.qtd) || 0) - (Number(itens[k].qtd) || 0)) < 0.001);
  return bate ? b : null;
}

export async function apagarBilhete(sb, id) {
  try { await sb.from('pdm_dados').delete().eq('chave', PREFIXO + id); } catch (e) { /* segue */ }
}
