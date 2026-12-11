// MATRA FR-33–38: compatibility in both main and worker realms.
const applied=[...(globalThis.__matraCompat?.applied||[])];
function define(target,name,value){if(typeof target[name]==='function')return;Object.defineProperty(target,name,{configurable:true,writable:true,value});applied.push(name);}
define(Promise,'try',function(fn,...args){return new this(resolve=>resolve(fn(...args)));});
define(Promise,'withResolvers',function(){let resolve,reject;const promise=new this((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};});
define(Math,'sumPrecise',function(items){let sum=0,c=0,n=0;for(const x of items){n++;const t=sum+x;c+=Math.abs(sum)>=Math.abs(x)?(sum-t)+x:(x-t)+sum;sum=t;}return n===0?-0:sum+c;});
define(Uint8Array.prototype,'toHex',function(){return Array.from(this,x=>x.toString(16).padStart(2,'0')).join('');});
define(Uint8Array.prototype,'toBase64',function(){let b='';for(let i=0;i<this.length;i+=32768)b+=String.fromCharCode.apply(null,this.subarray(i,i+32768));return btoa(b);});
define(Uint8Array,'fromBase64',function(t){return Uint8Array.from(atob(String(t)),c=>c.charCodeAt(0));});
for(const C of [Map,WeakMap]){define(C.prototype,'getOrInsertComputed',function(k,f){if(this.has(k))return this.get(k);const v=f(k);this.set(k,v);return v;});define(C.prototype,'getOrInsert',function(k,v){if(this.has(k))return this.get(k);this.set(k,v);return v;});}
define(Set.prototype,'intersection',function(o){return new Set([...this].filter(v=>o.has(v)));});
define(Set.prototype,'union',function(o){return new Set([...this,...o.keys()]);});
define(Set.prototype,'difference',function(o){return new Set([...this].filter(v=>!o.has(v)));});
for(const name of ['Blob','Response']){const C=globalThis[name];if(C)define(C.prototype,'bytes',async function(){return new Uint8Array(await this.arrayBuffer());});}
define(Array.prototype,'toSpliced',function(...a){const c=Array.from(this);c.splice(...a);return c;});
define(Array.prototype,'toSorted',function(f){return Array.from(this).sort(f);});
define(Array.prototype,'toReversed',function(){return Array.from(this).reverse();});
if(typeof globalThis.Iterator!=='function'){const proto=Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));function Iterator(){}Iterator.prototype=proto;Object.defineProperty(globalThis,'Iterator',{configurable:true,writable:true,value:Iterator});applied.push('Iterator');}
define(globalThis.Iterator.prototype,'join',function(separator=','){return Array.from(this).join(separator);});
globalThis.__matraCompat={applied};
export const compatApplied=applied;
