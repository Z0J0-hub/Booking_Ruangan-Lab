import { fileURLToPath } from 'node:url';
import { start } from './server.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

try {
  await start({
    ...process.env,
    PORT: '3002',
    APP_BIND_HOST: '127.0.0.1',
    MONITORING_STATE_DIR: process.env.MONITORING_STATE_DIR || fileURLToPath(new URL('../../../.runtime/monitoring', import.meta.url)),
    MONITORING_REPORT_DIR: process.env.MONITORING_REPORT_DIR || fileURLToPath(new URL('../../../reports/image', import.meta.url)),
    CENTRAL_LOG_DIR: process.env.CENTRAL_LOG_DIR || fileURLToPath(new URL('../../../.runtime/siem/log', import.meta.url)),
    INCIDENT_DRILL_REPORT_DIR: process.env.INCIDENT_DRILL_REPORT_DIR || fileURLToPath(new URL('../../../reports/ops', import.meta.url)),
  });
} catch (error) {
  console.error('Unable to start the development monitoring API:', error.code || error.name);
  process.exitCode = 1;
}
