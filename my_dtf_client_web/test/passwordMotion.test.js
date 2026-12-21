import test from 'node:test';
import assert from 'node:assert/strict';
import {arcPoint,drawFrame,revealRadius,successLayout} from '../src/lib/passwordMotion.js';
test('elastic is initially horizontal and ends in a full closed ring',()=>{
  const left=arcPoint(160,48,300,.0001,0),right=arcPoint(160,48,300,.0001,1);
  assert.ok(Math.abs(left[0]-10)<.001&&Math.abs(right[0]-310)<.001);
  const r=55,l=2*Math.PI*r,g=[160,100,l,Math.PI];
  const a=arcPoint(...g,0),b=arcPoint(...g,1),middle=arcPoint(...g,.5);
  assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.001);
  assert.ok(Math.abs(middle[1]-a[1]-2*r)<.001);
});
test('both animations render finite geometry at every phase on mobile and desktop',()=>{
  const numeric=(...args)=>{for(const a of args)assert.ok(Number.isFinite(a));};
  const ctx={save(){},restore(){},beginPath(){},stroke(){},fill(){},moveTo:numeric,lineTo:numeric,arc:numeric,roundRect:numeric};
  for(const w of [250,400,560])for(const kind of ['success','reject'])for(let i=0;i<=100;i++){
    drawFrame(ctx,kind,i/100,{x:20,y:200,w,h:48,cardX:10,cardY:70,cardW:w+20,cardH:340,width:w+40,height:720},{card:'#122018',field:'#0b120e',accent:'#2FA463',radius:16,inputRadius:10});
  }
});

test('reveal starts at the exact closed ring and reaches every screen corner',()=>{
 const b={x:20,y:200,w:300,h:48,cardX:10,cardY:70,cardW:320,cardH:340,width:360,height:720,buttonY:340};
 const {cx,cy,R}=successLayout(b);assert.equal(revealRadius(b,0),R);
 for(const x of [0,b.width])for(const y of [0,b.height])assert.ok(revealRadius(b,1)>Math.hypot(x-cx,y-cy));
 for(let i=1;i<=100;i++)assert.ok(revealRadius(b,i/100)>=revealRadius(b,(i-1)/100));
});
