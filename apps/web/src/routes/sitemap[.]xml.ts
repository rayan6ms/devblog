import { createFileRoute } from "@tanstack/react-router";
import { getServerApiBaseUrl } from "@/api/client";

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: async () => {
				const upstream = await fetch(`${getServerApiBaseUrl()}/sitemap.xml`);
				return new Response(upstream.body, {
					status: upstream.status,
					headers: upstream.headers,
				});
			},
		},
	},
});
