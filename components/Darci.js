'use client';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { C, Card, Btn, inputStyle } from './ui';
import MicBtn from './MicBtn';
import OndaDarci from './OndaDarci';
import { analisarBar, responder, temperar, interpretarComando, faz, lerVisto, marcarVisto, alertas, ATALHOS } from '../lib/darci';
import { podeOuvir, lerEscuta, salvarEscuta, temVoz, ehPt, ehMelhor, listarVozes, vozPadrao, lerTom, salvarTom, salvarVoz, lerNome, salvarNome, NOME_PADRAO, lerSotaque, salvarSotaque, falarTexto, pararFala, lerMotorVoz, salvarMotorVoz, vozExclusivaDisponivel, destravarAudio, prepararVoz, baixarPrefs, lerVozNome, vozEscolhidaFalta, testarVoz } from '../lib/darciVoz';
import useReservas from '../lib/useReservas';
import { resolverDarci, testarIA } from '../lib/perguntarDarci';
import CamposPedido, { podeGravarPedido } from './CamposPedido';
import RelatorioSemana from './RelatorioSemana';

// Tela cheia do Darci: a onda de voz dele, a conversa e os ajustes de voz.
// O cérebro (os números e as respostas) mora em lib/darci.js, e a voz em
// lib/darciVoz.js — os mesmos que o balão flutuante usa.
export default function Darci({ onAnotar, ...dados }) {
  const [pergunta, setPergunta] = useState('');
  const [conversa, setConversa] = useState([]); // { de:'karen'|'darci', texto }
  const [falando, setFalando] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [vozOk, setVozOk] = useState(false);
  const [vozes, setVozes] = useState([]);
  const [vozId, setVozId] = useState('');
  const [tom, setTom] = useState(0.7);
  const [nome, setNome] = useState(NOME_PADRAO); // como ele fala o nome dela
  const [sotaque, setSotaque] = useState('manezinho'); // jeito de falar
  const [motorVoz, setMotorVoz] = useState('exclusiva'); // 'exclusiva' (nuvem) | 'aparelho'
  const [vozNuvemOk, setVozNuvemOk] = useState(false); // tem serviço de voz ligado?
  const [verTodas, setVerTodas] = useState(false); // vozes de outros idiomas
  const [pedido, setPedido] = useState(null); // ordem entendida, esperando confirmação
  const [edit, setEdit] = useState({}); // campos da ordem, editáveis antes de gravar
  const [escutaOk, setEscutaOk] = useState(true); // este aparelho deixa escutar?
  const [escuta, setEscuta] = useState(false); // atender quando chamam pelo nome
  const [ia, setIa] = useState({ estado: 'vendo' }); // a IA responde mesmo? (testa de verdade)
  const [voz, setVoz] = useState({ estado: 'parado' }); // e a voz própria, sai som mesmo?
  useEffect(() => { setEscutaOk(podeOuvir()); setEscuta(lerEscuta()); }, []);
  const verIA = useCallback(() => {
    setIa({ estado: 'vendo' });
    testarIA().then(setIa).catch(() => setIa({ estado: 'erro', erro: 'Não consegui testar.' }));
  }, []);
  useEffect(() => { verIA(); }, [verIA]);
  const verVoz = useCallback(() => {
    setVoz({ estado: 'vendo' });
    testarVoz().then(setVoz).catch(() => setVoz({ estado: 'erro', erro: 'Não consegui testar a voz.' }));
  }, []);
  useEffect(() => { setEdit(pedido ? { ...pedido.dados } : {}); }, [pedido]);
  const podeGravar = podeGravarPedido(pedido, edit);
  const fimRef = useRef(null);
  const timerRef = useRef(null);
  const pedidoRef = useRef(0); // ignora a resposta que chega depois de outra pergunta

  // Até onde ela já foi informada. Fica fixo enquanto a tela está aberta (pra o
  // cartão não sumir no meio da leitura) e é marcado como visto poucos segundos
  // depois — assim, da próxima vez, ele conta só o que for novo mesmo.
  const [desdeMs] = useState(() => lerVisto());
  useEffect(() => { const t = setTimeout(() => marcarVisto(Date.now()), 4000); return () => clearTimeout(t); }, []);

  // As mesas reservadas entram no cérebro dele: é assim que ele cruza "sexta
  // tem mesa de 12" com "o gelo acaba quinta".
  const reservas = useReservas();
  const n = useMemo(() => analisarBar({ ...dados, reservas, desdeMs }), [dados, reservas, desdeMs]);

  const carregarVozes = useCallback(() => {
    const lista = listarVozes();
    if (!lista.length) return;
    setVozes(lista);
    // Sempre recalcula a melhor voz. O Edge só entrega as vozes "Natural"
    // (que vêm da internet) uns segundos depois de abrir — se a gente travasse
    // na primeira lista, ficaria pra sempre com a voz simples do aparelho,
    // mesmo com a boa já disponível. `vozPadrao` respeita a escolhida à mão.
    setVozId(vozPadrao(lista));
  }, []);

  useEffect(() => {
    const ok = temVoz();
    setVozOk(ok);
    setTom(lerTom());
    setNome(lerNome());
    setSotaque(lerSotaque());
    setMotorVoz(lerMotorVoz());
    prepararVoz(); // destrava o som no primeiro toque, seja qual for
    vozExclusivaDisponivel().then(setVozNuvemOk).catch(() => setVozNuvemOk(false));
    // Os ajustes ficam guardados no servidor: o que ela regulou no notebook
    // vale também no celular e no iPad, sem precisar refazer em cada um.
    baixarPrefs().then((mudou) => {
      if (!mudou) return;
      setTom(lerTom()); setNome(lerNome()); setSotaque(lerSotaque()); setMotorVoz(lerMotorVoz());
      carregarVozes();
    }).catch(() => { /* sem conexão: fica o do aparelho */ });
    if (!ok) return;
    carregarVozes();
    window.speechSynthesis.addEventListener?.('voiceschanged', carregarVozes);
    return () => {
      // Sai da tela mas continua falando: ela pode ir mexer no PicoOS ouvindo.
      window.speechSynthesis.removeEventListener?.('voiceschanged', carregarVozes);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [carregarVozes]);

  useEffect(() => { try { fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); } catch { /* ignora */ } }, [conversa]);

  const falar = useCallback((texto) => {
    destravarAudio(); // libera o som no iPhone (só vale se vier de um toque)
    falarTexto(texto, {
      vozId, tom, nome, sotaque,
      aoIniciar: () => setFalando(true),
      aoTerminar: () => { setFalando(false); carregarVozes(); },
    });
  }, [vozId, tom, nome, sotaque, carregarVozes]);

  const trocarVoz = (id) => {
    setVozId(id);
    // Guarda também o nome ("Microsoft Daniel") pra os outros aparelhos
    // conseguirem dizer qual voz ela escolheu, mesmo sem ter essa voz.
    const v = vozes.find((x) => x.voiceURI === id);
    salvarVoz(id, v ? v.name : '');
  };
  const trocarTom = (v) => { setTom(v); salvarTom(v); };
  const trocarNome = (v) => { setNome(v); salvarNome(v); };
  const trocarSotaque = (v) => {
    setSotaque(v); salvarSotaque(v);
    falarTexto(temperar('Ó, Karen. Assim tá bom pra ti?', v), { vozId, tom, nome, sotaque: v, aoIniciar: () => setFalando(true), aoTerminar: () => setFalando(false) });
  };

  const enviar = (texto) => {
    const q = String(texto || '').trim();
    if (!q || pensando) return;
    setConversa((c) => [...c, { de: 'karen', texto: q }]);
    setPergunta('');
    setPedido(null);
    // Ordem (lançar despesa, baixar estoque, anotar tarefa) espera confirmação;
    // pergunta segue direto pra resposta.
    if (onAnotar) {
      const cmd = interpretarComando(q, dados);
      if (cmd) { setPedido(cmd); return; }
    }
    setPensando(true);
    // A IA entende de qualquer jeito: se a frase for ORDEM, volta o pedido pra
    // ela confirmar; se for pergunta, volta a resposta. Sem IA (ou se falhar),
    // o cérebro daqui responde do mesmo jeito.
    const meu = ++pedidoRef.current;
    resolverDarci(q, n, sotaque, conversa, !!onAnotar).then(({ pedido: ordem, texto: resp }) => {
      if (meu !== pedidoRef.current) return; // ela já perguntou outra coisa
      setPensando(false);
      if (ordem) { setPedido(ordem); return; } // espera o confirmar dela
      setConversa((c) => [...c, { de: 'darci', texto: resp }]);
      falar(resp);
    });
  };

  const ativa = falando || pensando;
  const vozesPt = vozes.filter(ehPt);
  const vozesOutras = vozes.filter((v) => !ehPt(v));
  const semPt = vozesPt.length === 0;
  const vozFalta = vozOk && vozes.length > 0 && vozEscolhidaFalta(vozes);
  const vozNomeSalvo = vozFalta ? lerVozNome() : '';
  // Nomes repetidos (o iPhone lista a mesma voz em versão simples e melhorada):
  // numera pra dar pra testar cada uma.
  const rotuloVoz = (v) => {
    const iguais = vozes.filter((x) => x.name === v.name);
    const base = iguais.length < 2 ? v.name : `${v.name} ${iguais.indexOf(v) + 1}`;
    return ehMelhor(v) ? `${base} (melhorada)` : base;
  };

  return (
    <div>
      <style>{`
        @keyframes darci-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        .darci-bolha { animation: darci-fade .25s ease both; }
        .darci-pt { display:inline-block; width:5px; height:5px; border-radius:999px; background:${C.accent}; margin-right:4px; animation: darci-blink 1s infinite; }
        .darci-pt:nth-child(2){ animation-delay:.15s } .darci-pt:nth-child(3){ animation-delay:.3s }
        @keyframes darci-blink { 0%,100%{opacity:.25} 50%{opacity:1} }
      `}</style>

      <div style={{ textAlign: 'center', paddingTop: 6, marginBottom: 6 }}>
        {/* O painel do Darci: a onda de voz dele, viva. */}
        <div style={{
          textAlign: 'left', borderRadius: 20, padding: '16px 18px 12px', marginBottom: 4,
          background: 'radial-gradient(130% 110% at 85% 0%, #33203a 0%, #131832 46%, #070a15 100%)',
          border: '1px solid rgba(255,255,255,.09)', overflow: 'hidden',
        }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.18em', color: 'rgba(255,255,255,.55)' }}>DARCI</div>
          <div style={{ fontSize: 25, fontWeight: 800, color: '#7fd2ff', marginTop: 3, lineHeight: 1.1 }}>
            {pensando ? 'Pensando…' : falando ? 'Falando' : 'Pronto'}
          </div>
          <div style={{ margin: '10px -6px 0' }}><OndaDarci ativo={ativa} altura={132} /></div>
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,.45)', letterSpacing: '.06em' }}>teu sócio · manezinho da ilha</div>
        </div>
        {!vozOk && <div style={{ fontSize: 12, color: C.amber, marginTop: 8 }}>Neste aparelho a voz não funciona — ele responde escrito.</div>}

        {vozOk && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: C.faint, fontWeight: 700 }}>Voz</span>
              <select value={vozId} onChange={(e) => trocarVoz(e.target.value)}
                style={{ ...inputStyle, width: 'auto', maxWidth: 220, padding: '7px 10px', fontSize: 12.5 }}>
                {!vozes.length && <option value="">(nenhuma encontrada)</option>}
                {vozesPt.length > 0 && (
                  <optgroup label="Português">
                    {vozesPt.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{rotuloVoz(v)}</option>)}
                  </optgroup>
                )}
                {(verTodas || semPt) && vozesOutras.length > 0 && (
                  <optgroup label="Outros idiomas">
                    {vozesOutras.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{rotuloVoz(v)} ({v.lang})</option>)}
                  </optgroup>
                )}
              </select>
              <button onClick={() => falar('Ó, Karen. Sou o Darci, teu sócio aqui do Pico.')}
                style={{ background: 'none', border: `1px solid ${C.line}`, color: C.accent, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>testar</button>
            </div>

            {/* A voz escolhida no computador pode não existir aqui: voz da
                Microsoft é arquivo do Windows, o celular não tem. Avisa em vez
                de trocar calado — senão parece que o ajuste não pegou. */}
            {vozFalta && (
              <div style={{ maxWidth: 340, margin: '10px auto 0', background: C.panel2, border: `1px solid ${C.amber}`, borderRadius: 10, padding: '9px 12px', fontSize: 11.5, color: C.muted, lineHeight: 1.5, textAlign: 'left' }}>
                <b style={{ color: C.amber }}>Esta voz não existe neste aparelho.</b>{' '}
                {vozNomeSalvo ? <>Você escolheu <b>{vozNomeSalvo}</b> no computador — ela é um arquivo do Windows, e o celular não tem como baixar.</> : 'A voz que você escolheu em outro aparelho não está aqui.'}
                {' '}Por enquanto ele está falando com a voz deste aparelho.
                {vozNuvemOk
                  ? <> Pra ter a mesma voz em todos, escolhe <b>“A voz do Darci”</b> aqui embaixo.</>
                  : <> Pra ter a mesma voz em todos, dá pra ligar a voz própria dele — me pede que eu te explico.</>}
              </div>
            )}

            {/* Tom da voz: o iPhone não libera voz masculina pra apps, então
                abaixar o tom é o que deixa o Darci com voz de homem. */}
            <div style={{ maxWidth: 320, margin: '12px auto 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.faint, fontWeight: 700, marginBottom: 4 }}>
                <span>Tom da voz</span><span>{tom <= 0.72 ? 'grave' : tom >= 0.95 ? 'agudo' : 'médio'}</span>
              </div>
              <input type="range" min="0.5" max="1.2" step="0.02" value={tom}
                onChange={(e) => trocarTom(parseFloat(e.target.value))}
                onMouseUp={() => falar('Ó, Karen. Assim tá bom?')}
                onTouchEnd={() => falar('Ó, Karen. Assim tá bom?')}
                style={{ width: '100%', accentColor: C.accent }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: C.faint }}>
                <span>mais grave</span><span>mais fino</span>
              </div>
            </div>

            {/* A voz brasileira lê "Karen" como "Kerên". Escrevendo com acento
                ela acerta — e aqui a dona ajusta até ficar do jeito dela. */}
            <div style={{ maxWidth: 320, margin: '14px auto 0', textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: C.faint, fontWeight: 700, marginBottom: 4 }}>Como ele fala teu nome</div>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                <input value={nome} onChange={(e) => trocarNome(e.target.value)}
                  placeholder={NOME_PADRAO}
                  style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '9px 11px', fontSize: 13.5 }} />
                <button onClick={() => falar('Ó, Karen. Falei teu nome certo agora?')}
                  style={{ background: 'none', border: `1px solid ${C.line}`, color: C.accent, borderRadius: 999, padding: '8px 13px', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>ouvir</button>
              </div>
              <div style={{ fontSize: 10.5, color: C.faint, marginTop: 5, lineHeight: 1.45 }}>
                Escreve do jeito que soa: <b>Káren</b>, <b>Kárem</b>, <b>Cáren</b>… toca em “ouvir” até acertar.
              </div>
            </div>

            {/* Me chama pelo nome: o balão fica de ouvido em pé e acorda no
                "Darci". Só onde o navegador deixa escutar (não vale no iPhone). */}
            {escutaOk && (
              <div style={{ maxWidth: 320, margin: '14px auto 0', textAlign: 'left' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                  <input type="checkbox" checked={escuta} onChange={(e) => { setEscuta(e.target.checked); salvarEscuta(e.target.checked); }}
                    style={{ width: 19, height: 19, marginTop: 1, accentColor: C.accent, flexShrink: 0 }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: C.text }}>Atender quando eu chamar “Darci”</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: C.faint, lineHeight: 1.45, marginTop: 2 }}>
                      O microfone fica aberto esperando o nome. Dá pra emendar a pergunta (“Darci, quanto entrou hoje?”) ou só chamar e falar depois. Gasta mais bateria — no notebook do balcão vale a pena.
                    </span>
                  </span>
                </label>
              </div>
            )}

            {/* Como ele entende: com IA ele lê a pergunta escrita de qualquer
                jeito; sem ela, é por palavra-chave, que também funciona. */}
            <div style={{ maxWidth: 320, margin: '14px auto 0', textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: C.faint, fontWeight: 700, marginBottom: 5 }}>Como ele entende</div>
              <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5 }}>
                {ia.estado === 'vendo' ? 'Testando…'
                  : ia.estado === 'ok' ? (
                    <>Com <b style={{ color: C.green }}>IA ligada</b>: pode perguntar do teu jeito, com as tuas palavras. Os números continuam saindo do PicoOS — ele não inventa.</>
                  ) : ia.estado === 'sem-chave' && ia.onde ? (
                    // Ela já apertou "testar": aqui o texto genérico atrapalha.
                    // O que ela precisa saber é que o SERVIDOR não vê chave
                    // nenhuma — e de qual publicação ele está falando.
                    <>
                      <b style={{ color: C.red }}>Este site não está enxergando chave nenhuma.</b> Ou ela foi salva noutro
                      projeto da Vercel, ou este projeto ainda não foi republicado depois de salvar. Enquanto isso ele
                      responde por palavra-chave, igual antes.
                    </>
                  ) : ia.estado === 'sem-chave' ? (
                    <>Sem IA: ele entende por palavra-chave, então funciona melhor com perguntas parecidas com os atalhos aqui embaixo. Pra ele entender qualquer jeito de falar, me pede que eu te explico o passo a passo.</>
                  ) : (
                    <>
                      <b style={{ color: C.red }}>A IA está configurada, mas não respondeu.</b> Enquanto isso ele responde
                      por palavra-chave, igual antes — nada quebrou.
                      <span style={{ display: 'block', marginTop: 6, color: C.text }}>{ia.erro}</span>
                      {ia.sugestao ? <span style={{ display: 'block', marginTop: 5, color: C.amber }}>{ia.sugestao}</span> : null}
                    </>
                  )}
              </div>

              {/* Os degraus do teste: dá pra ver EM QUAL a coisa parou. */}
              {Array.isArray(ia.passos) && ia.passos.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  {ia.passos.map((p, i) => (
                    <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', padding: '3px 0' }}>
                      <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 900, color: p.ok ? C.green : C.red }}>{p.ok ? '✓' : '✕'}</span>
                      <span style={{ minWidth: 0, fontSize: 11, color: C.muted, lineHeight: 1.45 }}>
                        <b style={{ color: C.text }}>{p.nome}</b> — {p.detalhe}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <button onClick={verIA} disabled={ia.estado === 'vendo'} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 11.5, fontWeight: 800, padding: '7px 0 0', cursor: 'pointer' }}>
                {ia.estado === 'vendo' ? 'testando…' : 'testar a IA agora'}
              </button>
              {/* Qual publicação está respondendo. É o que resolve a confusão
                  de ter o mesmo app em mais de um projeto na Vercel. */}
              {ia.onde ? (
                <div style={{ marginTop: 8, fontSize: 10.5, color: C.faint, lineHeight: 1.5, wordBreak: 'break-word' }}>
                  quem respondeu: <b style={{ color: C.muted }}>{ia.onde.publicacao}</b>
                  {ia.onde.versao ? ` · versão ${ia.onde.versao}` : ''}<br />
                  chave da Anthropic aqui dentro: <b style={{ color: ia.onde.temAnthropic ? C.green : C.red }}>{ia.onde.temAnthropic ? 'sim' : 'NÃO'}</b>
                  {' · '}chave da OpenAI: <b style={{ color: ia.onde.temOpenai ? C.green : C.muted }}>{ia.onde.temOpenai ? 'sim' : 'não'}</b>
                </div>
              ) : null}

              {/* O detalhe técnico fica escondido: não serve pra ela, serve pra
                  me mandar quando a mensagem de cima não for suficiente. */}
              {ia.estado === 'erro' && ia.cru ? (
                <details style={{ marginTop: 4 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 11, color: C.faint }}>detalhe técnico (pra me mandar)</summary>
                  <div style={{ fontSize: 10.5, color: C.faint, marginTop: 4, lineHeight: 1.5, wordBreak: 'break-word' }}>
                    motor {ia.motor || '—'} · modelo {ia.modelo || '—'} · status {ia.status || '—'}<br />{ia.cru}
                  </div>
                </details>
              ) : null}
            </div>

            {/* A voz do Darci: a dele mesmo (nuvem) ou a de fábrica do aparelho.
                Só aparece a escolha quando o serviço de voz está configurado. */}
            <div style={{ maxWidth: 320, margin: '14px auto 0', textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: C.faint, fontWeight: 700, marginBottom: 5 }}>A voz</div>
              {vozNuvemOk ? (
                <>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[['exclusiva', 'A voz do Darci'], ['aparelho', 'Voz do aparelho']].map(([v, rot]) => (
                      <button key={v} onClick={() => { destravarAudio(); setMotorVoz(v); salvarMotorVoz(v); falarTexto(temperar('Ó, Karen. É assim que eu falo.', sotaque), { vozId, tom, nome, sotaque, aoIniciar: () => setFalando(true), aoTerminar: () => setFalando(false) }); }} style={{
                        flex: 1, borderRadius: 999, padding: '8px 6px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
                        border: `1px solid ${motorVoz === v ? C.accent : C.line}`,
                        background: motorVoz === v ? C.accent : 'transparent',
                        color: motorVoz === v ? C.onAccent : C.muted,
                      }}>{rot}</button>
                    ))}
                  </div>
                  <div style={{ fontSize: 10.5, color: C.faint, marginTop: 5, lineHeight: 1.45 }}>
                    A <b>voz do Darci</b> vem da internet e é a mesma no celular, no iPad e no notebook. Sem sinal, ele volta sozinho pra voz do aparelho.
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 10.5, color: C.faint, lineHeight: 1.45 }}>
                  Hoje ele usa a <b>voz de fábrica do aparelho</b>. Dá pra dar uma voz só dele (a mesma em todos os aparelhos, falando português direito) — é ligar um serviço de voz nas configurações do site. Me pede que eu te explico o passo a passo.
                </div>
              )}

              {/* Mesma ideia do teste da IA: chave de voz existindo mas
                  recusada dava voz do aparelho em silêncio. Aqui ela vê. */}
              {voz.estado === 'erro' && (
                <div style={{ fontSize: 11, color: C.text, marginTop: 7, lineHeight: 1.5 }}>
                  <b style={{ color: C.red }}>A voz está configurada, mas não saiu som.</b>
                  <span style={{ display: 'block', marginTop: 4 }}>{voz.erro}</span>
                </div>
              )}
              {voz.estado === 'ok' && (
                <div style={{ fontSize: 11, color: C.green, marginTop: 7, fontWeight: 700 }}>
                  Voz própria funcionando{voz.motor ? ` (${voz.motor}${voz.ms ? `, ${voz.ms}ms` : ''})` : ''}.
                </div>
              )}
              <button onClick={verVoz} disabled={voz.estado === 'vendo'} style={{ background: 'none', border: 'none', color: C.accent, fontSize: 11.5, fontWeight: 800, padding: '7px 0 0', cursor: 'pointer' }}>
                {voz.estado === 'vendo' ? 'testando…' : 'testar a voz agora'}
              </button>
              {voz.onde ? (
                <div style={{ fontSize: 10.5, color: C.faint, lineHeight: 1.5, wordBreak: 'break-word' }}>
                  quem respondeu: <b style={{ color: C.muted }}>{voz.onde.publicacao}</b><br />
                  Azure: <b style={{ color: voz.onde.temAzure ? C.green : C.red }}>{voz.onde.temAzure ? `sim (${voz.onde.regiao}, ${voz.onde.voz})` : voz.onde.azureSoChave ? 'FALTA A REGIÃO' : 'não'}</b>
                  {' · '}ElevenLabs: {voz.onde.temEleven ? 'sim' : 'não'} · OpenAI: {voz.onde.temOpenai ? 'sim' : 'não'}
                </div>
              ) : null}
              {voz.estado === 'erro' && voz.cru ? (
                <details style={{ marginTop: 4 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 11, color: C.faint }}>detalhe técnico (pra me mandar)</summary>
                  <div style={{ fontSize: 10.5, color: C.faint, marginTop: 4, lineHeight: 1.5, wordBreak: 'break-word' }}>{voz.cru}</div>
                </details>
              ) : null}
            </div>

            {/* Quanto de ilha ele põe na fala. O conteúdo é o mesmo — muda o jeito. */}
            <div style={{ maxWidth: 320, margin: '14px auto 0', textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: C.faint, fontWeight: 700, marginBottom: 5 }}>Jeito de falar</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {[['leve', 'Leve'], ['manezinho', 'Manezinho'], ['carregado', 'Carregado']].map(([v, rot]) => (
                  <button key={v} onClick={() => trocarSotaque(v)} style={{
                    flex: 1, borderRadius: 999, padding: '8px 6px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
                    border: `1px solid ${sotaque === v ? C.accent : C.line}`,
                    background: sotaque === v ? C.accent : 'transparent',
                    color: sotaque === v ? C.onAccent : C.muted,
                  }}>{rot}</button>
                ))}
              </div>
              <div style={{ fontSize: 10.5, color: C.faint, marginTop: 5, lineHeight: 1.45 }}>
                <b>Leve</b>: português certinho. <b>Manezinho</b>: o jeito da ilha, com “tá”, “pra”, “ó”. <b>Carregado</b>: mais o chiado do manezinho na voz — só na fala, na tela continua escrito certo.
              </div>
            </div>

            <div style={{ fontSize: 11, color: C.faint, marginTop: 8, lineHeight: 1.45, maxWidth: 380, margin: '8px auto 0' }}>
              O iPhone não libera pra apps as vozes que você baixa em Acessibilidade (nem as da Siri) — só estas. Por isso o tom é regulável aqui.
              {' '}<b>Quer voz melhor?</b> No notebook, abre o PicoOS no <b>Microsoft Edge</b>: lá aparecem as vozes “Natural” da Microsoft (a masculina é a <b>Antônio</b>), que falam português bem mais claro. Aqui na lista elas vêm marcadas como <i>melhorada</i>.
              {vozesOutras.length > 0 && !semPt && (
                <>{' '}<button onClick={() => setVerTodas((v) => !v)}
                  style={{ background: 'none', border: 'none', color: C.accent, cursor: 'pointer', fontSize: 11, fontWeight: 700, padding: 0 }}>
                  {verTodas ? 'esconder outros idiomas' : 'ver outros idiomas'}
                </button></>
              )}
            </div>
          </div>
        )}
      </div>

      {/* O RELATÓRIO DA SEMANA: o Darci lendo a semana como um CEO. Fica
          fechado até ela tocar — abrir esta tela não gasta IA sozinho. */}
      <RelatorioSemana />

      {/* O que precisa de atenção agora. Vem antes de tudo porque é o motivo
          de ela ter aberto o app — conta vencida, salário, estoque no fim. */}
      {(() => {
        const avisos = alertas(n);
        if (!avisos.length) return null;
        return (
          <Card style={{ margin: '16px 0 0', borderColor: avisos.some((a) => a.nivel === 'urgente') ? C.red : C.accent }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 8 }}>O que eu olharia agora</div>
            {avisos.map((av) => {
              const cor = av.nivel === 'urgente' ? C.red : av.nivel === 'atencao' ? C.amber : C.accent2;
              return (
                <button key={av.id} onClick={() => enviar(av.pergunta)} style={{
                  display: 'flex', gap: 10, alignItems: 'flex-start', width: '100%', textAlign: 'left',
                  background: 'none', border: 'none', borderTop: `1px solid ${C.hair}`, padding: '9px 0 8px', cursor: 'pointer',
                }}>
                  <span style={{ width: 9, height: 9, borderRadius: 999, background: cor, flexShrink: 0, marginTop: 5 }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: C.text, lineHeight: 1.35 }}>
                      {av.titulo}{av.valor ? <span style={{ color: cor }}> — {av.valor}</span> : null}
                    </span>
                    <span style={{ display: 'block', fontSize: 12, color: C.faint, lineHeight: 1.45, marginTop: 2 }}>{av.detalhe}</span>
                  </span>
                </button>
              );
            })}
            <div style={{ fontSize: 11.5, color: C.faint, marginTop: 9 }}>Toca num aviso que eu explico esse em voz alta.</div>
          </Card>
        );
      })()}

      {/* O que mudou desde a última visita — é isso que mantém ela atualizada
          sem precisar perguntar nada. */}
      {n.novidades.length > 0 && (
        <Card style={{ margin: '16px 0 0', borderColor: C.accent }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: C.text }}>O que mudou</span>
            <span style={{ fontSize: 11.5, color: C.faint }}>desde {faz(desdeMs)}</span>
          </div>
          {n.novidades.map((linha, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13.5, color: C.muted, lineHeight: 1.5, marginBottom: 5 }}>
              <span style={{ color: C.accent, fontWeight: 800 }}>·</span><span>{linha}</span>
            </div>
          ))}
          <div style={{ marginTop: 10 }}>
            <Btn small onClick={() => enviar('O que mudou?')}>Me conta em voz alta</Btn>
          </div>
        </Card>
      )}

      {conversa.length === 0 ? (
        <Card style={{ margin: '16px 0 14px', borderColor: C.accent }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 6 }}>Bora começar pelo briefing</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 12 }}>
            Toca aí embaixo que eu te conto em voz alta como está o bar: ontem, o mês, o fiado, o estoque e o que tu tem que fazer primeiro.
          </div>
          <Btn onClick={() => enviar('Briefing do dia')}>Ouvir o briefing do dia</Btn>
        </Card>
      ) : (
        <div style={{ margin: '16px 0 14px' }}>
          {conversa.map((m, i) => (
            <div key={i} className="darci-bolha" style={{ display: 'flex', justifyContent: m.de === 'karen' ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
              <div style={{
                maxWidth: '88%', borderRadius: 16, padding: '11px 14px', fontSize: 14, lineHeight: 1.5,
                background: m.de === 'karen' ? C.accent : C.panel,
                color: m.de === 'karen' ? C.onAccent : C.text,
                border: m.de === 'karen' ? 'none' : `1px solid ${C.cardBorder}`,
                fontWeight: m.de === 'karen' ? 700 : 400,
              }}>
                {m.de === 'darci' && <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.10em', color: C.accent, marginBottom: 5 }}>DARCI</div>}
                {m.texto}
                {m.de === 'darci' && vozOk && (
                  <button onClick={() => falar(m.texto)} style={{ display: 'block', marginTop: 8, background: 'none', border: 'none', color: C.accent, cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: 0 }}>ouvir de novo</button>
                )}
              </div>
            </div>
          ))}
          {pensando && (
            <div className="darci-bolha" style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div style={{ borderRadius: 16, padding: '12px 16px', background: C.panel, border: `1px solid ${C.cardBorder}` }}>
                <span className="darci-pt" /><span className="darci-pt" /><span className="darci-pt" />
              </div>
            </div>
          )}
          <div ref={fimRef} />
        </div>
      )}

      {falando && (
        <div style={{ marginBottom: 10 }}>
          <Btn kind="danger" small onClick={() => { pararFala(); setFalando(false); }}>Parar de falar</Btn>
        </div>
      )}

      {/* O que ele entendeu, em campos que dá pra corrigir antes de gravar. */}
      {pedido && (
        <Card style={{ marginBottom: 14, borderColor: C.accent }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: C.accent, letterSpacing: '.06em', marginBottom: 8 }}>{(pedido.titulo || 'Confirma?').toUpperCase()}</div>
          <CamposPedido pedido={pedido} edit={edit} setEdit={setEdit} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn onClick={async () => {
              if (!podeGravar) return;
              const feito = await onAnotar({ ...pedido, dados: { ...pedido.dados, ...edit } });
              setPedido(null);
              const msg = feito && feito.ok ? (feito.msg || 'Feito.') : (feito && feito.erro) || 'Não consegui gravar.';
              setConversa((c) => [...c, { de: 'darci', texto: msg }]);
              falar(msg);
            }}>Confirmar</Btn>
            <Btn kind="ghost" onClick={() => setPedido(null)}>Cancelar</Btn>
          </div>
          {!podeGravar && <div style={{ fontSize: 12, color: C.amber, marginTop: 9 }}>Falta completar aí em cima pra eu poder gravar.</div>}
        </Card>
      )}

      <Card style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') enviar(pergunta); }}
            placeholder="Pergunta ou manda anotar… (ex.: lança 50 de gelo)"
            style={{ ...inputStyle, flex: 1, minWidth: 0 }}
          />
          <MicBtn value={pergunta} onChange={setPergunta} />
          <Btn onClick={() => enviar(pergunta)}>Perguntar</Btn>
        </div>
        {/* iPhone não deixa o site escutar. O microfone do teclado resolve — e é
            melhor dizer isso do que deixar ela falando com a tela. */}
        {!escutaOk && (
          <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.45, marginTop: 8 }}>
            Neste aparelho eu não escuto direto. Toca no campo acima e usa o <b style={{ color: C.text }}>microfone do teclado</b> — dá no mesmo, e eu respondo em voz alta.
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 12 }}>
          {ATALHOS.map((a) => (
            <button key={a} onClick={() => enviar(a)} style={{
              border: `1px solid ${C.line}`, background: 'transparent', color: C.muted, borderRadius: 999,
              padding: '7px 13px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
            }}>{a}</button>
          ))}
        </div>
      </Card>

      <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.5 }}>
        O Darci só fala do que está registrado no PicoOS. Se um número parecer estranho, provavelmente falta lançar alguma coisa.
      </div>
    </div>
  );
}
