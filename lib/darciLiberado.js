// O DARCI É SÓ DO PICO DO MANÉ.
//
// "O Darci vai ter somente no meu bar."
//
// Cada pergunta e cada relatório do Darci é uma chamada de IA paga pela chave
// da Karen. Um bar que se cadastrou sozinho usaria a chave dela sem ela saber.
// Então o Darci (a tela, o balão, as perguntas, a voz e o relatório) só existe
// pro bar da casa.
//
// Quem é "o bar da casa": DARCI_NEGOCIOS (códigos separados por vírgula), se
// alguém configurar; senão o NEGOCIO_UNICO e o próprio "pico-do-mane".
// Instalação de um cliente só (crachá sem código de negócio) continua igual.
export function darciLiberado(negocio) {
  const n = String(negocio || '').trim().toLowerCase();
  if (!n) return true;
  const lista = String(process.env.DARCI_NEGOCIOS || '').trim()
    ? String(process.env.DARCI_NEGOCIOS).split(',')
    : [process.env.NEGOCIO_UNICO || '', 'pico-do-mane'];
  return lista.map((x) => String(x).trim().toLowerCase()).filter(Boolean).includes(n);
}

// O MESMO "bar da casa" vale pra outras coisas que são só do Pico: o Bar ao
// vivo e os acessos por cargo (Cozinha, Atendimento, Gerente, Extra...). Os
// bares novos têm os logins com nome (lib/loginsEquipe.js).
export const ehBarDaCasa = darciLiberado;

// O código do bar da casa: é no celular da dona DELE que chega o aviso de que um
// negócio novo se cadastrou.
export const codigoDaCasa = () => String(process.env.NEGOCIO_UNICO || '').trim().toLowerCase() || 'pico-do-mane';
