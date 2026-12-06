import { createFileRoute } from "@tanstack/react-router";
import { getHealth } from "@/lib/monitoring/health.server";

export const Route = createFileRoute("/api/v1/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const body = await getHealth();
          return new Response(JSON.stringify(body), {
            headers: {
              "content-type": "application/json; charset=utf-8",
              "cache-control": "no-store",
            },
          });
        } catch {
          return new Response(JSON.stringify({ error: "health unavailable" }), {
            status: 500,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        }
      },
    },
  },
});
