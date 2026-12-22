// O BANCO ENGASGOU POR UM SEGUNDO — E O PAINEL TEM QUE CONTINUAR INTEIRO.
//
// Quando uma busca falha, o Supabase não estoura: devolve "nada" com um erro do
// lado. O código pegava o "nada", juntava a mudança que a tela mandou e gravava
// de volta por cima do painel. Ou seja: um soluço do banco, na hora errada,
// apagaria receitas, compras, estoque e cardápio de uma vez.
//
// O QUE ESTE TESTE GUARDA:
//   - leitura que falha vira erro na resposta, não lista vazia;
//   - e o que estava guardado continua guardado, nas duas portas que regravam o
//     painel (/api/data e /api/estoque);
//   - passado o soluço, a mesma ação funciona.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const RAIZ = 'http://127.0.0.1:54321';
const BANCO = `${RAIZ}/rest/v1/pdm_dados`;
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}painel`, valor: v }]) });
const falhar = (trecho, vezes) => fetch(`${RAIZ}/__lab/falhar`, { method: 'POST', body: JSON.stringify({ trecho, vezes }) });

const cheio = { ...(await painel()),
  receitas: [{ id: 'r1', data: '2026-12-01', categoria: 'Caixa', valor: 500 }],
  despesas: [{ id: 'd1', data: '2026-12-01', categoria: 'Aluguel', valor: 900 }],
  compras: [{ id: 'c1', data: '2026-12-01', produto: 'Batata', quantidade: '1', valorUnit: '10,00', pago: 'Sim' }],
  estoque: [{ id: 'e1', nome: 'Batata', unidade: 'kg', saldo: 5, custo: 10, categoria: 'Cozinha' }],
  cardapio: [{ id: 'k1', nome: 'Porção', categoria: 'Porções', preco: '30,00', ativo: true }],
};
const inteiro = (p) => ['receitas', 'despesas', 'compras', 'estoque', 'cardapio'].every((k) => Array.isArray(p[k]) && p[k].length >= 1);

const b = await chromium.launch();
const pg = await b.newPage();
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.evaluate(() => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'dona', senha: 'Teste@123' }) }));
const mandar = (rota, corpo) => pg.evaluate(async ([r, c]) => { const x = await fetch(r, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { status: x.status, j: await x.json().catch(() => ({})) }; }, [rota, corpo]);

console.log('\nSALVAR UMA TAREFA COM O BANCO ENGASGADO (/api/data)');
await gravar(cheio);
await falhar('painel', 5);
const a = await mandar('/api/data', { tarefas: [{ id: 't1', texto: 'comprar gelo' }] });
await falhar('', 0);
let p = await painel();
cobra('o painel continua inteiro', inteiro(p), Object.keys(p).length);
cobra('e a tela fica sabendo que não salvou', a.status >= 500 && !a.j.ok, a.status);

console.log('\nCADASTRAR ITEM NO ESTOQUE COM O BANCO ENGASGADO (/api/estoque)');
await gravar(cheio);
await falhar('painel', 5);
const e = await mandar('/api/estoque', { acao: 'add', item: { nome: 'Gelo', unidade: 'pct', categoria: 'Bar' } });
await falhar('', 0);
p = await painel();
cobra('o painel continua inteiro', inteiro(p), Object.keys(p).length);
cobra('e a tela fica sabendo que não salvou', e.status >= 500 && !e.j.ok, e.status);
cobra('com um recado que dá pra entender', /banco de dados não respondeu/i.test(e.j.erro || ''), e.j.erro || '');

console.log('\nLISTAS');
await falhar('venda:', 5);
const v = await pg.evaluate(async () => { const x = await fetch('/api/vendas'); return x.status; });
await falhar('', 0);
cobra('busca de vendas que falha é erro, não "nenhuma venda"', v >= 500, v);

console.log('\nPASSOU O SOLUÇO');
const de = await mandar('/api/data', { tarefas: [{ id: 't1', texto: 'comprar gelo' }] });
p = await painel();
cobra('a mesma ação salva', de.status === 200 && (p.tarefas || []).some((t) => t.id === 't1') && inteiro(p), de.status);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
