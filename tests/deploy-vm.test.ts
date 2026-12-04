import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('VM deploy validates inputs, checks migrations, pins the image, and restores the previous release on failure', () => {
  const root = mkdtempSync(join(tmpdir(), 'koonpinai-deploy-test-'));
  try {
    const bin = join(root, 'bin'); mkdirSync(bin);
    for (const d of ['web','operator','tls','admin','backups','replica']) mkdirSync(join(root,d));
    const manifest = join(root,'web','koonpinai-runtime-manifest.json');
    const old = JSON.stringify({ artifactSha256: 'a'.repeat(64) });
    writeFileSync(manifest,old);
    for (const f of ['database','auth','oidc','ca.crt']) writeFileSync(join(root,'web',f),'test');
    writeFileSync(join(root,'operator','migration.json'),'{}');
    const fake = join(bin,'docker');
    writeFileSync(fake, `#!/usr/bin/env bash\nset -eu\nprintf '%s\\n' "$*" >> "$FAKE_LOG"\ncase "$1" in\n  pull) exit 0;;\n  run) printf '%064d' 0;;\n  inspect) echo sha256:previous;;\n  compose)\n    if [[ "$*" == *"ps -q web"* ]]; then echo previous-container; fi\n    if [[ "$*" == *"up -d --remove-orphans"* && "${'${FAIL_WEB:-}'}" == yes ]]; then exit 1; fi;;\nesac\n`);
    chmodSync(fake,0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_LOG: join(root,'log'), KOONPINAI_DEPLOY_LOCK: join(root,'lock'), KOONPINAI_WEB_IMAGE: 'example/web:sha', KOONPINAI_TOOLS_IMAGE: 'example/tools:sha', KOONPINAI_WEB_SECRET_DIR: join(root,'web'), KOONPINAI_OPERATOR_SECRET_DIR: join(root,'operator'), KOONPINAI_POSTGRES_TLS_DIR: join(root,'tls'), KOONPINAI_POSTGRES_ADMIN_DIR: join(root,'admin'), KOONPINAI_BACKUP_DIR: join(root,'backups'), KOONPINAI_BACKUP_REPLICA_DIR: join(root,'replica') };
    const run = (extra = {}) => spawnSync('bash',[resolve('scripts/deploy-vm.sh')],{env:{...env,...extra},encoding:'utf8'});
    const success=run(); assert.equal(success.status,0,success.stderr); assert.equal(JSON.parse(readFileSync(manifest,'utf8')).artifactSha256,'0'.repeat(64));
    const repeat=run(); assert.equal(repeat.status,0,repeat.stderr);
    writeFileSync(manifest,old);
    const failed=run({FAIL_WEB:'yes'}); assert.notEqual(failed.status,0); assert.equal(readFileSync(manifest,'utf8'),old);
    const log=readFileSync(env.FAKE_LOG,'utf8'); assert.match(log,/check-migrations --config=\/run\/operator\/migration.json/); assert.match(log,/up -d --no-deps --wait --wait-timeout 180 web/);
    rmSync(join(root,'operator','migration.json')); assert.notEqual(run().status,0);
  } finally { rmSync(root,{recursive:true,force:true}); }
});
