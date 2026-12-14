'use client';
import { useRef, useLayoutEffect } from 'react';

// Cores por variáveis CSS (definidas em app/globals.css), pra permitir tema
// claro e escuro sem trocar o código dos componentes. Os valores concretos de
// cada tema ficam no globals.css; aqui só apontamos para as variáveis.
export const C = {
  ink: 'var(--c-ink)', panel: 'var(--c-panel)', panel2: 'var(--c-panel2)', raised: 'var(--c-raised)',
  line: 'var(--c-line)', hair: 'var(--c-hair)', accent: 'var(--c-accent)', accent2: 'var(--c-accent2)', onAccent: 'var(--c-on-accent)',
  text: 'var(--c-text)', muted: 'var(--c-muted)', faint: 'var(--c-faint)',
  green: 'var(--c-green)', red: 'var(--c-red)', amber: 'var(--c-amber)', roxo: 'var(--c-roxo)',
  redSoft: 'var(--c-red-soft)', barBg: 'var(--c-bar-bg)',
  cardBorder: 'var(--c-card-border)', cardShadow: 'var(--c-card-shadow)',
};

// Fundo da página com profundidade: um brilho azul no topo por cima de um
// leve degradê, dando cara mais moderna que o fundo chapado. As cores vêm das
// variáveis do tema, então o degradê muda junto no claro/escuro.
export const pageBg = 'radial-gradient(1000px 560px at 50% -4%, var(--c-glow-a), var(--c-glow-b) 58%), linear-gradient(180deg, var(--c-bg-top) 0%, var(--c-bg-bottom) 55%)';

// Marca do app: mesma seta de crescimento em degradê azul do ícone da tela
// inicial. `size` em px; `radius` é o arredondamento em px do quadrado.
export function LogoMark({ size = 42, radius = 12 }) {
  const rx = (radius * 100) / size; // converte px -> unidades do viewBox 0..100
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ flexShrink: 0, display: 'block' }} aria-hidden="true">
      <defs>
        <linearGradient id="lm-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1652E8" />
          <stop offset="0.55" stopColor="#2C86F5" />
          <stop offset="1" stopColor="#38D2F0" />
        </linearGradient>
        <radialGradient id="lm-gloss" cx="0.28" cy="0.2" r="0.9">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.2" />
          <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="100" height="100" rx={rx} fill="url(#lm-bg)" />
      <rect width="100" height="100" rx={rx} fill="url(#lm-gloss)" />
      <g fill="none" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M26 70 L74 30" />
        <path d="M58 30 L74 30 L74 46" />
      </g>
    </svg>
  );
}

