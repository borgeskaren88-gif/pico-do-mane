'use client';
import React, { useState } from 'react';
import { C, Btn, QtdInput } from './ui';
import { num, numQtd } from '../lib/util';
import { sacosAMais } from '../lib/porcoes';

// OS TRÊS LUGARES DA MESMA COMIDA.
//
// "Tem a carne inteira. Aí quando eu limpo, eu separo em saquinhos. Eu precisava
// saber quantas inteiras tem no freezer, que seria o nosso estoque de frios, e
// quantas tem no salva-vidas e na linha de frente."
//
// Na ordem em que a comida anda: inteira → reserva → boca do fogão. É o mesmo
// quadro na tela dela e na da cozinha, com os mesmos botões: dois formulários
// quase iguais já tinham começado a discordar.

const q = (v) => Number(num(v).toFixed(3)).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const pesavel = (un) => ['kg', 'g', 'L', 'ml'].includes(un);
const CORES = { vazio: C.red, critico: C.red, atencao: C.amber, ok: C.green };
const nota = { fontSize: 11, color: C.faint, marginTop: 3, lineHeight: 1.35 };

function Lugar({ nome, valor, unidade, legenda, cor, id }) {
  return (
    <div data-lugar={id} style={{ flex: '1 1 0', minWidth: 0, textAlign: 'center', padding: '8px 4px', background: C.panel2, borderRadius: 10 }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, lineHeight: 1.2 }}>{nome}</div>
      <div style={{ fontSize: String(valor).length > 5 ? 18 : 22, whiteSpace: 'nowrap', fontWeight: 900, color: cor || C.text, fontVariantNumeric: 'tabular-nums', lineHeight: String(valor).length > 5 ? 1.53 : 1.25 }}>
        {valor}{unidade && <span style={{ fontSize: 13, fontWeight: 700 }}> {unidade}</span>}
      </div>
      <div style={{ fontSize: 11, color: C.faint, lineHeight: 1.3 }}>{legenda}</div>
    </div>
  );
}

