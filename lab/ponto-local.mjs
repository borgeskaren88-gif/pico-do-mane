// "QUERIA QUE ELE CONSEGUISSE USAR A LOCALIZAÇÃO NO PONTO, PRA MIM SABER SE AS
//  PESSOAS ESTÃO BATENDO O PONTO NO BAR OU JÁ FORA DO BAR, FORA DO HORÁRIO DE
//  TRABALHO."
//
// O que este teste guarda:
//   A CONTA — distância até o bar com a folga do GPS: perto é "no bar", longe
//     (mesmo com a folga toda) é "fora", sinal ruim é "incerto", sem leitura é
//     "sem localização". Fica guardado SÓ status, distância redonda e precisão:
//     nunca a coordenada da pessoa.
//   O HORÁRIO — entrada mais de 30 min antes da escala e saída mais de 30 min
//     depois aparecem; turno lançado à mão, não (foi a dona quem digitou); dia
//     de folga aparece.
//   A TELA DA EQUIPE — só pede a localização depois que a dona marca o bar, diz
//     que pede e o que guarda, e NUNCA impede de bater (quem nega bate igual).
//   A TELA DA DONA — marcar o bar estando lá, mudar o raio, desligar; o resumo
//     "Onde e quando bateram" e a linha de cada turno.
//   O SIGILO — onde cada um bateu é assunto só da dona: o colega do setor, a
//     gerente e o diretor não recebem.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const BANCO = 'http://127.0.0.1:54321/rest/v1/pdm_dados';
const MARCA = process.env.LAB_MARCA || '';
let ruim = 0;
const cobra = (r, ok, e = '') => { if (!ok) ruim++; console.log(`  ${ok ? 'ok  ' : 'RUIM'}  ${r}${e ? `  [${e}]` : ''}`); };
const linha = async (chave) => (await (await fetch(`${BANCO}?select=valor&chave=eq.${MARCA}${chave}`)).json())[0]?.valor;
const linhas = async (prefixo) => (await (await fetch(`${BANCO}?select=chave,valor&chave=like.${encodeURIComponent(MARCA + prefixo)}*`)).json());
const gravarLinha = (chave, v) => fetch(BANCO, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ chave: `${MARCA}${chave}`, valor: v }]) });
const limpa = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

await import('./sem-extensao.mjs');
const L = await import('../lib/localBar.js');

