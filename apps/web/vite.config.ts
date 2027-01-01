import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const isVercel = Boolean(process.env.VERCEL);
const apiTarget =
	process.env.API_INTERNAL_URL || process.env.VITE_API_URL || "http://localhost:8080";

export default defineConfig({
	resolve: {
		alias: {
			"@": path.resolve(rootDir, "src"),
		},
	},
	server: {
		port: 3000,
		proxy: {
			"/api": {
				target: apiTarget,
				changeOrigin: true,
			},
			"/feed.xml": {
				target: apiTarget,
				changeOrigin: true,
			},
			"/sitemap.xml": {
				target: apiTarget,
				changeOrigin: true,
			},
		},
	},
	plugins: [
		tailwindcss(),
		tanstackStart({
			srcDirectory: "src",
		}),
		nitro({
			routeRules: {
				"/fonts/**": {
					headers: {
						"Cache-Control": "public, max-age=31536000, immutable",
					},
				},
				"/about": {
					headers: {
						"Cache-Control": "private, no-cache",
					},
				},
				"/login": {
					headers: {
						"Cache-Control": "private, no-cache",
					},
				},
				"/new_post": {
					headers: {
						"Cache-Control": "private, no-cache",
					},
				},
				"/profile/me": {
					headers: {
						"Cache-Control": "private, no-cache",
					},
				},
				"/playground": {
					headers: {
						"Cache-Control": "private, no-cache",
					},
				},
				"/playground/**": {
					headers: {
						"Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
					},
				},
			},
			...(isVercel
				? {
						vercel: {
							functions: {
								runtime: "bun1.x",
							},
						},
					}
				: {
						preset: "bun",
					}),
		}),
		viteReact(),
	],
});
