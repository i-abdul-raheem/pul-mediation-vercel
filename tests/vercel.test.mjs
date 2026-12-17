import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createVercelHandlers } from '../src/vercel-intake.mjs';
import { createRateLimiter, securityHeaders } from '../src/intake.mjs';
import statusApi from '../api/status.js';
import requestsApi from '../api/requests.js';

const origin = 'https://pul.example.test';
const env = { VERCEL_ENV: 'production', INTAKE_ENABLED: 'true', INTAKE_RATE_LIMIT_READY: 'true', PUBLIC_ORIGIN: origin, INTAKE_WEBHOOK_URL: 'https://intake.example.test/requests', INTAKE_WEBHOOK_TOKEN: 'test-secret' };
const valid = { locale:'ur', kind:'booking', name:'Example Person', phone:'+1 555 555 0100', email:'example@example.test', language:'ur', callbackTime:'Monday', safety:'prefer-not', consent:'yes' };
const status = (host = origin, method = 'GET') => new Request(host + '/api/status', { method });
function post({host=origin, caller=origin, body=JSON.stringify(valid), type='application/json', headers={}}={}) {
  return new Request(host+'/api/requests', { method:'POST', headers:{ Origin:caller, 'Content-Type':type, 'X-Forwarded-For':'192.0.2.1', ...headers }, body });
}
const noop = async () => {};

test('Vercel entrypoints expose web handlers and default to safe preview', async () => {
  assert.equal(typeof statusApi.fetch, 'function');
  assert.equal(typeof requestsApi.fetch, 'function');
  const handlers = createVercelHandlers({});
  const response = await handlers.status(status());
  assert.deepEqual(await response.json(), {intakeEnabled:false});
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await handlers.requests(post())).status,503);
});
test('Vercel preview, unapproved host, malformed config and missing gateway confirmation fail closed', async () => {
  for (const config of [{...env,VERCEL_ENV:'preview'}, {...env,INTAKE_RATE_LIMIT_READY:'false'}, {...env,PUBLIC_ORIGIN:'not-a-url'}, {...env,INTAKE_WEBHOOK_URL:'http://example.test'}, {...env,INTAKE_WEBHOOK_TOKEN:''}]) {
    const handlers = createVercelHandlers(config,{deliver:noop});
    assert.deepEqual(await (await handlers.status(status())).json(),{intakeEnabled:false});
    assert.equal((await handlers.requests(post())).status,503);
  }
  const handlers = createVercelHandlers(env,{deliver:noop});
  assert.deepEqual(await (await handlers.status(status('https://preview.example.test'))).json(),{intakeEnabled:false});
  assert.equal((await handlers.requests(post({host:'https://preview.example.test'}))).status,503);
});
test('Vercel production validates origin, method, content type and JSON before delivery',async()=>{
  const delivered=[];
  const h=createVercelHandlers(env,{deliver:async data=>delivered.push(data)});
  assert.deepEqual(await (await h.status(status())).json(),{intakeEnabled:true});
  assert.equal((await h.status(status(origin,'POST'))).status,405);
  assert.equal((await h.requests(new Request(origin+'/api/requests'))).status,405);
  assert.equal((await h.requests(post({caller:'https://other.example.test'}))).status,403);
  assert.equal((await h.requests(post({type:'text/plain'}))).status,415);
  assert.equal((await h.requests(post({body:'{'}))).status,400);
  assert.equal((await h.requests(post({body:JSON.stringify({...valid,consent:''})}))).status,400);
  const response=await h.requests(post({body:JSON.stringify({...valid,unexpected:'discard'})}));
  assert.equal(response.status,201);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(delivered.length,1);
  assert.equal(delivered[0].unexpected,undefined);
  assert.equal((await response.json()).requestId,delivered[0].requestId);
});
test('Vercel body limit works for declared and undeclared sizes',async()=>{
  const h=createVercelHandlers(env,{deliver:async()=>assert.fail('must not deliver')});
  assert.equal((await h.requests(post({headers:{'Content-Length':'17000'}}))).status,413);
  assert.equal((await h.requests(post({body:'x'.repeat(17000)}))).status,413);
  const body=new ReadableStream({start(controller){for(let i=0;i<5;i++)controller.enqueue(new Uint8Array(4096));controller.close();}});
  const request=new Request(origin+'/api/requests',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body,duplex:'half'});
  assert.equal((await h.requests(request)).status,413);
});
test('Vercel failure never returns a success confirmation',async()=>{
  const h=createVercelHandlers(env,{deliver:async()=>{throw new Error('test failure');}});
  const result=await h.requests(post());
  assert.equal(result.status,502);
  assert.deepEqual(await result.json(),{error:'delivery'});
});
test('supplemental rate limiter rejects bursts and resets after its window',async()=>{
  let now=0;
  const h=createVercelHandlers(env,{limit:createRateLimiter({max:2,windowMs:600000,now:()=>now}),deliver:noop});
  assert.equal((await h.requests(post())).status,201);
  assert.equal((await h.requests(post())).status,201);
  assert.equal((await h.requests(post())).status,429);
  assert.equal((await h.requests(post({headers:{'X-Forwarded-For':'192.0.2.2'}}))).status,201);
  now=600001;
  assert.equal((await h.requests(post())).status,201);
});
test('Vercel build configuration preserves local security headers and unredirected API paths',async()=>{
  const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.equal(config.outputDirectory,'dist');
  assert.equal(config.buildCommand,'npm run build');
  assert.equal(config.trailingSlash,undefined);
  assert.deepEqual(Object.fromEntries(config.headers[0].headers.map(({key,value})=>[key,value])),securityHeaders);
});
