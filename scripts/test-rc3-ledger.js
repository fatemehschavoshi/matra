'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),path=require('path');
const mem=new Map();global.window=global;global.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
eval(fs.readFileSync(path.join(__dirname,'../wwwroot/js/core/activity-ledger.js'),'utf8'));
const stamp=new Date().toISOString(),d=sasActivity.day(new Date());const rec={userId:'u-01',articleId:101,day:d,seconds:120};let n=0;
function test(name,fn){fn();console.log('PASS '+name);n++;}
test('RC2 migration preserves old daily duration without duplicating session totals',()=>{mem.set(sasActivity.key,JSON.stringify([rec]));mem.set(sasActivity.sessionKey,JSON.stringify([{...rec,seconds:80,sessionId:'old',recordedAt:stamp,updatedAt:stamp}]));assert.equal(sasActivity.records()[0].seconds,120);assert.ok(sasActivity.add('u-01',101,10,new Date(),'new'));assert.equal(sasActivity.records()[0].seconds,130);assert.equal(sasActivity.sessions().length,2);});
test('end of session and last page stored',()=>{assert.ok(sasActivity.finish('u-01',101,'new',{lastPage:3,pausedSeconds:4}));const r=sasActivity.sessions().find(s=>s.sessionId==='new');assert.ok(r.endedAt);assert.equal(r.lastPage,3);assert.equal(r.pausedSeconds,4);});
test('personal export and repeat restore are idempotent',()=>{const backup=sasActivity.exportUser('u-01');assert.ok(sasActivity.restoreUser('u-01',backup,[101]));assert.ok(sasActivity.restoreUser('u-01',backup,[101]));assert.equal(sasActivity.records()[0].seconds,130);});
test('foreign account and invalid data cannot restore',()=>{const backup=sasActivity.exportUser('u-01');assert.equal(sasActivity.restoreUser('u-02',backup,[101]),false);assert.equal(sasActivity.restoreUser('u-01',backup,[102]),false);assert.equal(sasActivity.restoreUser('u-01',{...backup,sessions:[null]},[101]),false);assert.equal(sasActivity.records()[0].seconds,130);});
test('user-scoped backup can recover after local reset',()=>{const backup=sasActivity.exportUser('u-01');sasActivity.clear();assert.ok(sasActivity.restoreUser('u-01',backup,[101]));assert.equal(sasActivity.records()[0].seconds,130);});
console.log(`===== ${n} passed, 0 failed =====`);
