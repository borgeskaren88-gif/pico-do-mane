// "VAMOS DAR AO DIRETOR OPERACIONAL UMA TELA DE DASHBOARD."
//
// Ele é operacional: precisa saber como o dia está andando, o que falta e quem
// está no salão. Do dinheiro, SÓ o total do dia (e o de ontem, pra comparar) —
// nada do mês, custo, lucro, despesa ou salário. Produto vendido sai em
// QUANTIDADE, nunca em reais. A Gerente não ganha essa tela.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const gravarLinha = (chave, v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

// O "hoje" do bar: de madrugada (antes das 6h) ainda é o dia de ontem.
const horaBR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HOJE = horaBR < 6 ? maisDias(calBR, -1) : calBR;
const ONTEM = maisDias(HOJE, -1);
const MES = HOJE.slice(0, 7);
const SENHA_D = 'Socio@2026';
const SENHA_G = 'Sarah@2026';
const META = 50000;
const FATURADO = 12345.67;



const agora = Date.now();
const iso = (msAtras) => new Date(agora - msAtras).toISOString();
const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  mesasQtd: 6,
  metas: { [MES]: String(META) },
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: String(FATURADO) }],
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  estoque: [
    { id: 'hei', nome: 'Heineken long neck', custo: '7,50', unidade: 'un', saldo: '0', minimo: '6', categoria: 'Bebidas' },
    { id: 'gelo', nome: 'Gelo', custo: '12', unidade: 'un', saldo: '2', minimo: '5', categoria: 'Bebidas' },
  ],
  fichas: [{ cardapioId: 'hk', itens: [{ estoqueId: 'hei', qtd: '1', unidade: 'un' }] }],
  clientes: [], tarefasGerente: [], despesas: [], compras: [], diario: [],
});
await gravarLinha('jornadas', { gerente: { nome: 'Sarah Lima', dias: [3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 } });
for (const p of ['venda:', 'comanda:', 'ponto:', 'reserva:']) await fetch(`${BANCO}?chave=like.${MARCA}${p}*`, { method: 'DELETE' });
const venda = (id, data, hora, total, pessoas, itens) => ({ chave: `${MARCA}venda:${id}`, valor: { id, data, mesa: '1', total, pessoas, pessoasContadas: true, fechadaEm: `${data}T${hora}:00Z`, itens } });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  // 23h10 e 23h50 UTC = 20h10 e 20h50 em Brasília; 20h30 UTC = 17h30.
  venda('a1', HOJE, '23:10', 90, 3, [{ nome: 'Heineken', qtd: 4, preco: 14 }, { nome: 'Caipirinha', qtd: 2, preco: 20 }]),
  venda('a2', HOJE, '23:50', 60, 2, [{ nome: 'Heineken', qtd: 2, preco: 14 }, { nome: 'Porção de batata', qtd: 1, preco: 32 }]),
  venda('a3', HOJE, '20:30', 30, 1, [{ nome: 'Água', qtd: 1, preco: 6 }]),
  venda('o1', ONTEM, '23:00', 150, 5, [{ nome: 'Heineken', qtd: 9, preco: 14 }]),
  { chave: `${MARCA}comanda:cm1`, valor: { id: 'cm1', mesa: '2', pessoas: 4, status: 'aberta', abertaEm: iso(45 * 60000), itens: [{ nome: 'Heineken', qtd: 2, preco: 14 }] } },
  { chave: `${MARCA}comanda:cm2`, valor: { id: 'cm2', mesa: '5', pessoas: 2, status: 'aberta', abertaEm: iso(20 * 60000), itens: [{ nome: 'Água', qtd: 1, preco: 6 }] } },
  { chave: `${MARCA}ponto:p1`, valor: { id: 'p1', nome: 'João', entrada: iso(2 * 3600e3), saida: null, data: HOJE, papel: 'garcom' } },
  { chave: `${MARCA}reserva:r1`, valor: { id: 'r1', nome: 'Ana Paula', pessoas: 8, ocasiao: 'Aniversário', data: HOJE, hora: '20:00' } },
  { chave: `${MARCA}reserva:r2`, valor: { id: 'r2', nome: 'Carlos', pessoas: 2, data: HOJE, hora: '19:00' } },
  { chave: `${MARCA}reserva:r3`, valor: { id: 'r3', nome: 'Reserva de amanhã', pessoas: 6, data: maisDias(HOJE, 1), hora: '20:00' } },
]) });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  pg.on('dialog', (d) => d.accept());
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1800);
  return pg;
};
const entrar = async (pg, botao, senha) => {
  await pg.locator('select[data-quem]').selectOption({ label: `${botao}` });
  await pg.locator('input[type="password"]').first().fill(senha);
  await pg.locator('button:has-text("Entrar")').first().click();
  await pg.waitForTimeout(4000);
};
const tentar = (pg, papel, senha) => pg.evaluate(async (x) => (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: x.papel, senha: x.senha, lembrar: true }) })).status, { papel, senha });
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; let t = '';
  try { t = await r.text(); j = JSON.parse(t); } catch { /* sem json */ }
  return { status: r.status, j, t };
}, { url, corpo });
const texto = async (pg) => limpa(await pg.locator('body').innerText());

