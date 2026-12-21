import {build} from 'esbuild';
import {mkdir,copyFile,cp} from 'node:fs/promises';
const out='public/studio3d';await mkdir(out,{recursive:true});
await build({entryPoints:['studio3d/engine.js'],outfile:out+'/app.js',bundle:true,minify:true,format:'iife',target:'es2020',legalComments:'linked'});
await copyFile('studio3d/index.html',out+'/index.html');
await mkdir('studio-assets',{recursive:true});await cp(out,'studio-assets/studio3d',{recursive:true});