export default function TresLugares({ p, itens, dona = false, onAcao }) {
  const [tipo, setTipo] = useState(''); // separar | abastecer | contar | pacote
  const [a, setA] = useState('');       // sacos, ou a linha de frente na contagem
  const [salva, setSalva] = useState('');
  const [inteira, setInteira] = useState('');
  const [mexeuInteira, setMexeuInteira] = useState(false);
  const [antes, setAntes] = useState('');
  const [tirar, setTirar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');

  const item = itens.find((x) => x.id === p.id);
  const bruto = itens.find((x) => x.id === item?.separar?.brutoId) || null;
  const un = p.brutoUnidade;

  const abrir = (t) => {
    setErro(''); setTirar(true); setMexeuInteira(false); setAntes('');
    // Já vem com o que o sistema acha que é: confirmar é mais rápido, e erra
    // menos, do que digitar.
    if (t === 'separar') setA(String(p.precisaSeparar || ''));
    else if (t === 'abastecer') setA(String(p.podeAbastecer || ''));
    else if (t === 'contar') { setA(q(p.linha)); setSalva(q(p.salva)); setInteira(q(p.pacote > 0 ? num(p.brutoSaldo) / p.pacote : p.brutoSaldo)); }
    // "Anéis de Cebola 1,5kg" já diz o tamanho no nome.
    else setA(p.pacote > 0 ? q(p.pacote) : ((/(\d+(?:[.,]\d+)?)\s*kg/i.exec(p.brutoNome) || [])[1] || ''));
    setTipo(t);
  };
  const fechar = () => { setTipo(''); setErro(''); };

  const sacos = Math.round(numQtd(a));
  const viraSaco = sacos * num(p.porSaco);
  const perda = tipo === 'separar' && numQtd(antes) > 0 ? numQtd(antes) - viraSaco : 0;
  const aMais = tipo === 'contar' && !mexeuInteira ? sacosAMais(item, bruto, numQtd(a), numQtd(salva)) : { sacos: 0, gasto: 0 };

  const confirmar = async () => {
    if (busy) return;
    let corpo;
    if (tipo === 'contar') {
      corpo = { acao: 'porcaoContar', id: p.id, linha: numQtd(a), salva: numQtd(salva), tirarDoPacote: tirar };
      if (mexeuInteira && bruto) corpo.inteira = numQtd(inteira) * (p.pacote > 0 ? p.pacote : 1);
    } else if (tipo === 'pacote') corpo = { acao: 'porcaoPacote', id: p.id, pacote: numQtd(a) };
    else {
      if (!(numQtd(a) > 0)) { setErro('Põe quantos saquinhos foram.'); return; }
      corpo = { acao: tipo === 'separar' ? 'porcaoSeparar' : 'porcaoAbastecer', id: p.id, sacos: numQtd(a) };
      if (tipo === 'separar' && numQtd(antes) > 0) corpo.usado = numQtd(antes);
    }
    setBusy(true); setErro('');
    const j = await onAcao(corpo);
    setBusy(false);
    if (j && j.ok) fechar(); else setErro((j && j.erro) || 'Não consegui registrar. Tenta de novo.');
  };

  const campo = (rotulo, valor, muda, id, largura = 150) => (
    <label data-campo={id} style={{ width: largura, display: 'block' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 4 }}>{rotulo}</div>
      <QtdInput value={valor} onChange={muda} placeholder="0" />
    </label>
  );

  return (
    <div data-tres-lugares={p.id}>
      <div style={{ display: 'flex', gap: 6 }}>
        <Lugar id="inteiro" nome="Estoque de frios" valor={p.inteiro.valor} unidade={p.inteiro.unidade}
          cor={bruto && !(num(p.brutoSaldo) > 0) ? C.red : C.text}
          legenda={<>{p.inteiro.legenda}{p.inteiro.legenda && p.rendeDoBruto != null && <br />}{p.rendeDoBruto != null && `dá ${p.rendeDoBruto} saquinho${p.rendeDoBruto === 1 ? '' : 's'}`}</>} />
        <Lugar id="salva" nome="Salva-vidas" valor={q(p.salva)} legenda={`mín. ${p.minSalva}`} cor={p.salva < p.minSalva ? C.amber : C.text} />
        <Lugar id="linha" nome="Linha de frente" valor={q(p.linha)} legenda={`mín. ${p.minLinha}`} cor={p.linha < p.minLinha ? C.red : C.text} />
      </div>
      {p.brutoNome && (
        <div style={{ fontSize: 11.5, color: C.faint, marginTop: 6, lineHeight: 1.45 }}>
          Inteiro: {p.brutoNome}
          {dona && pesavel(un) && tipo !== 'pacote' && (
            <> · <button type="button" onClick={() => abrir('pacote')} style={{ background: 'none', border: 'none', padding: 0, color: C.accent, fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
              {p.pacote > 0 ? 'mudar o peso do pacote' : 'vem em pacote? dizer o peso'}
            </button></>
          )}
        </div>
      )}

      {p.recado && <div style={{ fontSize: 12.5, color: CORES[p.nivel], fontWeight: 700, marginTop: 6, lineHeight: 1.45 }}>{p.recado}</div>}
      {/* Saldo discordando dos dois freezers: alguma saída antiga mexeu só no
          total. Uma contagem resolve, mas só se alguém souber que precisa. */}
      {p.desencontro !== 0 && (
        <div style={{ fontSize: 12.5, color: C.red, fontWeight: 700, marginTop: 6, lineHeight: 1.45 }}>
          A conta não bate: os dois freezers somam {q(p.total)} e o sistema diz {q(p.saldo)}. Conta e toca em <b>Contei</b>.
        </div>
      )}

      {!tipo && (
        /* Acende só o botão que cumpre o recado. Com os três iguais, "Levei pra
           frente" ficava colado numa ordem de separar, e quem lê correndo lê o botão. */
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {[['separar', 'Separei'], ['abastecer', 'Levei pra frente'], ['contar', 'Contei']].map(([t, rot]) => (
            <Btn key={t} small kind={p.acao === t ? 'primary' : 'ghost'} onClick={() => abrir(t)}>{rot}</Btn>
          ))}
        </div>
      )}

      {tipo && (
        <div data-form={tipo} style={{ marginTop: 10, background: C.panel2, borderRadius: 10, padding: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {tipo === 'pacote' && campo(`Quanto vem no pacote (${un})`, a, setA, 'pacote', 190)}
            {tipo === 'abastecer' && campo('Quantos foram pra frente', a, setA, 'sacos', 190)}
            {tipo === 'separar' && campo('Quantos saquinhos deu', a, setA, 'sacos', 170)}
            {tipo === 'separar' && bruto && !(p.pacote > 0) && pesavel(un) && campo(`Peso antes de limpar (${un})`, antes, setAntes, 'antes', 190)}
            {tipo === 'contar' && bruto && campo(p.pacote > 0 ? 'Pacotes inteiros' : `Inteiro (${un || 'un'})`, inteira, (v) => { setInteira(v); setMexeuInteira(true); }, 'inteira')}
            {tipo === 'contar' && campo('Salva-vidas', salva, setSalva, 'salva')}
            {tipo === 'contar' && campo('Linha de frente', a, setA, 'linha')}
          </div>

          {tipo === 'separar' && bruto && sacos > 0 && num(p.porSaco) > 0 && (
            <div data-conta style={{ ...nota, fontSize: 12.5, color: perda < -0.0005 ? C.red : C.muted, marginBottom: 8 }}>
              {perda < -0.0005
                ? `${sacos} saquinhos pesam ${q(viraSaco)} ${un}, mais que o peso de antes. Confere.`
                : <>Tira <b>{q(viraSaco + Math.max(0, perda))} {un}</b> do Estoque de frios{perda > 0.0005 && <>: {q(viraSaco)} viram saquinho e <b>{q(perda)} {un}</b> é perda da limpeza</>}.</>}
            </div>
          )}
          {tipo === 'separar' && bruto && !(p.pacote > 0) && pesavel(un) && !antes && <div style={{ ...nota, marginBottom: 8 }}>Não perdeu nada limpando? Deixa o peso vazio.</div>}
          {tipo === 'contar' && <div style={{ ...nota, marginBottom: 8 }}>Põe o que tem agora. Aberto pela metade conta como 0,5.</div>}
          {tipo === 'pacote' && <div style={{ ...nota, marginBottom: 8 }}>Ex.: batata, 2. Se cada peça tem um peso, como a carne, deixa vazio.</div>}

          {aMais.sacos > 0 && (
            <label data-tirar-pacote style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, lineHeight: 1.45, marginBottom: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={tirar} onChange={(e) => setTirar(e.target.checked)} style={{ marginTop: 3 }} />
              <span>Esses <b>{q(aMais.sacos)}</b> saco(s) a mais saíram do pacote fechado — <b>tirar {q(aMais.gasto)} {un}</b> de {p.brutoNome}</span>
            </label>
          )}
          {erro && <div style={{ fontSize: 12.5, color: C.red, fontWeight: 700, marginBottom: 8, lineHeight: 1.45 }}>{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small onClick={confirmar} disabled={busy || perda < -0.0005}>{busy ? 'Salvando…' : 'Confirmar'}</Btn>
            <Btn small kind="ghost" onClick={fechar} disabled={busy}>Cancelar</Btn>
          </div>
        </div>
      )}
    </div>
  );
}