console.log('\n### A DONA ABRE O ACESSO');
const rua = await novo();
const dona = await novo();
await entrar(dona, 'Karen', 'Teste@123');
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'diretor', nova: SENHA_D });
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_G });

console.log('\n### O QUE O SERVIDOR ENTREGA');
const socio = await novo();
await entrar(socio, 'Diretor Operacional', SENHA_D);
await socio.waitForTimeout(1500);
const g = await pedir(socio, '/api/gerencia');
const d = (g.j && g.j.dashboard) || {};
cobra('o servidor manda o dashboard', g.status === 200 && !!g.j.dashboard, g.t.slice(0, 100));
cobra('vendido hoje: R$ 180,00 em 3 comandas, ticket médio 60', d.vendido?.total === 180 && d.vendido?.comandas === 3 && d.vendido?.ticketMedio === 60, JSON.stringify(d.vendido));
cobra('6 pessoas atendidas, R$ 30 por pessoa', d.vendido?.pessoas === 6 && d.vendido?.ticketPorPessoa === 30, JSON.stringify(d.vendido));
cobra('ontem R$ 150, e hoje está 20% acima', d.ontem?.total === 150 && d.ontem?.vs === 20, JSON.stringify(d.ontem));
cobra('o que mais saiu (só quantidade): Heineken 6, Caipirinha 2, Água 1, Porção 1', JSON.stringify(d.maisVendidos) === JSON.stringify([{ nome: 'Heineken', qtd: 6 }, { nome: 'Caipirinha', qtd: 2 }, { nome: 'Água', qtd: 1 }, { nome: 'Porção de batata', qtd: 1 }]), JSON.stringify(d.maisVendidos));
cobra('movimento por hora: 17h 1, 18h 0, 19h 0, 20h 2 (hora de Brasília)', JSON.stringify(d.movimento) === JSON.stringify([{ hora: 17, comandas: 1 }, { hora: 18, comandas: 0 }, { hora: 19, comandas: 0 }, { hora: 20, comandas: 2 }]), JSON.stringify(d.movimento));
cobra('salão: 2 de 6 mesas, 6 pessoas, 1 no turno, a mesa 2 é a mais antiga', d.salao?.mesasOcupadas === 2 && d.salao?.mesasTotal === 6 && d.salao?.pessoas === 6 && d.salao?.equipe === 1 && d.salao?.maisAntiga?.numero === '2', JSON.stringify(d.salao));
cobra('falta: 2 itens (Heineken acabou, Gelo acabando)', d.falta?.total === 2 && d.falta?.comprar === 1 && d.falta?.nomes?.includes('Heineken long neck') && d.falta?.nomes?.includes('Gelo'), JSON.stringify(d.falta));
cobra('reservas de hoje: 2 (a de amanhã não), por horário: Carlos 19h, Ana Paula 20h', d.reservas?.total === 2 && d.reservas?.pessoas === 10 && d.reservas?.lista?.[0]?.nome === 'Carlos' && d.reservas?.lista?.[1]?.nome === 'Ana Paula', JSON.stringify(d.reservas));

