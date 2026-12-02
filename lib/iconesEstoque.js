// O ÍCONE DE CADA ITEM DO ESTOQUE, pelo nome.
//
// "E se fosse algo assim?" — uma vitrine de cartões, como app de mercado. Foto
// ela não tem dos 130 itens; um desenho dá o mesmo ganho: bater o olho e saber
// o que é. Sem acento e sem caixa; a primeira regra que casa ganha. O que não
// casa cai no ícone da CATEGORIA, e no último caso numa caixinha.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const REGRAS = [
  ['🍺', /(cerveja|chopp|chope|heineken|corona|stella|budweiser|skol|brahma|antarctica|original|long ?neck|barril|ipa|pilsen|lager)/],
  ['🍷', /(vinho|espumante|champanhe|prosecco|sangria)/],
  ['🥃', /(gin\b|vodka|whisky|whiskey|cachaca|rum\b|tequila|licor|conhaque|campari|aperol|jagermeister|absolut|smirnoff|black ?label|red ?label)/],
  ['⚡', /(energetico|red ?bull|monster|tnt\b)/],
  ['🥤', /(refrigerante|coca|guarana|fanta|sprite|pepsi|suco|agua|tonica|soda|schweppes|h2o|limonada)/],
  ['🧊', /(gelo)/],
  ['🍋', /(limao|lima\b)/],
  ['🍊', /(laranja|tangerina|mexerica)/],
  ['🍓', /(morango|framboesa|amora)/],
  ['🥭', /(maracuja|manga|abacaxi|goiaba|caju|acerola|fruta)/],
  ['🍌', /(banana)/],
  ['🥩', /(carne|picanha|costela|file|alcatra|maminha|contra ?file|fraldinha|cupim|boi\b|bovin)/],
  ['🍔', /(hamburguer|burger|blend)/],
  ['🍗', /(frango|coxa|asa\b|peito de|galinha)/],
  ['🌭', /(linguica|salsicha|bacon|calabresa|presunto)/],
  ['🐟', /(peixe|tilapia|salmao|bacalhau|atum|sardinha)/],
  ['🦐', /(camarao|lula|polvo|marisco|mexilhao|siri|caranguejo)/],
  ['🧀', /(queijo|mussarela|muçarela|provolone|parmesao|cheddar|catupiry|requeijao|coalho)/],
  ['🥔', /(batata|mandioca|aipim|macaxeira)/],
  ['🧅', /(cebola)/],
  ['🧄', /(alho)/],
  ['🍅', /(tomate|molho de tomate|extrato|ketchup|catchup)/],
  ['🥬', /(alface|couve|rucula|verdura|repolho|salada|cheiro verde|coentro|salsa\b|cebolinha|manjericao)/],
  ['🥕', /(cenoura|beterraba|legume|pepino|abobrinha|pimentao|berinjela)/],
  ['🍚', /(arroz)/],
  ['🫘', /(feijao|lentilha|grao de bico)/],
  ['🌾', /(farinha|trigo|fuba|amido|panko)/],
  ['🍞', /(pao\b|paes|brioche|bisnaga)/],
  ['🥚', /(ovo)/],
  ['🥛', /(leite|creme de leite|nata|iogurte|manteiga)/],
  ['🫒', /(azeite|oleo|azeitona)/],
  ['🧂', /(sal\b|acucar|tempero|pimenta|oregano|colorau|paprica|curry|cominho)/],
  ['🥫', /(molho|maionese|mostarda|barbecue|shoyu|vinagre|conserva|milho|ervilha)/],
  ['☕', /(cafe|cha\b|capuccino)/],
  ['🍫', /(chocolate|cacau|nutella|doce de leite|sorvete|sobremesa|leite condensado)/],
  ['🔥', /(carvao|lenha|isqueiro|fosforo|gas\b)/],
  ['💨', /(narguile|essencia|tabaco|cigarro|seda\b|piteira|mangueira)/],
  ['🥤', /(copo|canudo|tampa)/],
  ['🧻', /(guardanapo|papel|toalha|bobina|filme)/],
  ['🛍️', /(sacola|saco\b|sacos|embalagem|marmita|pote|bandeja|luva|touca)/],
  ['🧽', /(detergente|sabao|desinfetante|esponja|limpeza|alcool|cloro|agua sanitaria|multiuso|pano)/],
];

const PELA_CATEGORIA = { 'Bebidas': '🍹', 'Cozinha': '🍽️', 'Limpeza': '🧽', 'Descartáveis/Apoio': '🥡', 'Tabacaria': '💨', 'Sem cotação': '🏷️', 'Outros': '📦' };

export function iconeDoItem(item) {
  const nome = norm(item && item.nome);
  for (const [emoji, re] of REGRAS) if (re.test(nome)) return emoji;
  return PELA_CATEGORIA[item && item.categoria] || '📦';
}
export const iconeDaCategoria = (cat) => PELA_CATEGORIA[cat] || '📦';
