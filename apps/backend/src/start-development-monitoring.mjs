import { fileURLToPath } from 'node:url';
import { start } from './server.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

try {
  await start({
    ...process.env,
    PORT: '3002',
    APP_BIND_HOST: '127.0.0.1',
  });
} catch (error) {
  console.error('Unable to start the development monitoring API:', error.code || error.name);
  process.exitCode = 1;
}
