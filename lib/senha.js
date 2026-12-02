import crypto from 'crypto';

// Senhas de quem troca a própria senha dentro do app. A senha nova fica
// guardada no banco (só o hash, nunca o texto puro) e tem PRIORIDADE sobre a
// variável de ambiente, que continua valendo como padrão de fábrica.
//
// Cada papel tem a linha dele no banco e a variável dele. É assim que a Mari
// entra com "1234" da primeira vez e, depois que trocar, com a dela.
//
// A cozinha e o garçom entraram aqui quando ela demitiu a pessoa da cozinha e
// perguntou como bloquear o acesso: a senha deles era só a variável de ambiente
// (ou "1234" de fábrica), então trocar exigia mexer na Vercel. Agora ela troca
// pelo app, como qualquer outra.
//
// NO APP DE MUITOS NEGÓCIOS, A VARIÁVEL DE AMBIENTE NÃO PODE VALER.
//
// Há um site só pra todos, então a APP_PASSWORD que estiver nele seria a senha
// da dona de TODOS os negócios ao mesmo tempo — a senha do bar da Karen abriria
// o bar do cliente. Por isso quem chama passa `semEnv` quando está num negócio
// nomeado: ali só vale senha guardada no banco DAQUELE negócio, mais o 1234 de
// fábrica dos três acessos de equipe, que é de propósito (a pessoa precisa
// entrar no primeiro dia e a tela cobra a troca até ela acontecer).
const PAPEIS = {
  dona: { chave: 'authDona', env: () => process.env.APP_PASSWORD || '', fabrica: '' },
  cozinha: { chave: 'authCozinha', env: () => process.env.APP_PASSWORD_COZINHA || '1234', fabrica: '1234' },
  garcom: { chave: 'authGarcom', env: () => process.env.APP_PASSWORD_GARCOM || '1234', fabrica: '1234' },
  reservas: { chave: 'authReservas', env: () => process.env.APP_PASSWORD_RESERVAS || '1234', fabrica: '1234' },
  // O EXTRA NASCE FECHADO: sem senha de fábrica e sem variável de ambiente.
  //
  // Os outros acessos nascem com 1234 porque a equipe precisa entrar no
  // primeiro dia. O extra é o contrário: na maior parte dos dias não existe
  // extra nenhum, e uma porta com 1234 aberta pra internet nesses dias seria
  // uma porta que ninguém está olhando. Ela só abre quando a dona cria a senha
  // em Acessos — e fecha de novo quando ela manda.
  extra: { chave: 'authExtra', env: () => '', fabrica: '' },
  // A GERENTE TAMBÉM NASCE FECHADA, por outro motivo: ela enxerga mais que o
  // resto da equipe — o fiado de cada cliente com telefone, o acesso do extra.
  // Uma porta dessas não pode existir com "1234" esperando alguém tentar.
  // Abre quando a dona cria a senha em Acessos.
  gerente: { chave: 'authGerente', env: () => '', fabrica: '' },
  // O DIRETOR OPERACIONAL (o sócio, que cuida da operação) também nasce fechado:
  // faz o que a gerente faz e ainda vê o total vendido no dia. Senha própria,
  // crachá próprio e geração própria — fechar o acesso dele não derruba a gerente.
  diretor: { chave: 'authDiretor', env: () => '', fabrica: '' },
};

// Esse acesso NASCE fechado (sem senha de fábrica nem variável de ambiente)?
// São esses, e só esses, que podem ser fechados de novo pela tela.
export function nasceFechado(papel) {
  const cfg = PAPEIS[papel];
  return !!cfg && papel !== 'dona' && !cfg.fabrica && !cfg.env();
}

// Esse acesso está FECHADO? Só o extra pode estar: é fechado quando não tem
// senha nenhuma, nem trocada nem de fábrica.
export async function acessoFechado(sb, papel) {
  const cfg = PAPEIS[papel];
  if (!cfg) return true;
  if (cfg.fabrica || cfg.env()) return false;
  return !(await hashSalvo(sb, papel));
}

// Fecha um acesso que nasce fechado: apaga a senha dele. Quem chama também
// sobe a geração, pra derrubar quem já estava dentro.
export async function apagarSenhaPapel(sb, papel) {
  const cfg = PAPEIS[papel];
  if (!cfg || cfg.fabrica) throw new Error('Esse acesso não pode ficar sem senha.');
  const { error } = await sb.from('pdm_dados').delete().eq('chave', cfg.chave);
  if (error) throw error;
}