console.log('\n### E O QUE NÃO SAI DO SERVIDOR');
const dash = JSON.stringify(d);
cobra('nenhum custo (nem 7,50 nem o campo custo)', !/custo|7[.,]5/i.test(dash), dash.slice(0, 60));
cobra('nenhum preço de produto (só quantidade)', !/"preco"|"valor"/.test(dash));
cobra('nada do mês, de receita, de salário nem a meta em reais', !/12345|50000|receita|salario|3200/.test(g.t.replace(/"meta":\{[^}]*\}/, '')), '');
cobra('o dinheiro das contas abertas não vem (só mesas e pessoas)', !/abertoNoSalao/.test(g.t));

console.log('\n### A TELA');
let tela = await texto(socio);
cobra('o diretor cai no Dashboard (a primeira vez)', (await socio.locator('[data-dashboard-diretor]').count()) === 1);
const itens = await socio.locator('[data-nav]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nav')));
cobra('o menu tem Dashboard, Bar ao vivo e Início, e continua sem Ponto', itens.slice(0, 3).join(',') === 'dashboard,aovivo,inicio' && !itens.includes('ponto'), itens.join(','));
cobra('vendido hoje: R$ 180,00', /R\$\s?180,00/.test(limpa(await socio.locator('[data-dash-total]').innerText())));
// O DESENHO DO DASHBOARD DA DONA: cabeçalho, Pra olhar agora + relógio, camadas.
cobra('cabeçalho igual ao da dona: dia, "Dashboard" e o cumprimento (sem o nome da gerente)', (await socio.locator('[data-dash-titulo]').innerText()) === 'Dashboard' && /(Bom dia|Boa tarde|Boa noite) · o dia de hoje no bar/.test(tela) && !/Sarah/.test(tela));
cobra('tem o botão Ocultar', (await socio.locator('[data-ocultar]').count()) === 1);
const olhar = await socio.locator('[data-olhar]').evaluateAll((els) => els.map((e) => e.getAttribute('data-olhar')));
cobra('Pra olhar agora: falta, mesa mais antiga, reservas', /PRA OLHAR AGORA/.test(tela) && olhar.join(',') === 'falta,mesa,reservas', olhar.join(','));
cobra('… "2 itens pra repor (1 já acabou)" e "mesa 2, aberta há 45 min"', /2 itens pra repor \(1 já acabou\)/.test(tela) && /mesa 2, aberta há 45 min/.test(tela));
cobra('… "2 reservas hoje · 10 pessoas"', /2 reservas hoje · 10 pessoas/.test(tela));
cobra('o relógio da meta no canto, em porcentagem (25%)', (await socio.locator('[data-meta-canto]').count()) === 1 && /25%/.test(await socio.locator('[data-meta-canto]').innerText()), limpa(await socio.locator('[data-meta-canto]').innerText()));
cobra('o medidor completo só abre ao tocar no relógio', (await socio.locator('[data-gerencia="meta"]').count()) === 0);
await socio.locator('[data-meta-canto]').click();
await socio.waitForTimeout(400);
cobra('… e abre (em porcentagem, sem reais)', (await socio.locator('[data-gerencia="meta"]').count()) === 1 && !/R\$/.test(await socio.locator('[data-gerencia="meta"]').innerText()));
await socio.locator('[data-meta-canto]').click();
await socio.waitForTimeout(300);
const camadas = await socio.locator('[data-camada]').evaluateAll((els) => els.map((e) => e.getAttribute('data-camada')));
cobra('duas camadas: Hoje e Movimento', camadas.join(',') === 'hoje,movimento', camadas.join(','));
const tiles = await socio.locator('[data-tile]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tile')));
cobra('os quadradinhos: Vendido hoje, Mesas abertas, Caixa', tiles.join(',') === 'vendido,mesas,caixa', tiles.join(','));
cobra('mesas abertas 2/6 · 6 pess.', /2\/6 · 6 pess\./.test(limpa(await socio.locator('[data-tile="mesas"]').innerText())));
cobra('o caixa diz se está aberto ou fechado', /Caixa (Aberto|Fechado)/i.test(limpa(await socio.locator('[data-tile="caixa"]').innerText())), limpa(await socio.locator('[data-tile="caixa"]').innerText()));
const kpis = limpa(await socio.locator('[data-dash="salao"]').innerText());
cobra('Movimento: 3 comandas · ticket médio R$ 60,00 · R$ 30,00 por pessoa · 1 no turno', /Comandas 3/i.test(kpis) && /Ticket médio R\$\s?60,00/i.test(kpis) && /Por pessoa R\$\s?30,00 6 pessoas/i.test(kpis) && /Equipe no turno 1/i.test(kpis), kpis);
cobra('"▲ 20% acima de ontem (R$ 150,00)"', /▲ 20% acima de ontem \(R\$\s?150,00\)/.test(limpa(await socio.locator('[data-dash-ontem]').innerText())));
cobra('o que falta: 2 itens pra repor, com os nomes', /2 itens pra repor/.test(tela) && /Heineken long neck/.test(tela) && /Gelo/.test(tela));
cobra('reservas de hoje: Carlos e Ana Paula (com 🎂), sem a de amanhã', /Carlos · 2 pessoas/.test(tela) && /🎂 Ana Paula · 8 pessoas/.test(tela) && !/de amanhã/.test(tela));
cobra('o gráfico e o ranking começam recolhidos', (await socio.locator('[data-detalhes-dia]').count()) === 1 && (await socio.locator('[data-dash="movimento"]').count()) === 0);
await socio.locator('[data-detalhes-dia] > summary').click();
await socio.waitForTimeout(500);
tela = await texto(socio);
cobra('… abrindo: mais vendidos com a quantidade (Heineken 6)', /Heineken\s*6/.test(limpa(await socio.locator('[data-dash="mais-vendidos"]').innerText())));
cobra('… e o movimento por hora (17h … 20h)', (await socio.locator('[data-dash="movimento"]').count()) === 1 && /17h/.test(tela) && /20h/.test(tela));
const largura = await socio.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
cobra('no celular nada vaza pro lado', largura[0] <= largura[1], largura.join(' > '));

