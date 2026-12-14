'use client';
import React from 'react';
import { Icone } from './ui';

// O MENU DA EQUIPE, EMBAIXO, PERTO DO POLEGAR.
//
// No celular do garçom e da cozinha as abas eram uma faixa no alto que rolava
// pro lado: o dedo tinha que subir até lá em cima e a última aba ficava
// escondida. Agora, no celular, viram a barra de baixo dos aplicativos — ícone
// e nome, todas à vista, onde o polegar já está.
//
// No computador e no tablet deitado continua a faixa de cima de sempre (tela
// grande não precisa de barra presa no rodapé). É O MESMO conjunto de botões
// nos dois casos, só muda o CSS: nenhum some, nenhum fica duplicado.
//
// `embutido`: quando a tela da gerente mostra a da equipe por dentro da dela,
// a barra de baixo já é dela (ou não existe) — aí fica sempre a faixa de cima.
export default function AbasEquipe({ abas, aba, onAba, embutido = false }) {
  return (
    <>
      <style>{`
.ab-eq{display:flex;flex-wrap:wrap;background:var(--c-panel2);border:1px solid var(--c-line);border-radius:12px;padding:3px;gap:3px;margin-bottom:18px}
.ab-eq>button{flex:1 0 auto;white-space:nowrap;border:none;cursor:pointer;border-radius:9px;padding:9px 12px;font-size:14px;font-weight:700;background:transparent;color:var(--c-muted);display:flex;align-items:center;justify-content:center;gap:7px;font-family:inherit}
.ab-eq>button.on{background:var(--c-accent);color:var(--c-on-accent)}
.ab-eq .ab-eq-ic{display:none}
.ab-eq-folga{display:none}
@media (max-width:819px){
.ab-eq.ab-eq-baixo{position:fixed;left:0;right:0;bottom:0;z-index:40;margin:0;border-radius:0;border:none;border-top:1px solid var(--c-line);background:var(--c-bar-bg);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);flex-wrap:nowrap;overflow-x:auto;gap:0;padding:5px calc(4px + env(safe-area-inset-right)) calc(5px + env(safe-area-inset-bottom)) calc(4px + env(safe-area-inset-left))}
.ab-eq.ab-eq-baixo>button{flex:1 0 54px;min-width:54px;flex-direction:column;gap:3px;padding:6px 2px 5px;font-size:10.5px;font-weight:700;white-space:normal;line-height:1.15;text-align:center;border-radius:10px;color:var(--c-muted)}
.ab-eq.ab-eq-baixo>button.on{background:transparent;color:var(--c-accent)}
.ab-eq.ab-eq-baixo>button.on .ab-eq-ic{background:color-mix(in srgb,var(--c-accent) 14%,transparent)}
.ab-eq.ab-eq-baixo .ab-eq-ic{display:flex;align-items:center;justify-content:center;width:40px;height:26px;border-radius:999px}
.ab-eq-folga.ab-eq-baixo{display:block;height:calc(78px + env(safe-area-inset-bottom))}
}
`}</style>
      <nav className={`ab-eq${embutido ? '' : ' ab-eq-baixo'}`} data-abas-equipe aria-label="Telas">
        {abas.map(([v, rot, icone]) => (
          <button key={v} data-aba-equipe={v} onClick={() => onAba(v)} className={aba === v ? 'on' : ''} aria-current={aba === v ? 'page' : undefined}>
            <span className="ab-eq-ic"><Icone nome={icone} tam={20} /></span>
            <span>{rot}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

// O espaço no fim da página pra barra de baixo não cobrir o último botão.
export function FolgaAbasEquipe({ embutido = false }) {
  return <div className={`ab-eq-folga${embutido ? '' : ' ab-eq-baixo'}`} aria-hidden="true" />;
}
