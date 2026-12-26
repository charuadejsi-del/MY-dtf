// Construit dist/ : JS découpé et haché, CSS haché, worker Cloudflare Pages.
import {build} from 'esbuild';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const out='dist';
await rm(out,{recursive:true,force:true});
await mkdir(out+'/assets',{recursive:true});
await cp('public',out,{recursive:true});
const common={bundle:true,minify:true,format:'esm',target:['es2020','safari15'],legalComments:'none'};
const js=await build({...common,entryPoints:{app:'src/js/main.js'},splitting:true,outdir:out+'/assets',entryNames:'[name]-[hash]',chunkNames:'[name]-[hash]',metafile:true});
const appFile=Object.keys(js.metafile.outputs).find(f=>js.metafile.outputs[f].entryPoint==='src/js/main.js').replace(out,'');
const css=(await build({...common,entryPoints:['src/css/app.css'],write:false,external:['/fonts/*','/*.webp']})).outputFiles[0].text;
const cssFile='/assets/app-'+createHash('sha256').update(css).digest('hex').slice(0,8)+'.css';
await writeFile(out+cssFile,css);
const page=(await readFile('src/index.html','utf8')).replace('/src/css/app.css',cssFile).replace('/src/js/main.js',appFile);
await writeFile(out+'/index.html',page);
await build({...common,entryPoints:['worker/worker.js'],outfile:out+'/_worker.js'});
await writeFile(out+'/_routes.json',JSON.stringify({version:1,include:['/*'],exclude:['/assets/*','/fonts/*','/photos/*','/velours.webp','/favicon.svg','/og.jpg','/manifest.webmanifest','/apple-touch-icon.png']}));
const kb=Object.entries(js.metafile.outputs).map(([f,o])=>f.replace(out+'/assets/','')+' '+(o.bytes/1024).toFixed(1)+' Ko');
console.log(kb.join('\n')+'\ncss '+(css.length/1024).toFixed(1)+' Ko');
