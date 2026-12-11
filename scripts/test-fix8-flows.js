'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');const root=path.join(__dirname,'..');const seed=JSON.parse(fs.readFileSync(path.join(root,'wwwroot/data/dataset.json'),'utf8'));const mem=new Map();global.window=global;global.localStorage={getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
eval(fs.readFileSync(path.join(root,'wwwroot/js/core/activity-ledger.js'),'utf8'));
let n=0;function test(name,fn){fn();n++;console.log('PASS '+name);}
test('reading ledger aggregates same user/article/day',()=>{sasActivity.add('u-01',101,40,new Date(2026,11,1,12));sasActivity.add('u-01',101,20,new Date(2026,11,1,13));assert.equal(sasActivity.records()[0].seconds,60);});
test('reading ledger separates days and users',()=>{sasActivity.add('u-02',101,15,new Date(2026,11,1,12));sasActivity.add('u-01',101,5,new Date(2026,11,2,12));assert.equal(sasActivity.records().length,3);});
test('invalid reading duration rejected',()=>{assert.equal(sasActivity.add('u-01',101,-1),false);assert.equal(sasActivity.add('u-01',101,NaN),false);assert.equal(sasActivity.add('u-01',101,1,new Date('bad')),false);});
test('monthly comparison uses equivalent elapsed month',()=>{const now=new Date(2026,11,11,12);assert.deepEqual(sasActivity.compare([new Date(2026,11,2),new Date(2026,11,3),new Date(2026,10,1),new Date(2026,10,15)],now),{current:2,previous:1,growth:100});});
test('zero baseline is not infinite or invented growth',()=>{assert.equal(sasActivity.compare([new Date(2026,11,1)],new Date(2026,11,11)).growth,null);});
test('historical registration comparisons have real seed counts',()=>{const dates=seed.users.map(u=>u.createdAt),now=new Date('2026-12-11T12:00:00Z');assert.ok(sasActivity.compare(dates,now,1).previous>0);assert.ok(sasActivity.compare(dates,now,12).previous>0);});
test('reading session details separate sessions without double-counting daily seconds',()=>{const d=new Date(2026,11,3,12);sasActivity.add('u-01',101,4,d,'session-a');sasActivity.add('u-01',101,6,d,'session-a');sasActivity.add('u-01',101,8,d,'session-b');assert.equal(sasActivity.sessions().length,2);assert.equal(sasActivity.sessions()[0].seconds,10);assert.equal(sasActivity.records().find(r=>r.day==='2026-12-03').seconds,18);});
test('reset clears reading data',()=>{sasActivity.clear();assert.equal(sasActivity.records().length,0);assert.equal(sasActivity.sessions().length,0);});
console.log(`===== ${n} passed, 0 failed =====`);
