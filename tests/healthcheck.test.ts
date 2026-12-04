import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('healthcheck succeeds only for a valid port and an HTTP 200 readiness response', async () => {
 const dir=await mkdtemp(join(tmpdir(),'koon-health-'));
 const server=createServer((req,res)=>{res.statusCode=req.url==='/ready' ? status : 404; res.end();}); let status=200;
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try {
  const address=server.address(); assert.ok(address && typeof address!=='string');
  const file=join(dir,'manifest.json');
  const run=()=>new Promise<number|null>((done,reject)=>{const child=spawn(process.execPath,[resolve('runtime/healthcheck.mjs'),file],{stdio:'ignore'});child.on('error',reject);child.on('exit',done);});
  await writeFile(file,JSON.stringify({healthPort:address.port})); assert.equal(await run(),0);
  status=503; assert.equal(await run(),1);
  await writeFile(file,JSON.stringify({healthPort:80})); assert.equal(await run(),1);
  await writeFile(file,'{'); assert.equal(await run(),1);
 } finally { await new Promise<void>((done,reject)=>server.close(e=>e?reject(e):done())); await rm(dir,{recursive:true,force:true}); }
});
