import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity, AlertTriangle, CheckCircle2, Clock3, Database, RefreshCw,
  Server, ShieldAlert, Wifi, XCircle,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import { sessionApi } from '@/lib/sessionApi';
import { useAuthStore } from '@/features/auth';
import { MonitoringOverview, type MonitoringOverviewData } from '@/features/monitoring/MonitoringOverview';

interface ServerHealth {
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  errorRatePercent: number;
}

interface NetworkMetrics {
  inboundMbps: number;
  activeConnections: number;
  requestRate: number;
  source: 'os' | 'application';
}

interface SystemLog {
  id: string;
  timestamp: string;
  severity: 'ok' | 'warning' | 'error';
  source: string;
  message: string;
}

interface AuditEvent {
  event_action: string;
  event_at: string;
}

interface JenkinsBuild {
  number: number;
  result: string;
  timestamp: number;
  duration: number;
}

interface MonitoringPayload extends MonitoringOverviewData {
  fetchedAt: string;
  server: ServerHealth;
  network: NetworkMetrics;
  systemLogs: SystemLog[];
  audit: { status: 'available' | 'not_configured' | 'unavailable'; events: AuditEvent[] };
  jenkins: { status: 'available' | 'not_configured' | 'unavailable'; builds: JenkinsBuild[] };
}

interface NetworkPoint {
  time: string;
  inboundMbps: number;
  requestRate: number;
}

type AlertLevel = 'ok' | 'warning' | 'error';

const panelClass = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900';
const mutedClass = 'text-slate-500 dark:text-slate-400';

