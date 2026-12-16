#!/bin/sh
# Semeia o banco de mentira e roda cada teste do zero.
#
# Reseme ANTES DE CADA UM, de propósito: teste que depende do que o anterior
# deixou passa em ordem e falha sozinho, e aí ninguém confia em nenhum dos dois.
#
# LAB_MARCA é o prefixo do negócio depois da mudança de casa ("n:pico-do-mane:").
# Os testes leem o banco direto pra conferir, e sem a marca procurariam chave
# que não existe mais.
AQUI=$(dirname "$0")

# O APP DE TESTE SOBE AQUI, DEPOIS DO BUILD.
#
# Já perdi uma rodada inteira por isto: o servidor ficou de pé servindo um build
# antigo enquanto eu reconstruía por baixo, e a tela quebrou com
# "ChunkLoadError" — pedindo pedaços que não existiam mais. O erro parecia do
# app e era do laboratório.
#
# Agora o runner derruba e sobe de novo a cada bateria. Dois segundos a mais,
# e uma classe inteira de susto a menos.
pkill -f "[n]ext-server" >/dev/null 2>&1
sleep 1
# UM TESTE PODE PEDIR UMA VARIÁVEL A MAIS, escrevendo no próprio arquivo uma
# linha "// LAB_ENV: NOME=valor". O Darci só aparece na tela quando existe uma
# chave de IA no servidor; o teste dele pede uma chave de mentira aqui. Ligar
# isso pra todos os testes mudaria a tela de todos — então é só pra quem pede.
EXTRA=$(grep -h "^// LAB_ENV: " "$@" 2>/dev/null | sed 's#^// LAB_ENV: ##' | tr '\n' ' ')
# O TEMPO (CPTEC/NASA) NUNCA SAI PRA INTERNET NO LABORATÓRIO: por padrão os
# endereços apontam pra uma porta fechada (a busca falha na hora e a tela segue
# sem o tempo). O teste do clima troca pelos do servidor de mentira dele, com
# LAB_ENV — que vem depois e por isso vale.
( cd "$AQUI/.." && env CLIMA_CPTEC_URL=http://127.0.0.1:9/cptec CLIMA_NASA_URL=http://127.0.0.1:9/nasa $EXTRA SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=chave-de-mentira \
  APP_PASSWORD=Teste@123 SESSION_SECRET=um-texto-longo-e-aleatorio-so-pra-teste \
  NEGOCIO_UNICO=pico-do-mane nohup npx next start -p 3100 > "lab/app.log" 2>&1 & )
sleep 6
for t in "$@"; do
  pkill -f "[p]grest.mjs" >/dev/null 2>&1
  sleep 1
  LAB_SEED="$AQUI/seed.json" LAB_PORT=54321 nohup node "$AQUI/pgrest.mjs" > "$AQUI/pg.log" 2>&1 &
  sleep 2
  SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=chave-de-mentira \
    node "$AQUI/../scripts/mudar-de-casa.mjs" --negocio=pico-do-mane --valendo > /dev/null 2>&1
  printf '\n===== %s\n' "$t"
  LAB_MARCA="n:pico-do-mane:" node "$t" 2>&1
done
