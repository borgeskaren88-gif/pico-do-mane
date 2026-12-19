// "MEU SÓCIO ESTÁ VOLTANDO PARA O BAR E PRECISO CRIAR UM LOGIN... NÃO DEVERIA SER
//  UM LOGIN IGUAL O MEU, POIS EU SOU A GESTORA, ELE É MAIS OPERACIONAL."
//  — "Diretor Operacional". Estoque igual ao da gerente; e o total vendido no dia.
//
// O que ela decidiu: ele faz o que a gerente faz, vê SÓ o total vendido no dia
// (nem o mês, nem o lucro), e entra com o nome "Diretor Operacional".
//
// O QUE ESTE TESTE GUARDA:
//   - A PORTA NASCE FECHADA, e a senha dele não abre a da gerente (nem o inverso).
//   - ELE VÊ O TOTAL DO DIA — só o total e as comandas, de hoje (não o de ontem).
//   - NÃO VÊ O RESTO: nada do mês, da meta em reais, do painel da dona.
//   - A GERENTE NÃO GANHA O TOTAL DO DIA (a janela a mais é só dele).
//   - ELE NÃO BATE PONTO e a tela de Ponto não existe pra ele.
//   - ELE FAZ O QUE A GERENTE FAZ: estoque, extra. Mas não mexe no acesso dele nem no da gerente.
//   - CORTAR O ACESSO DELE NÃO DERRUBA A GERENTE.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';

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

