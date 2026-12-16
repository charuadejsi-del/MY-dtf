import test from 'node:test';import assert from 'node:assert/strict';
import {senderEmail,rasterFile,validRaster,checkedAttachment,parseIntent,suggestion} from '../../my_dtf/supabase/functions/dtf-gmail-preview/import-core.mjs';
test('sender and order inputs are validated',()=>{assert.equal(senderEmail('Test <test@example.com>'),'test@example.com');assert.equal(senderEmail('a@example.com\nb@example.com'),null);assert.equal(parseIntent({id:'a',account:'shop@example.com',from:'test@example.com',service:'dtf',length:100,width:20,height:30,quantity:1,confirmed:false}),null);assert.ok(parseIntent({id:'a',account:'shop@example.com',from:'test@example.com',service:'dtf',length:100,width:20,height:30,quantity:1,confirmed:true}));});
test('pilot permits a single bounded PNG/JPG with actual signature',()=>{const part={filename:'a.png',body:{size:8,attachmentId:'a'}};const f=rasterFile({parts:[part]});assert.ok(f);assert.ok(validRaster(f,Uint8Array.from([137,80,78,71,13,10,26,10])));assert.equal(rasterFile({parts:[part,part]}),null);assert.equal(rasterFile({parts:[{...part,filename:'a.psd'}]}),null);assert.equal(validRaster(f,new Uint8Array(8)),false);});
test('subject suggestions are not automatic orders',()=>{assert.deepEqual(suggestion('UV DTF 25/30 60 pieces'),{service:'uvdtf',width:25,height:30,quantity:60,length:''});assert.equal(suggestion('Bonjour').service,'');});

test('reads French order text with spelling variation',()=>{assert.deepEqual(suggestion('Uv Dtf','Largeur 25 sur 30 Quantiqu 60'),{service:'uvdtf',width:25,height:30,quantity:60,length:''});});
test('explicit linear length and separate dimensions',()=>{assert.deepEqual(suggestion('UV DTF','Largeur 250 mm hauteur 300 mm quantité: 60\nLongueur totale : 12 m'),{service:'uvdtf',width:25,height:30,quantity:60,length:1200});});
test('contradictory values and no automatic length',()=>{assert.equal(suggestion('DTF 20x30','30x40 quantité 3').width,'');assert.equal(suggestion('UV DTF','Largeur 25 sur 30 Quantiqu 60').length,'');});
test('Arabic order digits',()=>{assert.deepEqual(suggestion('UV DTF','عرض ٢٥ على ٣٠ الكمية ٦٠'),{service:'uvdtf',width:25,height:30,quantity:60,length:''});});

import {canReadText,plainText,previewMessage} from '../../my_dtf/supabase/functions/dtf-gmail-preview/preview.mjs';
test('text preview is bounded and does not select attached images',()=>{const data=Buffer.from('Largeur 25 sur 30 Quantiqu 60').toString('base64url');const text={mimeType:'text/plain',body:{size:28,data}};const image={filename:'a.jpg',mimeType:'image/jpeg',body:{size:232000,attachmentId:'a'}};const payload={mimeType:'multipart/mixed',parts:[text,image]};assert.ok(canReadText(payload));assert.equal(plainText(payload),'Largeur 25 sur 30 Quantiqu 60');assert.equal(canReadText({...payload,parts:[text,{...image,body:{size:232000}}]}),false);assert.equal(previewMessage({payload:{headers:[{name:'Subject',value:'UV DTF'}]},snippet:'Largeur 25 sur 30 Quantiqu 60'}).suggestion.quantity,60);});

test('uses actual Gmail attachment size and verifies before normalizing an image suffix',()=>{
 const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
 const f={name:'image.jpg',size:100};
 assert.equal(checkedAttachment(f,png,8).file.name,'image.png');
 assert.equal(checkedAttachment(f,png,8).file.size,8);
 assert.equal(checkedAttachment(f,png,100).error,'size');
 assert.equal(checkedAttachment(f,new Uint8Array(8),8).error,'format');
 assert.equal(checkedAttachment(f,Uint8Array.from([255,216,255,0,0]),5).error,'jpeg_end');
});

test('number before label and spelling mistakes in real order',()=>{assert.deepEqual(suggestion('Dtf','28largeur\n10 hautaure\nQuantité 60'),{service:'dtf',width:28,height:10,quantity:60,length:''});});
test('reverse labels with units and quantities',()=>{assert.deepEqual(suggestion('DTF','280 mm largeur\n100 mm hauteur\n60 quantité'),{service:'dtf',width:28,height:10,quantity:60,length:''});});

