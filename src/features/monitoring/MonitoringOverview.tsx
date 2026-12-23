import type { ReactNode } from 'react';
import type { IncidentDrill } from './IncidentResponsePanel';

type SourceStatus = 'available' | 'not_configured' | 'unavailable';
type Source<T> = { status: 'available' } & T | { status: 'not_configured' | 'unavailable' };
type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';
type ImageReport = { status: 'passed' | 'blocked' | 'error'; counts: Record<Severity, number> }
  | { status: 'not_configured' | 'unavailable' };

export interface MonitoringOverviewData {
  bookings: { open: number; active: number; pending: number };
  activity: { authenticatedApiUsers24h: number };
  databaseActivity: { status: SourceStatus; summary: {
    registrations: number; role_changes: number; bookings_created: number; bookings_approved: number;
    bookings_rejected: number; booking_users: number;
  } | null };
  databaseLatencyMs: number;
  health: { database: 'connected'; uptimeSeconds: number; memoryBytes: number;
    pool: { total: number; idle: number; waiting: number; max: number } | null };
  http: { requests: number; errors5xx: number; unauthorized: number; forbidden: number;
    rateLimited: number; bookingConflicts: number; p95Ms: number | null;
    endpointErrors: { endpoint: string; count: number }[] };
  sources: {
    incident?: IncidentDrill;
    auth: Source<{ successes: number; failures: number; failures5m: number; through: string;
      spike: boolean; bookingDataApiConflicts: number }>;
    disk: Source<{ totalBytes: number; availableBytes: number }>;
    restartHistory: Source<{ starts24h: number; restarts24h: number }>;
    startedAt: string;
    images: { frontend: ImageReport; backend: ImageReport };
  };
}

const number = new Intl.NumberFormat('id-ID');
const decimal = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const severityOrder = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const;
const statuses = {
  available: 'Tersedia', not_configured: 'Belum dikonfigurasi', unavailable: 'Sumber tidak tersedia',
  passed: 'Lulus', blocked: 'Terblokir', error: 'Scan gagal',
};

function count(value: number | null | undefined) {
  return value == null ? '—' : number.format(value);
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
    <h2 className="mb-3 text-lg font-semibold">{title}</h2>
    {children}
  </section>;
}

function Metrics({ values }: { values: [string, string | number][] }) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {values.map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
      <dt className="text-xs text-slate-600 dark:text-slate-300">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold">{value}</dd>
    </div>)}
  </dl>;
}

function ImageScan({ name, report }: { name: string; report: ImageReport }) {
  return <li className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
    <span className="font-medium">{name} · {statuses[report.status]}</span>
    {'counts' in report && <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {severityOrder.map(severity => <li key={severity}>{severity} {count(report.counts[severity])}</li>)}
    </ul>}
  </li>;
}

