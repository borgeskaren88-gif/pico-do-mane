// QUE DESENHO DAR A CADA ITEM DO ESTOQUE, pelo nome.
//
// "Vamos usar imagens ilustrativas, não gostei dos ícones": o emoji ficou
// pequeno e igual em tudo. Agora cada item ganha uma ilustração (components/
// IlustracaoItem.js) e, se ela quiser, uma foto dela mesma. Aqui só se escolhe
// a CHAVE do desenho. Sem acento e sem caixa; a primeira regra que casa ganha.
// O que não casa cai no desenho da CATEGORIA, e no último caso numa caixa.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const REGRAS = [
  ['cerveja', /(cerveja|heineken|corona|stella|budweiser|skol|brahma|antarctica|original|long ?neck|ipa|pilsen|lager|barril)/],
  ['chope', /(chopp|chope)/],
  ['vinho', /(vinho|espumante|champanhe|prosecco|sangria)/],
  ['destilado', /(gin\b|vodka|whisky|whiskey|cachaca|rum\b|tequila|licor|conhaque|campari|aperol|jagermeister|absolut|smirnoff|black ?label|red ?label)/],
  ['energetico', /(energetico|red ?bull|monster|tnt\b)/],
  ['refri', /(refrigerante|coca|guarana|fanta|sprite|pepsi|tonica|soda|schweppes|h2o)/],
  ['agua', /(agua|suco|limonada)/],
  ['gelo', /(gelo)/],
  ['limao', /(limao|lima\b)/],
  ['laranja', /(laranja|tangerina|mexerica)/],
  ['morango', /(morango|framboesa|amora)/],
  ['fruta', /(maracuja|manga|abacaxi|goiaba|caju|acerola|fruta)/],
  ['banana', /(banana)/],
  ['carne', /(carne|picanha|costela|file|alcatra|maminha|contra ?file|fraldinha|cupim|boi\b|bovin)/],
  ['hamburguer', /(hamburguer|burger|blend)/],
  ['frango', /(frango|coxa|asa\b|peito de|galinha)/],
  ['linguica', /(linguica|salsicha|bacon|calabresa|presunto)/],
  ['peixe', /(peixe|tilapia|salmao|bacalhau|atum|sardinha)/],
  ['camarao', /(camarao|lula|polvo|marisco|mexilhao|siri|caranguejo)/],
  ['queijo', /(queijo|mussarela|provolone|parmesao|cheddar|catupiry|requeijao|coalho)/],
  ['batata', /(batata|mandioca|aipim|macaxeira)/],
  ['cebola', /(cebola)/],
  ['alho', /(alho)/],
  ['tomate', /(tomate|extrato)/],
  ['folhas', /(alface|couve|rucula|verdura|repolho|salada|cheiro verde|coentro|salsa\b|cebolinha|manjericao)/],
  ['cenoura', /(cenoura|beterraba|legume|pepino|abobrinha|pimentao|berinjela)/],
  ['arroz', /(arroz)/],
  ['feijao', /(feijao|lentilha|grao de bico)/],
  ['farinha', /(farinha|trigo|fuba|amido|panko)/],
  ['pao', /(pao\b|paes|brioche|bisnaga)/],
  ['ovo', /(ovo)/],
  ['leite', /(leite|creme de leite|nata|iogurte|manteiga)/],
  ['azeite', /(azeite|oleo|azeitona)/],
  ['tempero', /(sal\b|acucar|tempero|pimenta|oregano|colorau|paprica|curry|cominho)/],
  ['molho', /(molho|ketchup|catchup|maionese|mostarda|barbecue|shoyu|vinagre|conserva|milho|ervilha)/],
  ['cafe', /(cafe|cha\b|capuccino)/],
  ['chocolate', /(chocolate|cacau|nutella|doce de leite|sorvete|sobremesa|leite condensado)/],
  ['carvao', /(carvao|lenha|isqueiro|fosforo|gas\b)/],
  ['narguile', /(narguile|essencia|tabaco|cigarro|seda\b|piteira|mangueira)/],
  ['copo', /(copo|canudo|tampa)/],
  ['guardanapo', /(guardanapo|papel|toalha|bobina|filme)/],
  ['sacola', /(sacola|saco\b|sacos|embalagem|marmita|pote|bandeja|luva|touca)/],
  ['limpeza', /(detergente|sabao|desinfetante|esponja|limpeza|alcool|cloro|agua sanitaria|multiuso|pano)/],
];

const PELA_CATEGORIA = { 'Bebidas': 'bebidas', 'Cozinha': 'cozinha', 'Limpeza': 'limpeza', 'Descartáveis/Apoio': 'copo', 'Tabacaria': 'narguile', 'Sem cotação': 'etiqueta', 'Outros': 'caixa' };

export function desenhoDoItem(item) {
  const nome = norm(item && item.nome);
  for (const [chave, re] of REGRAS) if (re.test(nome)) return chave;
  return PELA_CATEGORIA[item && item.categoria] || 'caixa';
}
export const desenhoDaCategoria = (cat) => PELA_CATEGORIA[cat] || 'caixa';