// ---------- a conta ----------
console.log('\n### A CONTA (lib/localBar.js)');
const BAR = { lat: -27.6, lng: -48.5, raio: 150 };
const M_LAT = 1 / 111195; // 1 metro em graus de latitude
const em = (m, precisao) => ({ lat: BAR.lat + m * M_LAT, lng: BAR.lng, precisao });
cobra('a distância bate com o mapa (0,01° de latitude ≈ 1,11 km)', Math.abs(L.distanciaM(BAR, { lat: BAR.lat + 0.01, lng: BAR.lng }) - 1112) < 3, String(L.distanciaM(BAR, { lat: BAR.lat + 0.01, lng: BAR.lng })));
cobra('sem o bar marcado, não há o que avaliar (null) — o ponto fica como sempre foi', L.avaliarBatida(null, em(10, 5)) === null && L.avaliarBatida({ lat: 0, lng: 0 }, em(10, 5)) === null && L.avaliarBatida({ lat: 'x' }, em(10, 5)) === null);
const a40 = L.avaliarBatida(BAR, em(40, 20));
cobra('a 40 m, com sinal bom: "no bar", a 40 m', a40.status === 'bar' && a40.dist === 40 && a40.precisao === 20, JSON.stringify(a40));
cobra('o que fica guardado é só status, distância e precisão — nada de coordenada', JSON.stringify(Object.keys(a40)) === '["status","dist","precisao"]');
cobra('a 140 m (dentro dos 150): no bar', L.avaliarBatida(BAR, em(140, 10)).status === 'bar');
cobra('a 200 m com 80 m de folga do GPS: benefício da dúvida — no bar', L.avaliarBatida(BAR, em(200, 80)).status === 'bar');
cobra('a 400 m com sinal bom (30 m): fora do bar, a 400 m', (() => { const x = L.avaliarBatida(BAR, em(400, 30)); return x.status === 'fora' && x.dist === 400; })());
cobra('a 400 m com sinal ruim (300 m): incerto — nem acusa, nem confirma', L.avaliarBatida(BAR, em(400, 300)).status === 'incerto');
cobra('a folga do GPS tem teto: 600 m com 500 m de folga não vira "no bar"', L.avaliarBatida(BAR, em(600, 500)).status !== 'bar');
cobra('a 3 km com 2 km de folga: nem com a folga toda caberia no bar — fora', L.avaliarBatida(BAR, em(3000, 2000)).status === 'fora');
cobra('a 500 m com 1,5 km de folga: incerto', L.avaliarBatida(BAR, em(500, 1500)).status === 'incerto');
cobra('com raio de 300 m, a 250 m é no bar', L.avaliarBatida({ ...BAR, raio: 300 }, em(250, 10)).status === 'bar');
cobra('raio fora das opções (999) vira 150', L.raioValido(999) === 150 && L.raioValido('300') === 300 && L.avaliarBatida({ ...BAR, raio: 999 }, em(250, 10)).status === 'fora');
const semx = [L.avaliarBatida(BAR, { erro: 'negado' }), L.avaliarBatida(BAR, { erro: 'hackeado' }), L.avaliarBatida(BAR, null), L.avaliarBatida(BAR, { lat: 0, lng: 0, precisao: 5 }), L.avaliarBatida(BAR, { lat: 'abc', lng: 2 }), L.avaliarBatida(BAR, { lat: 95, lng: 2 })];
cobra('sem leitura: "sem localização" com o motivo certo (e motivo estranho vira "indisponivel")', JSON.stringify(semx.map((x) => `${x.status}/${x.motivo}`)) === JSON.stringify(['sem/negado', 'sem/indisponivel', 'sem/sem-resposta', 'sem/invalido', 'sem/invalido', 'sem/invalido']), JSON.stringify(semx));
cobra('coordenada em texto ("-27.6") também serve', L.avaliarBatida(BAR, { lat: String(BAR.lat), lng: String(BAR.lng), precisao: '12' }).status === 'bar');
const longe = L.avaliarBatida(BAR, em(3237, 15));
cobra('longe, a distância fica redonda de 100 em 100 m (3.237 m → 3.200 m, "3,2 km")', longe.dist === 3200 && L.distTxt(longe.dist) === '3,2 km', JSON.stringify(longe));
cobra('perto, de 10 em 10 m ("47 m" → "50 m")', L.avaliarBatida(BAR, em(47, 5)).dist === 50 && L.distTxt(47) === '50 m');
cobra('em palavras: no bar / fora do bar (a 3,2 km) / incerto / sem localização (com o porquê)',
  L.textoDoLocal({ status: 'bar', dist: 40 }) === 'no bar'
  && L.textoDoLocal({ status: 'fora', dist: 3200 }) === 'fora do bar (a 3,2 km)'
  && L.textoDoLocal({ status: 'incerto', dist: 400, precisao: 1500 }) === 'local incerto (sinal fraco, ~1,5 km)'
  && L.textoDoLocal({ status: 'sem', motivo: 'negado' }) === 'sem localização (não deixou o celular mostrar)'
  && L.textoDoLocal({ status: 'sem', motivo: 'xyz' }) === 'sem localização (o celular não achou)'
  && L.textoDoLocal(null) === '');
cobra('pede atenção: fora e sem; no bar e incerto, não', L.localPedeAtencao({ status: 'fora' }) && L.localPedeAtencao({ status: 'sem' }) && !L.localPedeAtencao({ status: 'bar' }) && !L.localPedeAtencao({ status: 'incerto' }) && !L.localPedeAtencao(null));