import {deliverySuggestion,normalizePhone,validateDelivery} from '../../my_dtf/supabase/functions/dtf-gmail-preview/import-core.mjs';
test('shipping detection keeps unspecified home versus desk open',()=>{
 const rates=[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'}];
 const communes=[{wilaya_code:6,name:'El Kseur',carrier:'yalidine',has_desk:true}];
 const d=deliverySuggestion('DTF','LARGEUR 28.5\nHAUTAURE 10\nQUANTITÉ 100\nLIVRAISON YALIDINE\nBejaia El Kseur\nClient Exemple\n0550000000',rates,communes);
 assert.deepEqual(d,{requested:true,mode:'',name:'Client Exemple',phone:'0550000000',wilayaCode:6,commune:'El Kseur',address:''});
 assert.equal(validateDelivery({...d,mode:'home'}),null);
 assert.ok(validateDelivery({...d,mode:'stopdesk'}));
 assert.equal(normalizePhone('+213 550 00 00 00'),'0550000000');
});

import {estimateGmail} from '../src/lib/gmailEstimate.js';
test('Gmail estimates use current workshop settings and bounded existing nest engine',()=>{const s={film_width_cm:59,gap_cm:.4,allow_rotation:true};const r=estimateGmail(28.5,10,100,s);assert.ok(r.length>0&&r.length<=519.6);assert.equal(estimateGmail(100,100,1,s),null);assert.equal(estimateGmail(10,10,100001,s),null);assert.equal(estimateGmail(10,10,10,null),null);});

import {orderCandidate} from '../../my_dtf/supabase/functions/dtf-gmail-preview/import-core.mjs';
test('order without subject or service is visible but requires service selection',()=>{
 const body='Client Exemple\n0550000000\nHAUTAURE 10\nLARGEUR 28\nQuantité 60\nLivraison bureau\nBejaia El kseur';
 const s=suggestion('',body);assert.equal(s.service,'');assert.equal(s.width,28);assert.equal(s.height,10);assert.equal(s.quantity,60);assert.equal(orderCandidate(s),true);assert.equal(orderCandidate(suggestion('Bonjour','photo de vacances')),false);
 const d=deliverySuggestion('',body,[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'}],[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'},{wilaya_code:6,name:'El Kseur',carrier:'yalidine'}]);assert.equal(d.commune,'El Kseur');assert.equal(d.mode,'stopdesk');
});

test('explicit local aliases and bureau alone identify a catalogue destination',()=>{
 const rates=[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'}];
 const communes=[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'},{wilaya_code:6,name:'El Kseur',carrier:'yalidine'}];
 const d=deliverySuggestion('','Client Exemple\n0550000000\nHAUTAURE 10\nLARGEUR 28\nQuantité 60\nBidjaya Alexera bureau',rates,communes);
 assert.equal(d.name,'Client Exemple');assert.equal(d.phone,'0550000000');assert.equal(d.wilayaCode,6);assert.equal(d.commune,'El Kseur');assert.equal(d.mode,'stopdesk');
});

import {automatedMail,mailOrderCandidate} from '../../my_dtf/supabase/functions/dtf-gmail-preview/import-core.mjs';
test('mail discovery ignores technical and bulk notifications',()=>{
 const sample={from:'Notifications <notifications@github.com>',suggestion:{service:'dtf'},files:[]};
 assert.equal(automatedMail([{name:'From',value:sample.from}]),true);
 assert.equal(automatedMail([{name:'From',value:'Support <welcome@supabase.com>'}]),true);
 assert.equal(automatedMail([{name:'From',value:'Group <groupupdates@facebookmail.com>'}]),true);
 assert.equal(mailOrderCandidate({...sample,automated:true,files:[{name:'a.png'}]},true),false);
 assert.equal(mailOrderCandidate({from:'Ordinary <test@example.com>',suggestion:{service:'dtf'},files:[]}),false);
 assert.equal(automatedMail([{name:'Auto-Submitted',value:'auto-generated'}]),true);
});
test('keeps real print requests without subject or explicit service',()=>{
 const s=suggestion('','HAUTAURE 10\nLARGEUR 28\nQuantité 60\nLivraison bureau\nBéjaïa El Kseur');
 const m={from:'Client <test@example.com>',suggestion:s,files:[]};
 assert.equal(mailOrderCandidate(m),true);
 assert.equal(mailOrderCandidate({...m,files:[{name:'print.png'}]}),true);
 assert.equal(mailOrderCandidate({from:m.from,suggestion:{service:'uvdtf'},files:[{name:'print.png'}]}),true);
 assert.equal(mailOrderCandidate({from:m.from,suggestion:{},files:[{name:'holiday.jpg'}]}),false);
});

test('recipient name before delivery line and phone takes priority over Gmail display name',()=>{
 const rates=[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'}];
 const communes=[{wilaya_code:6,name:'Béjaïa',carrier:'yalidine'},{wilaya_code:6,name:'El Kseur',carrier:'yalidine'}];
 const d=deliverySuggestion('Dtf','Client Exemple\nLivraison bureau Béjaïa El Kseur\n0550000000\nHAUTAURE 10\nLargeur 28.5\nQuantité 60',rates,communes);
 assert.equal(d.name,'Client Exemple');assert.equal(d.phone,'0550000000');assert.equal(d.commune,'El Kseur');assert.equal(d.mode,'stopdesk');
 assert.equal(deliverySuggestion('Dtf','Client Exemple\nAutre Personne\nLivraison bureau Béjaïa El Kseur\n0550000000',rates,communes).name,'');
});

test('misspelled height and width on the same line, quantity absent',()=>{
 const x=suggestion('DTF','Client Exemple\nLivraison bureau\n0550000000\nHuteur 10 cm largeur 28\nAlger alger');
 assert.equal(x.height,10);assert.equal(x.width,28);assert.equal(x.quantity,'');assert.equal(x.length,'');
 const y=suggestion('DTF','Huteur 10 cm largeur 28 quantité 60');
 assert.equal(y.height,10);assert.equal(y.width,28);assert.equal(y.quantity,60);
});
test('Alger Alger suggests centre without silently selecting a commune',()=>{
 const d=deliverySuggestion('DTF','Client Exemple\nLivraison bureau\n0550000000\nHuteur 10 cm largeur 28\nAlger alger',[{wilaya_code:16,name:'Alger',carrier:'yalidine'}],[{wilaya_code:16,name:'Alger Centre',carrier:'yalidine',has_desk:true}]);
 assert.equal(d.wilayaCode,16);assert.equal(d.commune,'');assert.equal(d.communeHint,'Alger Centre');assert.equal(d.mode,'stopdesk');
});