// ÍCONES DE LINHA, NO LUGAR DOS EMOJIS.
//
// Emoji muda de cara em cada celular (o ⚠️ do iPhone não é o do Android) e não
// pega a cor do texto: um aviso âmbar com um triângulo amarelo-gema no meio
// parece remendo. Estes são do mesmo traço dos ícones da barra lateral e
// herdam a cor de quem está em volta (currentColor).
const ICONES = {
  alerta: ['M12 3.6 2.6 19.8h18.8L12 3.6z', 'M12 10v4.4', 'M12 17.4v.01'],
  calendario: ['M4 5.5h16v15H4z', 'M4 10h16', 'M8.5 3v4', 'M15.5 3v4'],
  prato: ['M3 17.5h18', 'M5 17.5a7 7 0 0 1 14 0', 'M12 10.5V8.6', 'M10.4 8.6h3.2', 'M4 20.5h16'],
  carrinho: ['M3 4h2.2l2.3 10.6h10.1L20 7.5H6.1', { c: [9.2, 19.2, 1.4] }, { c: [16.6, 19.2, 1.4] }],
  camera: ['M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', { c: [12, 13.3, 3.4] }],
  pasta: ['M3 7.2a2 2 0 0 1 2-2h4l2 2.2h8a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  sino: ['M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z', 'M10 20.6a2 2 0 0 0 4 0'],
  semSinal: ['M2.5 8.8a14.5 14.5 0 0 1 19 0', 'M5.8 12.3a9.6 9.6 0 0 1 12.4 0', 'M9.2 15.8a4.6 4.6 0 0 1 5.6 0', 'M12 19.4v.01', 'M3.5 3.5l17 17'],
  relogio: [{ c: [12, 12, 8.6] }, 'M12 7.4V12l3.2 2'],
  mesas: ['M4 4h6.5v6.5H4z', 'M13.5 4H20v6.5h-6.5z', 'M4 13.5h6.5V20H4z', 'M13.5 13.5H20V20h-6.5z'],
  dinheiro: ['M3 6.5h18v11H3z', { c: [12, 12, 2.6] }, 'M6.5 9.5v.01', 'M17.5 14.5v.01'],
  lixo: ['M4 7h16', 'M9.5 7V4.5h5V7', 'M6.2 7l1 13h9.6l1-13', 'M10.2 11v5.5', 'M13.8 11v5.5'],
  caixa: ['M3.5 7.5 12 3.5l8.5 4-8.5 4z', 'M3.5 7.5v9l8.5 4 8.5-4v-9', 'M12 11.5v9'],
  ficha: ['M14 3H6.5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V7.5z', 'M14 3v4.5h4.5', 'M8.8 12.5h6.4', 'M8.8 16.5h6.4'],
  garrafa: ['M10 2.8h4v3.4l1.6 2.6V20a1.4 1.4 0 0 1-1.4 1.4H9.8A1.4 1.4 0 0 1 8.4 20V8.8L10 6.2z', 'M8.4 12.4h7.2'],
  panela: ['M3.5 10h17', 'M5 10v7.5a2.5 2.5 0 0 0 2.5 2.5h9a2.5 2.5 0 0 0 2.5-2.5V10', 'M1.8 10h1.7', 'M20.5 10h1.7', 'M9 6.8c0-1.6 1.3-2.2 3-2.2s3 .6 3 2.2'],
  pino: ['M9 3.5h6', 'M10 3.5v5.2L7 12.5h10l-3-3.8V3.5', 'M12 12.5v8'],
  repetir: ['M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H19', 'M16 3.5l3 3-3 3', 'M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H5', 'M8 20.5l-3-3 3-3'],
  busca: [{ c: [10.8, 10.8, 6.3] }, 'M15.5 15.5l5 5'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  seta: ['M9.5 5.5l6.5 6.5-6.5 6.5'],
  pessoa: [{ c: [12, 8, 3.6] }, 'M4.8 20.5a7.2 7.2 0 0 1 14.4 0'],
  nota: ['M5 3.5h10l4 4v13H5z', 'M15 3.5v4h4', 'M8.5 12h7', 'M8.5 16h5'],
  lista: ['M9 6.5h11', 'M9 12h11', 'M9 17.5h11', 'M4.5 6.5v.01', 'M4.5 12v.01', 'M4.5 17.5v.01'],
};
export function Icone({ nome, tam = '1.05em', style, ...resto }) {
  const partes = ICONES[nome];
  if (!partes) return null;
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-0.16em', flexShrink: 0, ...style }} {...resto}>
      {partes.map((p, i) => (typeof p === 'string' ? <path key={i} d={p} /> : <circle key={i} cx={p.c[0]} cy={p.c[1]} r={p.c[2]} />))}
    </svg>
  );
}

// ABAS QUE CABEM NA TELA.
//
// As barras de abas rolavam pro lado, e no celular a última ficava cortada no
// meio ("Lista de Com…") — quem não sabe que dá pra arrastar acha que a aba
// não existe. Agora elas quebram linha: tudo à vista, sempre.
//
// nivel 1 é a barra da tela (bloco cheio na escolhida). nivel 2 é a de dentro
// de uma aba (pílulas mais leves), pra não parecer duas barras do mesmo
// peso empilhadas — era a sensação de "abas dentro de abas".
export function Abas({ itens, valor, onEscolher, nivel = 1, style }) {
  if (nivel === 2) {
    return (
      <div data-abas="2" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14, ...style }}>
        {itens.map(([v, rot]) => {
          const on = valor === v;
          return (
            <button key={v} data-aba-item={v} onClick={() => onEscolher(v)} aria-pressed={on}
              style={{ border: `1px solid ${on ? C.accent : C.line}`, background: on ? `color-mix(in srgb, ${C.accent} 12%, ${C.panel})` : 'transparent', color: on ? C.accent : C.muted, borderRadius: 999, padding: '6px 13px', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {rot}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div data-abas="1" style={{ display: 'flex', flexWrap: 'wrap', background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 10, padding: 2, gap: 2, marginBottom: 14, ...style }}>
      {itens.map(([v, rot]) => {
        const on = valor === v;
        return (
          <button key={v} data-aba-item={v} onClick={() => onEscolher(v)} aria-pressed={on}
            style={{ flex: '1 1 78px', border: 'none', cursor: 'pointer', borderRadius: 8, padding: '7px 8px', fontSize: 13, fontWeight: 700, lineHeight: 1.2, textAlign: 'center', background: on ? C.accent : 'transparent', color: on ? C.onAccent : C.muted }}>
            {rot}
          </button>
        );
      })}
    </div>
  );
}

export const inputStyle = {
  width: '100%', background: C.panel2, border: `1px solid ${C.line}`, color: C.text,
  borderRadius: 10, padding: '11px 12px', fontSize: 15, outline: 'none', boxSizing: 'border-box',
};

export function Label({ children }) {
  return (
    <div style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: C.muted, marginBottom: 6, fontWeight: 600 }}>
      {children}
    </div>
  );
}

export function TextInput({ value, onChange, placeholder, type = 'text', inputMode, onBlur, list }) {
  return (
    <input type={type} value={value} placeholder={placeholder} inputMode={inputMode} onBlur={onBlur} list={list}
      onChange={(e) => onChange(e.target.value)} style={inputStyle} />
  );
}

// Lista de sugestões pra um input (autocompletar). Usa <datalist> nativo, que
// funciona no iPhone e no PC. Passe um id único e ligue no TextInput via list={id}.
export function Sugestoes({ id, itens = [] }) {
  const unicos = [...new Set(itens.map((s) => String(s || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  return (
    <datalist id={id}>
      {unicos.map((s) => <option key={s} value={s} />)}
    </datalist>
  );
}

export function NumInput({ value, onChange, placeholder }) {
  return (
    <input inputMode="decimal" value={value} placeholder={placeholder || '0,00'}
      onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }} />
  );
}

// Campo de QUANTIDADE. O teclado numérico do celular e do iPad só tem ponto,
// e ponto lá significa "os gramas" — então o campo troca por vírgula na hora,
// pra ela ver 12,992 e não 12.992 (que o sistema leria como doze mil).
export function QtdInput({ value, onChange, placeholder }) {
  const campoRef = useRef(null);
  const paraVirgula = (v) => {
    const s = String(v == null ? '' : v).replace(/\./g, ',');
    const i = s.indexOf(',');
    return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/,/g, '');
  };
  const texto = paraVirgula(value);
  // O teclado numérico do iPhone abre só com os algarismos — sem vírgula e sem
  // ponto. Por isso a vírgula fica aqui do lado, num botão: é o que separa os
  // quilos dos gramas (12,992 = 12 kg e 992 g).
  const porVirgula = () => {
    if (texto.includes(',')) return;
    onChange((texto || '0') + ',');
    try { campoRef.current && campoRef.current.focus(); } catch { /* ignora */ }
  };
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
      <input ref={campoRef} inputMode="decimal" value={texto} placeholder={placeholder || '0'}
        onChange={(e) => onChange(paraVirgula(e.target.value))}
        style={{ ...inputStyle, flex: 1, minWidth: 0, fontVariantNumeric: 'tabular-nums' }} />
      <button type="button" onClick={porVirgula} aria-label="Vírgula (separar os gramas)" title="Vírgula — separa os gramas"
        style={{
          flexShrink: 0, width: 44, borderRadius: 10, cursor: 'pointer',
          border: `1px solid ${texto.includes(',') ? 'var(--c-hair)' : 'var(--c-line)'}`,
          background: 'transparent', color: texto.includes(',') ? 'var(--c-faint)' : 'var(--c-accent)',
          fontSize: 22, fontWeight: 800, lineHeight: 1, paddingBottom: 8,
        }}>,</button>
    </div>
  );
}

export function Select({ value, onChange, options, placeholder }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
      <option value="">{placeholder || 'Selecione…'}</option>
      {/* Uma lista de textos simples cobre quase tudo (unidades, categorias).
          Quando o que se escolhe é um ITEM, o texto na tela e o valor gravado
          são coisas diferentes — aí a opção vem como { value, label }. */}
      {options.map((o) => {
        const v = (o && typeof o === 'object') ? o.value : o;
        const rot = (o && typeof o === 'object') ? o.label : o;
        return <option key={v} value={v}>{rot}</option>;
      })}
    </select>
  );
}

export function Area({ value, onChange, placeholder, rows = 2 }) {
  return (
    <textarea value={value} placeholder={placeholder} rows={rows}
      onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.4 }} />
  );
}

export function Btn({ children, onClick, kind = 'primary', small, type = 'button', disabled = false, style, href, target, rel }) {
  const styles = {
    primary: { background: C.accent, color: C.onAccent, border: 'none' },
    ghost: { background: 'transparent', color: C.text, border: `1px solid ${C.line}` },
    danger: { background: 'transparent', color: C.red, border: `1px solid ${C.redSoft}` },
    ok: { background: C.green, color: '#052014', border: 'none' },
  }[kind];
  const visual = {
    ...styles, borderRadius: 10, padding: small ? '7px 12px' : '11px 18px',
    fontSize: small ? 13 : 15, fontWeight: 700,
    // Desligado tem que PARECER desligado: sem isso o botão fica vivo na tela
    // e ela toca nele achando que travou.
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    ...style,
  };

  // COM `href`, ISTO VIRA UM LINK DE VERDADE — e isso não é firula.
  //
  // Sair do app pra outro lugar (o WhatsApp, por exemplo) por `window.open` não
  // funciona no app INSTALADO do iPhone: o navegador bloqueia calado, e quem
  // tocou vê exatamente nada acontecer. Um <a> de verdade o sistema respeita, e
  // abre o aplicativo certo.
  if (href) {
    return (
      <a
        href={href} target={target} rel={rel || (target === '_blank' ? 'noopener noreferrer' : undefined)}
        style={{ ...visual, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', lineHeight: 1.2 }}
        onClick={onClick}
      >{children}</a>
    );
  }

  return (
    <button type={type} onClick={onClick} disabled={disabled} style={visual}>{children}</button>
  );
}

// `resto` deixa passar atributos como data-* — é por eles que os testes acham
// um cartão específico sem depender do texto que está escrito nele.
export function Card({ children, style, className, ...resto }) {
  // `nao-partir` só faz efeito no papel (ver @media print): impede que um
  // cartão comece numa folha e termine na outra, partindo a conta no meio.
  return <div {...resto} className={['nao-partir', className].filter(Boolean).join(' ')} style={{ background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 16, padding: 18, boxShadow: C.cardShadow, ...style }}>{children}</div>;
}

export function Field({ label, children }) {
  return <div style={{ marginBottom: 14 }}><Label>{label}</Label>{children}</div>;
}

export function Empty({ children }) {
  return <div style={{ textAlign: 'center', color: C.faint, padding: '36px 12px', fontSize: 14, lineHeight: 1.5 }}>{children}</div>;
}

// Ajusta a fonte do valor pra caber na largura da coluna: fica grande (18px)
// quando há espaço (ex.: KPI de 2 colunas) e só encolhe o necessário quando o
// número é longo numa coluna estreita (ex.: 3 colunas), sem cortar com "…".
function useFitFonte(valor) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const MAX = 24, MIN = 12;
    const ajustar = () => {
      el.style.fontSize = MAX + 'px';
      const disp = el.clientWidth;
      if (!disp) return;
      const preciso = el.scrollWidth;
      if (preciso > disp) el.style.fontSize = Math.max(MIN, Math.floor((MAX * disp) / preciso)) + 'px';
    };
    ajustar();
    let ro;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(ajustar); ro.observe(el); }
    return () => { if (ro) ro.disconnect(); };
  }, [valor]);
  return ref;
}

export function KPI({ titulo, valor, cor, sub }) {
  const ref = useFitFonte(valor);
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.cardBorder}`, borderRadius: 14, padding: '13px 15px', minWidth: 0 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{titulo}</div>
      <div ref={ref} style={{ fontSize: 24, fontWeight: 800, color: cor || C.text, marginTop: 8, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: C.faint, marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

// Fila de números do topo da tela. No celular, três colunas fixas espremiam
// tudo ("ABAIXO DO …", "R$ 4.472,…"): agora as colunas quebram sozinhas quando
// não cabem, e no computador continuam lado a lado.
export function Resumo({ items }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
      {items.map((it, i) => <KPI key={i} titulo={it.t} valor={it.v} cor={it.c} sub={it.s} />)}
    </div>
  );
}

export function SecTitle({ children }) {
  return <div style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.08em', color: C.muted, fontWeight: 600, margin: '4px 0 10px' }}>{children}</div>;
}

// Título grande no topo de cada aba, pra deixar o app com cara de sistema só.
export function PageTitle({ children, sub }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>{children}</div>
      {sub && <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>{sub}</div>}
    </div>
  );
}
