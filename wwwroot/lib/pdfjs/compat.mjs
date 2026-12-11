// Compatibility for PDF.js 6.5 on browsers without the keyed-collection upsert proposal.
for (const C of [Map, WeakMap]) {
 if (typeof C.prototype.getOrInsertComputed !== 'function') Object.defineProperty(C.prototype,'getOrInsertComputed',{configurable:true,writable:true,value:function(key,compute){if(this.has(key))return this.get(key);const value=compute(key);this.set(key,value);return value;}});
 if (typeof C.prototype.getOrInsert !== 'function') Object.defineProperty(C.prototype,'getOrInsert',{configurable:true,writable:true,value:function(key,value){if(this.has(key))return this.get(key);this.set(key,value);return value;}});
}
