import { createFileRoute } from "@tanstack/react-router";
import { getSiteUrl } from "@/lib/seo";

export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: async () => {
				const siteUrl = getSiteUrl();
				const body = [
					"User-Agent: *",
					"Allow: /",
					"Disallow: /api/",
					"Disallow: /admin",
					"Disallow: /login",
					"Disallow: /register",
					"Disallow: /new_post",
					"Disallow: /profile/me",
					`Sitemap: ${siteUrl}/sitemap.xml`,
					`Host: ${siteUrl}`,
					"",
				].join("\n");

				return new Response(body, {
					headers: {
						"Content-Type": "text/plain; charset=utf-8",
						"Cache-Control": "public, max-age=3600",
					},
				});
			},
		},
	},
});