console.log('\n### O OCULTAR');
await socio.locator('[data-ocultar]').click();
await socio.waitForTimeout(300);
let tOc = await texto(socio);
cobra('Ocultar esconde o vendido, o ticket e o de ontem', !/R\$\s?(180|60|30|150),00/.test(tOc) && /R\$ ••••/.test(limpa(await socio.locator('[data-dash-total]').innerText())), (tOc.match(/[^ ]*R\$[^ ]* [^ ]*/g) || []).join(' | '));
cobra('… e a quantidade e as mesas continuam', /2\/6/.test(tOc) && /Comandas 3/i.test(limpa(await socio.locator('[data-dash="salao"]').innerText())));
await socio.reload({ waitUntil: 'domcontentloaded' });
await socio.waitForTimeout(3800);
tOc = await texto(socio);
cobra('depois de recarregar continua oculto (e o gráfico continua aberto)', !/R\$\s?180,00/.test(tOc) && (await socio.locator('[data-dash="movimento"]').count()) === 1);
await socio.locator('[data-ocultar]').click();
await socio.waitForTimeout(300);
cobra('Mostrar traz de volta', /R\$\s?180,00/.test(limpa(await socio.locator('[data-dash-total]').innerText())));
tela = await texto(socio);
cobra('a tela não mostra o mês nem custo', !/12\.345|50\.000|7,50/.test(tela));
cobra('o botão "Ver no estoque" abre o Estoque', await socio.evaluate(() => { const b = [...document.querySelectorAll('button')].find((e) => e.innerText.trim() === 'Ver no estoque'); if (b) { b.click(); return true; } return false; }));
await socio.waitForTimeout(1500);
const tEst = await texto(socio);
cobra('e o Estoque abriu (o Dashboard saiu da frente)', (await socio.locator('[data-dashboard-diretor]').count()) === 0 && /estoque/i.test(tEst.replace(/^.*?Sair PicoOS/, '')), tEst.replace(/^.*?Sair PicoOS/, '').slice(0, 160));
await socio.evaluate(() => document.querySelector('[data-nav="dashboard"]').click());
await socio.waitForTimeout(800);
cobra('e dá pra voltar ao Dashboard pelo menu', (await socio.locator('[data-dashboard-diretor]').count()) === 1);
await socio.reload({ waitUntil: 'domcontentloaded' });
await socio.waitForTimeout(3800);
cobra('depois de recarregar, continua no Dashboard', (await socio.locator('[data-dashboard-diretor]').count()) === 1);

