import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { sessionApi } from '@/lib/sessionApi';

interface MonitoringSnapshot {
  bookings: { active: number; pending: number };
  health: { database: 'connected'; uptimeSeconds: number; memoryBytes: number };
  jenkins: {
    status: 'available' | 'not_configured' | 'unavailable';
    builds: { number: number; result: string; timestamp: number; duration: number }[];
  };
  audit: {
    status: 'available' | 'not_configured';
    events: { event_action: string; event_at: string }[];
  };
  fetchedAt: string;
}

const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const formatDate = (value: string | number) => dateTime.format(new Date(value));

export function MonitoringDashboard() {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void sessionApi<MonitoringSnapshot>('/api/admin/monitoring').then(
      (data) => {
        if (!active) return;
        setSnapshot(data);
        setLoading(false);
      },
      (failure: unknown) => {
        if (!active) return;
        setSnapshot(null);
        setError(failure instanceof Error ? failure.message : 'Monitoring gagal dimuat.');
        setLoading(false);
      },
    );
    return () => { active = false; };
  }, [revision]);

  function refresh() {
    setLoading(true);
    setError('');
    setRevision(current => current + 1);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Monitoring</h1>
          {snapshot && <p className="mt-1 text-sm text-slate-600">Diperbarui {formatDate(snapshot.fetchedAt)} WIB</p>}
        </div>
        <button type="button" onClick={refresh} disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
          Muat ulang
        </button>
      </header>
      {loading && <p role="status" className="text-sm text-slate-600">Memuat data monitoring…</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {snapshot && (
        <>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Reservasi aktif', snapshot.bookings.active],
              ['Menunggu persetujuan', snapshot.bookings.pending],
              ['PostgreSQL', snapshot.health.database === 'connected' ? 'Terhubung' : 'Tidak tersedia'],
              ['Uptime API', `${Math.floor(snapshot.health.uptimeSeconds / 60)} menit`],
              ['Memori proses API', `${Math.round(snapshot.health.memoryBytes / 1024 / 1024)} MiB`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-5">
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-2 text-2xl font-bold text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Build Jenkins</h2>
            {snapshot.jenkins.status === 'not_configured' && <p className="mt-3 text-sm text-slate-600">Koneksi Jenkins belum dikonfigurasi pada backend ini.</p>}
            {snapshot.jenkins.status === 'unavailable' && <p role="status" className="mt-3 text-sm text-amber-800">Jenkins tidak dapat dihubungi.</p>}
            {snapshot.jenkins.status === 'available' && snapshot.jenkins.builds.length === 0 && (
              <p className="mt-3 text-sm text-slate-600">Belum ada build untuk ditampilkan.</p>
            )}
            {snapshot.jenkins.builds.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-slate-600">
                    <tr><th scope="col" className="py-2 pr-4">Build</th><th scope="col" className="pr-4">Status</th><th scope="col" className="pr-4">Mulai (WIB)</th><th scope="col">Durasi</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {snapshot.jenkins.builds.map(build => (
                      <tr key={build.number}>
                        <td className="py-3 pr-4 font-medium">#{build.number}</td>
                        <td className="pr-4">{build.result}</td>
                        <td className="pr-4">{formatDate(build.timestamp)}</td>
                        <td>{build.result === 'RUNNING' ? 'Sedang berjalan' : `${Math.round(build.duration / 1000)} dtk`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Aktivitas audit terbaru</h2>
            {snapshot.audit.status === 'not_configured' && <p className="mt-3 text-sm text-slate-600">Ringkasan audit belum tersedia pada database ini.</p>}
            {snapshot.audit.status === 'available' && snapshot.audit.events.length === 0 && (
              <p className="mt-3 text-sm text-slate-600">Belum ada aktivitas audit.</p>
            )}
            <ul className="mt-2 divide-y divide-slate-100">
              {snapshot.audit.events.map(({ event_action, event_at }, index) => (
                <li key={`${event_action}-${event_at}-${index}`} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <span className="font-medium text-slate-800">{event_action.replace(/_/g, ' ')}</span>
                  <time dateTime={event_at} className="text-slate-600">{formatDate(event_at)} WIB</time>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