console.log('\n### O HORÁRIO');
const TODOS = [0, 1, 2, 3, 4, 5, 6];
const NOITE = { dias: TODOS, entrada: '16:00', saida: '00:00' };
const turno = (data, ent, sai, extra = {}) => ({ id: `t-${data}-${ent}`, nome: 'Teo', papel: 'cozinha', data, entrada: new Date(`${data}T${ent}:00-03:00`).toISOString(), saida: sai ? new Date(sai).toISOString() : null, ...extra });
const h1 = L.horarioDaBatida(turno('2026-12-10', '14:50', '2026-12-11T01:15:00-03:00'), NOITE);
cobra('entrou 14:50 pra escala das 16h: 70 min antes; saiu 01:15 pra escala até 00h: 75 min depois', h1.entrouAntes === 70 && h1.saiuDepois === 75 && h1.escalaEntrada === '16:00' && h1.escalaSaida === '00:00', JSON.stringify(h1));
const h2 = L.horarioDaBatida(turno('2026-12-10', '15:40', '2026-12-11T00:25:00-03:00'), NOITE);
cobra('15:40 e 00:25 estão dentro dos 30 min de folga: nada marcado', !h2.entrouAntes && !h2.saiuDepois, JSON.stringify(h2));
const h3 = L.horarioDaBatida(turno('2026-12-10', '07:10', '2026-12-10T16:45:00-03:00'), { dias: TODOS, entrada: '08:00', saida: '16:00' });
cobra('turno de dia (08h–16h): 50 min antes e 45 min depois', h3.entrouAntes === 50 && h3.saiuDepois === 45, JSON.stringify(h3));
cobra('turno ainda aberto: só a entrada é julgada', JSON.stringify(L.horarioDaBatida(turno('2026-12-10', '14:00', null), NOITE)) === JSON.stringify({ escalaEntrada: '16:00', escalaSaida: '00:00', entrouAntes: 120 }));
cobra('dia fora da escala: marcado como folga', L.horarioDaBatida(turno('2026-12-10', '16:00', '2026-12-11T00:00:00-03:00'), { dias: [1], entrada: '16:00', saida: '00:00' }).foraDoDia === true);
cobra('sem jornada (ou jornada torta) não inventa horário', L.horarioDaBatida(turno('2026-12-10', '14:00', null), null) === null && L.horarioDaBatida(turno('2026-12-10', '14:00', null), { dias: TODOS, entrada: '25:00', saida: '00:00' }) === null && L.horarioDaBatida(turno('2026-12-10', '14:00', null), { dias: [], entrada: '16:00', saida: '00:00' }) === null);
cobra('minutos em palavras: 45 min, 1h10, 2h', L.minTxt(45) === '45 min' && L.minTxt(70) === '1h10' && L.minTxt(120) === '2h');

