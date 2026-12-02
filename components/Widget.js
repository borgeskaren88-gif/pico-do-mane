'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { C, Card, Btn, PageTitle, SecTitle, inputStyle } from './ui';

// Monta o script do Scriptable com o link já embutido, pra dona só copiar e colar.
function montarScript(url) {
  return `// PicoOS — Caixa de ontem + Fiado + Estoque
const URL = "${url}";
let r;
try {
  const req = new Request(URL + (URL.includes("?") ? "&" : "?") + "_=" + Date.now());
  req.headers = { "Cache-Control": "no-store" };
  r = await req.loadJSON();
} catch (e) { r = null; }
const w = new ListWidget();
w.backgroundColor = new Color("#0A1220");
w.setPadding(14, 14, 14, 14);
const t = w.addText("PICO DO MANÉ");
t.font = Font.mediumSystemFont(10); t.textColor = new Color("#7AA2FF");
w.addSpacer(6);
if (!r || !r.ok) {
  const e = w.addText("Sem dados agora"); e.font = Font.systemFont(12); e.textColor = new Color("#9AA7BD");
} else {
  const o = r.ontem || {};
  const cx = w.addText(o.caixaBRL || "R$ 0,00");
  cx.font = Font.boldSystemFont(22); cx.textColor = Color.white();
  const sub = w.addText("entrou no caixa ontem");
  sub.font = Font.systemFont(9); sub.textColor = new Color("#9AA7BD");
  w.addSpacer(5);
  const fi = w.addText("Fiado de ontem: " + (o.fiadoBRL || "R$ 0,00"));
  fi.font = Font.systemFont(10); fi.textColor = new Color("#ECB24A");
  w.addSpacer(3);
  const tt = w.addText("Total do dia: " + (o.totalBRL || o.caixaBRL || "R$ 0,00"));
  tt.font = Font.boldSystemFont(11); tt.textColor = new Color("#5BBF8A");
  w.addSpacer(8);
  const eb = r.estoqueBaixo || { quantidade: 0, itens: [] };
  if (eb.quantidade > 0) {
    const e = w.addText("⚠️ " + eb.quantidade + " acabando");
    e.font = Font.mediumSystemFont(11); e.textColor = new Color("#F0A93B");
    const n = w.addText(eb.itens.join(", "));
    n.font = Font.systemFont(9); n.textColor = new Color("#9AA7BD"); n.lineLimit = 2;
  } else {
    const e = w.addText("estoque ok ✓"); e.font = Font.systemFont(10); e.textColor = new Color("#5BBF8A");
  }
}
w.addSpacer();
Script.setWidget(w);
w.presentSmall();
Script.complete();`;
}

