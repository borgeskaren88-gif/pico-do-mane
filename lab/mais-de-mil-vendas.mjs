// A VENDA DE NÚMERO 1.001.
//
// O Supabase entrega no máximo 1.000 linhas por busca. Não dá erro: ele corta
// e fica quieto. O bar guarda uma linha por venda, e em dezembro de 2026 já
// eram 936. Passando de mil, o que caísse fora do corte sumia da tela: fiado
// em aberto que ninguém cobra, caixa do dia fechando com menos do que entrou.
//
// O QUE ESTE TESTE GUARDA (com o banco de mentira cortando em 1.000 também):
//
//   - a lista de vendas vem inteira, sem repetir nenhuma;
//   - o fiado em aberto de quem está depois da milésima continua aparecendo;
//   - o caixa aberto soma as vendas que estão depois da milésima;
//   - com pouca coisa guardada, continua sendo UMA busca só (nada de gastar
//     leitura à toa).
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const RAIZ = 'http://127.0.0.1:54321';
const BANCO = `${RAIZ}/rest/v1/pdm_dados`;
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e !== '' ? `  [${e}]` : ''}`); };
const por = (linhas) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(linhas.map(([k, v]) => ({ chave: MARCA + k, valor: v }))) });
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};

const agora = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const dia = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
const N = 2350; // três páginas: 1000 + 1000 + 350
const num4 = (i) => String(i).padStart(5, '0');
const vendas = [];
for (let i = 0; i < N; i++) {
  const quando = agora - (N - i) * 3600e3 - 5 * 86400e3;
  const id = `v${num4(i)}`;
  vendas.push([`venda:${id}`, { id, mesa: '1', total: 10, subtotal: 10, servico: 0, desconto: 0, pago: true, data: dia(quando), fechadaEm: iso(quando), pagamentos: [{ forma: 'Pix', valor: 10 }], itens: [{ nome: 'Chopp', qtd: 1, preco: 10 }] }]);
}
// As duas que importam vêm no FIM da fila, onde o corte pega.
const p0 = await painel();
await por([['painel', { ...p0, clientes: [{ id: 'cli1', nome: 'Cliente Mil' }] }]]);
const cx = { id: 'cxmil', aberto: true, abertoEm: iso(agora - 2 * 3600e3), abertoPor: 'dona', troco: 100, movimentos: [] };
await por([['caixa:cxmil', cx]]);
vendas.push(['venda:w1', { id: 'w1', mesa: '9', nome: 'Cliente Mil', total: 77.7, subtotal: 77.7, servico: 0, desconto: 0, fiado: 77.7, pago: false, data: dia(agora - 30 * 60e3), fechadaEm: iso(agora - 30 * 60e3), caixaId: 'cxmil', pagamentos: [{ forma: 'Fiado', valor: 77.7 }], itens: [{ nome: 'Chopp', qtd: 1, preco: 77.7 }] }]);
vendas.push(['venda:w2', { id: 'w2', mesa: '3', total: 55.5, subtotal: 55.5, servico: 0, desconto: 0, pago: true, data: dia(agora - 20 * 60e3), fechadaEm: iso(agora - 20 * 60e3), caixaId: 'cxmil', pagamentos: [{ forma: 'Pix', valor: 55.5 }], itens: [{ nome: 'Chopp', qtd: 1, preco: 55.5 }] }]);

const b = await chromium.launch();
const pg = await b.newPage();
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
const login = await pg.evaluate(async () => (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'dona', quem: 'dona', senha: 'Teste@123' }) })).status);
cobra('a dona entra', login === 200, login);
const pegar = (rota) => pg.evaluate(async (r) => { const x = await fetch(r, { cache: 'no-store' }); return { status: x.status, j: await x.json().catch(() => ({})) }; }, rota);
const saida = async () => (await fetch(`${RAIZ}/__lab/saida`)).json();
const buscasDeVenda = async () => Object.entries(await saida()).filter(([k]) => k.startsWith('GET') && k.includes(`${MARCA}venda:`)).reduce((s, [, v]) => s + v.vezes, 0);

console.log('\nPOUCAS VENDAS');
await fetch(`${RAIZ}/__lab/zerar`);
await pegar('/api/vendas');
cobra('com pouca venda, é uma busca só', (await buscasDeVenda()) === 1, await buscasDeVenda());
// Primeiro com POUCA venda: prova que o teste sabe achar o fiado e o Pix quando
// eles estão lá. Sem isto, "sumiu" podia ser só o teste olhando o lugar errado.
const importantes = vendas.splice(-2);
await por(importantes);
const fiadoDoMil = async () => (await pegar('/api/clientes')).j.fiadoAberto?.['cliente mil'];
const pixDoCaixa = async () => (await pegar('/api/caixa')).j.entradas?.Pix;
cobra('com pouca venda, o fiado aparece', (await fiadoDoMil()) === 77.7, await fiadoDoMil());
cobra('com pouca venda, o caixa soma o Pix', (await pixDoCaixa()) === 55.5, await pixDoCaixa());
await fetch(`${BANCO}?chave=in.("${MARCA}venda:w1","${MARCA}venda:w2")`, { method: 'DELETE' });
vendas.push(...importantes);

console.log('\nMAIS DE MIL VENDAS');
await por(vendas);
const v = await pegar('/api/vendas');
const lista = Array.isArray(v.j.vendas) ? v.j.vendas : [];
const minhas = lista.filter((x) => /^(v\d{5}|w[12])$/.test(x.id));
cobra(`as ${N + 2} vendas chegam inteiras`, minhas.length === N + 2, minhas.length);
cobra('sem nenhuma repetida', new Set(minhas.map((x) => x.id)).size === minhas.length, new Set(minhas.map((x) => x.id)).size);

const f = await fiadoDoMil();
cobra('o fiado depois da milésima continua na lista', f === 77.7, f ?? 'sumiu');
const px = await pixDoCaixa();
cobra('o caixa aberto soma o Pix que está depois da milésima', px === 55.5, px ?? 'sumiu');

// A BAIXA DO ESTOQUE lembra quais vendas já baixou, e esquece as que "não
// existem mais". Com a lista cortada, as de fora do corte eram esquecidas — e
// na vez seguinte baixavam DE NOVO.
console.log('\nO ESTOQUE NÃO BAIXA DUAS VEZES');
const sincronizar = () => pg.evaluate(async () => (await (await fetch('/api/estoque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'sincronizar' }) })).json()));
await sincronizar();
const b1 = await painel();
await sincronizar(); await sincronizar();
const b2 = await painel();
cobra('lembra de todas as vendas que já baixou', (b1.estoqueBaixas || []).length >= N + 2, (b1.estoqueBaixas || []).length);
cobra('sincronizar de novo não muda nada', (b2.estoqueBaixas || []).length === (b1.estoqueBaixas || []).length && JSON.stringify((b2.estoque || []).map((x) => x.saldo)) === JSON.stringify((b1.estoque || []).map((x) => x.saldo)), (b2.estoqueBaixas || []).length);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
