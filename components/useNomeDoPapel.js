'use client';
import { useEffect, useState } from 'react';

// O NOME QUE A DONA DEU A CADA ACESSO ("CEO" em vez de "Dona", por exemplo).
//
// Uma consulta por carregamento da página, guardada pra todas as telas: a
// lista de quem lançou, o relatório do ponto e a Gerência perguntam a mesma
// coisa, e não faz sentido buscar três vezes. Enquanto a resposta não chega (ou
// se falhar), vale o nome genérico — a tela nunca fica sem rótulo.
const GENERICO = { dona: 'Dona', cozinha: 'Cozinha', garcom: 'Atendimento', reservas: 'Reservas' };
let cache = null;       // { dona, cozinha, garcom, reservas } depois de carregar
let carregando = null;
const ouvintes = new Set();

function carregar() {
  if (cache || carregando) return;
  carregando = fetch('/api/papeis', { cache: 'no-store' })
    .then((r) => r.json())
    .then((j) => { if (j && j.ok && j.nomes) { cache = { ...GENERICO, ...j.nomes }; ouvintes.forEach((f) => f(cache)); } })
    .catch(() => { /* fica no genérico */ })
    .finally(() => { carregando = null; });
}

// Devolve uma função: nome('dona') -> "CEO". Para papéis que não são desses
// quatro (gerente, extra), devolve o `padrao` que a tela passar.
export function useNomeDoPapel() {
  const [nomes, setNomes] = useState(cache || GENERICO);
  useEffect(() => {
    ouvintes.add(setNomes);
    if (cache) setNomes(cache); else carregar();
    return () => { ouvintes.delete(setNomes); };
  }, []);
  return (papel, padrao = '') => nomes[papel] || padrao;
}
