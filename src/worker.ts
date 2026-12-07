// Cloudflare Worker entry. Settings are constants in src/product; there are no secrets and no bindings.
import type { SharedCache } from "./core/checker";
import { json, route } from "./core/http";
import { createApp } from "./product/app";

let app: ReturnType<typeof createApp> | undefined;

export default {
	async fetch(request: Request): Promise<Response> {
		app ??= createApp({
			cache: (globalThis as { caches?: { default?: SharedCache } }).caches
				?.default,
		});
		try {
			return await route(request, app);
		} catch (error) {
			console.error(error);
			return json({ error: "Internal error" }, 500);
		}
	},
};
