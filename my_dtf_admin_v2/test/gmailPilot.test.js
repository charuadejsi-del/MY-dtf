import test from 'node:test';import assert from 'node:assert/strict';
import {validateGmailCallback} from '../src/lib/gmailPilot.js';
import {previewMessage,messageFields} from '../../my_dtf/supabase/functions/dtf-gmail-preview/preview.mjs';
test('Gmail pilot accepts only same tab state and admin owner within expiry',()=>{
 const saved={state:'s'.repeat(43),verifier:'v'.repeat(43),owner:'a',at:1000},returned={state:saved.state,code:'code',error:false};
 assert.equal(validateGmailCallback(saved,returned,'a',2000),true);
 for(const x of [{...returned,state:'bad'},{...returned,error:true},{...returned,code:''}])assert.equal(validateGmailCallback(saved,x,'a',2000),false);
 assert.equal(validateGmailCallback(saved,returned,'b',2000),false);assert.equal(validateGmailCallback(saved,returned,'a',601000),false);
});
test('Gmail preview exposes names and size only, no executable files or body',()=>{
 const p=previewMessage({internalDate:'2000',payload:{headers:[{name:'From',value:'test@example.com'},{name:'Subject',value:'Test'}],parts:[{filename:'logo.PNG',body:{size:10,data:'SECRET'}},{filename:'bad.exe',body:{size:12}},{parts:[{filename:'image.psd',body:{size:20}}]}]}});
 assert.deepEqual(p.files,[{name:'logo.PNG',size:10},{name:'image.psd',size:20}]);
 assert.ok(!JSON.stringify(p).includes('SECRET'));assert.ok(!messageFields.includes('data'));assert.equal(p.from,'test@example.com');
});
