'use client';
import React, { useMemo, useState } from 'react';
import { C, Card, Btn, Label, NumInput, Select } from './ui';
import { brl, num, numQtd, paraCampo } from '../lib/util';
import { UNIDADES, UNIDADES_CONTEUDO } from '../lib/estoque';
import { porPorcao, porNasFichas } from '../lib/acompanhamentos';
import { porcoesFritasPorDia } from '../lib/fritadeira';
import ListaDePratos from './ListaDePratos';

// "TEM O KETCHUP QUE VAI, TEM LIMÃO FATIA QUE VAI NAS PORÇÕES."
//
// Ela está auditando as próprias fichas e achando o que falta. Estes dois são
// ingrediente de verdade — só saem porque a porção saiu — e entram no CMV.
//
// O que trava não é saber que vão. É que pôr "1 sachê" em doze fichas, uma por
// uma, é trabalho que ninguém faz duas vezes. Então aqui se faz de uma vez.

// kg vira g e L vira ml sozinhos; 'un', 'cx', 'pct' e afins não têm sub-unidade
// natural, e aí a ficha sairia em fração da embalagem.
const MENOR_NAO_SERVE = (it) => !['kg', 'L'].includes(it && it.unidade);

const SUGESTOES = ['ketchup', 'limão', 'limao', 'maionese', 'molho', 'guardanapo', 'palito', 'mostarda', 'barbecue', 'sal', 'tempero'];