const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen', garcom: 'Atendimento' } },
  mesasQtd: 6,
  metas: { [MES]: String(META) },
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: String(FATURADO) }],
  cardapio: [{ id: 'hk', nome: 'Heineken', categoria: 'Bebidas', preco: '14', ativo: true }],
  estoque: [{ id: 'hei', nome: 'Heineken long neck', custo: '7,50', unidade: 'un', saldo: '20', categoria: 'Bebidas' }],
  clientes: [], tarefasGerente: [], despesas: [], compras: [], diario: [],
});
await gravarLinha('jornadas', { gerente: { nome: 'Sarah Lima', dias: [3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 } });
await fetch(`${BANCO}?chave=like.${MARCA}venda:*`, { method: 'DELETE' });
await fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([
  // A mesa 2 pagou 50 no Pix e deixou 40 no fiado.
  { chave: `${MARCA}venda:d1`, valor: { id: 'd1', data: HOJE, mesa: '2', total: 90, fiado: 40, pagamentos: [{ forma: 'Pix', valor: 50 }, { forma: 'Fiado', valor: 40 }], fechadaEm: `${HOJE}T20:00:00`, itens: [] } },
  { chave: `${MARCA}venda:d2`, valor: { id: 'd2', data: HOJE, mesa: '3', total: 60, fechadaEm: `${HOJE}T21:00:00`, itens: [] } },
  { chave: `${MARCA}venda:d3`, valor: { id: 'd3', data: ONTEM, mesa: '4', total: 500, fiado: 500, pagamento: 'Fiado', fechadaEm: `${ONTEM}T21:00:00`, itens: [] } },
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

console.log('\n### CADA CRACHÁ É ÚNICO (na geração 1, que é a de fábrica)');
const unicos = execFileSync('node', ['--no-warnings', '--input-type=module', '-e',
  "const a = await import('./lib/auth.js'); const n = 'pico-do-mane'; const v = [a.valorSessaoValida(n), a.valorSessaoCozinha(1, n), a.valorSessaoGarcom(1, n), a.valorSessaoReservas(1, n), a.valorSessaoExtra(1, n), a.valorSessaoGerente(1, n), a.valorSessaoDiretor(1, n)]; console.log(new Set(v).size + ' ' + a.acessoDaSessao(v[6]) + ' ' + a.papelDaSessao(v[6]));"],
  { env: { ...process.env, SESSION_SECRET: 'segredo-do-laboratorio', APP_PASSWORD: 'x' }, encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname }).trim();
cobra('os sete crachás são diferentes entre si (o do diretor não é o da dona nem o da gerente)', unicos.startsWith('7 '), unicos);
cobra('o porteiro reconhece o do diretor como "diretor", e as rotas o tratam como gerente', unicos === '7 diretor gerente', unicos);

// ---------------------------------------------------------------------------
console.log('\n### A PORTA NASCE FECHADA');
const rua = await novo();
let papeis = (await pedir(rua, '/api/negocio')).j.papeis.map((x) => x[0]);
cobra('a tela de entrada ainda não tem "Diretor Operacional"', !papeis.includes('diretor'), papeis.join(','));
cobra('"1234" não abre', (await tentar(rua, 'diretor', '1234')) === 401);
cobra('a senha da dona não abre', (await tentar(rua, 'diretor', 'Teste@123')) === 401);

console.log('\n### A DONA ABRE, EM ACESSOS');
const dona = await novo();
await entrar(dona, 'Karen', 'Teste@123');
const ac = (await pedir(dona, '/api/acessos')).j.acessos.find((a) => a.papel === 'diretor');
cobra('Acessos tem o cartão do Diretor Operacional, fechado', !!ac && ac.nome === 'Diretor Operacional' && ac.fechado === true && ac.podeFechar === true, JSON.stringify(ac));
const abriu = await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'diretor', nova: SENHA_D });
cobra('a dona criou a senha dele', abriu.status === 200, JSON.stringify(abriu.j));
const lista = (await pedir(rua, '/api/negocio')).j.papeis;
cobra('agora a tela de entrada tem "Diretor Operacional"', lista.some((x) => x[0] === 'diretor' && x[1] === 'Diretor Operacional'), JSON.stringify(lista));
cobra('a senha dele não abre o atendimento, nem a gerência', (await tentar(rua, 'garcom', SENHA_D)) === 401 && (await tentar(rua, 'gerente', SENHA_D)) === 401);
const gerFechada = (await pedir(rua, '/api/negocio')).j.papeis.map((x) => x[0]);
cobra('e a gerente continua fechada (não ganhou porta junto)', !gerFechada.includes('gerente'), gerFechada.join(','));

// ---------------------------------------------------------------------------
console.log('\n### ELE ENTRA E VÊ O TOTAL DO DIA');
const socio = await novo();
const opcoes = await socio.locator('select[data-quem] option').allInnerTexts();
cobra('na caixa de entrada o nome é "Diretor Operacional"', opcoes.includes('Diretor Operacional'), opcoes.join(','));
await entrar(socio, 'Diretor Operacional', SENHA_D);
await socio.waitForTimeout(1500);
let tela = await texto(socio);
cobra('cai na tela de gerência, direto no Dashboard dele', (await socio.locator('[data-dashboard-diretor]').count()) === 1);
// O cartão "Vendido hoje" do Início continua lá: abre o Início pelo menu.
await socio.evaluate(() => document.querySelector('[data-nav="inicio"]').click());
await socio.waitForTimeout(800);
tela = await texto(socio);
cobra('e o Início continua a um toque do menu', (await socio.locator('[data-inicio-gerente]').count()) === 1);
cobra('vê o cartão "Vendido hoje"', (await socio.locator('[data-vendido-hoje]').count()) === 1);
const total = limpa(await socio.locator('[data-vendido-total]').innerText().catch(() => ''));
cobra('com o total de hoje: R$ 150,00 (90 + 60, sem o de ontem)', /Total R\$\s?150,00/.test(total), total);
cobra('… aberto em recebido R$ 110,00 e fiado R$ 40,00 (o fiado de ontem não entra)', /Recebido R\$\s?110,00 Fiado R\$\s?40,00 Total/.test(total), total);
cobra('e diz quantas comandas: 2', /2 comandas hoje/.test(tela), (tela.match(/[^\n]*comandas hoje[^\n]*/) || [''])[0]);
cobra('não cumprimenta com o nome da gerente (Sarah)', !/Sarah/.test(tela));

console.log('\n### E NÃO VÊ O RESTO');
cobra('nenhum valor do mês na tela (12.345,67) nem a meta em reais (50.000)', !/12\.345|50\.000/.test(tela));
const g = await pedir(socio, '/api/gerencia');
cobra('a resposta do servidor só tem o total do dia, sem o mês nem o painel', g.status === 200 && !/12345|"receitas"|salario|3200/.test(g.t), g.t.slice(0, 140));
cobra('e o vendidoHoje tem só o do dia: recebido, fiado, total, comandas e o dia', JSON.stringify(Object.keys(g.j.vendidoHoje || {}).sort()) === JSON.stringify(['comandas', 'dia', 'fiado', 'recebido', 'total']), JSON.stringify(g.j.vendidoHoje));
cobra('… com os números certos: 110 + 40 = 150', g.j.vendidoHoje?.recebido === 110 && g.j.vendidoHoje?.fiado === 40 && g.j.vendidoHoje?.total === 150, JSON.stringify(g.j.vendidoHoje));
const dados = await pedir(socio, '/api/data');
cobra('o painel inteiro da dona (/api/data) continua fechado pra ele', dados.status === 401 || dados.status === 403, String(dados.status));
const itens = await socio.locator('[data-nav]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nav')));
cobra('o menu é o da gerente, com o Dashboard e o Bar ao vivo dele e SEM o Ponto', itens.join(',') === 'dashboard,aovivo,inicio,salao,reservas,compras,porcoes,estoque,fichas,equipe,extra,avisos', itens.join(','));
cobra('e não é cutucado pra bater o ponto', !/Você bateu seu ponto/.test(tela));
cobra('e não tem atalho de Ponto na tela inicial', (await socio.locator('[data-atalho="ponto"], [data-inicio-gerente] button:text-is("Ponto")').count()) === 0);
const bate = await pedir(socio, '/api/ponto', { acao: 'entrada', nome: 'Sócio' });
cobra('bater o ponto é recusado', bate.status === 403, String(bate.status));
const ve = await pedir(socio, '/api/ponto');
cobra('mas ver quem está no turno, pode', ve.status === 200 && Array.isArray(ve.j.equipeHoje), String(ve.status));
cobra('e nenhum salário vem junto', !/salario|3200|valorHora/.test(ve.t), ve.t.slice(0, 100));

