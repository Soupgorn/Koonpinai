import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('production only accepts a manual, exact-commit promotion after successful main verification', () => {
  const workflow = source('.github/workflows/deploy.yml');
  assert.match(workflow, /^  workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^  (push|pull_request|workflow_run):/m);
  assert.match(workflow, /APPROVED_COMMIT" == "\$GITHUB_SHA"/);
  assert.match(workflow, /\.workflow_id == \$workflow/);
  assert.match(workflow, /\.head_sha == \$sha/);
  assert.match(workflow, /\.conclusion == "success"/);
  assert.match(workflow, /needs: verification/);
  assert.match(workflow, /environment: production/);
  assert.match(workflow, /EXPECTED_ARTIFACT: /);
  assert.doesNotMatch(workflow, /actions\/download-artifact/);
  assert.match(source('scripts/deploy-release.py'), /with verified_bundle\(commit, run_id,/);
  assert.ok(!existsSync(new URL('../operations/selfhost/compose.build.yaml', import.meta.url)));
});

test('CI runs on GitHub-hosted runners and release packaging is restricted to pushes to main', () => {
  const workflow = source('.github/workflows/verify.yml');
  assert.match(workflow, /^  pull_request:/m);
  assert.doesNotMatch(workflow, /runs-on:.*self-hosted/);
  assert.match(workflow, /RUN_DATABASE_TLS_TESTS: 'true'/);
  assert.match(workflow, /--ci-release="\$GITHUB_SHA"/);
  assert.match(workflow, /image --input \/scan\/image\.tar/);
  assert.match(workflow, /--scanners vuln --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1/);
  assert.match(workflow, /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
});

test('production and operator images synchronize patched runtime and database pins', () => {
  const web = source('Dockerfile');
  const tools = source('operations/selfhost/Dockerfile.tools');
  const compose = source('operations/selfhost/compose.yaml');
  const nodePin = /ADD --checksum=sha256:[a-f0-9]{64} https:\/\/nodejs\.org\/dist\/v24\.24\.0\/[^ ]+ /;
  const postgresPin = /postgres:17\.12-trixie@sha256:[a-f0-9]{64}/;
  assert.ok(web.match(nodePin) && tools.match(postgresPin));
  assert.equal(web.match(nodePin)?.[0], tools.match(nodePin)?.[0]);
  assert.equal(compose.match(postgresPin)?.[0], tools.match(postgresPin)?.[0]);
  assert.doesNotMatch(web + tools, /^FROM node:/m);
  assert.match(web, /FROM os-base AS runner\nENV NODE_VERSION=24\.24\.0\nCOPY --from=patched-node \/usr\/local\/bin\/node/);
});
