import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { networkRules, deploymentRules, deployments } from './policy.mjs';
import { hardeningRules } from '../3-2-iac-hardening/policy.mjs';

export function inspectSegmentation(root = fileURLToPath(new URL('../../..', import.meta.url))) {
  const documents = Object.fromEntries(deployments.map(({ file }) => [file, parse(readFileSync(path.join(root, file), 'utf8'))]));
  return [
    ...Object.entries(deploymentRules(documents)).map(([name, passed]) => ({ name, passed })),
    ...deployments.flatMap(({ file }) => Object.entries({ ...hardeningRules(documents[file]), ...networkRules(documents[file]) })
      .map(([name, passed]) => ({ name: `${file}: ${name}`, passed }))),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const results = inspectSegmentation();
    for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name}`);
    console.log(`Segmentation konfigurasi: ${results.filter(result => result.passed).length}/${results.length} lulus. Runtime diuji terpisah.`);
    process.exitCode = results.every(result => result.passed) ? 0 : 1;
  } catch {
    console.error('ERROR Konfigurasi segmentation tidak dapat diperiksa.');
    process.exitCode = 2;
  }
}
