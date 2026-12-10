import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
await build({entryPoints:['worker.mjs'],outfile:'dist/review.txt',format:'esm',minify:true,platform:'browser',bundle:true,conditions:['workerd'],legalComments:'inline'});
