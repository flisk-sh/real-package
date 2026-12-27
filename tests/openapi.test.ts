// public/openapi.json and public/llms.txt are files, so Cloudflare serves them without running the Worker. These tests keep the
// description true: the same addresses as in the code, and answers of the shape it names.
import { afterEach, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { CHECKS_A_DAY } from "../src/core/daily";
import { route } from "../src/core/http";
import { createApp } from "../src/product/app";
import { SITE } from "../src/product/site";
import { doc, expectDescribed } from "./core/described";

test("the description names every API address, and no other", () => {
	const app = createApp();
	expect(Object.keys(doc.paths).sort()).toEqual(Object.keys(app.api).sort());
	expect(doc.openapi).toBe("3.1.0");
	expect(doc.servers).toEqual([{ url: new URL(SITE.url).origin }]);
	expect(doc.info.description).toContain(`${CHECKS_A_DAY} a day`);
});

test("llms.txt links the description", () => {
	const text = readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8");
	expect(text).toContain(`${new URL(SITE.url).origin}/openapi.json`);
});

const LATEST = { name: "expresss", version: "1.0.0", deprecated: "gone", scripts: { postinstall: "node x.js" } };
const TIMES = { name: "expresss", versions: {}, time: { created: "2026-11-20T00:00:00Z", "1.0.0": "2026-11-20T00:00:00Z" } };
afterEach(() => (globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.());

test("every answer is described", async () => {
	let wait = 0;
	let status = 404;
	spyOn(globalThis, "fetch").mockImplementation((async (input: string) => {
		const url = String(input);
		if (url.endsWith("/expresss/latest")) return Response.json(LATEST);
		if (url.endsWith("last-week/expresss")) return Response.json({ downloads: 3 });
		if (url.endsWith("/expresss")) return Response.json(TIMES);
		return new Response("{}", { status });
	}) as never);
	const app = createApp({ dayWait: async () => wait });
	const get = (query: string) => route(new Request(`https://x.example/api/check?${query}`), app);
	const { packages } = await expectDescribed(await get("names=expresss,nope"), "/api/check", 200);
	expect(packages).toMatchObject([{ status: "found", similarTo: "express", deprecated: "gone" }, { status: "missing" }]);
	await expectDescribed(await get("ecosystem=pypi&names=nope"), "/api/check", 200);
	status = 500;
	expect((await expectDescribed(await get("names=other"), "/api/check", 200)).score).toBe(null);
	await expectDescribed(await get("names="), "/api/check", 400);
	wait = 60;
	await expectDescribed(await get("names=new"), "/api/check", 429);
});