// O que vale como senha quando não há nenhuma trocada no banco.
const padraoDe = (cfg, semEnv) => (semEnv ? cfg.fabrica : cfg.env());

// Esse papel já teve a senha trocada dentro do app? Serve pra tela dizer se
// ainda está valendo a senha de fábrica — "1234" é o tipo de coisa que fica
// anos no ar sem ninguém lembrar.
export async function senhaFoiTrocada(sb, papel) {
  return !!(await hashSalvo(sb, papel));
}

// ESTE ACESSO AINDA ENTRA COM "1234"?
//
// É verdade quando não há senha trocada no app E não há variável de ambiente:
// aí vale o padrão de fábrica. A decisão de deixar o 1234 na instalação é
// consciente (a pessoa precisa entrar no primeiro dia), mas um 1234 esquecido
// é outra coisa — então a tela cobra a troca até ela acontecer.
//
// A dona nunca cai aqui: a senha dela não tem padrão de fábrica nenhum.
export async function ehSenhaDeFabrica(sb, papel, { semEnv = false } = {}) {
  const cfg = PAPEIS[papel];
  if (!cfg || papel === 'dona') return false;
  // Acesso que nasce fechado não tem senha de fábrica pra estar valendo.
  if (!cfg.fabrica) return false;
  if (await hashSalvo(sb, papel)) return false;
  if (semEnv) return true;
  const env = { cozinha: 'APP_PASSWORD_COZINHA', garcom: 'APP_PASSWORD_GARCOM', reservas: 'APP_PASSWORD_RESERVAS' }[papel];
  return !process.env[env];
}

// Hash da senha (sha256 com um prefixo do projeto). Guardamos só isto no banco.
export function hashSenha(s) {
  return crypto.createHash('sha256').update('pico-do-mane:senha:' + String(s == null ? '' : s)).digest('hex');
}

function igualHex(a, b) {
  try {
    const x = Buffer.from(String(a), 'hex');
    const y = Buffer.from(String(b), 'hex');
    if (x.length !== y.length || x.length === 0) return false;
    return crypto.timingSafeEqual(x, y);
  } catch { return false; }
}

// Lê o hash da senha trocada (ou null se nunca trocou).
async function hashSalvo(sb, papel = 'dona') {
  const cfg = PAPEIS[papel];
  if (!cfg) return null;
  try {
    const { data } = await sb.from('pdm_dados').select('valor').eq('chave', cfg.chave).maybeSingle();
    const h = data?.valor?.hash;
    return typeof h === 'string' && h.length ? h : null;
  } catch { return null; }
}

// Existe alguma senha da dona configurada? (banco OU env)
export async function temSenhaDona(sb, { semEnv = false } = {}) {
  if (await hashSalvo(sb)) return true;
  return semEnv ? false : !!process.env.APP_PASSWORD;
}

// Confere a senha de um papel qualquer (hoje: dona e reservas). O banco tem
// prioridade; sem nada no banco, vale o padrão de fábrica.
export async function conferirSenhaPapel(sb, papel, senha, { semEnv = false } = {}) {
  const cfg = PAPEIS[papel];
  if (!cfg || !senha) return false;
  const h = await hashSalvo(sb, papel);
  if (h) return igualHex(hashSenha(senha), h);
  const padrao = padraoDe(cfg, semEnv);
  return !!padrao && igualHex(hashSenha(senha), hashSenha(padrao));
}

// Grava a senha nova de um papel (só o hash, nunca o texto puro).
export async function definirSenhaPapel(sb, papel, novaSenha) {
  const cfg = PAPEIS[papel];
  if (!cfg) throw new Error('Papel sem senha própria.');
  const { error } = await sb.from('pdm_dados').upsert(
    { chave: cfg.chave, valor: { hash: hashSenha(novaSenha), atualizadoEm: new Date().toISOString() }, atualizado_em: new Date().toISOString() },
    { onConflict: 'chave' }
  );
  if (error) throw error;
}

// Atalhos da dona — o resto do app já chamava por estes nomes.
export function conferirSenhaDona(sb, senha, opcoes) {
  return conferirSenhaPapel(sb, 'dona', senha, opcoes);
}

export function definirSenhaDona(sb, novaSenha) {
  return definirSenhaPapel(sb, 'dona', novaSenha);
}
