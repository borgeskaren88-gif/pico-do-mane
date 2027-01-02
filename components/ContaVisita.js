'use client';
import { useEffect } from 'react';

// Conta que alguém abriu esta página (lib/visitas.js). Não mostra nada e, se
// der errado, a pessoa nem fica sabendo.
//
// Aparelho que já entrou no PicoOS alguma vez não conta: é a Karen mostrando a
// página, ou a equipe. O servidor confere o login também, mas a sessão do
// computador acaba quando o navegador fecha — e este rastro não.
export default function ContaVisita({ pagina }) {
  useEffect(() => {
    let aparelho = '';
    try {
      if (localStorage.getItem('picoos-codigo') || localStorage.getItem('picoos-ultimo-papel')) return;
      // Um número sorteado que vale SÓ HOJE. Amanhã sorteia outro.
      const hoje = new Date().toDateString();
      const g = JSON.parse(localStorage.getItem('picoos-visita') || 'null');
      if (g && g.dia === hoje && g.id) aparelho = g.id;
      else {
        aparelho = Math.random().toString(36).slice(2, 12);
        localStorage.setItem('picoos-visita', JSON.stringify({ dia: hoje, id: aparelho }));
      }
    } catch { /* navegador sem memória: conta pela rede */ }
    fetch('/api/visita', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pagina, aparelho }),
    }).catch(() => {});
  }, [pagina]);
  return null;
}
