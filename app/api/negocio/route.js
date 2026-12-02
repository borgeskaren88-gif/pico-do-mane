import { NextResponse } from 'next/server';
import { bancoDo, nomeDeNegocioValido } from '../../../lib/banco';
import { lerNegocio, papeisParaLogin, nomeDoPapel, PADRAO } from '../../../lib/negocio';
import { lerNegocios } from '../../../lib/negocios';
import { acessoFechado } from '../../../lib/senha';
import { ehBarDaCasa } from '../../../lib/darciLiberado';

export const dynamic = 'force-dynamic';

// OS NOMES DA TELA DE ENTRADA — E SÓ ELES.
//
// A tela de login acontece ANTES de existir sessão, então ela não pode ler o
// painel (que exige senha). Mas precisa saber como se chamam os acessos: num
// bar é "Cozinha" e "Atendimento"; num salão pode ser "Recepção".
//
// Por isso este endereço é aberto. E, porque é aberto, ele devolve EXATAMENTE
// duas coisas: o nome do negócio e os nomes dos acessos — as mesmas que
// qualquer pessoa lê na porta do estabelecimento. Nenhum número, nenhuma
// venda, nenhum telefone, nenhum dado de ninguém.
//
// Se um dia alguém for acrescentar campo aqui: não acrescente. Qualquer coisa
// a mais vaza pra internet inteira, sem senha.
//
// E NO APP DE MUITOS NEGÓCIOS ELE DEVOLVE AINDA MENOS.
//
// Ali a tela só precisa saber que existe um campo de código a preencher. O
// nome de cada negócio NÃO vem, nem quando o código é digitado certo: se
// viesse, qualquer um na internet chutaria códigos até montar a lista de
// clientes da Karen. O nome aparece depois de entrar, que é quando já se
// provou ter o direito de vê-lo.
export async function GET(request) {
  try {
    const muitos = Object.keys(await lerNegocios()).length > 0;
    if (muitos) {
      // Digitou o código: a tela pergunta COMO se entra nesse bar — por cargo
      // (o bar da casa) ou por pessoa (os bares novos). A resposta sai da
      // configuração, sem olhar o banco: um código inventado recebe "pessoas"
      // igual a um de verdade, então isto não conta quem é cliente.
      const cod = String(new URL(request.url).searchParams.get('codigo') || '').trim().toLowerCase();
      if (cod && !ehBarDaCasa(cod)) {
        return NextResponse.json({ ok: true, multi: true, modo: 'pessoas', nome: '', papeis: [['dona', 'Dono(a)'], ['equipe', 'Equipe']] });
      }
      // O BAR DA CASA, com o código digitado: aí a tela de entrada mostra os
      // nomes que a dona deu aos acessos ("CEO" no lugar de "Dona"). Sem o
      // código a tela não sabe de quem é — e mostra os nomes genéricos. É só o
      // nome dos acessos, o mesmo que a tela de entrada de uma instalação de um
      // cliente só já mostra: nenhum dado do negócio.
      if (cod && nomeDeNegocioValido(cod)) {
        try {
          const { data: d } = await bancoDo(cod).from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
          const n = lerNegocio(d?.valor || {});
          return NextResponse.json({ ok: true, multi: true, nome: '', modo: 'cargo', papeis: [...papeisParaLogin(n), ['gerente', 'Gerente'], ['diretor', 'Diretor Operacional'], ['extra', 'Extra']] });
        } catch { /* sem o painel: cai nos nomes genéricos logo abaixo */ }
      }
      // No app de muitos o botão "Extra" aparece sempre: aqui não se sabe de
      // que negócio é a pessoa, e dizer "este tem extra, aquele não" seria
      // contar coisa de cliente pra quem ainda não provou nada.
      return NextResponse.json({ ok: true, multi: true, nome: '', papeis: [...papeisParaLogin(PADRAO), ['gerente', 'Gerente'], ['diretor', 'Diretor Operacional'], ['extra', 'Extra']] });
    }
    // Instalação de um cliente só: o negócio é o da configuração do site. Isto
    // acontece ANTES de existir login, então não há crachá de onde tirar o nome.
    const unico = String(process.env.NEGOCIO_UNICO || '').trim().toLowerCase();
    if (!nomeDeNegocioValido(unico)) return NextResponse.json({ ok: false, nome: '', papeis: [] });
    const sb = bancoDo(unico);
    const { data } = await sb.from('pdm_dados').select('valor').eq('chave', 'painel').maybeSingle();
    const n = lerNegocio(data?.valor || {});
    // O BOTÃO "EXTRA" SÓ EXISTE ENQUANTO A PORTA ESTÁ ABERTA.
    //
    // Na maior parte dos dias não tem extra nenhum trabalhando. Um botão que
    // não leva a lugar nenhum na tela de entrada é o tipo de coisa que a equipe
    // toca sem querer e depois pergunta por que a senha não funciona.
    const papeis = papeisParaLogin(n);
    // A gerente segue a mesma regra: o botão só aparece com a porta aberta.
    if (!(await acessoFechado(sb, 'gerente'))) papeis.push(['gerente', 'Gerente']);
    if (!(await acessoFechado(sb, 'diretor'))) papeis.push(['diretor', nomeDoPapel(n, 'diretor')]);
    if (!(await acessoFechado(sb, 'extra'))) papeis.push(['extra', 'Extra']);
    return NextResponse.json({ ok: true, nome: n.nome, papeis });
  } catch {
    // Falhou? A tela de entrada usa os nomes genéricos e continua funcionando.
    // Ninguém fica sem conseguir entrar por causa de um rótulo.
    return NextResponse.json({ ok: false, nome: '', papeis: [] });
  }
}
