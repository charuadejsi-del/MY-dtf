import test from 'node:test';
import assert from 'node:assert/strict';
import {routeDirection,tabSlot} from '../src/lib/liquidMotion.js';
test('navigation direction, detail return and unchanged route',()=>{
 const order=['home','shop','orders','account'];
 assert.equal(routeDirection('','home',order),0);
 assert.equal(routeDirection('home','home',order),0);
 assert.equal(routeDirection('home','shop',order),1);
 assert.equal(routeDirection('account','shop',order),-1);
 assert.equal(routeDirection('orders','orders/12',order),1);
 assert.equal(routeDirection('orders/12','orders',order),-1);
});
test('visible slots, hidden detail routes and admin more menu',()=>{
 assert.equal(tabSlot('shop',['home','shop']),1);
 assert.equal(tabSlot('detail',['home','shop']),-1);
 assert.equal(tabSlot('stock',['home','shop'],['stock','team']),2);
 assert.equal(tabSlot('home',['home','shop'],['stock']),0);
});
