import { createFileRoute } from "@tanstack/react-router";
import { getServerApiBaseUrl } from "@/api/client";

async function proxyToGoApi(request: Request): Promise<Response> {
	const incomingUrl = new URL(request.url);
	const targetUrl = `${getServerApiBaseUrl()}${incomingUrl.pathname}${incomingUrl.search}`;

	const headers = new Headers(request.headers);
	headers.delete("host");
	headers.delete("connection");

	const hasBody =
		request.method !== "GET" &&
		request.method !== "HEAD" &&
		request.body != null;

	const upstream = await fetch(targetUrl, {
		method: request.method,
		headers,
		body: hasBody ? request.body : undefined,
		redirect: "manual",
		...(hasBody ? { duplex: "half" as const } : {}),
	} as RequestInit);

	const outHeaders = new Headers(upstream.headers);
	outHeaders.delete("transfer-encoding");

	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: outHeaders,
	});
}

export const Route = createFileRoute("/api/$")({
	server: {
		handlers: {
			GET: ({ request }) => proxyToGoApi(request),
			HEAD: ({ request }) => proxyToGoApi(request),
			POST: ({ request }) => proxyToGoApi(request),
			PATCH: ({ request }) => proxyToGoApi(request),
			PUT: ({ request }) => proxyToGoApi(request),
			DELETE: ({ request }) => proxyToGoApi(request),
			OPTIONS: ({ request }) => proxyToGoApi(request),
		},
	},
});
