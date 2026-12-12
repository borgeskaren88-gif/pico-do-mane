// Deixa o node ler os arquivos de lib/ como o Next lê: import './util' (sem o .js).
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(especificador, contexto, proximo) {
  try { return await proximo(especificador, contexto); }
  catch (e) {
    if (e && e.code === 'ERR_MODULE_NOT_FOUND' && /^\\.\\.?\\//.test(especificador)) return proximo(especificador + '.js', contexto);
    throw e;
  }
}`));