console.log('\n### O AVISO E O RESUMO');
const tFora = { ...turno('2026-12-10', '14:50', '2026-12-11T01:15:00-03:00'), localEntrada: { status: 'fora', dist: 3200, precisao: 15 }, localSaida: { status: 'bar', dist: 20, precisao: 10 } };
cobra('aviso da entrada: "fora do bar (a 3,2 km) · 1h10 antes da escala (16:00)"', L.alertaDaBatida(tFora, 'entrada', NOITE) === 'fora do bar (a 3,2 km) · 1h10 antes da escala (16:00)', L.alertaDaBatida(tFora, 'entrada', NOITE));
cobra('aviso da saída (no bar, mas tarde): "1h15 depois da escala (00:00)"', L.alertaDaBatida(tFora, 'saida', NOITE) === '1h15 depois da escala (00:00)', L.alertaDaBatida(tFora, 'saida', NOITE));
cobra('tudo normal: aviso vazio (a notificação fica como sempre foi)', L.alertaDaBatida({ ...turno('2026-12-10', '15:55', '2026-12-11T00:05:00-03:00'), localEntrada: { status: 'bar', dist: 10 } }, 'entrada', NOITE) === '');
cobra('entrada em dia de folga avisa', L.alertaDaBatida(turno('2026-12-10', '16:00', null), 'entrada', { dias: [1], entrada: '16:00', saida: '00:00' }) === 'dia de folga na escala');
const res = L.batidasPraOlhar([
  tFora,
  { ...turno('2026-12-09', '15:55', '2026-12-10T00:05:00-03:00'), id: 'ok', localEntrada: { status: 'bar', dist: 10 }, localSaida: { status: 'incerto', dist: 400, precisao: 900 } },
  { ...turno('2026-12-08', '12:00', '2026-12-09T03:00:00-03:00'), id: 'manual', manual: true },
  { ...turno('2026-12-07', '16:00', '2026-12-08T00:00:00-03:00'), id: 'semloc', localEntrada: { status: 'sem', motivo: 'negado' } },
  { ...turno('2026-12-06', '12:00', null), id: 'dona', papel: 'dona' },
], { cozinha: NOITE });
cobra('contagem: 2 no bar, 1 fora, 1 incerto, 1 sem', JSON.stringify(res.contagem) === JSON.stringify({ bar: 2, fora: 1, incerto: 1, sem: 1 }) && res.comLocal === 5, JSON.stringify(res.contagem));
cobra('pra olhar: a saída tarde, a entrada fora+cedo, a entrada sem localização — do mais novo pro mais velho', JSON.stringify(res.itens.map((i) => i.id)) === JSON.stringify([`${tFora.id}:saida`, `${tFora.id}:entrada`, 'semloc:entrada']), JSON.stringify(res.itens.map((i) => i.id)));
cobra('o turno lançado à mão e o ponto da dona ficam de fora', !res.itens.some((i) => i.regId === 'manual' || i.regId === 'dona'));
const it = res.itens.find((i) => i.id === `${tFora.id}:entrada`);
cobra('o item da entrada traz o local e os minutos com a escala', it.local.status === 'fora' && it.minutos === 70 && it.escalaEntrada === '16:00' && it.escalaSaida === '00:00');
const madrugada = turno('2026-12-10', '01:30', '2026-12-10T03:00:00-03:00');
cobra('entrada à 1h30 pra escala das 16h: não é "14h30 antes", é "fora do horário da escala (16:00 às 00:00)"', L.alertaDaBatida(madrugada, 'entrada', NOITE) === 'fora do horário da escala (16:00 às 00:00)', L.alertaDaBatida(madrugada, 'entrada', NOITE));
cobra('até 4h ainda conta em horas: saída 03:59 = "3h59 depois da escala (00:00)"; 04:01 já é "fora do horário"', L.horarioTxt('saida', 239, '16:00', '00:00') === '3h59 depois da escala (00:00)' && L.horarioTxt('saida', 241, '16:00', '00:00') === 'fora do horário da escala (16:00 às 00:00)' && L.horarioTxt('entrada', 240, '16:00', '00:00') === '4h antes da escala (16:00)');
const folga = L.batidasPraOlhar([turno('2026-12-10', '16:00', '2026-12-11T00:00:00-03:00')], { cozinha: { dias: [1], entrada: '16:00', saida: '00:00' } });
cobra('turno em dia de folga entra uma vez só (não duas, entrada e saída)', folga.itens.length === 1 && folga.itens[0].tipo === 'folga');
cobra('lista vazia e lixo não quebram', L.batidasPraOlhar(null, null).itens.length === 0 && L.batidasPraOlhar([null, 1, 'x', {}], {}).itens.length === 0);

// ---------- a tela ----------
// O bar de mentira e onde cada um está, em metros ao norte dele.
const PERTO = { latitude: BAR.lat + 40 * M_LAT, longitude: BAR.lng, accuracy: 20 };
const LONGE = { latitude: BAR.lat + 3202 * M_LAT, longitude: BAR.lng, accuracy: 15 };
const UM_KM = { latitude: BAR.lat + 1201 * M_LAT, longitude: BAR.lng, accuracy: 25 };
const NO_BAR = { latitude: BAR.lat, longitude: BAR.lng, accuracy: 12 };

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const novo = async (geo) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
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
const pedir = (pg, url, corpo) => pg.evaluate(async (x) => {
  const r = await fetch(x.url, x.corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.corpo) } : { cache: 'no-store' });
  let j = null; let t = '';
  try { t = await r.text(); j = JSON.parse(t); } catch { /* sem json */ }
  return { status: r.status, j, t };
}, { url, corpo });
const texto = async (pg) => limpa(await pg.locator('body').innerText());
const irPonto = async (pg) => {
  await pg.evaluate(() => { const x = [...document.querySelectorAll('button, [data-nav]')].find((e) => /^ponto$/i.test(String(e.innerText || '').trim()) || e.getAttribute('data-nav') === 'ponto'); if (x) x.click(); });
  await pg.waitForTimeout(2500);
};
// O que o celular mandou no POST da batida (pra conferir que foi ou não foi a localização).
const corpos = [];
const espiar = (pg) => pg.on('request', (r) => { if (r.url().endsWith('/api/ponto') && r.method() === 'POST') { try { corpos.push(JSON.parse(r.postData() || '{}')); } catch { /* */ } } });
const bater = async (pg, nome, botao = 'Registrar Entrada') => {
  if (nome) await pg.locator('input[placeholder="Ex.: Maria"]').fill(nome);
  await pg.locator(`button:has-text("${botao}")`).first().click();
  await pg.waitForTimeout(3500);
};
const registroDe = async (nome) => (await linhas('ponto:')).map((x) => x.valor).filter((v) => v && v.nome === nome).sort((a, b2) => String(b2.entrada).localeCompare(String(a.entrada)))[0];

