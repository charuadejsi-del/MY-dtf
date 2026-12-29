// Note l'examen : node brain/score.mjs [-v]
import fs from 'node:fs';import {EXAM,PEOPLE} from './exam.mjs';import {read} from '../src/lib/brain/text.js';import {openModel} from '../src/lib/brain/model.js';import {rank} from '../src/lib/brain/index.js';import {EXAM2} from './exam2.mjs';import {EXAM3} from './exam3.mjs';import {EXAM4} from './exam4.mjs';import {tagNames} from '../src/lib/brain/people.js';import {WORDS} from './words.mjs';
const b=fs.readFileSync(new URL('../src/lib/brain/model.bin',import.meta.url)),m=openModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),known=new Set(WORDS);
let ok=0,top3=0,sure=0,sureBad=0;
const set=process.argv.includes('4')?EXAM4:process.argv.includes('3')?EXAM3:process.argv.includes('2')?EXAM2:EXAM;for(const {y,t} of set){const r=read(t),g=tagNames(r.tokens,PEOPLE,known),p=rank(m,g.tokens,g.names,{});if(p[0].label===y)ok++;if(p.slice(0,3).some(x=>x.label===y))top3++;if(p[0].p>=.55){sure++;if(p[0].label!==y)sureBad++}
  if(p[0].label!==y||process.argv.includes('-v'))console.log(`${p[0].label===y?' ':'✗'} ${y} ← ${p.slice(0,3).map(x=>x.label+' '+x.p.toFixed(2)).join(' · ')} | ${t} | ${g.tokens.map(x=>x.k?'<'+x.k+'>':x.w).join(' ')}`)}
console.log(`juste ${ok}/${set.length} = ${(ok/set.length*100).toFixed(1)} % · dans les 3 premiers ${(top3/set.length*100).toFixed(1)} % · sûr ${sure}, dont faux ${sureBad}`);