export default function AjudanteAcompanhamentos({ cardapio = [], estoque = [], fichas = [], vendas = [], onAcao }) {
  const [aberto, setAberto] = useState(false);
  const [estoqueId, setEstoqueId] = useState('');
  const [modo, setModo] = useState('direto'); // 'direto' | 'rendimento'
  const [qtd, setQtd] = useState('');
  const [unidade, setUnidade] = useState('');
  const [rendimento, setRendimento] = useState('');
  const [dias, setDias] = useState('');
  // O tamanho da embalagem, quando o estoque ainda não sabe. O ajudante do
  // óleo já pergunta isso na própria tela; aqui eu mandava ela pra outra tela
  // digitar e voltar — trabalho sem motivo, e no meio do caminho ela esquece
  // o que estava fazendo.
  const [conteudo, setConteudo] = useState('');
  const [conteudoUnid, setConteudoUnid] = useState('g');
  const [pratos, setPratos] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState(null);

  const item = estoque.find((e) => e.id === estoqueId) || null;
  const ativos = useMemo(() => cardapio.filter((c) => c && c.ativo !== false), [cardapio]);
  const fichaDe = (id) => (fichas.find((f) => f.cardapioId === id)?.itens) || [];
  const jaTem = (id) => fichaDe(id).some((i) => i.estoqueId === estoqueId);

  // Os candidatos óbvios primeiro, pra ela não caçar numa lista de cem itens.
  const opcoes = useMemo(() => {
    const chave = (e) => (e.nome || '').toLowerCase();
    const sugeridos = estoque.filter((e) => SUGESTOES.some((s) => chave(e).includes(s)));
    const resto = estoque.filter((e) => !sugeridos.includes(e));
    const rot = (e) => `${e.nome}${num(e.custo) > 0 ? ` · ${brl(num(e.custo))}/${e.unidade || 'un'}` : ' · sem custo'}`;
    return [...sugeridos, ...resto].map((e) => ({ value: e.id, label: rot(e) }));
  }, [estoque]);

  // Quantas porções desses pratos saem por dia — a parte que ela não conta.
  const contagem = useMemo(() => porcoesFritasPorDia(vendas, pratos, 30, cardapio), [vendas, pratos, cardapio]);
  // No modo "dura tantos dias", o rendimento sai da conta: dias × porções/dia.
  const rende = modo === 'duracao' ? numQtd(dias) * contagem.porDia : 0;

  // O que o estoque já sabe manda; o que ela digitar aqui vale enquanto não
  // souber, e é gravado no item quando ela aplicar.
  const conteudoSalvo = item && numQtd(item.conteudo) > 0 && item.conteudoUnid ? { qtd: numQtd(item.conteudo), unid: item.conteudoUnid } : null;
  const conteudoVale = conteudoSalvo || (numQtd(conteudo) > 0 && conteudoUnid ? { qtd: numQtd(conteudo), unid: conteudoUnid } : null);
  const precisaConteudo = !!item && (modo === 'duracao' || modo === 'rendimento') && !!MENOR_NAO_SERVE(item);

  const calc = useMemo(() => {
    if (!item) return null;
    if (modo === 'duracao') return rende > 0 ? porPorcao({ unidadeItem: item.unidade, rendimento: rende, conteudo: conteudoVale && conteudoVale.qtd, conteudoUnid: conteudoVale && conteudoVale.unid }) : null;
    if (modo === 'rendimento') return porPorcao({ unidadeItem: item.unidade, rendimento, conteudo: conteudoVale && conteudoVale.qtd, conteudoUnid: conteudoVale && conteudoVale.unid });
    const q = numQtd(qtd);
    if (!(q > 0)) return null;
    const u = unidade || item.unidade || 'un';
    return { qtd: paraCampo(qtd), unidade: u, legivel: `${qtd} ${u}` };
  }, [item, modo, qtd, unidade, rendimento, rende, conteudoVale]);

  // Quanto isso custa por porção — é o que transforma "é só um limãozinho" em
  // número. Em cima de 100 porções no mês, "só um limãozinho" vira dinheiro.
  const custoPorPorcao = useMemo(() => {
    if (!item || !calc || !(num(item.custo) > 0)) return null;
    const u = item.unidade;
    const q = numQtd(String(calc.qtd).replace(',', '.'));
    let emUnidadeDoItem = q;
    const dentro = conteudoVale ? conteudoVale.qtd : 0;
    if (dentro > 0 && conteudoVale.unid === calc.unidade) emUnidadeDoItem = q / dentro; // "16 g de um galão de 3.200 g"
    else if ((u === 'kg' && calc.unidade === 'g') || (u === 'L' && calc.unidade === 'ml')) emUnidadeDoItem = q / 1000;
    else if (calc.unidade !== u) return null; // conversão que eu não sei fazer: melhor não chutar
    return Math.round(emUnidadeDoItem * num(item.custo) * 100) / 100;
  }, [item, calc, conteudoVale]);

  const alternar = (id) => setPratos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const aplicar = async () => {
    if (!item || !calc || !pratos.length || salvando) return;
    setSalvando(true);
    // Se o tamanho da embalagem veio daqui, o estoque passa a saber — senão a
    // baixa de estoque não teria como converter "18 g" em fração de galão.
    if (!conteudoSalvo && conteudoVale) {
      await onAcao({ acao: 'edit', id: item.id, campos: { nome: item.nome, categoria: item.categoria, unidade: item.unidade || 'un', minimo: num(item.minimo), custo: num(item.custo), conteudo: conteudoVale.qtd, conteudoUnid: conteudoVale.unid, validade: item.validade || '' } });
    }
    await onAcao({ acao: 'fichas', fichas: porNasFichas({ fichas, cardapioIds: pratos, estoqueId, qtd: calc.qtd, unidade: calc.unidade }) });
    setSalvando(false);
    setFeito({ n: pratos.length, nome: item.nome, legivel: calc.legivel, custo: custoPorPorcao });
  };

  const limpar = () => { setFeito(null); setEstoqueId(''); setQtd(''); setUnidade(''); setRendimento(''); setDias(''); setConteudo(''); setPratos([]); };

  return (
    <Card style={{ marginBottom: 14, borderColor: aberto ? C.accent : C.cardBorder }}>
      <button onClick={() => setAberto((v) => !v)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
        <span style={{ color: C.accent, fontSize: 12, fontWeight: 800, width: 12, flexShrink: 0 }}>{aberto ? '▾' : '▸'}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>Acompanhamentos — ketchup, limão, molho</span>
          <span style={{ fontSize: 12, color: C.muted, display: 'block', marginTop: 1, lineHeight: 1.45 }}>
            Sai junto com a porção, custa, e quase nunca está na ficha. Põe em vários pratos de uma vez.
          </span>
        </span>
      </button>

      {aberto && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.hair}` }}>
          {feito ? (
            <div>
              <div style={{ fontSize: 13.5, color: C.green, fontWeight: 700, lineHeight: 1.6 }}>
                ✓ Pus {feito.legivel} de {feito.nome} na ficha de {feito.n} prato(s).
                {feito.custo != null && <> O custo de cada um subiu <b>{brl(feito.custo)}</b>.</>}
              </div>
              <div style={{ marginTop: 12 }}><Btn kind="ghost" small onClick={limpar}>Pôr outro acompanhamento</Btn></div>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.6, marginBottom: 14 }}>
                Diferente do gás e do salário, <b style={{ color: C.text }}>estes são ingrediente</b>: só existem porque a
                porção saiu, e somem no dia parado. Entram na ficha e no CMV, igual à batata.
              </div>

              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.accent, fontWeight: 800, marginBottom: 8 }}>1 · O que vai junto</div>
              <div style={{ marginBottom: 14 }}>
                <Select value={estoqueId} onChange={(v) => { setEstoqueId(v); setUnidade(''); }} options={opcoes} placeholder="Escolhe no estoque…" />
              </div>

              {item && (
                <>
                  {/* OS PRATOS VÊM ANTES DA QUANTIDADE.
                      Era o contrário, e ficava errado: no modo "quanto tempo
                      dura" eu preciso saber quantas porções saem por dia, e
                      isso sai dos pratos marcados. Perguntar a quantidade
                      antes de saber em quais pratos era pedir na ordem em que
                      a conta não fecha. */}
                  <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.accent, fontWeight: 800, marginBottom: 4 }}>2 · Em quais pratos vai</div>
                  <div style={{ fontSize: 11.5, color: C.faint, marginBottom: 10, lineHeight: 1.45 }}>
                    Marca todas as porções que saem com isso. Se já tiver na ficha, a quantidade é atualizada.
                  </div>
                  <ListaDePratos itens={ativos} marcados={pratos} onAlternar={alternar} jaTem={jaTem} />

                  <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: C.accent, fontWeight: 800, marginBottom: 8 }}>3 · Quanto vai em cada porção</div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                    {[['direto', 'Sei a quantidade'], ['duracao', 'Sei quantos dias dura'], ['rendimento', 'Sei quantas porções rende']].map(([v, rot]) => (
                      <button key={v} onClick={() => setModo(v)} style={{
                        borderRadius: 999, padding: '7px 13px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer',
                        border: `1px solid ${modo === v ? C.accent : C.line}`,
                        background: modo === v ? C.accent : 'transparent',
                        color: modo === v ? C.onAccent : C.muted,
                      }}>{rot}</button>
                    ))}
                  </div>

                  {modo === 'direto' && (
                    <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Label>Quantidade</Label>
                        <NumInput value={qtd} onChange={setQtd} placeholder="ex.: 1" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Label>Unidade</Label>
                        <Select value={unidade || item.unidade || 'un'} onChange={setUnidade} options={UNIDADES} />
                      </div>
                    </div>
                  )}

                  {precisaConteudo && (
                    <div style={{ marginBottom: 12 }}>
                      <Label>Quanto tem na embalagem?</Label>
                      {conteudoSalvo ? (
                        <div style={{ fontSize: 13, color: C.text, fontWeight: 700 }}>
                          {conteudoSalvo.qtd} {conteudoSalvo.unid} <span style={{ color: C.faint, fontWeight: 400 }}>· já estava no estoque</span>
                        </div>
                      ) : (
                        <>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <div style={{ flex: 1, minWidth: 0 }}><NumInput value={conteudo} onChange={setConteudo} placeholder="ex.: 3500" /></div>
                            <div style={{ width: 110, flexShrink: 0 }}><Select value={conteudoUnid} onChange={setConteudoUnid} options={UNIDADES_CONTEUDO} /></div>
                          </div>
                          <div style={{ fontSize: 11.5, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>
                            Está no rótulo — um galão de ketchup de 3,5 kg é 3500 g. Sem isso a ficha sai em fração de
                            galão ("0,005 un"), que ninguém confere de olho. Eu gravo no estoque junto.
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {modo === 'duracao' && (
                    <div style={{ marginBottom: 6 }}>
                      {/* O JEITO COMO ELA REALMENTE PENSA.
                          "Troco óleo a cada 10 dias", disse ela — e o ketchup
                          é galão que vai pro potinho, onde "quantos potinhos
                          saem de um galão" ninguém contou na vida. Mas
                          "quanto tempo dura um galão" todo bar sabe. */}
                      <Label>{`Quantos dias dura 1 ${item.unidade || 'un'} de ${item.nome}?`}</Label>
                      <NumInput value={dias} onChange={setDias} placeholder="ex.: 10" />
                      <div style={{ fontSize: 11.5, color: C.faint, marginTop: 4, lineHeight: 1.45 }}>
                        {pratos.length === 0
                          ? 'Marca os pratos ali em cima que eu conto nas tuas vendas quantas porções saem por dia.'
                          : contagem.total > 0
                            ? `Nos últimos 30 dias saíram ${contagem.total} porções desses pratos — ${contagem.porDia} por dia. É isso que eu uso pra dividir a embalagem.`
                            : 'Ainda não tenho venda desses pratos pra contar. Usa um dos outros dois jeitos por enquanto.'}
                      </div>

                      {/* A MESMA LISTA QUE O AJUDANTE DO ÓLEO GANHOU.
                          O ketchup dela saiu em 90 g por porção — num potinho
                          que leva uns 25 — pela MESMA causa do óleo: a contagem
                          de porções por dia saindo baixa. Lá a lista existia;
                          aqui não, e o número errado passou calado de novo.
                          Defeito consertado num lugar e não no irmão continua
                          sendo o mesmo defeito. */}
                      {contagem.porPrato && contagem.porPrato.length > 0 && (
                        <div style={{ marginTop: 9, paddingTop: 8, borderTop: `1px solid ${C.hair}` }}>
                          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.07em', color: C.faint, fontWeight: 800, marginBottom: 5 }}>
                            De onde vem essa conta
                          </div>
                          {contagem.porPrato.slice(0, 12).map((pp) => (
                            <div key={pp.nome} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '2px 0', fontSize: 12 }}>
                              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: pp.qtd > 0 ? C.muted : C.faint }}>{pp.nome}</span>
                              <b style={{ flexShrink: 0, color: pp.qtd > 0 ? C.text : C.amber, fontVariantNumeric: 'tabular-nums' }}>
                                {pp.qtd > 0 ? `${pp.qtd} em 30 dias` : 'nenhuma venda'}
                              </b>
                            </div>
                          ))}
                          <div style={{ fontSize: 11.5, color: C.faint, marginTop: 6, lineHeight: 1.5 }}>
                            Se isso estiver bem abaixo do que sai de verdade, a embalagem inteira cai em cima de poucas
                            porções e a quantidade sai grande demais. Nesse caso usa "Sei a quantidade" e põe o que vai
                            no potinho.
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {modo === 'rendimento' && (
                    <div style={{ marginBottom: 6 }}>
                      {/* Ninguém sabe dizer "23 g de limão". Todo mundo sabe
                          estimar quantas porções saem de um quilo. */}
                      <Label>{`1 ${item.unidade || 'un'} de ${item.nome} dá quantas porções?`}</Label>
                      <NumInput value={rendimento} onChange={setRendimento} placeholder="ex.: 40" />
                      {/* A DICA TEM QUE RESPONDER A PERGUNTA QUE FOI FEITA.
                          A primeira versão terminava em FATIAS ("um quilo dá
                          quase 60 fatias") enquanto o campo pede PORÇÕES. Quem
                          seguisse a dica digitava o dobro, e o limão saía pela
                          metade do preço — justamente o erro que este ajudante
                          existe pra evitar. Agora a conta vai até o fim, e o
                          último passo é o que ela disse: "duas fatias por
                          porção". */}
                      <div style={{ fontSize: 11.5, color: C.faint, marginTop: 4, lineHeight: 1.5 }}>
                        Chute de cozinha serve, mas vai até <b style={{ color: C.muted }}>porções</b>, não até fatias.
                        Ex.: um limão dá umas 8 fatias e num quilo vêm uns 8 limões, então o quilo dá umas 64 fatias.
                        Se cada porção leva <b style={{ color: C.muted }}>2 fatias</b>, o quilo rende umas{' '}
                        <b style={{ color: C.text }}>32 porções</b> — é 32 que entra aqui, não 64.
                      </div>
                    </div>
                  )}

                  {calc && (
                    <div style={{ background: C.panel2, borderRadius: 12, padding: '11px 14px', margin: '12px 0 14px', fontSize: 13, color: C.text, lineHeight: 1.6 }}>
                      Vai <b style={{ color: C.accent }}>{calc.legivel}</b> de {item.nome} em cada porção
                      {custoPorPorcao != null && <> — <b style={{ color: C.accent }}>{brl(custoPorPorcao)}</b></>}.
                      {modo === 'duracao' && rende > 0 && (
                        <div style={{ fontSize: 11.5, color: C.faint, marginTop: 5 }}>
                          {dias} dias × {contagem.porDia} porções por dia = {Math.round(rende * 10) / 10} porções por embalagem.
                        </div>
                      )}
                      {custoPorPorcao != null && custoPorPorcao > 0 && (
                        <div style={{ fontSize: 11.5, color: C.faint, marginTop: 5 }}>
                          Parece pouco, mas em 500 porções no mês são {brl(Math.round(custoPorPorcao * 500 * 100) / 100)}.
                        </div>
                      )}
                      {custoPorPorcao == null && (
                        <div style={{ fontSize: 11.5, color: C.amber, marginTop: 5 }}>
                          Não consigo converter {calc.unidade} pra {item.unidade} aqui, então não mostro o custo — mas a
                          ficha fica certa e o estoque faz a conta na hora de baixar.
                        </div>
                      )}
                    </div>
                  )}

                  <Btn kind="ok" small onClick={aplicar} disabled={salvando || !calc || !pratos.length}>
                    {salvando ? 'Pondo…' : `Pôr em ${pratos.length} prato(s)`}
                  </Btn>
                </>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
