'use client';
import React from 'react';
import { C } from './ui';

// O MEDIDOR DA META — um semicírculo do vermelho ao verde, com o ponteiro onde
// o mês está, o número grande no meio e o recado embaixo dele.
//
// "Gostaria de deixar o layout de nossas metas assim": a foto era de um índice
// de medo e ganância — o arco colorido, o ponteiro, o "6 / Medo extremo" no
// meio, duas leituras de lado ("Ontem", "Última semana") e uma barra
// vermelho/verde logo embaixo. Aqui cada peça vira uma leitura da meta:
//   - o ponteiro e o número: quanto da meta já foi;
//   - o risco branco no arco: onde o mês JÁ DEVIA estar (é estar com o ponteiro
//     passando do risco que quer dizer "adiantada" — sem precisar de conta);
//   - de lado: "Deveria estar" e "Fecha o mês em";
//   - a barra: o que já foi e o que falta.
//
// Serve pros dois donos de meta: a dona vê os valores, e a gerência só as
// porcentagens (o `feito` e o `falta` vêm vazios e a barra fala em %).
const TAB = { fontVariantNumeric: 'tabular-nums' };
const CX = 110; const CY = 108; const R = 84;
const ponto = (p, raio) => { const a = Math.PI * (1 - Math.max(0, Math.min(1, p))); return [CX + raio * Math.cos(a), CY - raio * Math.sin(a)]; };

export default function MedidorMeta({ pct = 0, devia = 0, proj = 0, cor, titulo = '', feito = '', falta = '', projTxt = '', deviaTxt = '', bateu = false }) {
  const p = Math.max(0, Math.min(1, pct));
  const [px, py] = ponto(p, R - 12);
  const graus = 90 - (180 - p * 180);
  const [t1x, t1y] = ponto(devia, R - 11);
  const [t2x, t2y] = ponto(devia, R + 11);
  const mostraRisco = devia > 0 && devia < 1;
  const pctTxt = Math.round(pct * 100);
  const feitoPct = bateu ? 100 : Math.round(p * 100);
  return (
    <div data-medidor-meta style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ flex: '1 1 210px', maxWidth: 270, minWidth: 190, position: 'relative' }}>
        <svg viewBox="0 0 220 126" width="100%" role="img" aria-label={`${pctTxt}% da meta. ${titulo}`} style={{ display: 'block' }}>
          <defs>
            <linearGradient id="medidor-meta-grad" gradientUnits="userSpaceOnUse" x1={CX - R} y1="0" x2={CX + R} y2="0">
              <stop offset="0" stopColor="#EF4444" />
              <stop offset="0.38" stopColor="#F59E0B" />
              <stop offset="0.58" stopColor="#E7D33A" />
              <stop offset="1" stopColor="#34D17A" />
            </linearGradient>
          </defs>
          <path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} fill="none" stroke="url(#medidor-meta-grad)" strokeWidth="16" strokeLinecap="round" />
          {mostraRisco && <line x1={t1x} y1={t1y} x2={t2x} y2={t2y} stroke={C.text} strokeWidth="2.4" strokeLinecap="round" opacity="0.85"><title>onde o mês já devia estar</title></line>}
          <g data-medidor-ponteiro={p.toFixed(3)} transform={`translate(${px} ${py}) rotate(${graus})`} style={{ transition: 'transform .6s ease-out' }}>
            <polygon points="0,-7 6,5 -6,5" fill={C.muted} stroke={C.panel} strokeWidth="1.2" />
          </g>
          <text x={CX} y={CY - 22} textAnchor="middle" fill={C.text} fontSize="34" fontWeight="900" fontFamily="system-ui, sans-serif" style={TAB}>{pctTxt}%</text>
          <text x={CX} y={CY - 4} textAnchor="middle" fill={cor} fontSize="14.5" fontWeight="800" fontFamily="system-ui, sans-serif">{titulo}</text>
        </svg>
      </div>
      <div style={{ flex: '1 1 150px', minWidth: 140, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div data-medidor-lado="devia">
          <div style={{ fontSize: 12.5, color: C.muted }}>Deveria estar</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.text, lineHeight: 1.25 }}>{deviaTxt || 'no ritmo da meta'}</div>
            <div style={{ fontSize: 28, fontWeight: 900, ...TAB, lineHeight: 1 }}>{devia > 0 ? `${Math.round(devia * 100)}%` : '—'}</div>
          </div>
        </div>
        <div data-medidor-lado="proj">
          <div style={{ fontSize: 12.5, color: C.muted }}>Fecha o mês em</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.text, lineHeight: 1.25 }}>{projTxt || 'se continuar assim'}</div>
            <div style={{ fontSize: 28, fontWeight: 900, ...TAB, lineHeight: 1 }}>{proj > 0 ? `${Math.round(proj * 100)}%` : '—'}</div>
          </div>
        </div>
      </div>

      {/* A BARRA: o que já foi e o que falta, nas duas cores, com a emenda em diagonal. */}
      <div data-medidor-barra style={{ flex: '1 1 100%', marginTop: 2 }}>
        <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 6 }}>Quanto já foi da meta?</div>
        <div style={{ display: 'flex', height: 30, borderRadius: 9, overflow: 'hidden', fontSize: 12.5, fontWeight: 800, color: '#fff' }}>
          <div data-medidor-feito style={{ flex: `${Math.max(feitoPct, 5)} 1 0`, minWidth: 0, background: '#2FBF71', display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', overflow: 'hidden', clipPath: bateu ? undefined : 'polygon(0 0, 100% 0, calc(100% - 7px) 100%, 0 100%)', marginRight: bateu ? 0 : -3 }}>
            {bateu ? 'Meta batida' : feitoPct >= 22 ? 'Feito' : ''}
          </div>
          {!bateu && (
            <div data-medidor-falta style={{ flex: `${Math.max(100 - feitoPct, 5)} 1 0`, minWidth: 0, background: '#E5484D', display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', overflow: 'hidden', clipPath: 'polygon(7px 0, 100% 0, 100% 100%, 0 100%)' }}>
              {100 - feitoPct >= 22 ? 'Falta' : ''}
            </div>
          )}
        </div>
        {/* Os números ficam embaixo, onde sempre cabem (no canto o pedaço de
            quem está começando é estreito demais pro valor inteiro). */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6, fontSize: 12.5, fontWeight: 800, ...TAB }}>
          <span data-medidor-feito-txt style={{ color: '#2FBF71' }}>{feito || `Feito ${feitoPct}%`}</span>
          {!bateu && <span data-medidor-falta-txt style={{ color: '#E5484D', textAlign: 'right' }}>{falta || `Falta ${100 - feitoPct}%`}</span>}
        </div>
      </div>
    </div>
  );
}
