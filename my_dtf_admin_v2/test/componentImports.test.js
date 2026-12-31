import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';

// Un composant utilisé sans import compile sans erreur mais bloque la page à l'affichage.
test('every component used in a Svelte file is imported or declared',()=>{
  const root=new URL('../src/',import.meta.url),missing=[];
  for(const f of readdirSync(root,{recursive:true}).filter(f=>String(f).endsWith('.svelte'))){
    const s=readFileSync(new URL(String(f).replaceAll('\\','/'),root),'utf8');
    const script=[...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).join('\n');
    const markup=s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g,'').replace(/<!--[\s\S]*?-->/g,'');
    for(const n of new Set([...markup.matchAll(/<([A-Z]\w*)[\s/>]/g)].map(x=>x[1])))
      if(!new RegExp(`\\b${n}\\b`).test(script))missing.push(`${f}: ${n}`);
  }
  assert.deepEqual(missing,[]);
});