console.log('\n### ANTES DE MARCAR O BAR: tudo como sempre foi');
const dona = await novo(NO_BAR);
await entrar(dona, 'Dona', 'Teste@123');
for (const [papel, senha] of [['cozinha', 'Cozinha@1'], ['garcom', 'Garcom@1'], ['gerente', 'Gerente@1']]) await pedir(dona, '/api/acessos', { acao: 'senha', papel, nova: senha });

const coz = await novo(PERTO);
espiar(coz);
await entrar(coz, 'Cozinha', 'Cozinha@1');
let g = await pedir(coz, '/api/ponto');
cobra('sem o bar marcado, o ponto diz à equipe que a localização está desligada', g.j?.ok && g.j.config?.localLigado === false, JSON.stringify(g.j?.config));
cobra('e a tela não fala de localização', (await coz.locator('[data-aviso-local]').count()) === 0);
await bater(coz, 'Zé Antes');
cobra('a batida não leva localização nenhuma', corpos.length === 1 && !('local' in corpos[0]), JSON.stringify(corpos));
const ze = await registroDe('Zé Antes');
cobra('e o registro fica igual ao de sempre (sem campo de local)', ze && !('localEntrada' in ze), JSON.stringify(ze));
await bater(coz, null, 'Registrar Saída');

console.log('\n### A DONA MARCA O BAR');
await irPonto(dona);
cobra('a dona vê o convite pra marcar o bar', (await dona.locator('[data-local-convite]').count()) === 1 && /Estou no bar — marcar este lugar/.test(await texto(dona)));
await dona.locator('button:has-text("Estou no bar — marcar este lugar")').click();
await dona.waitForTimeout(3000);
let lb = await linha('localBar');
cobra('o local do bar fica guardado (com o raio de 150 m)', lb && Math.abs(lb.lat - BAR.lat) < 1e-6 && Math.abs(lb.lng - BAR.lng) < 1e-6 && lb.raio === 150 && lb.precisao === 12 && !!lb.em, JSON.stringify(lb));
cobra('e a tela confirma: "Marcado!"', /Marcado! Daqui pra frente/.test(limpa(await dona.locator('[data-msg-local]').innerText().catch(() => ''))));
cobra('o convite vira o resumo, com o raio', (await dona.locator('[data-local-convite]').count()) === 0 && /Local do bar marcado em .* até 150 m/.test(limpa(await dona.locator('[data-local-opcoes]').innerText())));
cobra('a cozinha não marca o bar (403)', (await pedir(coz, '/api/ponto', { acao: 'local', lat: 1, lng: 1, precisao: 5 })).status === 403);
const fraco = await pedir(dona, '/api/ponto', { acao: 'local', lat: -27.7, lng: -48.6, precisao: 1500 });
cobra('sinal fraco demais (1,5 km) não marca — e o local antigo fica', fraco.status === 400 && /fraco/.test(fraco.j?.erro || '') && Math.abs((await linha('localBar')).lat - BAR.lat) < 1e-6, JSON.stringify(fraco.j));
cobra('coordenada torta não marca', (await pedir(dona, '/api/ponto', { acao: 'local', lat: 'abc', lng: 3 })).status === 400);

