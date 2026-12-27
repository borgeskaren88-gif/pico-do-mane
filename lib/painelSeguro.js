// DOIS SALVANDO AO MESMO TEMPO, SEM UM APAGAR O OUTRO.
//
// O painel é uma ficha só, e quase todo mundo lê a ficha, mexe num pedaço e
// grava ela de volta. Se o garçom fecha uma mesa no mesmo instante em que a dona
// salva uma compra, quem grava por último grava também a cópia velha do pedaço
// do outro: a baixa do estoque sumia sem erro nenhum. Reler "logo antes de
// gravar" diminuía a janela, não fechava.
//
// Aqui a gravação só vale se a ficha ainda for a mesma que foi lida (a coluna
// `atualizado_em` é a etiqueta). Mudou no meio? Lê de novo, refaz a conta em
// cima da ficha nova e tenta outra vez.
const CHAVE = 'painel';
const TENTATIVAS = 10;

export class PainelMudou extends Error {
  constructor() { super('Tem muita gente salvando ao mesmo tempo. Tenta de novo.'); this.painelMudou = true; }
}

export const esperarVez = (n) => new Promise((r) => { setTimeout(r, 15 + Math.random() * 40 * (n + 1)); });

export async function lerComEtiqueta(sb) {
  const { data, error } = await sb.from('pdm_dados').select('valor, atualizado_em').eq('chave', CHAVE).maybeSingle();
  if (error) throw error;
  return { existe: !!data, valor: (data?.valor && typeof data.valor === 'object') ? data.valor : {}, etiqueta: data?.atualizado_em || null };
}

// Grava só se ninguém gravou depois de `lido`. Devolve a etiqueta nova, ou
// estoura PainelMudou. A etiqueta nova é sempre maior que a anterior, mesmo com
// dois salvamentos no mesmo milésimo.
export async function gravarSeForAMesma(sb, valor, lido) {
  const antes = Date.parse(lido.etiqueta || '') || 0;
  const etiqueta = new Date(Math.max(Date.now(), antes + 1)).toISOString();
  const linha = { valor, atualizado_em: etiqueta };
  if (!lido.existe || !lido.etiqueta) {
    // Negócio novo (ainda sem painel): não há com quem disputar.
    const { error } = await sb.from('pdm_dados').upsert({ chave: CHAVE, ...linha }, { onConflict: 'chave' });
    if (error) throw error;
    return etiqueta;
  }
  const { data, error } = await sb.from('pdm_dados').update(linha).eq('chave', CHAVE).eq('atualizado_em', lido.etiqueta).select('chave');
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) throw new PainelMudou();
  return etiqueta;
}

// `mudar(painel)` devolve SÓ as chaves que mudam (ou null: não grava nada). Pode
// rodar mais de uma vez, então não pode ter efeito fora dela.
export async function mudarPainel(sb, mudar) {
  for (let n = 0; ; n += 1) {
    const lido = await lerComEtiqueta(sb);
    const patch = await mudar(lido.valor);
    if (!patch) return { painel: lido.valor, antes: lido.valor, gravou: false };
    const painel = { ...lido.valor, ...patch };
    try {
      await gravarSeForAMesma(sb, painel, lido);
      return { painel, antes: lido.valor, gravou: true };
    } catch (e) {
      if (!e.painelMudou || n >= TENTATIVAS - 1) throw e;
      await esperarVez(n);
    }
  }
}

// Pra rota que lê no começo, faz a conta e grava no fim: refaz TUDO quando o
// painel mudou no meio.
export async function tentarDeNovo(fazer) {
  for (let n = 0; ; n += 1) {
    try { return await fazer(); } catch (e) {
      if (!e?.painelMudou || n >= TENTATIVAS - 1) throw e;
      await esperarVez(n);
    }
  }
}