function relativeTime(value: string | number) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds} dtk lalu`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} mnt lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} j lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

function severityClass(severity: AlertLevel) {
  if (severity === 'error') return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
  if (severity === 'warning') return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
}

function statusSeverity(status: string | null | undefined): AlertLevel {
  if (status === 'SUCCESS' || status === 'ok') return 'ok';
  if (status === 'FAILURE' || status === 'UNAVAILABLE') return 'error';
  return 'warning';
}

export function MonitoringDashboard() {
  const { user } = useAuthStore();
  const [data, setData] = useState<MonitoringPayload | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [serverConnected, setServerConnected] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [logTab, setLogTab] = useState<'audit' | 'system'>('audit');
  const [networkHistory, setNetworkHistory] = useState<NetworkPoint[]>([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await sessionApi<MonitoringPayload>('/api/admin/monitoring');
      setData(payload);
      setServerConnected(true);
      setUpdatedAt(new Date(payload.fetchedAt));
      setNetworkHistory(current => [...current, {
        time: new Date(payload.fetchedAt).toLocaleTimeString('id-ID', {
          hour: '2-digit', minute: '2-digit', second: '2-digit',
        }),
        inboundMbps: payload.network.inboundMbps,
        requestRate: payload.network.requestRate,
      }].slice(-12));
    } catch (failure) {
      setServerConnected(false);
      setError(failure instanceof Error ? failure.message : 'Server monitoring tidak dapat dihubungi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== 'admin') return undefined;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [refresh, user?.role]);

  const auditErrorCount = data?.audit.events.filter(event => /fail|error|denied|reject/i.test(event.event_action)).length ?? 0;

  const trafficSpike = useMemo(() => {
    if (networkHistory.length < 3) return false;
    const prior = networkHistory.slice(0, -1).map((point) => point.inboundMbps);
    const baseline = prior.reduce((sum, value) => sum + value, 0) / prior.length;
    const current = networkHistory[networkHistory.length - 1].inboundMbps;
    return current >= 1 && current > Math.max(1, baseline * 2);
  }, [networkHistory]);

  const alerts = useMemo(() => {
    const items: { level: AlertLevel; message: string }[] = [];
    if (serverConnected === false) items.push({ level: 'error', message: 'Backend monitoring tidak dapat dihubungi.' });
    if (!data) return items;
    if (data.server.cpuPercent >= 90) items.push({ level: 'error', message: `CPU kritis: ${Math.round(data.server.cpuPercent)}%.` });
    else if (data.server.cpuPercent >= 70) items.push({ level: 'warning', message: `CPU tinggi: ${Math.round(data.server.cpuPercent)}%.` });
    if (data.server.memoryPercent >= 90) items.push({ level: 'error', message: `RAM kritis: ${Math.round(data.server.memoryPercent)}%.` });
    else if (data.server.memoryPercent >= 70) items.push({ level: 'warning', message: `RAM tinggi: ${Math.round(data.server.memoryPercent)}%.` });
    if (data.server.errorRatePercent > 1) items.push({ level: 'error', message: `Error rate 5 menit ${data.server.errorRatePercent.toFixed(1)}%.` });
    else if (data.server.errorRatePercent > 0) items.push({ level: 'warning', message: `Terdeteksi error pada 5 menit terakhir (${data.server.errorRatePercent.toFixed(1)}%).` });
    if (trafficSpike) items.push({ level: 'warning', message: 'Lonjakan inbound terdeteksi: lebih dari 2× baseline polling.' });
    if (auditErrorCount > 0) items.push({ level: 'warning', message: `${auditErrorCount} jejak audit berindikasi gagal/ditolak dari aktivitas audit terbaru.` });
    if (data.jenkins.builds[0]?.result === 'FAILURE') items.push({ level: 'error', message: 'Pipeline Jenkins terakhir gagal.' });
    if (data.jenkins.status === 'unavailable') items.push({ level: 'warning', message: 'Jenkins tidak dapat dihubungi; status build belum terverifikasi.' });
    if (data.sources?.auth.status === 'available' && data.sources.auth.spike) {
      items.push({ level: 'warning', message: 'Lonjakan login password gagal terdeteksi di Supabase.' });
    }
    if (data.sources?.disk.status === 'available' && data.sources.disk.availableBytes < data.sources.disk.totalBytes * 0.1) {
      items.push({ level: 'warning', message: 'Ruang disk tersedia kurang dari 10%.' });
    }
    if (Object.values(data.sources?.images ?? {}).some(image => image.status === 'blocked' || image.status === 'error')) {
      items.push({ level: 'error', message: 'Ada laporan scan image yang terblokir atau gagal.' });
    }
    return items;
  }, [auditErrorCount, data, serverConnected, trafficSpike]);

  if (user?.role !== 'admin') {
    return <div role="alert" className={panelClass}>Akses halaman monitoring hanya untuk administrator.</div>;
  }

  const alertLevel: AlertLevel = serverConnected === false || alerts.some((alert) => alert.level === 'error')
    ? 'error'
    : alerts.length > 0 ? 'warning' : 'ok';
  const currentLogs = logTab === 'audit'
    ? (data?.audit.events ?? []).map((log, index) => ({
      id: [log.event_at, index].join('-'),
      timestamp: log.event_at,
      severity: /fail|error|denied|reject/i.test(log.event_action) ? 'warning' as const : 'ok' as const,
      source: 'Supabase audit',
      message: log.event_action,
    }))
    : data?.systemLogs || [];
  const lastBuild = data?.jenkins.builds[0];
  const lastSuccessfulBuild = data?.jenkins.builds.find((build) => build.result === 'SUCCESS');
  const serverStatus = serverConnected === false ? 'Tidak terhubung'
    : !data ? 'Memuat'
      : data.server.cpuPercent >= 90 || data.server.memoryPercent >= 90 ? 'Kritis'
        : data.server.cpuPercent >= 70 || data.server.memoryPercent >= 70 ? 'Tinggi'
          : 'Sehat';
  const alertStatus = serverConnected === null ? 'Menunggu' : alertLevel === 'ok' ? 'Normal' : alertLevel === 'warning' ? 'Perhatian' : 'Kritis';
  const statusIcon = alertLevel === 'error' ? <XCircle className="h-5 w-5" /> : alertLevel === 'warning' ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />;

  return (
    <div className="mx-auto max-w-7xl space-y-6 text-slate-900 dark:text-slate-100">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-700">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">Administrator · /admin/monitoring</p>
          <h1 className="mt-2 text-3xl font-bold">System Monitoring</h1>
          <p className={`mt-2 text-sm ${mutedClass}`}>Observabilitas layanan booking dan respons insiden.</p>
          <p className={`mt-1 text-xs ${mutedClass}`}>Terakhir diperbarui: {updatedAt ? relativeTime(updatedAt.toISOString()) : 'belum tersedia'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"><Database className="h-3.5 w-3.5" /> Supabase</span>
          <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${serverConnected === true ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : serverConnected === false ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}><Server className="h-3.5 w-3.5" /> {serverConnected === true ? 'Server terhubung' : serverConnected === false ? 'Server terputus' : 'Server menunggu'}</span>
          <button type="button" onClick={() => { void refresh(); }} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-800">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"><strong>Gagal memperbarui monitoring.</strong> {error} Data terakhir yang berhasil dimuat tetap ditampilkan.</div>}

      {alerts.length > 0 && (
        <section role="status" className={`rounded-lg border px-4 py-3 ${severityClass(alertLevel)}`}>
          <div className="flex items-start gap-2">{statusIcon}<div><p className="font-semibold">{alerts.length} alert terdeteksi</p><ul className="mt-1 list-inside list-disc text-sm">{alerts.map((alert) => <li key={alert.message}>{alert.message}</li>)}</ul></div></div>
        </section>
      )}
      {!alerts.length && data && <div className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${severityClass('ok')}`}><CheckCircle2 className="h-5 w-5" /> Tidak ada anomali melewati threshold saat ini.</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard title="Pipeline terakhir" value={lastBuild ? `${lastBuild.result || 'RUNNING'} #${lastBuild.number}` : (data && data.jenkins.status !== 'not_configured') ? 'Belum ada build' : 'Belum dikonfigurasi'} detail={lastBuild ? relativeTime(lastBuild.timestamp) : 'Jenkins'} icon={<Activity className="h-5 w-5" />} severity={statusSeverity(lastBuild?.result)} />
        <MetricCard title="Server health" value={data ? `${Math.round(data.server.cpuPercent)}% CPU · ${Math.round(data.server.memoryPercent)}% RAM` : '—'} detail={serverStatus} icon={<Server className="h-5 w-5" />} severity={serverConnected === false || data && (data.server.cpuPercent >= 90 || data.server.memoryPercent >= 90) ? 'error' : data && (data.server.cpuPercent >= 70 || data.server.memoryPercent >= 70) ? 'warning' : 'ok'} />
        <MetricCard title="Booking aktif" value={data?.bookings.open.toLocaleString('id-ID') ?? '—'} detail="Pending, disetujui, atau berjalan" icon={<Clock3 className="h-5 w-5" />} />
        <MetricCard title="Peringatan audit terbaru" value={data?.audit.status === 'available' ? auditErrorCount.toLocaleString('id-ID') : '—'} detail="Dari aktivitas terbaru yang ditampilkan" icon={<ShieldAlert className="h-5 w-5" />} severity={auditErrorCount ? 'warning' : 'ok'} />
        <MetricCard title="Inbound network" value={data ? `${data.network.inboundMbps.toFixed(2)} Mbps` : '—'} detail={`${data?.network.activeConnections ?? 0} koneksi aktif · ${data?.network.requestRate ?? 0} req/dtk`} icon={<Wifi className="h-5 w-5" />} severity={trafficSpike ? 'warning' : 'ok'} />
        <MetricCard title="Alert / anomaly" value={alertStatus} detail={alerts.length ? `${alerts.length} kondisi perlu ditinjau` : serverConnected === null ? 'Memuat status threshold' : 'Semua threshold normal'} icon={statusIcon} severity={alertLevel} />
      </section>

      {data?.sources && <MonitoringOverview data={data} />}

      <section className="grid gap-5 lg:grid-cols-2">
        <div className={panelClass}>
          <div className="mb-4 flex items-start justify-between"><div><h2 className="font-semibold">Jenkins build history</h2><p className={`mt-1 text-xs ${mutedClass}`}>Build terakhir dari Jenkins API</p></div><Activity className={`h-5 w-5 ${mutedClass}`} /></div>
          {data?.jenkins.builds.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={[...data.jenkins.builds].reverse()} margin={{ top: 8, right: 12, left: -20, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" /><XAxis dataKey="number" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip labelFormatter={(value) => `Build #${value}`} formatter={(value, name) => [value, name === 'duration' ? 'Durasi (ms)' : 'Hasil API']} /><Line type="monotone" dataKey="duration" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div> : <EmptyState text={(data && data.jenkins.status !== 'not_configured') ? 'Belum ada data build Jenkins.' : 'Atur Jenkins di backend untuk mengaktifkan riwayat build.'} />}
          {data?.jenkins.status === 'unavailable' && <p className={`mt-3 text-xs ${mutedClass}`}>Jenkins tidak dapat dihubungi.</p>}
        </div>
        <div className={panelClass}>
          <div className="mb-4 flex items-start justify-between"><div><h2 className="font-semibold">Utilisasi server</h2><p className={`mt-1 text-xs ${mutedClass}`}>CPU dan RAM · sampel 30 detik</p></div><Server className={`h-5 w-5 ${mutedClass}`} /></div>
          {data ? <div className="mb-3 grid grid-cols-2 gap-3 text-sm"><p>CPU <strong>{Math.round(data.server.cpuPercent)}%</strong></p><p>RAM <strong>{Math.round(data.server.memoryPercent)}%</strong></p><p className={`col-span-2 text-xs ${mutedClass}`}>{Math.round(data.server.memoryUsedMb)} / {Math.round(data.server.memoryTotalMb)} MB terpakai</p></div> : <p className={`mb-3 text-sm ${mutedClass}`}>Menunggu data server...</p>}
          <h3 className="mb-2 text-sm font-medium">Inbound network · {data?.network.source === 'os' ? 'interface OS' : 'observasi aplikasi'}</h3>
          <div className="h-48"><ResponsiveContainer width="100%" height="100%"><AreaChart data={networkHistory} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}><defs><linearGradient id="networkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#0d9488" stopOpacity={0.35} /><stop offset="95%" stopColor="#0d9488" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" /><XAxis dataKey="time" tick={{ fontSize: 10 }} minTickGap={24} /><YAxis yAxisId="traffic" tick={{ fontSize: 10 }} /><YAxis yAxisId="requests" orientation="right" tick={{ fontSize: 10 }} /><Tooltip /><Area yAxisId="traffic" type="monotone" dataKey="inboundMbps" name="Inbound Mbps" stroke="#0f766e" fill="url(#networkFill)" /><Line yAxisId="requests" type="monotone" dataKey="requestRate" name="Request/dtk" stroke="#f59e0b" dot={false} /></AreaChart></ResponsiveContainer></div>
        </div>
      </section>

      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">Centralized logging & audit</h2><p className={`mt-1 text-xs ${mutedClass}`}>Referensi integrasi Wazuh / ELK · audit Supabase + event aplikasi server</p></div>
          <div className="flex rounded-lg border border-slate-200 p-1 dark:border-slate-700">
            <button type="button" onClick={() => setLogTab('audit')} className={`rounded-md px-3 py-1.5 text-sm ${logTab === 'audit' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : mutedClass}`}>Audit keamanan</button>
            <button type="button" onClick={() => setLogTab('system')} className={`rounded-md px-3 py-1.5 text-sm ${logTab === 'system' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : mutedClass}`}>Log sistem</button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className={`border-b border-slate-200 text-xs uppercase ${mutedClass} dark:border-slate-700`}><tr><th className="py-2 pr-3">Severity</th><th className="py-2 pr-3">Sumber</th><th className="py-2 pr-3">Event</th><th className="py-2 text-right">Waktu</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {currentLogs.map((log) => <tr key={log.id}><td className="py-2.5 pr-3"><span className={`rounded-full px-2 py-1 text-xs font-medium ${severityClass(log.severity)}`}>{log.severity}</span></td><td className="py-2.5 pr-3">{log.source}</td><td className="py-2.5 pr-3">{log.message}</td><td className={`py-2.5 text-right ${mutedClass}`}>{relativeTime(log.timestamp)}</td></tr>)}
              {!currentLogs.length && <tr><td colSpan={4} className={`py-6 text-center ${mutedClass}`}>{loading ? 'Memuat log...' : logTab === 'audit' && data?.audit.status === 'not_configured' ? 'Ringkasan audit belum tersedia.' : 'Belum ada log untuk ditampilkan.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${panelClass} flex flex-wrap items-center justify-between gap-5`}>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">Incident response · Ansible</p><h2 className="mt-1 font-semibold">Kesiapan respons insiden</h2><div className={`mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm ${mutedClass}`}><span>SOP: placeholder / belum diverifikasi</span><span>Rollback: {lastBuild?.result === 'SUCCESS' ? 'indikator pipeline sehat' : 'belum terverifikasi'}</span><span>Deploy sukses terakhir: {lastSuccessfulBuild ? relativeTime(lastSuccessfulBuild.timestamp) : 'tidak tersedia'}</span></div><p className={`mt-2 text-xs ${mutedClass}`}>Indikator Jenkins bukan bukti eksekusi rollback otomatis; verifikasi prosedur dan release aktif.</p></div>
        <a href="/docs/incident-sop" className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white">Lihat SOP insiden</a>
      </section>

      <p className={`text-xs ${mutedClass}`}>Polling 30 detik · Data audit dan booking melalui API Express · Metrik Prometheus/Grafana: referensi visual, bukan koneksi exporter aktif.</p>
    </div>
  );
}

function MetricCard({ title, value, detail, icon, severity = 'ok', href }: {
  title: string; value: string; detail: string; icon: ReactNode; severity?: AlertLevel; href?: string;
}) {
  const content = <div className={`${panelClass} min-h-32 ${href ? 'transition hover:border-teal-500' : ''}`}>
    <div className="flex items-start justify-between gap-3"><div><p className={`text-sm ${mutedClass}`}>{title}</p><p className="mt-2 text-xl font-bold">{value}</p><p className={`mt-1 text-xs ${mutedClass}`}>{detail}</p></div><span className={`rounded-lg p-2 ${severityClass(severity)}`}>{icon}</span></div>
  </div>;
  return href ? <a href={href} target="_blank" rel="noreferrer">{content}</a> : content;
}

function EmptyState({ text }: { text: string }) {
  return <div className={`flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 px-5 text-center text-sm ${mutedClass} dark:border-slate-700`}>{text}</div>;
}
