// Normalize numeric controls without touching passwords or ordinary text.
export function normalizeNumericText(value){return String(value??'').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[٫,]/g,'.');}
export function installNumericInput(root=document){
 const numeric=t=>t instanceof HTMLInputElement&&(t.type==='number'||['numeric','decimal','tel'].includes(t.inputMode)||t.type==='tel')&&t.type!=='password';
 root.addEventListener('beforeinput',e=>{
  const t=e.target;if(!numeric(t)||e.isComposing||typeof e.data!=='string'||!e.inputType?.startsWith('insert'))return;
  const v=normalizeNumericText(e.data);if(v===e.data)return;
  if(document.execCommand('insertText',false,v))e.preventDefault();
 },true);
 root.addEventListener('input',e=>{
  const t=e.target;if(!numeric(t)||t.type==='number'||e.isComposing)return;
  const v=normalizeNumericText(t.value);if(v===t.value)return;
  const pos=t.selectionStart;t.value=v;try{t.setSelectionRange(pos,pos)}catch(_){}
 },true);
}
