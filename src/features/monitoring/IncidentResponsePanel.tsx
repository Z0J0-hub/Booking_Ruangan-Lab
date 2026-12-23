export type IncidentDrill = { status: 'not_configured' | 'unavailable' } | {
  status: 'available';
  id: string;
  outcome: 'passed' | 'failed' | 'error';
  completedAt: string;
  availabilityDetected: boolean;
  releaseFailureDetected: boolean;
  siem: 'spooled' | 'unavailable';
  recovery: { activeRelease: string; failedRelease: string; durationMs: number } | null;
};

const dateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Jakarta',
});
const outcomes = { passed: 'Lulus', failed: 'Gagal', error: 'Drill terhenti' };

export function IncidentResponsePanel({ drill }: { drill?: IncidentDrill }) {
  const evidence = drill?.status === 'available' ? drill : null;
  const local = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Incident response &amp; rollback</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">SOP operator dan bukti pemulihan rilis frontend dari drill lokal.</p>
        </div>
        {local && <a href="http://127.0.0.1:3301/d/booking-siem" target="_blank" rel="noreferrer"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-600">Buka log insiden di Grafana</a>}
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <details className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800">
          <summary className="cursor-pointer font-medium">SOP respons insiden</summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
            <li><strong>Deteksi.</strong> Catat waktu, kode alert, rilis aktif, dan dampak. Cocokkan bukti dari health check dan log SIEM.</li>
            <li><strong>Triase.</strong> Tentukan apakah gangguan ada di frontend, API, Auth, atau database. Tahan promosi rilis saat gangguan terkonfirmasi.</li>
            <li><strong>Mitigasi.</strong> Untuk rilis gagal, pulihkan rilis sehat yang integritasnya sudah dicek. Eskalasi jika rollback gagal. Untuk dugaan kebocoran, amankan akses, rotasi kredensial, dan simpan bukti.</li>
            <li><strong>Verifikasi pemulihan.</strong> Jalankan ulang smoke test halaman dan aset, periksa health API, serta uji satu alur pengguna yang terdampak.</li>
            <li><strong>Tutup insiden.</strong> Catat waktu pemulihan, penyebab, tindakan, dan tindak lanjut. Perubahan database ditangani melalui prosedur tersendiri.</li>
          </ol>
        </details>
        <div>
          <h3 className="font-medium">Bukti drill terakhir</h3>
          {evidence ? <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
            <div><dt>Hasil</dt><dd className="font-semibold">{outcomes[evidence.outcome]}</dd></div>
            <div><dt>Waktu</dt><dd>{dateTime.format(new Date(evidence.completedAt))} WIB</dd></div>
            <div><dt>Alert rilis gagal</dt><dd>{evidence.releaseFailureDetected ? 'Terdeteksi' : 'Belum terbukti'}</dd></div>
            <div><dt>Alert layanan turun</dt><dd>{evidence.availabilityDetected ? 'Terdeteksi' : 'Belum terbukti'}</dd></div>
            <div><dt>Rollback otomatis</dt><dd>{evidence.recovery ? evidence.recovery.activeRelease + ' terverifikasi' : 'Belum terbukti'}</dd></div>
            <div><dt>Durasi pemulihan</dt><dd>{evidence.recovery ? evidence.recovery.durationMs + ' ms' : '—'}</dd></div>
            <div className="col-span-2"><dt>ID drill</dt><dd className="break-all font-mono text-xs">{evidence.id}</dd></div>
          </dl> : <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {drill?.status === 'not_configured' ? 'Sumber bukti drill belum dikonfigurasi.' : 'Belum ada bukti drill yang dapat dibaca.'}
          </p>}
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">Jalankan dari terminal operator: <code>npm run ops:drill</code>.</p>
        </div>
      </div>
    </section>
  );
}
