import test from 'node:test';
import assert from 'node:assert/strict';
import {routeDirection,pageFrames,indicatorFrames} from '../src/lib/liquidMotion.js';
test('navigation direction, detail return and unchanged route',()=>{
 const order=['home','shop','orders','account'];
 assert.equal(routeDirection('','home',order),0);
 assert.equal(routeDirection('home','home',order),0);
 assert.equal(routeDirection('home','shop',order),1);
 assert.equal(routeDirection('account','shop',order),-1);
 assert.equal(routeDirection('orders','orders/12',order),1);
 assert.equal(routeDirection('orders/12','orders',order),-1);
});
test('RTL mirrors LTR and transforms terminate at identity',()=>{
 const ltr=pageFrames(1,false,true),rtl=pageFrames(1,true,true);
 assert.match(ltr[0].transform,/22px/);assert.match(rtl[0].transform,/-22px/);
 assert.equal(rtl[1].transform,ltr[1].transform);
 assert.equal(rtl[1].opacity,1);
});
test('capsule starts at previous position and finishes at new position',()=>{
 const frames=indicatorFrames({x:12,y:8,w:48,h:30},{x:80,y:10,w:48,h:30});
 assert.match(frames[0].transform,/-68px,-2px/);
 assert.equal(frames[1].transform,'translate3d(0,0,0) scale(1)');
});
