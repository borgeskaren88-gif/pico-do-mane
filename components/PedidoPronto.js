'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { C, Card, Btn, Empty, Icone } from './ui';
import { minhaChavePush } from '../lib/pushClient';

// "HOJE AQUI FICAMOS GRITANDO."
//
// A cozinha termina o prato e grita o número da mesa. Quem ouve, ouve; quem
// está de costas, não. Isto troca o grito por um toque — e o aviso chega no
// celular de todo mundo, menos no de quem apertou.
//
// Três decisões que vieram do bar dela, não de um manual:
//
// 1. QUALQUER LOGIN APERTA. "Às vezes estou na cozinha também, ou o
//    atendimento também." Quem termina o prato é quem está com a mão nele, não
//    quem tem o crachá certo. Então o botão aparece igual pros três.
//
// 2. O AVISO TAMBÉM APARECE NA TELA, não só como notificação. No iPhone o push
//    só funciona com o app instalado na tela inicial E com permissão dada — e
//    se faltar qualquer um dos dois, nada chega. Um sistema que troca o grito
//    por um silêncio é pior que o grito. Então quem está com o app aberto vê a
//    tarja, tenha push ou não.
//
// 3. "PEGUEI" TIRA O AVISO DE TODO MUNDO. Aviso que fica depois de resolvido é
//    aviso que se aprende a ignorar — e aí o próximo, o de verdade, também
//    passa batido.

// DE QUANTO EM QUANTO TEMPO O APP OLHA SE TEM PRATO PRONTO.
//
// Vinte segundos parecia barato até o teste mostrar o que significam: a tarja
// podia demorar vinte segundos pra aparecer, e prato quente não espera vinte
// segundos. Pra quem tem push, o aviso é instantâneo; a tarja é a rede pra quem
// NÃO tem — e rede lenta não segura ninguém.
//
// Dez segundos dobra a consulta e corta a espera pela metade. Em três aparelhos
// numa noite de seis horas dá uns 40 MB por mês de leitura — cabe, e é o preço
// de o aviso valer pra quem não ligou as notificações.
const POLL_MS = 10000;
// Fora da vista, mas lido por quem lê a tela (e achado pelo texto).
const SO_LEITOR = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };
const VISTOS = 'pdm_prontosVistos';

// Um bipe curto, feito na hora — sem arquivo pra baixar. No iPhone o som só sai
// depois que a pessoa tocou em alguma coisa na página (é regra do navegador,
// não defeito); por isso a tarja é a parte que SEMPRE funciona, e o som é o
// extra.
function bipar() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.connect(vol); vol.connect(ctx.destination);
    osc.frequency.value = 880;
    vol.gain.setValueAtTime(0.0001, ctx.currentTime);
    vol.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.01);
    vol.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.start(); osc.stop(ctx.currentTime + 0.5);
    setTimeout(() => { try { ctx.close(); } catch { /* ignora */ } }, 900);
  } catch { /* som é extra, nunca essencial */ }
}

const lerVistos = () => { try { return JSON.parse(localStorage.getItem(VISTOS) || '[]'); } catch { return []; } };
const salvarVistos = (ids) => { try { localStorage.setItem(VISTOS, JSON.stringify(ids.slice(0, 40))); } catch { /* ignora */ } };

