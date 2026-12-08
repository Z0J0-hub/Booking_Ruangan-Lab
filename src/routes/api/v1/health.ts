import { createFileRoute } from "@tanstack/react-router";
import { getHealth } from "@/lib/monitoring/health.server";
import { healthAlertsResponse } from "@/lib/monitoring/health-alerts";

export const Route = createFileRoute("/api/v1/health")({
  server: {
    handlers: {
      GET: async ({ request }) => healthAlertsResponse(request, getHealth),
    },
  },
});
