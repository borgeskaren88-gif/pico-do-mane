'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { C, Card, Empty, PageTitle } from './ui';
import TresLugares from './TresLugares';
import { painelDasPorcoes } from '../lib/porcoes';

// PORÇÕES — a tela da cozinha.
//
// Aqui não se administra estoque: aqui se recebe ordem. Cada produto mostra
// UMA frase com número ("Pega 3 no Salva-Vidas e leva pra frente") e os botões
// que registram o que foi feito. Quem está de avental às dez da noite não vai
// interpretar tabela, e não deveria precisar.
//
// A ordem da lista é a da urgência: o que já parou a venda vem primeiro, o que
// está só de reserva baixa vem depois, e o que está cheio fica no fim, quieto.

const CORES = { vazio: C.red, critico: C.red, atencao: C.amber, ok: C.green };
const ROTULOS = { vazio: 'ZEROU', critico: 'Falta na frente', atencao: 'Reserva baixa', ok: 'Cheio' };

export default function PorcoesCozinha() {
  const [itens, setItens] = useState([]);
  const [carregado, setCarregado] = useState(false);
  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/estoque', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok) setItens(Array.isArray(j.itens) ? j.itens : []);
    } catch { /* ignora */ }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const painel = useMemo(() => painelDasPorcoes(itens), [itens]);

  const onAcao = async (corpo) => {
    try {
      const r = await fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json();
      if (j.ok && Array.isArray(j.itens)) setItens(j.itens);
      return j;
    } catch { return null; }
  };

  if (!carregado) return <Empty>Carregando…</Empty>;

  return (
    <div>
      <PageTitle sub="O que precisa separar e o que precisa levar pra frente">Porções</PageTitle>

      {painel.lista.length === 0 && (
        <Empty>Nenhum produto separado em sacos ainda. Quem cadastra é a dona, na tela dela.</Empty>
      )}

      {painel.lista.length > 0 && painel.aFazer.length === 0 && (
        <Card style={{ marginBottom: 14, borderColor: C.green }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.green }}>Tudo cheio. Nada pra separar agora.</div>
        </Card>
      )}

      {painel.lista.map((p) => {
        const cor = CORES[p.nivel];
        return (
          <Card key={p.id} style={{ marginBottom: 10, borderColor: p.nivel === 'ok' ? C.cardBorder : cor }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
              <div style={{ fontSize: 16, fontWeight: 800, minWidth: 0 }}>{p.nome}</div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: cor, flexShrink: 0, textTransform: 'uppercase', letterSpacing: '.04em' }}>{ROTULOS[p.nivel]}</div>
            </div>

            <TresLugares p={p} itens={itens} onAcao={onAcao} />
          </Card>
        );
      })}
    </div>
  );
}
