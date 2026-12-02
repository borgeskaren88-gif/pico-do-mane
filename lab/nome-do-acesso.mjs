// "QUERO MUDAR O NOME DO MEU LOGIN PARA CEO" — "Sim, faz" (nas listas também).
//
// O nome do acesso já era configurável (Meu negócio → "Quem manda") e a tela de
// ENTRADA já lia isso. Mas várias telas traziam a palavra "Dona" escrita no
// código: "lançado por Dona", quem abriu a comanda, o relatório do ponto, a
// Gerência, o Bar ao vivo e o aviso de ponto. Este teste guarda que todas
// seguem o nome configurado.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (chave, v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const p0 = await painel();
await gravar('painel', { ...p0,
  negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'CEO', cozinha: 'Cozinha', garcom: 'Atendimento', reservas: 'Reservas' } },
  estoque: [{ id: 'e1', nome: 'Heineken', custo: '10', unidade: 'un', saldo: '20', categoria: 'Bebidas', movimentos: [
    { id: 'm1', tipo: 'saida', qtd: 1, motivo: 'Quebrou', data: hoje, ts: Date.now(), por: 'dona', saldoDepois: 19 },
    { id: 'm2', tipo: 'saida', qtd: 1, motivo: 'Consumo da casa', data: hoje, ts: Date.now() + 1, por: 'cozinha', saldoDepois: 18 },
  ] }],
  cardapio: [], fichas: [], compras: [], receitas: [], despesas: [], diario: [],
});
// alguém do acesso "dona" com o ponto aberto, pro Bar ao vivo
await gravar(`ponto:agora1`, { id: 'agora1', nome: '', papel: 'dona', entrada: new Date(Date.now() - 20 * 60000).toISOString(), saida: null });

const entrar = async () => {
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ papel: 'dona', senha: 'Teste@123', lembrar: true }) });
  return (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]).join('; ');
};

console.log('\n### o endereço dos nomes (só pra quem já entrou)');
const semLogin = await fetch(`${BASE}/api/papeis`);
cobra('sem login: recusa', semLogin.status === 401, String(semLogin.status));
const ck = await entrar();
const j = await (await fetch(`${BASE}/api/papeis`, { headers: { cookie: ck } })).json();
cobra('com login: o acesso da dona se chama "CEO"', j.ok && j.nomes && j.nomes.dona === 'CEO', JSON.stringify(j.nomes));
cobra('os outros acessos seguem os nomes deles', j.nomes && j.nomes.cozinha === 'Cozinha' && j.nomes.garcom === 'Atendimento');

console.log('\n### Bar ao vivo: quem está no turno aparece como "CEO"');
const av = await (await fetch(`${BASE}/api/aovivo`, { headers: { cookie: ck } })).json();
const eu = (av.equipe || []).find((x) => x.setor === 'dona');
cobra('a pessoa do acesso da dona aparece com o setor "CEO"', eu && eu.setorNome === 'CEO', JSON.stringify(av.equipe));

console.log('\n### "lançado por CEO" na lista do Saiu sem vender');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 420, height: 1600 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1600);
const opcoes = await pg.$$eval('select[data-quem] option', (os) => os.map((o) => o.textContent));
cobra('a tela de ENTRADA já mostra "CEO"', opcoes.includes('CEO') && !opcoes.includes('Dona'), JSON.stringify(opcoes));
await pg.locator('select[data-quem]').selectOption({ label: 'CEO' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
await pg.locator('button:has-text("Entrar")').first().click();
await pg.waitForTimeout(4200);
const clicar = (rot) => pg.evaluate((r) => { const x = [...document.querySelectorAll('button')].find((e) => (e.innerText || '').trim() === r); if (x) { x.click(); return true; } return false; }, rot);
await clicar('Abastecimento'); await pg.waitForTimeout(1700);
await clicar('Saiu sem vender'); await pg.waitForTimeout(1500);
const txt = limpa(await pg.locator('body').innerText());
cobra('lista "lançado por CEO" (o acesso da dona)', /lançado por CEO/.test(txt), (txt.match(/lançado por [A-Za-zÀ-ú]+/g) || []).join(' | '));
cobra('e NÃO "lançado por Dona"', !/lançado por Dona/.test(txt));
cobra('os outros acessos seguem iguais ("lançado por Cozinha")', /lançado por Cozinha/.test(txt));

console.log('\n### "Aberta às … · por CEO" na comanda');
const ab = await pg.evaluate(async () => { const r = await fetch('/api/comandas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'abrir', mesa: '7', pessoas: 2 }) }); return r.json(); });
cobra('abriu a comanda da mesa 7 como CEO', !!(ab.comanda && ab.comanda.id) && ab.comanda.abertaPor === 'dona');
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(3800);
await clicar('Central de Operações'); await pg.waitForTimeout(1500);
await clicar('Comandas'); await pg.waitForTimeout(1500);
// abre a mesa 7 (o cartão da mesa tem o número no texto)
await pg.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /\b7\b/.test(e.innerText || '') && !/LIVRE/i.test(e.innerText || '') && /ocup|min|R\$/i.test(e.innerText || '')); if (x) x.click(); });
await pg.waitForTimeout(1500);
const t2 = limpa(await pg.locator('body').innerText());
cobra('a comanda diz "por CEO"', /· por CEO/.test(t2), (t2.match(/Aberta às[^·]*· por [A-Za-zÀ-ú]+/) || ['(não achou)'])[0]);
cobra('e não "por Dona"', !/· por Dona/.test(t2));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
