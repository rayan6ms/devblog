import { createFileRoute } from "@tanstack/react-router";
import { getServerApiBaseUrl } from "@/api/client";

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const apiBase = getServerApiBaseUrl();
				if (new URL(apiBase).origin === new URL(request.url).origin) {
					return new Response("Upstream sitemap unavailable", { status: 502 });
				}
				try {
					const upstream = await fetch(`${apiBase}/sitemap.xml`);
					const headers = new Headers(upstream.headers);
					headers.delete("transfer-encoding");
					headers.delete("content-encoding");
					headers.delete("content-length");
					return new Response(upstream.body, {
						status: upstream.status,
						headers,
					});
				} catch {
					return new Response("Upstream sitemap unavailable", { status: 502 });
				}
			},
		},
	},
});
