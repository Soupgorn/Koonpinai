// Evaluated without network access. Only VM runtime preflight mounts runtime secrets.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { verifyArtifact } from '/app/runtime/artifact.mjs';
import { assertRuntimeSecretDirectory, loadRuntimeEnvironment } from '/app/runtime/secrets.mjs';

const root = '/app';
const pin = createHash('sha256').update(readFileSync(root + '/runtime-artifact.json')).digest('hex');
const [commit, expectedPin, mode] = process.argv.slice(1);
if (process.versions.node !== '24.24.0' || verifyArtifact(root, pin).buildId !== commit ||
    (expectedPin !== undefined && expectedPin !== pin)) {
  throw new Error('Verified build identity differs');
}
if (mode === 'runtime') {
  const manifest = '/run/secrets/koonpinai-runtime-manifest.json';
  try {
    assertRuntimeSecretDirectory(manifest);
    loadRuntimeEnvironment(manifest, root);
  } catch {
    throw new Error('Runtime configuration preflight failed');
  }
}
process.stdout.write(pin);
