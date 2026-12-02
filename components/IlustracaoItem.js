'use client';
// A ILUSTRAÇÃO DE CADA ITEM, desenhada aqui mesmo (SVG): nada de baixar imagem
// de site, nada de direito autoral, funciona sem internet e fica nítida em
// qualquer tela. Cada desenho vive numa tela 64x64 sobre um fundo suave.

const S = '#00000026'; // sombra

const D = {
  cerveja: ['#FFE9B0', '#F6C65B', (
    <g>
      <rect x="27" y="6" width="10" height="5" rx="1.5" fill="#C9A227" />
      <path d="M28 11h8v14c0 4 6 6 6 12v19a3 3 0 0 1-3 3H25a3 3 0 0 1-3-3V37c0-6 6-8 6-12z" fill="#8A4B12" />
      <rect x="24" y="36" width="16" height="13" rx="2" fill="#F8EFD6" />
      <circle cx="32" cy="42.5" r="3.4" fill="#2E7D32" />
      <path d="M26 33v22" stroke="#fff" strokeOpacity=".28" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  chope: ['#FFF3C9', '#F6C65B', (
    <g>
      <path d="M44 22h4a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6h-4" fill="none" stroke="#D9DDE3" strokeWidth="4" />
      <rect x="14" y="20" width="31" height="38" rx="4" fill="#F2A71B" />
      <path d="M18 24h4v30h-4z" fill="#fff" fillOpacity=".3" />
      <path d="M12 21c0-6 5-9 9-6 2-4 8-4 10 0 4-3 10 0 9 6z" fill="#fff" />
    </g>)],
  vinho: ['#F6D9E4', '#D9A3BD', (
    <g>
      <rect x="28" y="5" width="8" height="7" rx="1.5" fill="#5B1530" />
      <path d="M29 12h6v13c0 3 5 5 5 10v21a3 3 0 0 1-3 3H27a3 3 0 0 1-3-3V35c0-5 5-7 5-10z" fill="#6B1B3A" />
      <rect x="25" y="37" width="14" height="12" rx="2" fill="#F8EFD6" />
      <path d="M28 42h8M29 45h6" stroke="#6B1B3A" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M27 30v24" stroke="#fff" strokeOpacity=".25" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  destilado: ['#DFF3EE', '#9FD6CB', (
    <g>
      <rect x="27" y="5" width="10" height="7" rx="2" fill="#37474F" />
      <path d="M28 12h8v9c0 2 8 4 8 10v23a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3V31c0-6 8-8 8-10z" fill="#4DB6AC" />
      <rect x="23" y="34" width="18" height="15" rx="2" fill="#fff" />
      <circle cx="32" cy="41.5" r="4" fill="#00796B" />
      <path d="M24 28v26" stroke="#fff" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  energetico: ['#FFF6B8', '#FFD93D', (
    <g>
      <rect x="21" y="8" width="22" height="48" rx="5" fill="#1E3A8A" />
      <rect x="21" y="8" width="22" height="7" rx="3" fill="#B0BEC5" />
      <path d="M34 20 25 36h6l-2 10 10-16h-6z" fill="#FFD93D" />
      <path d="M24 18v36" stroke="#fff" strokeOpacity=".25" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  refri: ['#FFE0DC', '#F4978E', (
    <g>
      <rect x="20" y="9" width="24" height="47" rx="5" fill="#D32F2F" />
      <rect x="20" y="9" width="24" height="6" rx="3" fill="#CFD8DC" />
      <rect x="20" y="52" width="24" height="4" rx="2" fill="#CFD8DC" />
      <path d="M20 29c6-5 12 5 24 0v10c-12 5-18-5-24 0z" fill="#fff" />
      <path d="M24 18v32" stroke="#fff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  agua: ['#DDF1FF', '#8FCBF2', (
    <g>
      <rect x="27" y="5" width="10" height="6" rx="2" fill="#1976D2" />
      <path d="M28 11h8v6c0 3 7 5 7 11v26a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V28c0-6 7-8 7-11z" fill="#B3E0FA" stroke="#5DB4EA" strokeWidth="1.6" />
      <path d="M22 38c5-3 8 3 20 0v16a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 22 54z" fill="#4FB0EE" />
      <path d="M26 24v28" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  gelo: ['#E6F6FF', '#A9DCF5', (
    <g>
      <rect x="9" y="30" width="23" height="23" rx="4" fill="#CFF0FF" stroke="#7CC8EE" strokeWidth="1.6" />
      <rect x="33" y="24" width="22" height="22" rx="4" fill="#E4F7FF" stroke="#7CC8EE" strokeWidth="1.6" transform="rotate(8 44 35)" />
      <rect x="22" y="12" width="22" height="22" rx="4" fill="#F4FBFF" stroke="#7CC8EE" strokeWidth="1.6" transform="rotate(-10 33 23)" />
      <path d="M13 36l7-3M37 29l6-1M26 18l7-2" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </g>)],
  limao: ['#F3FBD6', '#C7E66A', (
    <g>
      <ellipse cx="30" cy="36" rx="22" ry="16" fill="#E6D83A" transform="rotate(-20 30 36)" />
      <path d="M8 44c-2-3 0-5 2-5M52 28c2 3 0 5-2 5" stroke="#C9BC22" strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="25" cy="31" rx="9" ry="4" fill="#fff" fillOpacity=".4" transform="rotate(-20 25 31)" />
      <path d="M44 20c4-8 11-9 14-8-1 6-7 11-14 8z" fill="#43A047" />
    </g>)],
  laranja: ['#FFEAD0', '#FFB45E', (
    <g>
      <circle cx="32" cy="35" r="21" fill="#FB8C00" />
      <ellipse cx="24" cy="27" rx="7" ry="4.5" fill="#fff" fillOpacity=".35" transform="rotate(-30 24 27)" />
      <path d="M32 14c1-5 6-8 11-7-1 5-5 8-11 7z" fill="#43A047" />
      <circle cx="32" cy="14.5" r="2" fill="#6D4C41" />
    </g>)],
  morango: ['#FFE1E4', '#F59AA5', (
    <g>
      <path d="M32 56C15 44 10 33 14 25c3-6 12-6 18-2 6-4 15-4 18 2 4 8-1 19-18 31z" fill="#E53950" />
      <path d="M22 18l6 5 4-6 4 6 6-5-2 8H24z" fill="#43A047" />
      <g fill="#FFE9A8"><ellipse cx="22" cy="32" rx="1.5" ry="2.2" /><ellipse cx="32" cy="30" rx="1.5" ry="2.2" /><ellipse cx="42" cy="32" rx="1.5" ry="2.2" /><ellipse cx="27" cy="40" rx="1.5" ry="2.2" /><ellipse cx="37" cy="40" rx="1.5" ry="2.2" /><ellipse cx="32" cy="48" rx="1.5" ry="2.2" /></g>
    </g>)],
  fruta: ['#FFF0C7', '#FFC95C', (
    <g>
      <circle cx="30" cy="36" r="19" fill="#7B3F98" />
      <ellipse cx="23" cy="28" rx="6" ry="4" fill="#fff" fillOpacity=".3" transform="rotate(-30 23 28)" />
      <circle cx="44" cy="40" r="15" fill="#FDD835" />
      <circle cx="44" cy="40" r="10" fill="#FFB300" />
      <g fill="#6D4C41"><circle cx="41" cy="38" r="1.7" /><circle cx="47" cy="40" r="1.7" /><circle cx="43" cy="45" r="1.7" /><circle cx="39" cy="43" r="1.7" /></g>
    </g>)],
  banana: ['#FFF7BF', '#FFE066', (
    <g>
      <path d="M12 22c4 20 20 32 42 28-2 4-6 8-14 8C22 58 6 44 6 26c0-4 4-6 6-4z" fill="#FDD835" />
      <path d="M12 22c4 20 20 32 42 28" fill="none" stroke="#F9A825" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 22 10 10h6l2 11z" fill="#8D6E63" />
      <path d="M54 50l5-1-1 5-5 1z" fill="#6D4C41" />
    </g>)],
  carne: ['#FFE4E1', '#F29A92', (
    <g>
      <path d="M10 34c0-12 10-22 24-22 15 0 22 9 20 22-2 13-12 20-24 18-12-2-20-6-20-18z" fill="#D94A4A" />
      <path d="M12 36c0-6 4-12 12-14 3 5 5 6 9 5 4-1 7 1 8 6 1 5-4 9-11 9-8 0-18 0-18-6z" fill="#F4A3A3" />
      <path d="M44 20c5 3 8 9 7 15" fill="none" stroke="#F8D8C0" strokeWidth="4" strokeLinecap="round" />
      <circle cx="26" cy="38" r="5" fill="#fff" fillOpacity=".85" />
      <circle cx="26" cy="38" r="2" fill="#E8B8A0" />
    </g>)],
  hamburguer: ['#FFEFD0', '#F4B860', (
    <g>
      <path d="M10 28c0-11 10-17 22-17s22 6 22 17z" fill="#E0963B" />
      <g fill="#FFF1C9"><ellipse cx="22" cy="20" rx="2.2" ry="1.2" /><ellipse cx="32" cy="16" rx="2.2" ry="1.2" /><ellipse cx="42" cy="21" rx="2.2" ry="1.2" /></g>
      <path d="M8 30c4 4 6-1 9 2s5-2 8 2 5-2 8 2 5-3 8 1 5-3 7-1v-4H8z" fill="#5FB04B" />
      <rect x="8" y="34" width="48" height="8" rx="4" fill="#6D3A1F" />
      <path d="M10 43h44v3a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill="#E0963B" />
    </g>)],
  frango: ['#FFEBD2', '#F4B069', (
    <g>
      <path d="M40 8c10 0 16 8 14 17-1 6-6 10-11 11l-8 8-9-9 8-8c-2-8 0-19 6-19z" fill="#D9822B" />
      <path d="M44 14c4 1 7 5 6 9" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
      <path d="M22 38l-6 6-5-2-3 5 5 3 4-3 4 3 7-7z" fill="#F7F1E3" />
      <circle cx="9" cy="48" r="3.4" fill="#F7F1E3" />
      <circle cx="14" cy="53" r="3.4" fill="#F7F1E3" />
    </g>)],
  linguica: ['#FFE4D5', '#F0A27C', (
    <g>
      <path d="M12 44C6 36 12 24 24 22c10-2 14 4 24 0 8-3 12 4 8 10-3 5-10 6-17 8-8 2-12 8-20 8-6 0-9-1-7-4z" fill="#B8482F" />
      <path d="M16 36c4-8 12-10 20-9" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="3" strokeLinecap="round" />
      <path d="M10 46c-3-1-4-3-3-5M56 28c3-1 4-3 3-5" stroke="#8C3420" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>)],
  peixe: ['#DDEFFA', '#8FC4E6', (
    <g>
      <path d="M6 32c8-12 22-16 34-10l10-8v36l-10-8C28 48 14 44 6 32z" fill="#5C9BC9" />
      <path d="M12 32c6-7 14-9 22-8" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
      <path d="M16 38c8 6 16 6 24 2" fill="none" stroke="#3E7AA8" strokeWidth="2" strokeLinecap="round" />
      <circle cx="17" cy="29" r="2.6" fill="#fff" /><circle cx="17" cy="29" r="1.2" fill="#263238" />
    </g>)],
  camarao: ['#FFE6DA', '#F4A27C', (
    <g>
      <path d="M44 16c8 4 11 14 6 22-4 7-14 11-24 8-8-2-12-8-10-12 4 6 10 8 18 6 8-2 12-10 8-18-2-3-4-4-6-5z" fill="#F4733B" />
      <g stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round"><path d="M44 24l-6 3M46 31l-6 2M42 38l-6 1M34 42l-5 0" /></g>
      <path d="M44 16c-3-5-8-6-12-4M44 16c-1-5-4-8-8-9" stroke="#F4733B" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M14 38c-4 2-6 6-5 10 4-1 7-4 8-8z" fill="#E4572A" />
      <circle cx="43" cy="22" r="2" fill="#263238" />
    </g>)],
  queijo: ['#FFF4C2', '#FFD65C', (
    <g>
      <path d="M6 40 52 14l6 22v14a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#FFC928" />
      <path d="M6 40 52 14l6 22z" fill="#FFE27A" />
      <circle cx="44" cy="36" r="4.5" fill="#F2A900" /><circle cx="26" cy="46" r="5" fill="#F2A900" /><circle cx="48" cy="46" r="3" fill="#F2A900" /><circle cx="14" cy="45" r="2.6" fill="#F2A900" />
    </g>)],
  batata: ['#F4E7D0', '#D9B887', (
    <g>
      <path d="M8 34c-2-12 10-22 24-20 14 1 24 10 22 22-2 12-14 16-28 14-12-2-17-6-18-16z" fill="#C4915A" />
      <g fill="#8D5F36"><ellipse cx="24" cy="26" rx="2.4" ry="1.6" /><ellipse cx="40" cy="32" rx="2.4" ry="1.6" /><ellipse cx="28" cy="42" rx="2.4" ry="1.6" /><ellipse cx="16" cy="36" rx="1.8" ry="1.2" /></g>
      <ellipse cx="22" cy="22" rx="7" ry="3" fill="#fff" fillOpacity=".28" transform="rotate(-25 22 22)" />
    </g>)],
  cebola: ['#F3E3F4', '#D2A6D8', (
    <g>
      <path d="M32 9c3 5 3 9 2 12" stroke="#8BC34A" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M32 18C18 22 8 32 10 44c2 10 12 14 22 14s20-4 22-14c2-12-8-22-22-26z" fill="#B65DB3" />
      <path d="M32 18c-9 6-11 22-8 40M32 18c9 6 11 22 8 40" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="2" />
      <path d="M30 56c-1 3-3 4-6 4M34 56c1 3 3 4 6 4" stroke="#8D5BA0" strokeWidth="2" strokeLinecap="round" fill="none" />
    </g>)],
  alho: ['#F1F1EA', '#D6D6C4', (
    <g>
      <path d="M30 8h4c1 6 2 8 6 12" stroke="#E0DCC8" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M32 16c-12 4-22 14-20 28 1 9 10 14 20 14s19-5 20-14c2-14-8-24-20-28z" fill="#FBFAF4" stroke="#CFCBB5" strokeWidth="1.6" />
      <path d="M32 16c-8 8-9 28-6 42M32 16c8 8 9 28 6 42" fill="none" stroke="#DAD6C2" strokeWidth="1.8" />
      <ellipse cx="32" cy="59" rx="5" ry="1.6" fill="#B8B29A" />
    </g>)],
  tomate: ['#FFE3DD', '#F59A8B', (
    <g>
      <path d="M10 38c0-12 10-20 22-20s22 8 22 20-10 19-22 19S10 50 10 38z" fill="#E53935" />
      <ellipse cx="22" cy="30" rx="7" ry="4" fill="#fff" fillOpacity=".32" transform="rotate(-25 22 30)" />
      <path d="M32 19l-8-4 4 6-7 2 8 2-2 6 5-4 5 4-2-6 8-2-7-2 4-6z" fill="#43A047" />
    </g>)],
  folhas: ['#E4F5D6', '#A6D98B', (
    <g>
      <path d="M8 40C8 24 20 12 36 12c0 16-12 28-28 28z" fill="#5FB04B" />
      <path d="M12 38c8-6 14-12 22-22" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
      <path d="M28 52c0-14 10-24 26-24 0 14-10 24-26 24z" fill="#3E9A3C" />
      <path d="M32 50c8-4 12-10 18-18" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  cenoura: ['#FFEBD2', '#FFB36B', (
    <g>
      <path d="M44 8c0 6-2 8-6 10M50 12c-4 1-7 3-9 7M40 6c-1 4 0 7 2 10" stroke="#5FB04B" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M36 16c6 2 10 6 10 11L18 56c-4 2-8-2-6-7z" fill="#F57C00" transform="rotate(8 30 36)" />
      <path d="M32 28l5 1M27 36l5 1M22 44l5 1" stroke="#fff" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round" />
    </g>)],
  arroz: ['#F6F2E7', '#DAD0B6', (
    <g>
      <path d="M10 30h44a22 20 0 0 1-44 0z" fill="#fff" stroke="#CFC7B0" strokeWidth="1.8" />
      <path d="M12 30c2-12 12-18 20-18s18 6 20 18z" fill="#FFFDF4" stroke="#EDE6D2" strokeWidth="1.4" />
      <g stroke="#E3DAC0" strokeWidth="1.6" strokeLinecap="round"><path d="M22 24l3 2M30 18l3 3M38 23l3 2M28 26l3 2M44 28l3 1" /></g>
      <path d="M22 40c4 3 16 3 20 0" stroke="#E8845E" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>)],
  feijao: ['#EFE0D2', '#C79F83', (
    <g>
      <path d="M10 30h44a22 20 0 0 1-44 0z" fill="#fff" stroke="#CFC7B0" strokeWidth="1.8" />
      <path d="M12 30c2-10 10-14 20-14s18 4 20 14z" fill="#6D3B1E" />
      <g fill="#8D5A38"><ellipse cx="22" cy="26" rx="4" ry="2.6" /><ellipse cx="32" cy="22" rx="4" ry="2.6" /><ellipse cx="42" cy="26" rx="4" ry="2.6" /><ellipse cx="28" cy="28" rx="3.4" ry="2.2" /></g>
    </g>)],
  farinha: ['#F7F0DE', '#E2D3A6', (
    <g>
      <path d="M20 14h24l-2 8c8 4 12 12 12 22 0 6-3 10-9 10H19c-6 0-9-4-9-10 0-10 4-18 12-22z" fill="#EAD9A8" stroke="#CDB77A" strokeWidth="1.6" />
      <path d="M20 14h24" stroke="#B89B55" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="22" y="32" width="20" height="13" rx="2.5" fill="#fff" />
      <path d="M25 37h14M25 41h9" stroke="#CDB77A" strokeWidth="1.8" strokeLinecap="round" />
    </g>)],
  pao: ['#FFEBCF', '#F2B66D', (
    <g>
      <path d="M8 36c0-12 10-20 24-20s24 8 24 20c0 4-2 6-5 6v8a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4v-8c-3 0-5-2-5-6z" fill="#E09A45" />
      <path d="M22 24l-3 8M32 21l-3 9M42 24l-3 8" stroke="#FFD9A0" strokeWidth="3" strokeLinecap="round" />
      <path d="M13 42h38" stroke="#C97F2C" strokeOpacity=".5" strokeWidth="1.6" />
    </g>)],
  ovo: ['#FFF5E3', '#F1D9A8', (
    <g>
      <path d="M32 7c10 0 18 16 18 28 0 11-8 20-18 20S14 46 14 35C14 23 22 7 32 7z" fill="#FBE7C6" stroke="#E5C88F" strokeWidth="1.8" />
      <ellipse cx="25" cy="24" rx="4" ry="7" fill="#fff" fillOpacity=".7" transform="rotate(14 25 24)" />
    </g>)],
  leite: ['#E6F2FF', '#A9CCF2', (
    <g>
      <path d="M20 22 32 8l12 14v32a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3z" fill="#fff" stroke="#9FBFE2" strokeWidth="1.8" />
      <path d="M20 22h24" stroke="#9FBFE2" strokeWidth="1.8" />
      <path d="M20 22 32 8l12 14z" fill="#DCEBFB" />
      <rect x="24" y="30" width="16" height="14" rx="3" fill="#4A90D9" />
      <path d="M32 33c2 3 4 4 4 6a4 4 0 0 1-8 0c0-2 2-3 4-6z" fill="#fff" />
    </g>)],
  azeite: ['#EDF3D3', '#BED47B', (
    <g>
      <rect x="28" y="5" width="8" height="8" rx="2" fill="#2E5E2E" />
      <path d="M29 13h6v10c0 3 9 6 9 14v17a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3V37c0-8 9-11 9-14z" fill="#7CA32C" />
      <rect x="23" y="36" width="18" height="14" rx="2" fill="#FFF8D8" />
      <path d="M32 39c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7z" fill="#C79B1B" />
      <path d="M24 30v24" stroke="#fff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  tempero: ['#F1EEF5', '#CFC8DD', (
    <g>
      <path d="M20 18h24l3 8H17z" fill="#B0BEC5" />
      <g fill="#78909C"><circle cx="26" cy="22" r="1" /><circle cx="32" cy="22" r="1" /><circle cx="38" cy="22" r="1" /></g>
      <path d="M17 26h30l-2 26a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4z" fill="#fff" fillOpacity=".85" stroke="#B9B3C9" strokeWidth="1.8" />
      <path d="M20 40h24l-1.4 12a3 3 0 0 1-3 3H24.4a3 3 0 0 1-3-3z" fill="#F4F4F4" />
      <path d="M23 32v18" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </g>)],
  molho: ['#FFE5DE', '#F59E8B', (
    <g>
      <path d="M26 6h12l-1 8h-10z" fill="#FFD54F" />
      <path d="M25 14h14c2 0 5 3 5 7v31a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V21c0-4 3-7 5-7z" fill="#D63A2F" />
      <rect x="23" y="30" width="18" height="15" rx="3" fill="#FFF5DD" />
      <path d="M32 33c3 3 5 5 5 7a5 5 0 0 1-10 0c0-2 2-4 5-7z" fill="#D63A2F" />
      <path d="M24 20v28" stroke="#fff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  cafe: ['#F0E4DA', '#C9A98F', (
    <g>
      <path d="M46 24h4a7 7 0 0 1 0 14h-5" fill="none" stroke="#EFEAE4" strokeWidth="4" />
      <path d="M10 22h38v14c0 10-8 18-19 18S10 46 10 36z" fill="#fff" stroke="#D8CFC4" strokeWidth="1.8" />
      <path d="M12 24h34v5c0 3-2 5-5 5H17c-3 0-5-2-5-5z" fill="#6D4429" />
      <path d="M22 16c-2-3 2-4 0-7M30 16c-2-3 2-4 0-7M38 16c-2-3 2-4 0-7" stroke="#B9AFA4" strokeWidth="2" strokeLinecap="round" fill="none" />
    </g>)],
  chocolate: ['#EDE0DA', '#BE9B8C', (
    <g>
      <rect x="12" y="10" width="40" height="46" rx="5" fill="#6D3E26" />
      <g stroke="#4E2A17" strokeWidth="2"><path d="M12 25h40M12 40h40M25 10v46M39 10v46" /></g>
      <path d="M16 14h6v6h-6zM30 14h6" fill="#fff" fillOpacity=".18" />
      <path d="M44 6 58 16 52 22 40 12z" fill="#E8C34B" />
    </g>)],
  carvao: ['#E3E3E3', '#A3A3A3', (
    <g>
      <path d="M8 44 18 28l14 4 6 14-14 8z" fill="#3A3A3A" />
      <path d="M30 34 42 20l14 8-2 16-18 6z" fill="#2B2B2B" />
      <path d="M18 28l14 4-8 14z" fill="#4A4A4A" />
      <path d="M42 20l14 8-10 4z" fill="#555" />
      <path d="M38 46l-4-6 6-4 8 6z" fill="#FF7A1A" />
      <path d="M40 43l2-3 3 2z" fill="#FFD54F" />
    </g>)],
  narguile: ['#E8E4F4', '#B7AEDB', (
    <g>
      <path d="M32 4c2 3 0 5 0 7" stroke="#9C8FD0" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M26 14h12l-2 6h-8z" fill="#B0865B" />
      <rect x="29" y="20" width="6" height="14" fill="#8E7CC3" />
      <path d="M22 34h20l4 8H18z" fill="#B7AEDB" />
      <path d="M32 42c-14 0-18 8-14 14h28c4-6 0-14-14-14z" fill="#6C58B8" />
      <path d="M22 48c0-3 2-5 4-6" stroke="#fff" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M44 42c6 0 8 4 8 8" stroke="#6D4C41" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </g>)],
  copo: ['#E4F4FB', '#A7D6EA', (
    <g>
      <path d="M44 4 38 26" stroke="#E53950" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M16 22h32l-4 34a3 3 0 0 1-3 2H23a3 3 0 0 1-3-2z" fill="#fff" fillOpacity=".75" stroke="#7DBBD6" strokeWidth="1.8" />
      <path d="M18 32h28l-2 22a3 3 0 0 1-3 2H23a3 3 0 0 1-3-2z" fill="#9AD3EC" fillOpacity=".75" />
      <path d="M23 26l3 28" stroke="#fff" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="32" cy="22" rx="16" ry="2.8" fill="#fff" stroke="#7DBBD6" strokeWidth="1.6" />
    </g>)],
  guardanapo: ['#F2F2F7', '#CBCBDD', (
    <g>
      <path d="M10 44 32 54l22-10v6L32 60 10 50z" fill="#D9D9E8" />
      <path d="M10 38 32 48l22-10v6L32 54 10 44z" fill="#E9E9F4" />
      <path d="M10 22 32 12l22 10v18L32 50 10 40z" fill="#fff" stroke="#D1D1E0" strokeWidth="1.6" />
      <path d="M32 12v38M10 22l22 10 22-10" fill="none" stroke="#E2E2EE" strokeWidth="1.6" />
      <circle cx="32" cy="31" r="4" fill="#F8B4C0" />
    </g>)],
  sacola: ['#FDEFD9', '#F2C58A', (
    <g>
      <path d="M22 22c0-10 20-10 20 0" fill="none" stroke="#B87B39" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M12 22h40l3 32a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="#D9974B" />
      <path d="M12 22h40l1 10H11z" fill="#E8B06A" />
      <circle cx="24" cy="30" r="2" fill="#B87B39" /><circle cx="40" cy="30" r="2" fill="#B87B39" />
      <path d="M20 44h24" stroke="#fff" strokeOpacity=".45" strokeWidth="2.4" strokeLinecap="round" />
    </g>)],
  limpeza: ['#DDF3FA', '#8ED3E8', (
    <g>
      <path d="M26 6h12v6l6 3v6H20v-6l6-3z" fill="#26A69A" />
      <path d="M44 10h10v4H44z" fill="#80CBC4" />
      <path d="M22 21h20l3 8v25a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4V29z" fill="#4DD0E1" />
      <rect x="23" y="33" width="18" height="14" rx="3" fill="#fff" />
      <path d="M27 38c2 4 8 4 10 0" stroke="#26A69A" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M24 28v26" stroke="#fff" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round" />
    </g>)],
  // As categorias.
  bebidas: ['#DDF1FF', '#93CDF1', (
    <g>
      <path d="M44 6 38 24" stroke="#E53950" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M12 20h40L44 52a4 4 0 0 1-4 3H24a4 4 0 0 1-4-3z" fill="#fff" fillOpacity=".8" stroke="#6DB7E6" strokeWidth="1.8" />
      <path d="M15 30h34l-6 22a3 3 0 0 1-3 2H24a3 3 0 0 1-3-2z" fill="#F4A71B" />
      <circle cx="28" cy="40" r="2" fill="#fff" fillOpacity=".6" /><circle cx="36" cy="46" r="1.6" fill="#fff" fillOpacity=".6" />
      <circle cx="19" cy="22" r="6" fill="#C0CA33" /><path d="M19 17v10M14 22h10" stroke="#9E9D24" strokeWidth="1.4" />
    </g>)],
  cozinha: ['#FFEFD6', '#F6C27A', (
    <g>
      <rect x="6" y="28" width="9" height="5" rx="2.5" fill="#6B6B6B" />
      <rect x="49" y="28" width="9" height="5" rx="2.5" fill="#6B6B6B" />
      <path d="M12 26h40v18c0 6-5 10-11 10H23c-6 0-11-4-11-10z" fill="#8A8F98" />
      <path d="M14 22h36v6H14z" fill="#B0B6BF" />
      <rect x="28" y="14" width="8" height="8" rx="3" fill="#6B6B6B" />
      <path d="M17 32v10" stroke="#fff" strokeOpacity=".35" strokeWidth="2.4" strokeLinecap="round" />
    </g>)],
  etiqueta: ['#EDEFF3', '#BFC6D3', (
    <g>
      <path d="M8 14a4 4 0 0 1 4-4h20l24 24a4 4 0 0 1 0 6L40 56a4 4 0 0 1-6 0L8 32z" fill="#7E8CA3" />
      <circle cx="19" cy="21" r="4" fill="#fff" />
      <path d="M30 34l8 8M36 30l8 8" stroke="#fff" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round" />
    </g>)],
  caixa: ['#F1E8DC', '#D7BE9A', (
    <g>
      <path d="M8 22 32 12l24 10v26L32 58 8 48z" fill="#C9A06A" />
      <path d="M8 22 32 32l24-10-24-10z" fill="#E2BF8A" />
      <path d="M32 32v26" stroke="#A57C47" strokeWidth="2" />
      <path d="M20 17l24 10v8" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" />
    </g>)],
  cesta: ['#F0F4E8', '#C4D6A4', (
    <g>
      <path d="M18 26c0-14 28-14 28 0" fill="none" stroke="#A9783F" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M6 26h52l-6 28a4 4 0 0 1-4 3H16a4 4 0 0 1-4-3z" fill="#D2A05E" />
      <path d="M10 36h44M12 46h40M22 26l2 31M32 26v31M42 26l-2 31" stroke="#A9783F" strokeWidth="1.8" fill="none" />
      <circle cx="22" cy="22" r="6" fill="#E53935" /><circle cx="34" cy="20" r="6" fill="#FDD835" /><circle cx="44" cy="23" r="5" fill="#66BB6A" />
    </g>)],
};

export const TEM_DESENHO = (chave) => Object.prototype.hasOwnProperty.call(D, chave);

// A ilustração em si. `tamanho` em px (quadrado); `redondo` arredonda o fundo.
export default function IlustracaoItem({ chave, tamanho = 64, raio = 16, largo = false, style }) {
  const [c1, c2, desenho] = D[chave] || D.caixa;
  const id = `fd-${chave}`;
  // "largo": o fundo se estica pela largura do cartão e o desenho fica no meio.
  if (largo) {
    return (
      <div data-ilustracao={chave} aria-hidden="true" style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: raio, background: `linear-gradient(135deg, ${c1}, ${c2})`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...style }}>
        <svg viewBox="0 0 64 64" style={{ height: '94%', width: 'auto', display: 'block' }}>
          <ellipse cx="32" cy="57" rx="16" ry="3" fill={S} />
          {desenho}
        </svg>
      </div>
    );
  }
  return (
    <svg data-ilustracao={chave} viewBox="0 0 64 64" width={tamanho} height={tamanho} role="img" aria-hidden="true" style={{ display: 'block', borderRadius: raio, flexShrink: 0, ...style }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c2} stopOpacity=".7" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${id})`} />
      <ellipse cx="32" cy="57" rx="16" ry="3" fill={S} />
      {desenho}
    </svg>
  );
}