// O script do widget da AGENDA: os próximos dias, com a cor de cada tipo.
// Sem crases e sem "${": ele vive dentro de um texto do app.
function montarScriptAgenda(url) {
  return `// PicoOS — Agenda
const URL = "${url}";
let r;
try {
  const req = new Request(URL + (URL.includes("?") ? "&" : "?") + "_=" + Date.now());
  req.headers = { "Cache-Control": "no-store" };
  r = await req.loadJSON();
} catch (e) { r = null; }
const fam = config.widgetFamily || "medium";
const max = fam === "small" ? 3 : fam === "large" ? 10 : 5;
const w = new ListWidget();
w.backgroundColor = new Color("#0A1220");
w.setPadding(12, 14, 12, 14);
const cab = w.addText("AGENDA");
cab.font = Font.mediumSystemFont(10); cab.textColor = new Color("#7AA2FF");
w.addSpacer(5);
const COR = { compromisso: "#E8EEFA", reserva: "#7AA2FF", tarefa: "#5BBF8A", boleto: "#ECB24A" };
const SEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function partes(iso) { const p = iso.split("-"); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
function rotulo(iso, hoje) {
  const dias = Math.round((partes(iso) - partes(hoje)) / 86400000);
  if (dias <= 0) return "Hoje";
  if (dias === 1) return "Amanhã";
  const d = partes(iso);
  return SEM[d.getDay()] + " " + d.getDate();
}
if (!r || !r.ok || !r.agenda) {
  const e = w.addText("Sem dados agora"); e.font = Font.systemFont(12); e.textColor = new Color("#9AA7BD");
} else if (!r.agenda.eventos.length) {
  const e = w.addText("Nada marcado nos próximos dias ✓"); e.font = Font.systemFont(12); e.textColor = new Color("#5BBF8A");
} else {
  const lista = r.agenda.eventos.slice(0, max);
  for (const ev of lista) {
    const linha = w.addStack();
    linha.centerAlignContent();
    const quando = linha.addText(rotulo(ev.data, r.agenda.hoje) + (ev.hora ? " " + ev.hora : ""));
    quando.font = Font.mediumSystemFont(10); quando.textColor = new Color(COR[ev.tipo] || "#E8EEFA");
    quando.lineLimit = 1;
    linha.addSpacer(6);
    const t = linha.addText(ev.titulo + (ev.ate ? " (até " + rotulo(ev.ate, r.agenda.hoje) + ")" : ""));
    t.font = Font.systemFont(11); t.textColor = Color.white(); t.lineLimit = fam === "small" ? 2 : 1;
    w.addSpacer(3);
  }
  const mais = r.agenda.total - lista.length;
  if (mais > 0) { const m = w.addText("+ " + mais + " nos próximos dias"); m.font = Font.systemFont(9); m.textColor = new Color("#9AA7BD"); }
}
w.addSpacer();
Script.setWidget(w);
if (!config.runsInWidget) w.presentMedium();
Script.complete();`;
}

