// Car order (garage/car-order): the order of S.cars is the garage's order. CarOrder.move / apply are the pure parts.
const assert=require('node:assert/strict');
require('../assets/web/carorder.js');
const C=globalThis.CarOrder;
const cars=[{id:'a'},{id:'b'},{id:'c'},{id:'d'}];
assert.deepEqual(C.ids(cars),['a','b','c','d']);
// move: down, up, to the ends, clamped, no-op; never changes the input
assert.deepEqual(C.move(['a','b','c','d'],0,2),['b','c','a','d']);
assert.deepEqual(C.move(['a','b','c','d'],3,0),['d','a','b','c']);
assert.deepEqual(C.move(['a','b','c','d'],1,99),['a','c','d','b']);
assert.deepEqual(C.move(['a','b','c','d'],-5,1),['b','a','c','d']);
const src=['a','b','c'];assert.deepEqual(C.move(src,1,1),['a','b','c']);assert.notEqual(C.move(src,1,1),src);assert.deepEqual(src,['a','b','c']);
assert.deepEqual(C.move([],0,1),[]);
// apply: the same car objects in the new order (nothing copied or dropped)
const out=C.apply(cars,['c','a','d','b']);
assert.deepEqual(C.ids(out),['c','a','d','b']);assert.equal(out[0],cars[2],'same objects');assert.deepEqual(C.ids(cars),['a','b','c','d'],'input untouched');
// upgrade: an existing garage with no saved order keeps its order (the array is the order)
assert.deepEqual(C.ids(C.apply(cars,undefined)),['a','b','c','d']);
assert.deepEqual(C.ids(C.apply(cars,[])),['a','b','c','d']);
// a car added while the order page was open keeps its place after the named ones; removed / unknown / repeated ids are ignored
assert.deepEqual(C.ids(C.apply(cars,['d','b'])),['d','b','a','c']);
assert.deepEqual(C.ids(C.apply(cars,['x','b','b','a','gone','c','d'])),['b','a','c','d']);
assert.equal(C.same(cars,C.apply(cars,['a','b','c','d'])),true);assert.equal(C.same(cars,out),false);
console.log('car order: move, apply, upgrade keeps the order, unknown and new cars');