// O BOTÃO EXISTE EM TODA TELA, MAS PEQUENO.
//
// Duas reclamações seguidas, e a segunda desfez a minha correção da primeira:
//
//   "Fica aparecendo em todas as telas, meio chato."
//   "Para mim o botão de avisar que o pedido está pronto sumiu de tudo."
//
// Na primeira eu escondi o botão e deixei só no Hoje. Errado por um detalhe
// que eu devia saber: o app LEMBRA a última aba. Ela não cai no Hoje, cai onde
// parou — e se parou no Abastecimento, nunca mais viu o botão.
//
// O meu teste não pegou porque navegador de teste não tem memória: ele sempre
// caía no Hoje. Usuário de verdade sempre tem memória. Teste que começa do zero
// mede um app que ninguém usa.
//
// A saída não era escolher ENTRE sempre e nunca: era o tamanho. O que
// incomodava era um bloco azul de largura inteira em cima de cada tela. Uma
// pastilha discreta, encostada na direita, fica sempre à mão e não rouba a
// tela de ninguém.
export default function PedidoPronto() {
  const [mesas, setMesas] = useState([]);
  const [pulseira, setPulseira] = useState(false);
  const [prontos, setProntos] = useState([]);
  const [abrindo, setAbrindo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const chavePush = useRef('');
  const primeiraVolta = useRef(true);

  // O LUGAR NA BARRA DE CIMA.
  //
  // A pastilha ocupava uma linha inteira em toda tela, no celular. Quem tem
  // barra de cima (o celular da dona e da gerente, a tela da equipe) deixa um
  // <div id="pp-slot"> nela, e o botão mora ali — um ícone do tamanho dos
  // vizinhos. Quando essa barra some (computador, com o menu fixo do lado), o
  // botão volta pra pastilha de sempre, porque em lugar nenhum ele não pode
  // ficar: "sumiu de tudo" já aconteceu uma vez.
  //
  // O botão vai SEMPRE pro lugar quando ele existe, mesmo escondido. Só assim o
  // ResizeObserver percebe a barra aparecendo e sumindo (um lugar vazio tem
  // tamanho zero nos dois casos, e aí ninguém avisa nada).
  const [slot, setSlot] = useState(null);
  const [slotVisivel, setSlotVisivel] = useState(false);
  useEffect(() => {
    const el = document.getElementById('pp-slot');
    if (!el) return undefined;
    setSlot(el);
    const ver = () => setSlotVisivel(el.getClientRects().length > 0 && el.offsetWidth > 0);
    ver();
    let ro;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(ver); ro.observe(el); }
    window.addEventListener('resize', ver);
    const t = setTimeout(ver, 50);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', ver); clearTimeout(t); };
  }, []);

  useEffect(() => { minhaChavePush().then((c) => { chavePush.current = c; }); }, []);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/pronto', { cache: 'no-store' });
      const j = await r.json();
      if (!j.ok) return;
      setMesas(j.mesas || []);
      setPulseira(j.modoComanda === 'pulseira');
      const lista = j.prontos || [];
      setProntos(lista);

      // Bipa só no que é NOVO pra este aparelho. Na primeira volta não bipa: o
      // app acabou de abrir, e tocar um alarme de algo que já estava ali é
      // assustar à toa.
      const vistos = lerVistos();
      const novos = lista.filter((x) => !vistos.includes(x.id));
      if (novos.length && !primeiraVolta.current) bipar();
      if (novos.length) salvarVistos([...novos.map((x) => x.id), ...vistos]);
      primeiraVolta.current = false;
    } catch { /* sem rede: a próxima volta pega */ }
  }, []);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, POLL_MS);
    // Voltar pro app conta como volta: se o celular estava no bolso, o
    // temporizador pode ter parado.
    const aoVoltar = () => { if (!document.hidden) carregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar); };
  }, [carregar]);

  const avisar = async (mesa) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/pronto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa, excluir: chavePush.current, ...(pulseira ? { pulseira: true } : {}) }),
      });
      const j = await r.json();
      if (!j.ok) { setMsg(j.erro || 'Não consegui avisar.'); return; }
      setProntos(j.prontos || []);
      // Marca como visto neste aparelho: quem avisou não precisa ver a própria
      // tarja piscando.
      salvarVistos([...(j.prontos || []).map((x) => x.id), ...lerVistos()]);
      setAbrindo(false);
      // HONESTIDADE SOBRE O QUE SAIU. Se nenhum celular recebeu, ela precisa
      // saber AGORA — senão confia no aviso, para de gritar, e o prato esfria.
      setMsg(j.repetido ? `${pulseira ? 'Essa pulseira' : 'Essa mesa'} já tinha sido avisada agora há pouco.`
        : j.enviados > 0 ? `Avisado — chegou em ${j.enviados} ${j.enviados === 1 ? 'celular' : 'celulares'}.`
        : 'Avisado na tela de quem está com o app aberto. Nenhum celular tem as notificações ligadas ainda.');
    } catch { setMsg('Sem conexão.'); }
    finally { setBusy(false); }
  };

  const peguei = async (id) => {
    setProntos((ps) => ps.filter((x) => x.id !== id)); // some na hora, sem esperar a rede
    try {
      await fetch('/api/pronto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'peguei', id }),
      });
    } catch { /* se falhar, a próxima volta traz de novo — melhor voltar que sumir errado */ }
  };

  const quando = (ts) => {
    const min = Math.floor((Date.now() - ts) / 60000);
    return min < 1 ? 'agora' : min === 1 ? 'faz 1 min' : `faz ${min} min`;
  };

  return (
    <>
      {/* AS TARJAS DO QUE ESTÁ PRONTO — a parte que sempre funciona. */}
      {prontos.map((x) => (
        <Card key={x.id} style={{ marginBottom: 10, padding: '12px 14px', borderColor: C.green, background: `color-mix(in srgb, ${C.green} 10%, ${C.panel})` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ color: C.green, display: 'flex' }}><Icone nome="prato" tam={24} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 900 }}>{x.pulseira ? 'Pulseira' : 'Mesa'} {x.mesa} pronta</div>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 1 }}>{quando(x.ts)}</div>
            </div>
            <Btn small kind="ok" onClick={() => peguei(x.id)}>Peguei</Btn>
          </div>
        </Card>
      ))}

      {/* O ÍCONE NA BARRA DE CIMA (quando ela existe). O texto "Pedido
          pronto" fica no botão, só que fora da vista: é o que o leitor de tela
          fala e o que o dedo da gente procura no teste. */}
      {slot && createPortal(
        <button onClick={() => { setAbrindo((a) => !a); setMsg(''); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* ignora */ } }}
          data-pronto-topo title="Avisar que um pedido está pronto" aria-pressed={abrindo}
          style={{ position: 'relative', background: abrindo ? C.accent : 'transparent', border: `1px solid ${abrindo ? C.accent : C.line}`, color: abrindo ? C.onAccent : C.accent, borderRadius: 10, padding: '7px 9px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icone nome="prato" tam={20} />
          <span style={SO_LEITOR}>Pedido pronto</span>
          {prontos.length > 0 && (
            <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 17, height: 17, borderRadius: 999, padding: '0 4px', boxSizing: 'border-box', background: C.green, color: '#052014', fontSize: 10.5, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{prontos.length}</span>
          )}
        </button>,
        slot,
      )}

      {/* A PASTILHA. Só quando não tem barra de cima pra morar (computador). */}
      {!abrindo ? (!slotVisivel && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button onClick={() => { setAbrindo(true); setMsg(''); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: `1px solid color-mix(in srgb, ${C.accent} 35%, ${C.panel})`, background: `color-mix(in srgb, ${C.accent} 8%, ${C.panel})`, color: C.accent, borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
            <Icone nome="prato" tam={16} />Pedido pronto
          </button>
        </div>
      )) : (
        <Card style={{ marginBottom: 14, padding: 14, borderColor: C.accent }}>
          <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 2 }}>{pulseira ? 'Qual pulseira saiu?' : 'Qual mesa saiu?'}</div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>Todo mundo recebe o aviso, menos tu que está apertando.</div>
          {mesas.length === 0 ? <Empty>{pulseira ? 'Nenhuma comanda aberta agora.' : 'Nenhuma mesa aberta agora.'}</Empty> : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              {mesas.map((m) => (
                <button key={m} onClick={() => avisar(m)} disabled={busy}
                  style={{ border: 'none', background: C.accent, color: C.onAccent, borderRadius: 999, minWidth: 52, padding: '12px 16px', fontSize: 17, fontWeight: 900, cursor: 'pointer' }}>
                  {m}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => setAbrindo(false)} style={{ background: 'none', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 13, fontWeight: 700, padding: '4px 0 0' }}>Cancelar</button>
        </Card>
      )}

      {msg && <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 12, lineHeight: 1.45 }}>{msg}</div>}
    </>
  );
}