console.log('\n### A EQUIPE BATE');
await coz.reload({ waitUntil: 'domcontentloaded' });
await coz.waitForTimeout(3500);
cobra('agora a tela da equipe avisa que lê a localização, quando e o que guarda', /uma vez.*só pra saber se você está no bar.*nunca o lugar onde você estava.*vale do mesmo jeito/.test(limpa(await coz.locator('[data-aviso-local]').innerText().catch(() => ''))));
corpos.length = 0;
await bater(coz, 'Ana Cozinha');
cobra('a batida leva a leitura do celular', corpos.length === 1 && corpos[0].local && Math.abs(corpos[0].local.lat - PERTO.latitude) < 1e-6 && corpos[0].local.precisao === 20, JSON.stringify(corpos[0]));
cobra('e a pessoa vê "No bar."', /Entrada registrada — bom trabalho, Ana Cozinha! 👋 📍 No bar\./.test(await texto(coz)));
let ana = await registroDe('Ana Cozinha');
cobra('no registro: no bar, a 40 m, sinal de 20 m', ana?.localEntrada?.status === 'bar' && ana.localEntrada.dist === 40 && ana.localEntrada.precisao === 20, JSON.stringify(ana?.localEntrada));
const cru = JSON.stringify(await linhas('ponto:'));
cobra('e em lugar nenhum do ponto fica a coordenada de quem bateu', !cru.includes(String(PERTO.latitude).slice(0, 9)) && !/"lat"|"lng"/.test(cru));
g = await pedir(coz, '/api/ponto');
cobra('a cozinha NÃO recebe onde os colegas (nem ela) bateram', g.j.ok && g.j.registros.length >= 2 && !JSON.stringify(g.j.registros).includes('localEntrada') && !('localBar' in g.j), Object.keys(g.j).join(','));
cobra('mas sabe que a localização está ligada', g.j.config?.localLigado === true);

// Sem permissão: o celular nega (Caio, no mesmo login da cozinha).
const coz2 = await novo(null);
espiar(coz2);
await entrar(coz2, 'Cozinha', 'Cozinha@1');
corpos.length = 0;
await bater(coz2, 'Caio Cozinha');
const caio = await registroDe('Caio Cozinha');
cobra('quem não deixa ler a localização bate IGUAL (o ponto não trava)', !!caio && !caio.saida, JSON.stringify(caio));
cobra('fica "sem localização" com o motivo', caio?.localEntrada?.status === 'sem' && ['negado', 'tempo', 'indisponivel'].includes(caio.localEntrada.motivo), JSON.stringify(caio?.localEntrada));
cobra('e a pessoa é avisada de que a dona vai ver assim', /Foi sem localização — a dona vai ver assim/.test(await texto(coz2)));

// Longe: o garçom a 3,2 km.
const gar = await novo(LONGE);
await entrar(gar, 'Atendimento', 'Garcom@1');
await bater(gar, 'Bia Atendimento');
const bia = await registroDe('Bia Atendimento');
cobra('a 3,2 km: fora do bar, a 3.200 m', bia?.localEntrada?.status === 'fora' && bia.localEntrada.dist === 3200, JSON.stringify(bia?.localEntrada));
cobra('e a pessoa vê que saiu "fora do bar" (sem surpresa depois)', /Pela localização, você não estava no bar — a dona vai ver assim/.test(await texto(gar)));
const sGar = await pedir(gar, '/api/ponto', { acao: 'saida', nome: 'Bia Atendimento', local: { lat: LONGE.latitude, lng: LONGE.longitude, precisao: 15 } });
cobra('a resposta da saída pro garçom não traz o local guardado do turno (só o "onde" desta batida)', sGar.j?.ok && !('localEntrada' in (sGar.j.registro || {})) && !('localSaida' in (sGar.j.registro || {})) && sGar.j.local?.status === 'fora', JSON.stringify(sGar.j).slice(0, 200));
// reabre a Bia pra ela aparecer em "Trabalhando agora"
await gar.reload({ waitUntil: 'domcontentloaded' }); await gar.waitForTimeout(3000);
await bater(gar, 'Bia Atendimento');

// A Ana sai, e já está a 1,2 km (bateu a saída do caminho de casa).
await coz.context().setGeolocation(UM_KM);
await coz.reload({ waitUntil: 'domcontentloaded' }); await coz.waitForTimeout(3500);
await coz.locator('input[placeholder="Ex.: Maria"]').fill('Ana Cozinha');
await coz.waitForTimeout(300);
await bater(coz, null, 'Registrar Saída');
ana = await registroDe('Ana Cozinha');
cobra('a saída de longe fica marcada: fora do bar, a 1,2 km (e a entrada continua "no bar")', ana?.localSaida?.status === 'fora' && ana.localSaida.dist === 1200 && ana.localEntrada?.status === 'bar', JSON.stringify([ana?.localEntrada, ana?.localSaida]));

