import React from 'react';

// Os desenhinhos ao lado de cada compromisso. Traço simples, da cor do texto —
// pra bater o olho e saber se é reunião, viagem, trabalho…
const P = {
  notebook: <><rect x="4" y="5" width="16" height="11" rx="1.6" /><path d="M2 19h20" /></>,
  pessoas: <><circle cx="9" cy="8" r="3" /><path d="M3.5 19c0-3.1 2.4-5 5.5-5s5.5 1.9 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.6 0 4.5 1.6 4.5 4.3" /></>,
  grafico: <><path d="M5 20V12M12 20V5M19 20v-9" /></>,
  camadas: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 12.5l9 5 9-5" /><path d="M3 16.5l9 5 9-5" /></>,
  aviao: <><path d="M21 15.5l-8.5-4.8V5.2a1.5 1.5 0 0 0-3 0v5.5L1 15.5v2l8.5-2.4V19l-2.2 1.6V22l4.7-1.3 4.7 1.3v-1.4L14.5 19v-3.9l8.5 2.4z" /></>,
  cifrao: <><circle cx="12" cy="12" r="9" /><path d="M14.8 9.2c-.4-1-1.4-1.6-2.8-1.6-1.6 0-2.7.8-2.7 2 0 3 5.6 1.4 5.6 4.4 0 1.2-1.2 2-2.9 2-1.5 0-2.6-.7-3-1.8M12 5.8v1.8M12 16.4v1.8" /></>,
  reserva: <><path d="M6 3v7a3 3 0 0 0 6 0V3M9 3v18M17 21V3c-2 1-3 3.5-3 7h3" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16.2 9.6" /></>,
  calendario: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
};

export default function IconeAgenda({ nome = 'calendario', size = 18, cor = 'currentColor' }) {
  return (
    <svg data-icone={nome} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      {P[nome] || P.calendario}
    </svg>
  );
}
