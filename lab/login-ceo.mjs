// "NA HORA DE POR O LOGIN QUERO QUE SEJA CEO AÍ, EM VEZ DE DONA."
//
// O app atende VÁRIOS negócios; na tela de entrada ele ainda não sabe de qual
// é a pessoa até ela digitar o código — então mostrava os nomes genéricos
// ("Dona"), mesmo com "CEO" configurado em Meu negócio. Agora, com o código do
// bar da casa digitado (o aparelho dela já lembra), a lista traz o nome que a
// dona configurou.
//
//   - SEM código: nomes genéricos (a tela não sabe de quem é).
//   - código do BAR DA CASA: os nomes configurados ("CEO").
//   - código de OUTRO bar, ou inventado: igual ao de sempre (por pessoa) —
//     nenhuma informação a mais vaza pra quem não provou nada.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const painel = async () => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}painel`)).json())[0]?.valor || {};
const gravar = (chave, v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ chave, valor: v }]) });

const p0 = await painel();
await gravar(`${MARCA}painel`, { ...p0, negocio: { nome: 'Pico do Mané', cidade: 'Florianópolis', dona: 'Karen', papeis: { dona: 'CEO', cozinha: 'Cozinha', garcom: 'Atendimento', reservas: 'Reservas' } } });
// instalação de MUITOS negócios: tem mais um no registro
await gravar('adm:negocios', { 'pico-do-mane': { nome: 'Pico do Mané', ativo: true }, 'bar-do-ze': { nome: 'Bar do Zé', ativo: true } });

const get = async (q = '') => (await fetch(`${BASE}/api/negocio${q}`)).json();
const rotDona = (j) => ((j.papeis || []).find(([v]) => v === 'dona') || [])[1];

console.log('\n### o endereço da tela de entrada');
const sem = await get();
cobra('sem código: nomes genéricos ("Dona")', sem.multi === true && rotDona(sem) === 'Dona', JSON.stringify(sem.papeis));
const casa = await get('?codigo=pico-do-mane');
cobra('código do bar da casa: "CEO"', rotDona(casa) === 'CEO', JSON.stringify(casa.papeis));
cobra('e os outros acessos com os nomes dele', (casa.papeis || []).some(([v, r]) => v === 'cozinha' && r === 'Cozinha') && (casa.papeis || []).some(([v]) => v === 'gerente'));
cobra('sem dado nenhum do negócio na resposta (nem o nome)', casa.nome === '' && !JSON.stringify(casa).includes('Pico do Mané') && !JSON.stringify(casa).includes('Karen'), JSON.stringify(casa).slice(0, 160));
const outro = await get('?codigo=bar-do-ze');
cobra('código de OUTRO bar: igual ao de sempre (por pessoa), sem "CEO"', outro.modo === 'pessoas' && !JSON.stringify(outro).includes('CEO'), JSON.stringify(outro));
const falso = await get('?codigo=nao-existe');
cobra('código inventado: igual ao de outro bar (não dá pra descobrir quem é cliente)', JSON.stringify(falso) === JSON.stringify(outro.modo === 'pessoas' ? { ...outro } : outro), JSON.stringify(falso));

console.log('\n### a tela de entrada, no celular dela (o código já fica lembrado)');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => { console.log('[pageerror]', e.message.slice(0, 160)); ruim++; });
await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1800);
const opcoes = () => pg.$$eval('select[data-quem] option', (os) => os.map((o) => o.textContent));
cobra('antes do código: "Dona"', (await opcoes()).includes('Dona'), JSON.stringify(await opcoes()));
await pg.locator('input[placeholder="ex: boteco-da-ana"]').fill('pico-do-mane');
await pg.waitForTimeout(1500);
cobra('depois do código do Pico: "CEO" no lugar de "Dona"', (await opcoes()).includes('CEO') && !(await opcoes()).includes('Dona'), JSON.stringify(await opcoes()));
{ const o = await opcoes(); cobra('a lista continua completa (Cozinha, Atendimento, Reservas)', ['Cozinha', 'Atendimento', 'Reservas'].every((x) => o.includes(x)), JSON.stringify(o)); }
await pg.locator('select[data-quem]').selectOption({ label: 'CEO' });
await pg.locator('input[type="password"]').first().fill('Teste@123');
// (o nome na tela é "CEO", mas por baixo continua sendo o acesso da dona: é o
// que o servidor recebe. A senha do Pico num app de vários negócios mora no
// banco, e o laboratório não tem — então olho o que a tela ENVIA.)
const envio = pg.waitForRequest((r) => r.url().includes('/api/login') && r.method() === 'POST');
await pg.locator('button:has-text("Entrar")').first().click();
const corpo = JSON.parse((await envio).postData() || '{}');
cobra('escolher "CEO" envia o acesso da dona, com o código do Pico', corpo.papel === 'dona' && corpo.codigo === 'pico-do-mane', JSON.stringify({ papel: corpo.papel, codigo: corpo.codigo }));

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
