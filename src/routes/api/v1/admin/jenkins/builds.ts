import { createFileRoute } from "@tanstack/react-router";
import { getJenkinsBuilds, jenkinsResponse, rejectIfNotAdmin } from "@/lib/monitoring/jenkins.server";

export const Route = createFileRoute("/api/v1/admin/jenkins/builds")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = rejectIfNotAdmin(request);
        if (denied) return denied;
        return jenkinsResponse(getJenkinsBuilds());
      },
    },
  },
});
