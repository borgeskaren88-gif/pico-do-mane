// "GOSTARIA DE DEIXAR O LAYOUT DE NOSSAS METAS ASSIM." (a foto: um medidor em
//  semicírculo do vermelho ao verde, ponteiro, número grande no meio, duas
//  leituras de lado e uma barra vermelho/verde embaixo.)
//
// O que este teste guarda:
//   - o medidor aparece na meta da DONA (com valores em reais) e na da GERENTE
//     (só porcentagem: nenhum real chega no aparelho dela);
//   - o ponteiro está onde a meta está, e a barra diz o que já foi e o que falta;
//   - o "ocultar valores" da dona continua valendo no medidor.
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



const r0 = await linha('painel') || {};
await gravarLinha('painel', { ...r0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'Karen' } },
  metas: { [MES]: String(META) },
  receitas: [{ id: 'r1', data: `${MES}-01`, categoria: 'Caixa', descricao: 'Caixa', valor: String(FATURADO) }],
  estoque: [], cardapio: [], clientes: [], tarefasGerente: [], despesas: [], compras: [], diario: [],
});
await gravarLinha('jornadas', { gerente: { nome: 'Sarah Lima', dias: [3, 4, 5, 6], entrada: '16:00', saida: '00:00', salarioMes: 3200 } });
await fetch(`${BANCO}?chave=like.${MARCA}venda:*`, { method: 'DELETE' });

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

const TITULOS = ['Meta batida', 'Adiantada', 'No ritmo', 'Um pouco atrás', 'Atrás do ritmo', 'Mês começando', 'Mês fechou abaixo'];

console.log('\n### A META DA DONA (com os valores)');
const dona = await novo();
await dona.setViewportSize({ width: 1100, height: 900 });
await entrar(dona, 'Karen', 'Teste@123');
await dona.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => /^dashboard$/i.test(String(e.innerText || '').trim()) || e.getAttribute('data-nav') === 'hoje'); if (x) x.click(); });
await dona.waitForTimeout(2500);
const canto = dona.locator('button[title^="Meta de"]').first();
cobra('o relógio da meta está no Dashboard', (await canto.count()) === 1);
await canto.click();
await dona.waitForTimeout(800);
const painel = dona.locator('[role="dialog"] [data-medidor-meta]');
cobra('tocar nele abre o medidor em semicírculo', (await painel.count()) === 1);
const tD = limpa(await dona.locator('[role="dialog"]').innerText());
const pD = Number(await dona.locator('[role="dialog"] [data-medidor-ponteiro]').getAttribute('data-medidor-ponteiro'));
cobra('o ponteiro está em 25% da meta (12.345,67 de 50.000)', Math.abs(pD - 0.247) < 0.01, String(pD));
cobra('o número grande no meio: 25%', /25%/.test(tD), tD.slice(0, 80));
// A POSIÇÃO DE VERDADE do ponteiro (não só o número no atributo): com 25% da meta
// ele fica na metade ESQUERDA do arco, e mais perto do chão do que do topo.
const lado = await dona.evaluate(() => {
  const pt = document.querySelector('[role="dialog"] [data-medidor-ponteiro]').getBoundingClientRect();
  const sv = document.querySelector('[role="dialog"] [data-medidor-meta] svg').getBoundingClientRect();
  return { esquerda: (pt.left + pt.width / 2) < (sv.left + sv.width / 2), abaixoDoTopo: (pt.top + pt.height / 2) > sv.top + sv.height * 0.2 };
});
cobra('e está mesmo na metade esquerda do arco (25% é perto do começo)', lado.esquerda && lado.abaixoDoTopo, JSON.stringify(lado));
cobra('e o recado do estado, embaixo dele', TITULOS.some((t) => tD.includes(t)), TITULOS.filter((t) => tD.includes(t)).join(','));
cobra('as duas leituras de lado: "Deveria estar" e "Fecha o mês em"', /Deveria estar/.test(tD) && /Fecha o mês em/.test(tD));
cobra('a barra tem os valores: Feito R$ 12.345,67 e Falta R$ 37.654,33', /Feito R\$\s?12\.345,67/.test(tD) && /Falta R\$\s?37\.654,33/.test(tD), (tD.match(/Feito[^F]*Falta[^A-Z]*/) || [''])[0]);
cobra('a barra é vermelho/verde (as duas partes existem)', (await dona.locator('[role="dialog"] [data-medidor-feito]').count()) === 1 && (await dona.locator('[role="dialog"] [data-medidor-falta]').count()) === 1);
cobra('o editor continua a um toque ("Editar a meta")', /Editar a meta/.test(tD));

// O "Ocultar" do Dashboard esconde os valores também dentro do medidor.
await dona.mouse.click(5, 5);
await dona.waitForTimeout(500);
await dona.locator('button[title="Ocultar valores"]').first().click();
await dona.waitForTimeout(500);
await dona.locator('button[title^="Meta de"]').first().click();
await dona.waitForTimeout(800);
const tO = limpa(await dona.locator('[role="dialog"]').innerText());
cobra('com "Ocultar" ligado, os valores somem do medidor (R$ ••••)', !/12\.345|37\.654|50\.000/.test(tO) && /R\$ ••••/.test(tO), tO.slice(0, 160));
cobra('mas as porcentagens ficam (25%)', /25%/.test(tO));

console.log('\n### A META DA GERENTE (só porcentagem)');
await pedir(dona, '/api/acessos', { acao: 'senha', papel: 'gerente', nova: SENHA_G });
const sarah = await novo();
await entrar(sarah, 'Gerente', SENHA_G);
await sarah.waitForTimeout(1500);
const cartao = sarah.locator('[data-gerencia="meta"]');
cobra('o cartão da meta tem o medidor', (await cartao.locator('[data-medidor-meta]').count()) === 1);
const tG = limpa(await cartao.innerText());
const pG = Number(await cartao.locator('[data-medidor-ponteiro]').getAttribute('data-medidor-ponteiro'));
const ladoG = await sarah.evaluate(() => {
  const pt = document.querySelector('[data-gerencia="meta"] [data-medidor-ponteiro]').getBoundingClientRect();
  const sv = document.querySelector('[data-gerencia="meta"] [data-medidor-meta] svg').getBoundingClientRect();
  return (pt.left + pt.width / 2) < (sv.left + sv.width / 2);
});
cobra('o ponteiro dela também está na metade esquerda (25%)', ladoG === true);
cobra('ponteiro em 25% e o número 25%', Math.abs(pG - 0.25) < 0.001 && /25%/.test(tG), `${pG} ${tG.slice(0, 60)}`);
cobra('com o recado do estado', TITULOS.some((t) => tG.includes(t)));
cobra('"Deveria estar" e "Fecha o mês em" em porcentagem', /Deveria estar/.test(tG) && /Fecha o mês em/.test(tG) && (await cartao.locator('[data-medidor-lado] >> text=/%/').count()) >= 2);
cobra('a barra fala em %: Feito 25% e Falta 75%', /Feito 25%/.test(tG) && /Falta 75%/.test(tG), tG);
cobra('NENHUM real no cartão dela', !/R\$/.test(tG), tG);
const gs = await pedir(sarah, '/api/gerencia');
cobra('o servidor manda só porcentagens (inclusive o "deveria estar")', typeof gs.j.meta.pctDevia === 'number' && !/50000|50\.000|12345|12\.345/.test(gs.t), JSON.stringify(gs.j.meta));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