export function MonitoringOverview({ data }: { data: MonitoringOverviewData }) {
  const { activity, databaseActivity, health, http, sources } = data;
  const { auth, disk, restartHistory, images } = sources;
  const summary = databaseActivity.summary;
  const authAvailable = auth.status === 'available';
  const baseNote = 'mt-3 text-xs text-slate-600 dark:text-slate-300';

  return <div className="grid gap-5 xl:grid-cols-2">
    <Panel title="Aktivitas pengguna">
      <Metrics values={[
        ['Login password berhasil · 24 jam', count(authAvailable ? auth.successes : null)],
        ['Login password gagal · 24 jam', count(authAvailable ? auth.failures : null)],
        ['Pengguna unik Express · 24 jam', count(activity.authenticatedApiUsers24h)],
        ['Pengguna unik pada audit booking · 24 jam', count(summary?.booking_users)],
        ['Pendaftaran · 24 jam', count(summary?.registrations)],
        ['Perubahan role · 24 jam', count(summary?.role_changes)],
      ]} />
      <p className={baseNote}>Log login {statuses[auth.status].toLowerCase()}.
        {authAvailable && ' Log hingga ' + dateTime.format(new Date(auth.through)) + ' WIB.'}
        {' Ringkasan database ' + statuses[databaseActivity.status].toLowerCase() + '.'}</p>
    </Panel>

    <Panel title="Keamanan">
      <Metrics values={[
        ['Ditolak · HTTP 401', count(http.unauthorized)],
        ['Dilarang · HTTP 403', count(http.forbidden)],
        ['Rate limit · HTTP 429', count(http.rateLimited)],
        ['Login gagal · 5 menit', count(authAvailable ? auth.failures5m : null)],
        ['Lonjakan login gagal', authAvailable ? auth.spike ? 'Terdeteksi' : 'Di bawah ambang' : '—'],
      ]} />
      <p className={baseNote}>Status HTTP mencakup trafik Express dalam lima menit terakhir. Scan berasal dari laporan Trivy tersimpan.</p>
      <ul className="mt-3 grid gap-2">
        <ImageScan name="Frontend/gateway" report={images.frontend} />
        <ImageScan name="Backend" report={images.backend} />
      </ul>
    </Panel>

    <Panel title="Server dan database">
      <Metrics values={[
        ['Uptime API', count(Math.floor(health.uptimeSeconds / 60)) + ' menit'],
        ['Proses mulai', dateTime.format(new Date(sources.startedAt)) + ' WIB'],
        ['Startup tercatat · 24 jam', count(restartHistory.status === 'available' ? restartHistory.starts24h : null)],
        ['Restart tercatat · 24 jam', count(restartHistory.status === 'available' ? restartHistory.restarts24h : null)],
        ['Memori proses API', decimal.format(health.memoryBytes / 1024 ** 2) + ' MiB'],
        ['Disk tersedia / kapasitas', disk.status === 'available'
          ? decimal.format(disk.availableBytes / 1024 ** 3) + ' / ' + decimal.format(disk.totalBytes / 1024 ** 3) + ' GiB' : statuses[disk.status]],
        ['PostgreSQL', 'Terhubung'],
        ['Latensi kueri health', count(data.databaseLatencyMs) + ' ms'],
        ['Pool aktif / maks.', health.pool ? count(health.pool.total - health.pool.idle) + ' / ' + count(health.pool.max) : '—'],
        ['Pool idle / antre', health.pool ? count(health.pool.idle) + ' / ' + count(health.pool.waiting) : '—'],
      ]} />
      <p className={baseNote}>Riwayat startup {statuses[restartHistory.status].toLowerCase()}. Angka mencakup setiap API yang mulai dengan file riwayat ini.</p>
    </Panel>

    <Panel title="Aplikasi">
      <Metrics values={[
        ['Request Express · 5 menit', count(http.requests)],
        ['Latensi p95', http.p95Ms == null ? '—' : count(http.p95Ms) + ' ms'],
        ['Error 5xx · 5 menit', count(http.errors5xx)],
        ['Menunggu persetujuan', count(data.bookings.pending)],
        ['Sedang berlangsung', count(data.bookings.active)],
        ['Booking dibuat · 24 jam', count(summary?.bookings_created)],
        ['Disetujui · 24 jam', count(summary?.bookings_approved)],
        ['Ditolak admin · 24 jam', count(summary?.bookings_rejected)],
        ['Bentrok Express · 5 menit', count(http.bookingConflicts)],
        ['Konflik Data API · 24 jam', count(authAvailable ? auth.bookingDataApiConflicts : null)],
      ]} />
      <h3 className="mt-4 text-sm font-medium">Endpoint dengan error 5xx</h3>
      {http.endpointErrors.length ? <ul className="mt-1 space-y-1 text-sm">
        {http.endpointErrors.map(({ endpoint, count: errors }) =>
          <li key={endpoint} className="flex justify-between gap-3"><span>{endpoint}</span><span>{count(errors)}</span></li>)}
      </ul> : <p className={baseNote}>Belum ada respons 5xx pada sampel ini.</p>}
    </Panel>
  </div>;
}
