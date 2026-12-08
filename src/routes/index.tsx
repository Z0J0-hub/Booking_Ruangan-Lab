import { createFileRoute } from "@tanstack/react-router";
import { MonitoringDashboard } from "@/pages/MonitoringDashboard";
import { loadMonitoringSnapshot } from "@/lib/monitoring/snapshot";

export const Route = createFileRoute("/")({
  loader: () => loadMonitoringSnapshot(),
  component: function Home() {
    const initial = Route.useLoaderData();
    return <MonitoringDashboard initial={initial} />;
  },
});
