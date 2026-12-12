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