console.log('\n### NO COMPUTADOR, LADO A LADO COMO O DA DONA');
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const pc = await ctx.newPage();
  pc.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
  await pc.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pc.waitForTimeout(1800);
  await entrar(pc, 'Diretor Operacional', SENHA_D);
  await pc.waitForTimeout(1500);
  const cx = await pc.locator('[data-camada]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; }));
  cobra('as duas camadas ficam lado a lado', cx.length === 2 && cx[1].x > cx[0].x + cx[0].w - 5 && Math.abs(cx[0].y - cx[1].y) < 4, JSON.stringify(cx));
  const larg = await pc.locator('[data-dashboard-diretor]').evaluate((e) => Math.round(e.getBoundingClientRect().width));
  cobra('o Dashboard usa a largura da tela (não a coluna de 760)', larg > 800, String(larg));
  const tl = await pc.locator('[data-tile]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  cobra('os três quadradinhos na mesma linha', tl.length === 3 && new Set(tl).size === 1, tl.join(','));
  const lado = await pc.evaluate(() => { const a = document.querySelector('[data-pra-olhar]').getBoundingClientRect(); const m = document.querySelector('[data-meta-canto]').getBoundingClientRect(); return { olhar: Math.round(a.right), meta: Math.round(m.left), mesmaAltura: Math.abs(a.top - m.top) < 4 }; });
  cobra('Pra olhar agora e o relógio da meta lado a lado', lado.meta >= lado.olhar && lado.mesmaAltura, JSON.stringify(lado));
  const out = await pc.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  cobra('nada vaza pro lado no computador', out[0] <= out[1], out.join(' > '));
  await pc.evaluate(() => document.querySelector('[data-nav="inicio"]').click());
  await pc.waitForTimeout(800);
  const li = await pc.locator('[data-inicio-gerente]').evaluate((e) => Math.round(e.getBoundingClientRect().width));
  cobra('as outras telas continuam na coluna de sempre', li <= 760, String(li));
  await ctx.close();
}

console.log('\n### A GERENTE NÃO GANHA O DASHBOARD');
const sarah = await novo();
await entrar(sarah, 'Gerente', SENHA_G);
await sarah.waitForTimeout(1500);
const gs = await pedir(sarah, '/api/gerencia');
cobra('o servidor não manda o dashboard pra gerente', gs.status === 200 && !('dashboard' in gs.j) && !/maisVendidos|ticketMedio/.test(gs.t), gs.t.slice(0, 100));
cobra('o menu dela não tem Dashboard', (await sarah.locator('[data-nav="dashboard"]').count()) === 0);
cobra('nem a tela', (await sarah.locator('[data-dashboard-diretor]').count()) === 0);
cobra('e ela cai no Início de sempre', (await sarah.locator('[data-inicio-gerente]').count()) === 1);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
