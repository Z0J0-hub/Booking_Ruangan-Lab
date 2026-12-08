import { existsSync, mkdirSync, symlinkSync, realpathSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const modules = path.join(root, 'node_modules');
const target = path.join(root, 'demos', 'ci-cd', 'node_modules');
if (!existsSync(target)) throw new Error('INSTALL_DEMO_DEPENDENCIES_FIRST');
if (!existsSync(modules)) symlinkSync(target, modules, 'junction');
else if (realpathSync(modules) !== realpathSync(target)) throw new Error('USE_A_SEPARATE_DEMO_WORKSPACE');

const tools = path.join(root, '.tools');
if (!existsSync(tools)) {
  const cache = process.env.DEMO_TOOLS_CACHE;
  if (cache && path.isAbsolute(cache) && lstatSync(cache).isDirectory()) symlinkSync(cache, tools, 'junction');
  else mkdirSync(tools);
}
console.log('Demo toolchain ready. Dashboard dependencies and production are untouched.');
