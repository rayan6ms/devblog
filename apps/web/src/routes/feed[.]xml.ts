import { createFileRoute } from "@tanstack/react-router";
import { getServerApiBaseUrl } from "@/api/client";

export const Route = createFileRoute("/feed.xml")({
	server: {
		handlers: {
			GET: async () => {
				const upstream = await fetch(`${getServerApiBaseUrl()}/feed.xml`);
				return new Response(upstream.body, {
					status: upstream.status,
					headers: upstream.headers,
				});
			},
		},
	},
});