console.log('\n### ELE FAZ O QUE A GERENTE FAZ');
const est = await pedir(socio, '/api/estoque');
cobra('o estoque abre pra ele', est.status === 200, String(est.status));
const extra = await pedir(socio, '/api/acessos', { acao: 'senha', papel: 'extra', nova: 'extra1234' });
cobra('abre o acesso do Extra', extra.status === 200, String(extra.status));
const dele = await pedir(socio, '/api/acessos', { acao: 'senha', papel: 'diretor', nova: 'outra1234' });
cobra('mas não troca a senha dele mesmo', dele.status === 403, String(dele.status));
const dela = await pedir(socio, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: 'outra1234' });
cobra('nem a da gerente', dela.status === 403, String(dela.status));
cobra('a senha dele continua a mesma', (await tentar(rua, 'diretor', SENHA_D)) === 200);

// ---------------------------------------------------------------------------
console.log('\n### A GERENTE NÃO GANHA O TOTAL DO DIA');
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_G });
cobra('a senha da gerente não abre a porta do diretor', (await tentar(rua, 'diretor', SENHA_G)) === 401);
const sarah = await novo();
await entrar(sarah, 'Gerente', SENHA_G);
await sarah.waitForTimeout(1500);
const gs = await pedir(sarah, '/api/gerencia');
cobra('o servidor não manda o total do dia pra gerente', gs.status === 200 && !('vendidoHoje' in gs.j) && !gs.j.diretor && !/vendidoHoje|\b150\b/.test(gs.t), gs.t.slice(0, 120));
cobra('e a tela dela não tem o cartão', (await sarah.locator('[data-vendido-hoje]').count()) === 0);
cobra('o ponto continua no menu dela', (await sarah.locator('[data-nav="ponto"]').count()) === 1);
cobra('e ela chama a gerente pelo nome (Sarah)', /Sarah/.test(await texto(sarah)));

console.log('\n### CORTAR O ACESSO DELE NÃO DERRUBA A GERENTE');
const cortou = await pedir(dona, '/api/acessos', { acao: 'desconectar', papel: 'diretor' });
cobra('a dona desconectou o diretor', cortou.status === 200, String(cortou.status));
await socio.waitForTimeout(32000); // o porteiro guarda as gerações por 30s
cobra('o aparelho dele cai', (await pedir(socio, '/api/gerencia')).status === 401);
cobra('a gerente continua dentro', (await pedir(sarah, '/api/gerencia')).status === 200);
const aparelhoNovo = await novo();
cobra('e a senha dele ainda abre uma sessão nova, num aparelho novo', (await tentar(aparelhoNovo, 'diretor', SENHA_D)) === 200);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