// A gerente e o diretor também não recebem.
const ger = await novo(null);
await entrar(ger, 'Gerente', 'Gerente@1');
g = await pedir(ger, '/api/ponto');
cobra('a gerente não recebe o local de ninguém (nem no "equipe hoje")', g.j?.ok && !/localEntrada|localSaida|"dist"/.test(JSON.stringify(g.j)) && !('localBar' in g.j), JSON.stringify(g.j).slice(0, 160));

console.log('\n### O HORÁRIO NA TELA DA DONA');
// Escala da noite todo dia; o atendimento folga HOJE.
const calBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const horaAgora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const maisDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// O ponto grava o dia do calendário (o mesmo que o servidor usa).
const HOJE = calBR; void horaAgora;
const dsHoje = new Date(`${HOJE}T12:00:00Z`).getUTCDay();
await gravarLinha('jornadas', { cozinha: { dias: TODOS, entrada: '16:00', saida: '00:00' }, garcom: { dias: TODOS.filter((d) => d !== dsHoje), entrada: '16:00', saida: '00:00' } });
const iso = (d, hm) => new Date(`${d}T${hm}:00-03:00`).toISOString();
await gravarLinha('ponto:teo1', { id: 'teo1', nome: 'Teo Horario', papel: 'cozinha', data: HOJE, entrada: iso(HOJE, '14:50'), saida: iso(maisDias(HOJE, 1), '01:15') });
await gravarLinha('ponto:lu1', { id: 'lu1', nome: 'Lu Manual', papel: 'cozinha', data: HOJE, entrada: iso(HOJE, '12:00'), saida: iso(maisDias(HOJE, 1), '03:00'), manual: true });
await gravarLinha('ponto:rui1', { id: 'rui1', nome: 'Rui Folga', papel: 'garcom', data: HOJE, entrada: iso(HOJE, '16:00'), saida: iso(maisDias(HOJE, 1), '00:00') });
await dona.reload({ waitUntil: 'domcontentloaded' }); await dona.waitForTimeout(3800);
await irPonto(dona);
const card = dona.locator('[data-onde-bateram]');
cobra('a lista mostra 6 de cada vez, com "Ver todas"', (await card.locator('[data-batida-olhar]').count()) === 6 && (await card.locator('button:has-text("Ver todas")').count()) === 1);
await card.locator('button:has-text("Ver todas")').click();
await dona.waitForTimeout(400);
const tc = limpa(await card.innerText().catch(() => ''));
cobra('o resumo conta as batidas: 1 no bar, 4 fora, 1 sem localização', /Batidas com localização: 1 no bar · 4 fora do bar · 1 sem localização\./.test(tc), tc.slice(0, 200));
cobra('lista a Bia "fora do bar (a 3,2 km)"', (await dona.locator('[data-batida-olhar="entrada"]', { hasText: 'Bia Atendimento' }).count()) >= 1 && /Bia Atendimento.*fora do bar \(a 3,2 km\)/.test(tc));
cobra('lista o Caio "sem localização"', /Caio Cozinha.*sem localização/.test(tc));
cobra('lista a saída da Ana "fora do bar (a 1,2 km)"', /Ana Cozinha · \d\d\/\d\d · saída às \d\d:\d\d fora do bar \(a 1,2 km\)/.test(tc), tc.match(/Ana Cozinha[^·]*·[^·]*·[^·]{0,60}/g)?.join(' | '));
const tc2 = tc;
cobra('lista o Teo: entrada 1h10 antes da escala (16:00) e saída 1h15 depois (00:00)', /Teo Horario · \d\d\/\d\d · entrada às 14:50 1h10 antes da escala \(16:00\)/.test(tc2) && /Teo Horario · \d\d\/\d\d · saída às 01:15 1h15 depois da escala \(00:00\)/.test(tc2), tc2.match(/Teo Horario[^·]*·[^·]*·[^·]{0,60}/g)?.join(' | '));
cobra('o turno lançado à mão (Lu) não entra', !/Lu Manual/.test(tc2));
cobra('o Rui, que veio no dia de folga, aparece como "dia de folga na escala"', /Rui Folga · \d\d\/\d\d · entrou às 16:00 dia de folga na escala/.test(tc2), tc2.match(/Rui Folga.{0,60}/)?.[0]);
const agora = (await dona.locator('[data-agora-local]').allInnerTexts()).map(limpa);
cobra('em "Trabalhando agora": a Bia com "fora do bar" e o Caio com "sem localização"', agora.includes('📍 fora do bar (a 3,2 km)') && agora.some((x) => /^📍 sem localização/.test(x)) && agora.length === 2, JSON.stringify(agora));
// O turno da Ana, aberto.
await dona.locator('button', { hasText: 'Ana Cozinha' }).first().click();
await dona.waitForTimeout(700);
const linhaAna = limpa(await dona.locator('[data-turno-local]').first().innerText().catch(() => ''));
cobra('no turno da Ana: "Entrada: no bar · Saída: fora do bar (a 1,2 km)"', linhaAna === '📍 Entrada: no bar · Saída: fora do bar (a 1,2 km)', linhaAna);
await dona.locator('button', { hasText: 'Teo Horario' }).first().click();
await dona.waitForTimeout(700);
const hTeo = limpa(await dona.locator('[data-turno-horario]').first().innerText().catch(() => ''));
cobra('no turno do Teo: "entrou 1h10 antes da escala (16:00) · saiu 1h15 depois da escala (00:00)"', hTeo === 'entrou 1h10 antes da escala (16:00) · saiu 1h15 depois da escala (00:00)', hTeo);
await dona.locator('button', { hasText: 'Lu Manual' }).first().click();
await dona.waitForTimeout(700);
cobra('o turno à mão da Lu (12:00 → 03:00) não ganha linha de horário nem de local', /12:00 → 03:00/.test(await texto(dona)) && (await dona.locator('[data-turno-horario]').count()) === 0 && (await dona.locator('[data-turno-local]').count()) === 0);

