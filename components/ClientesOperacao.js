'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { C, Empty } from './ui';
import Clientes from './Clientes';

// A aba CLIENTES da Central de Operações, na visão do Diretor de Criação: a
// mesma tela do cadastro da dona, mas quem guarda é o servidor (/api/clientes),
// um cliente por vez, e sem o botão de apagar.
export default function ClientesOperacao() {
  const [clientes, setClientes] = useState([]);
  const [fiado, setFiado] = useState({});
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState('');

  const aplicar = (j) => { setClientes(Array.isArray(j.clientes) ? j.clientes : []); setFiado(j.fiadoAberto && typeof j.fiadoAberto === 'object' ? j.fiadoAberto : {}); };
  const carregar = useCallback(async () => {
    try {
      const j = await (await fetch('/api/clientes', { cache: 'no-store' })).json();
      if (j.ok) { aplicar(j); setErro(''); } else setErro(j.erro || 'Não consegui carregar os clientes.');
    } catch { setErro('Sem conexão.'); }
    finally { setCarregado(true); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const salvar = async (c) => {
    setErro('');
    try {
      const j = await (await fetch('/api/clientes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'salvar', ...c }) })).json();
      if (j.ok) aplicar(j); else setErro(j.erro || 'Não consegui salvar.');
    } catch { setErro('Sem conexão.'); }
  };

  // O Clientes sabe somar o fiado a partir das vendas; o servidor já mandou o
  // total de cada um, então entra como uma "venda" de fiado só com o que importa.
  const vendas = useMemo(() => Object.entries(fiado).map(([nome, valor]) => ({ nome, fiado: valor, total: valor, pago: false })), [fiado]);

  if (!carregado) return <Empty>Carregando…</Empty>;
  return (
    <div data-clientes-operacao>
      {erro && <div data-erro-clientes style={{ fontSize: 13, color: C.red, marginBottom: 10 }}>{erro}</div>}
      <Clientes dados={clientes} vendas={vendas} onSalvar={salvar} semExcluir />
    </div>
  );
}
