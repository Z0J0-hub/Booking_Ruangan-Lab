import { createFileRoute } from "@tanstack/react-router";
import { getJenkinsBuilds, rejectIfNotAdmin } from "@/lib/monitoring/jenkins.server";
import { buildQueryResponse } from "@/lib/monitoring/build-query";

export const Route = createFileRoute("/api/v1/admin/jenkins/builds")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = rejectIfNotAdmin(request);
        if (denied) return denied;
        return buildQueryResponse(request, getJenkinsBuilds);
      },
    },
  },
});
