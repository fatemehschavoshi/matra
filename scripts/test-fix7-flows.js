#!/usr/bin/env node
/** Fixed-7 regressions: strict article validation, DOI normalization, stale storage and session boot. */
'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');const seed=JSON.parse(fs.readFileSync(path.join(root,'wwwroot/data/dataset.json'),'utf8'));
const store=new Map(),session=new Map();function adapter(m){return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
global.localStorage=adapter(store);global.sessionStorage=adapter(session);global.window=global;
global.fetch=async url=>({ok:true,json:async()=>url.includes('registered-users')?seed.users:url.includes('seed-file-ids')?seed.storedFiles.map(x=>x.id):structuredClone(seed)});
eval(fs.readFileSync(path.join(root,'wwwroot/js/core/mock-data-service.js'),'utf8'));
let pass=0;function test(name,fn){fn();console.log('PASS '+name);pass++;}
(async()=>{await db.init();db.setCurrentUser('u-01');const cat=seed.categories.find(c=>c.isActive).id;
 const article={title:'Regression test',authors:null,year:2025,doi:'10.1234/fix7-new',abstract:null,sourceUrl:'https://example.com/paper',categoryIds:[cat]};
 test('DOI prefixes normalize consistently',()=>assert.equal(db.normalizeDoi(' https://doi.org/10.1234/ABC '),'10.1234/abc'));
 test('blank article title rejected',()=>assert.equal(db.createArticle({...article,title:' '}),null));
 test('active category is required',()=>assert.equal(db.createArticle({...article,categoryIds:[]}),null));
 test('unsafe source URL rejected',()=>assert.equal(db.createArticle({...article,sourceUrl:'javascript:alert(1)'}),null));
 test('out-of-range year rejected',()=>assert.equal(db.createArticle({...article,year:1800}),null));
 test('valid article created',()=>assert.ok(db.createArticle(article)?.id));
 test('duplicate DOI of same owner rejected',()=>assert.equal(db.createArticle({...article,doi:'https://doi.org/10.1234/FIX7-NEW'}),null));
 test('guest cannot create',()=>{db.logout();assert.equal(db.createArticle(article),null);db.setCurrentUser('u-01');});
 test('unknown boot identity clears previous user',()=>{window.SAS_BOOT={uid:'missing'};db._syncWithBoot();assert.equal(db.getCurrentUserId(),null);delete window.SAS_BOOT;db.setCurrentUser('u-01');});
 test('stale tab cannot overwrite newer data',()=>{const fresh=JSON.parse(localStorage.getItem(db.storageKey));fresh.articles[0].title='Other tab';localStorage.setItem(db.storageKey,JSON.stringify(fresh));db.data.articles[0].title='Stale tab';assert.throws(()=>db.save(),/storage_conflict/);assert.equal(JSON.parse(localStorage.getItem(db.storageKey)).articles[0].title,'Other tab');});
 console.log(`===== ${pass} passed, 0 failed =====`);
})().catch(e=>{console.error(e);process.exitCode=1;});
