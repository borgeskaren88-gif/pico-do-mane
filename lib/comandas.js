// COMO A COMANDA SE CHAMA: "Mesa 3" ou "Pulseira 12".
//
// "Eu vou mudar a forma de abrir comanda: agora será entregue uma pulseira e pegar
// os dados — nome e telefone — de quem vai abrir." A comanda guarda o número no
// mesmo campo de sempre (`mesa`), e o que muda é o MODO da casa (`modoComanda`):
// na pulseira o número é o da pulseira, e nome e telefone passam a ser obrigatórios.
// Um jeito só de dar nome a isso, pra toda tela falar igual.
export const MODOS_COMANDA = ['mesa', 'pulseira'];
export const modoDaCasa = (blob) => (blob && blob.modoComanda === 'pulseira' ? 'pulseira' : 'mesa');
export const ehPulseira = (x) => !!(x && (x.pulseira === true || x.modo === 'pulseira'));
export const tipoDoLugar = (x) => (ehPulseira(x) ? 'Pulseira' : 'Mesa');
export const rotuloDoLugar = (x) => `${tipoDoLugar(x)} ${(x && x.mesa) || ''}`.trim();

// Telefone brasileiro: só os dígitos, com ou sem o 55 do país. Devolve '' se não serve.
export function telefoneValido(v) {
  let d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : '';
}
// (48) 99999-0000
export function telefoneBonito(v) {
  const d = telefoneValido(v);
  if (!d) return String(v || '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}

// DA COMANDA PARA A LISTA DE CLIENTES.
//
// "Quando fechar a comanda, vai pro Clientes o nome e telefone cadastrado."
// Quem manda é o TELEFONE: o mesmo número é a mesma pessoa, número diferente é
// outra — mesmo com nome igual (dois "João"). Regras, na ordem:
//   1. já tem cliente com esse telefone → não mexe em nada (o que ela cadastrou
//      vale mais que o que foi digitado na porta);
//   2. já tem cliente com esse nome e SEM telefone → põe o telefone nele (é o
//      fiado que ela cadastrou só com o nome);
//   3. já tem cliente com esse nome e OUTRO telefone → cria outro, com o final
//      do telefone no nome ("João (final 0000)"), porque a lista não aceita
//      dois nomes iguais e o fiado procura pelo nome;
//   4. senão cria.
//
// O cliente nascido aqui NASCE SEM FIADO (`semFiado`): a regra da casa é que
// quem cadastra cliente de fiado é a dona. Sem isto, qualquer pulseira viraria
// crédito liberado. Ela libera na tela Clientes, quando quiser.
const nomeNorm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
export function registrarCliente(clientes, { nome, telefone, id, por } = {}) {
  const lista = Array.isArray(clientes) ? clientes : [];
  const tel = telefoneValido(telefone);
  const n = String(nome == null ? '' : nome).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!tel || n.length < 2) return { clientes: lista, mudou: false };
  if (lista.some((c) => c && telefoneValido(c.telefone) === tel)) return { clientes: lista, mudou: false };
  const mesmoNome = lista.find((c) => c && nomeNorm(c.nome) === nomeNorm(n));
  if (mesmoNome && !telefoneValido(mesmoNome.telefone)) {
    return { clientes: lista.map((c) => (c === mesmoNome ? { ...c, telefone: telefoneBonito(tel) } : c)), mudou: true };
  }
  const nomeFinal = mesmoNome ? `${n.slice(0, 44)} (final ${tel.slice(-4)})` : n;
  const novo = { id, nome: nomeFinal, telefone: telefoneBonito(tel), limite: '', bloquear: false, semFiado: true, origem: 'pulseira', criadoPor: por || '' };
  return { clientes: [novo, ...lista], mudou: true };
}
