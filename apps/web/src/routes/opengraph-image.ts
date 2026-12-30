import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/opengraph-image")({
	server: {
		handlers: {
			GET: async ({ request }) =>
				Response.redirect(new URL("/og-image.png", request.url), 301),
		},
	},
});