export default function Widget() {
  const [url, setUrl] = useState('');
  const [dados, setDados] = useState(null);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/widget/link', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok && j.url) {
        setUrl(j.url);
        // Busca a prévia com "anti-cache" (_=agora) pra nunca pegar uma cópia
        // velha — senão o número do estoque/caixa fica preso num valor antigo.
        try { const busta = j.url + (j.url.includes('?') ? '&' : '?') + '_=' + Date.now(); const rd = await fetch(busta, { cache: 'no-store' }); const jd = await rd.json(); if (jd.ok) setDados(jd); } catch { /* ignora */ }
      } else setErro('Não consegui gerar o link.');
    } catch { setErro('Sem conexão.'); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const copiar = async (texto, oque) => {
    try { await navigator.clipboard.writeText(texto); setMsg(oque + ' copiado!'); setTimeout(() => setMsg(''), 3000); }
    catch { setMsg('Não consegui copiar. Selecione e copie manualmente abaixo.'); }
  };

  const script = url ? montarScript(url) : '';
  const scriptAgenda = url ? montarScriptAgenda(url) : '';
  const ag = dados && dados.ok && dados.agenda ? dados.agenda : null;

  return (
    <div>
      <PageTitle sub="Quadrinhos na tela inicial: o caixa de ontem, o fiado, o estoque e a tua agenda">Widget na tela inicial</PageTitle>

      <Card style={{ marginBottom: 14, background: C.panel2 }}>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55 }}>
          O iPhone não deixa um app web (como o PicoOS) criar widget sozinho. Mas com o app grátis <b style={{ color: C.text }}>Scriptable</b> dá pra ter um widget de verdade na tela inicial, puxando os seus números. É uma configuração de uma vez só — o passo a passo está aqui embaixo.
        </div>
      </Card>

      {/* Prévia de como vai ficar (com os dados de agora). */}
      {dados && dados.ok && (
        <Card style={{ marginBottom: 14 }}>
          <SecTitle>Prévia (dados de agora)</SecTitle>
          <div style={{ marginTop: 8, background: '#0A1220', borderRadius: 16, padding: 16, maxWidth: 200 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#7AA2FF', letterSpacing: '.08em' }}>PICO DO MANÉ</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#fff', marginTop: 6, lineHeight: 1 }}>{dados.ontem?.caixaBRL || 'R$ 0,00'}</div>
            <div style={{ fontSize: 10, color: '#9AA7BD' }}>entrou no caixa ontem</div>
            <div style={{ fontSize: 10, color: '#ECB24A', marginTop: 4 }}>Fiado de ontem: {dados.ontem?.fiadoBRL || 'R$ 0,00'}</div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#5BBF8A', marginTop: 2 }}>Total do dia: {dados.ontem?.totalBRL || dados.ontem?.caixaBRL || 'R$ 0,00'}</div>
            <div style={{ marginTop: 10 }}>
              {dados.estoqueBaixo.quantidade > 0 ? (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#F0A93B' }}>⚠️ {dados.estoqueBaixo.quantidade} acabando</div>
                  <div style={{ fontSize: 9, color: '#9AA7BD' }}>{dados.estoqueBaixo.itens.join(', ')}</div>
                </>
              ) : <div style={{ fontSize: 10, color: '#5BBF8A' }}>estoque ok ✓</div>}
            </div>
          </div>
          {dados.atualizado && (
            <div style={{ fontSize: 11, color: C.faint, marginTop: 10 }}>
              Lido do servidor às <b style={{ color: C.muted }}>{(() => { try { return new Date(dados.atualizado).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' }); } catch { return '—'; } })()}</b> — toque no ⟳ e veja se essa hora muda.
            </div>
          )}
        </Card>
      )}

      {erro && <div style={{ fontSize: 13, color: C.amber, marginBottom: 12 }}>{erro}</div>}

      {/* Passo a passo. */}
      <Card style={{ marginBottom: 14, borderColor: C.accent }}>
        <SecTitle>Como colocar na tela inicial</SecTitle>
        <ol style={{ margin: '8px 0 0', paddingLeft: 20, fontSize: 14, color: C.muted, lineHeight: 1.7 }}>
          <li>Baixe o app grátis <b style={{ color: C.text }}>Scriptable</b> na App Store</li>
          <li>Abra o Scriptable → toque em <b style={{ color: C.text }}>➕</b> (novo script)</li>
          <li>Toque em <b style={{ color: C.text }}>“Copiar o script”</b> aqui embaixo e <b>cole</b> lá dentro</li>
          <li>Dê um nome (ex.: <b style={{ color: C.text }}>PicoOS</b>) e toque em <b style={{ color: C.text }}>Concluir</b></li>
          <li>Vá pra tela inicial → segure num espaço vazio → <b style={{ color: C.text }}>➕</b> no canto → procure <b style={{ color: C.text }}>Scriptable</b> → escolha o widget <b>pequeno</b> → Adicionar</li>
          <li>Segure no widget → <b style={{ color: C.text }}>Editar Widget</b> → em “Script” escolha <b style={{ color: C.text }}>PicoOS</b></li>
        </ol>
        <div style={{ fontSize: 12, color: C.faint, marginTop: 10 }}>Pronto! Ele atualiza sozinho ao longo do dia.</div>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SecTitle>O script</SecTitle>
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Btn onClick={() => copiar(script, 'Script')} disabled={!script}>Copiar o script</Btn>
          <Btn kind="ghost" onClick={() => copiar(url, 'Link')} disabled={!url}>Copiar só o link</Btn>
        </div>
        {msg && <div style={{ marginTop: 10, fontSize: 13, color: C.accent }}>{msg}</div>}
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: C.muted, fontWeight: 600 }}>Ver o script</summary>
          <textarea readOnly value={script} style={{ ...inputStyle, marginTop: 10, height: 200, fontSize: 11, fontFamily: 'monospace', whiteSpace: 'pre' }} />
        </details>
        <div style={{ fontSize: 12, color: C.faint, marginTop: 10, lineHeight: 1.5 }}>Esse link é <b>só seu</b> e mostra apenas leitura (faturamento e estoque). Não compartilhe — quem tiver o link vê esses números.</div>
      </Card>

      {/* O WIDGET DA AGENDA: os próximos 7 dias, num quadrinho à parte. */}
      <Card data-widget-agenda style={{ marginTop: 6, marginBottom: 14, borderColor: C.accent }}>
        <SecTitle>Widget da agenda</SecTitle>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginTop: 6 }}>
          Os teus compromissos, as mesas reservadas, as tarefas e os boletos que vencem nos <b style={{ color: C.text }}>próximos 7 dias</b>, num quadrinho na tela inicial. O que já foi riscado some. A agenda do Google não entra aqui.
        </div>
        {ag && (
          <div data-previa-agenda style={{ marginTop: 10, background: '#0A1220', borderRadius: 16, padding: 14, maxWidth: 340 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#7AA2FF', letterSpacing: '.08em', marginBottom: 6 }}>AGENDA</div>
            {ag.eventos.length === 0 ? (
              <div style={{ fontSize: 12, color: '#5BBF8A' }}>Nada marcado nos próximos dias ✓</div>
            ) : ag.eventos.slice(0, 5).map((ev, i) => {
              const COR = { compromisso: '#E8EEFA', reserva: '#7AA2FF', tarefa: '#5BBF8A', boleto: '#ECB24A' };
              const d = new Date(`${ev.data}T12:00:00`);
              const dias = Math.round((new Date(`${ev.data}T12:00:00`) - new Date(`${ag.hoje}T12:00:00`)) / 86400000);
              const quando = dias <= 0 ? 'Hoje' : dias === 1 ? 'Amanhã' : `${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()]} ${d.getDate()}`;
              return (
                <div key={i} data-previa-evento={ev.tipo} style={{ display: 'flex', gap: 8, fontSize: 11, marginBottom: 3 }}>
                  <span style={{ color: COR[ev.tipo] || '#E8EEFA', fontWeight: 700, minWidth: 64 }}>{quando}{ev.hora ? ` ${ev.hora}` : ''}</span>
                  <span style={{ color: '#fff', overflowWrap: 'anywhere' }}>{ev.titulo}</span>
                </div>
              );
            })}
            {ag.total > 5 && <div style={{ fontSize: 9, color: '#9AA7BD', marginTop: 4 }}>+ {ag.total - 5} nos próximos dias</div>}
          </div>
        )}
        <ol style={{ margin: '12px 0 0', paddingLeft: 20, fontSize: 14, color: C.muted, lineHeight: 1.7 }}>
          <li>Se ainda não tem, baixe o app grátis <b style={{ color: C.text }}>Scriptable</b> na App Store</li>
          <li>No Scriptable, toque em <b style={{ color: C.text }}>➕</b> (novo script) e <b>cole</b> o script da agenda (botão abaixo)</li>
          <li>Dê o nome <b style={{ color: C.text }}>PicoOS Agenda</b> e toque em <b style={{ color: C.text }}>Concluir</b></li>
          <li>Na tela inicial: segure num espaço vazio → <b style={{ color: C.text }}>➕</b> → <b style={{ color: C.text }}>Scriptable</b> → escolha o widget <b>médio</b> (cabe 5 compromissos; o grande cabe 10)</li>
          <li>Segure no widget → <b style={{ color: C.text }}>Editar Widget</b> → em “Script” escolha <b style={{ color: C.text }}>PicoOS Agenda</b></li>
        </ol>
        <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Btn data-copiar-agenda onClick={() => copiar(scriptAgenda, 'Script da agenda')} disabled={!scriptAgenda}>Copiar o script da agenda</Btn>
        </div>
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: C.muted, fontWeight: 600 }}>Ver o script da agenda</summary>
          <textarea data-script-agenda readOnly value={scriptAgenda} style={{ ...inputStyle, marginTop: 10, height: 200, fontSize: 11, fontFamily: 'monospace', whiteSpace: 'pre' }} />
        </details>
        <div style={{ fontSize: 12, color: C.faint, marginTop: 10, lineHeight: 1.5 }}>Usa o mesmo link só teu do widget do caixa. Só leitura.</div>
      </Card>
    </div>
  );
}
