import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {routes,locales} from '../src/locales.mjs';
import {createServer} from '../src/server.mjs';
import {validateRequest} from '../src/validation.mjs';
const valid={locale:'en',kind:'booking',name:'Example Person',phone:'+1 555 555 0100',email:'example@example.com',language:'en',callbackTime:'Monday morning',safety:'prefer-not',consent:'yes'};
const origin='https://example.test';
async function withServer(config,fn){const server=createServer(config);server.listen(0,'127.0.0.1');await once(server,'listening');try{await fn(`http://127.0.0.1:${server.address().port}`);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}}
const send=(base,data=valid,o=origin)=>fetch(base+'/api/requests',{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});
test('validates and whitelists intake data',()=>{const r=validateRequest({...valid,unexpected:'ignore'});assert.equal(r.ok,true);assert.equal(r.data.unexpected,undefined);assert.equal(r.data.permission,false);});
test('rejects invalid email, missing consent, bad enums and spam trap',()=>{const r=validateRequest({...valid,email:'invalid',consent:'',safety:'bad',website:'spam'});assert.equal(r.ok,false);for(const field of ['email','consent','safety','website'])assert.ok(r.fields.includes(field));});
test('requires contact details when consent to contact other party is given',()=>{const r=validateRequest({...valid,kind:'mediation',dispute:'family',otherAgreed:'no',format:'online',permission:'yes'});assert.equal(r.ok,false);assert.ok(r.fields.includes('otherContact'));});
test('builds every localized route with language metadata, main and alternate links',async()=>{execFileSync(process.execPath,['src/build.mjs']);for(const lang of Object.keys(locales))for(const route of routes){const html=await readFile(`dist/${lang}/${route==='home'?'':route+'/'}index.html`,'utf8');assert.ok(html.includes(`<html lang="${lang}" dir="${lang==='ur'?'rtl':'ltr'}">`));assert.ok(html.includes('<main id="main">'));for(const other of Object.keys(locales))assert.ok(html.includes(`hreflang="${other}"`));}});
test('preview never accepts sensitive data and serves actual pages',async()=>withServer({},async base=>{assert.equal((await (await fetch(base+'/api/status')).json()).intakeEnabled,false);assert.equal((await send(base)).status,503);assert.equal((await fetch(base+'/ur/')).status,200);assert.equal((await fetch(base+'/missing/')).status,404);}));
test('configured endpoint rejects cross-origin requests, validates and forwards only once',async()=>{const delivered=[];await withServer({origin,webhook:'https://example.test/intake',token:'test',enabled:true,deliver:async data=>delivered.push(data)},async base=>{assert.equal((await send(base,valid,'https://other.test')).status,403);assert.equal((await send(base,{...valid,email:'bad'})).status,400);assert.equal((await send(base)).status,201);assert.equal(delivered.length,1);assert.equal(delivered[0].email,valid.email);assert.ok(delivered[0].requestId);});});
test('delivery errors are not reported as success',async()=>withServer({origin,webhook:'https://example.test/intake',token:'test',enabled:true,deliver:async()=>{throw Error('offline');}},async base=>{assert.equal((await send(base)).status,502);}));
