import { createFileRoute } from "@tanstack/react-router";
import { MonitoringDashboard } from "@/pages/MonitoringDashboard";
import { loadMonitoringSnapshot } from "@/lib/monitoring/snapshot";

export const Route = createFileRoute("/admin/monitoring")({
  loader: () => loadMonitoringSnapshot(),
  component: function AdminMonitoring() {
    const initial = Route.useLoaderData();
    return <MonitoringDashboard initial={initial} />;
  },
});
