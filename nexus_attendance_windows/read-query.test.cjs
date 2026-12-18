const test=require('node:test'),assert=require('node:assert/strict');
const {createQuery,parseUsers}=require('./read-query.cjs');
test('scoped query and user identity redaction',()=>{
 const q=createQuery('TEST123','2024-12-18',['6']);
 const cmd=q.poll();assert.match(cmd,/DATA QUERY ATTLOG StartTime=2024-12-18 00:00:00\tEndTime=2024-12-18 23:59:59/);
 const id=cmd.split(':')[1];q.result('ID='+id+'&Return=0&CMD=DATA');assert.equal(q.status().attendanceReturn,0);
 const verify=q.poll();assert.match(verify,/VERIFY SUM ATTLOG/);q.result('ID='+verify.split(':')[1]+'&Return=0&CMD=VERIFY+SUM&StartTime=2024-12-18+00%3A00%3A00&EndTime=2024-12-18+23%3A59%3A59&AttlogSum=2');assert.equal(q.status().deviceCount,2);
 assert.match(q.poll(),/DATA QUERY USERINFO PIN=6/);assert.equal(q.poll(),'OK');
 assert.equal(q.userBody('USER PIN=6\tName=Test Employe\tPasswd=secret\tCard=123'),1);
 assert.equal(q.names.get('6'),'Test Employe');assert.deepEqual(parseUsers('USER PIN=6\tName=Test\tPasswd=secret'),[{pin:'6',name:'Test'}]);
 assert.throws(()=>q.userBody('USER PIN=7\tName=Other'));
 assert.throws(()=>parseUsers('FP PIN=6\tTMP=secret'));
 assert.throws(()=>parseUsers('USER PIN=6\tName=Test\tTMP=secret'));
 assert.throws(()=>createQuery('TEST123','2024-12-18\nDELETE',[]));
 q.addRows([{pin:'8',localTime:'2024-12-18 08:00:00'},{pin:'9',localTime:'2024-12-17 08:00:00'}]);assert.match(q.poll(),/USERINFO PIN=8/);assert.equal(q.poll(),'OK');
});

test('accept basic name response without USER prefix, discard sensitive fields',()=>{assert.deepEqual(parseUsers('PIN=6\tName=Test\tStartDatetime=0\tEndDatetime=0\tPasswd=secret'),[{pin:'6',name:'Test'}]);});

test('name-only query never queues historical attendance or count commands',()=>{
 const q=createQuery('TEST123','2024-12-18',['6','7'],true);
 assert.match(q.poll(),/DATA QUERY USERINFO PIN=6/);
 assert.match(q.poll(),/DATA QUERY USERINFO PIN=7/);
 assert.equal(q.poll(),'OK');assert.equal(q.status().namesOnly,true);
});