console.log('\n### MUDAR O RAIO E DESLIGAR');
await dona.locator('[data-local-opcoes]').click();
await dona.waitForTimeout(300);
await dona.locator('[data-raio="300"]').click();
await dona.waitForTimeout(1500);
lb = await linha('localBar');
cobra('o raio vira 300 m — e o local continua o mesmo', lb.raio === 300 && Math.abs(lb.lat - BAR.lat) < 1e-6, JSON.stringify(lb));
cobra('e a tela mostra', /até 300 m/.test(limpa(await dona.locator('[data-local-opcoes]').innerText())));
await dona.locator('[data-local-desligar]').click();
await dona.waitForTimeout(300);
cobra('desligar pede confirmação antes', (await linha('localBar')) != null && /O celular da equipe para de pedir a localização/.test(await texto(dona)));
await dona.locator('button:has-text("Sim, desligar")').click();
await dona.waitForTimeout(1500);
cobra('desligado: o local do bar sai', (await linha('localBar')) == null);
cobra('a equipe para de ler a localização', (await pedir(coz, '/api/ponto')).j.config.localLigado === false);
cobra('e as batidas antigas continuam mostrando onde foram', (await registroDe('Bia Atendimento'))?.localEntrada?.status === 'fora' && /fora do bar \(a 3,2 km\)/.test(limpa(await dona.locator('[data-onde-bateram]').innerText())));
cobra('a dona vê o convite de novo', (await dona.locator('[data-local-convite]').count()) === 1);
corpos.length = 0;
await coz.reload({ waitUntil: 'domcontentloaded' }); await coz.waitForTimeout(3500);
await bater(coz, 'Dani Depois');
cobra('desligado, a batida volta a não levar localização', corpos.length === 1 && !('local' in corpos[0]) && !('localEntrada' in (await registroDe('Dani Depois') || {})), JSON.stringify(corpos));
cobra('mudar o raio sem bar marcado é recusado', (await pedir(dona, '/api/ponto', { acao: 'local', raio: 300 })).status === 400);

await b.close();
console.log(ruim ? `\n${ruim} RUIM` : '\nTUDO OK');
process.exit(ruim ? 1 : 0);
