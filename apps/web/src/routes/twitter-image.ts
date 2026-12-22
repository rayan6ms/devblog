import { createFileRoute } from "@tanstack/react-router";
import { createSiteOgImageResponse } from "@/lib/og-image";

export const Route = createFileRoute("/twitter-image")({
	server: {
		handlers: {
			GET: async ({ request }) => createSiteOgImageResponse(request),
		},
	},
});
