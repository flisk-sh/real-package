import { describe, expect, it } from "bun:test";
import { route } from "../src/core/http";
import { createApp } from "../src/product/app";

const rpc = async (method: string, params?: object) =>
	(await (
		await route(
			new Request("https://x.example/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }),
			createApp(),
		)
	).json()) as any;
const file = (path: string) => Bun.file(new URL(`../public/${path}`, import.meta.url));

describe("directory listing", () => {
	it("gives every tool a title and readOnlyHint", async () => {
		const { tools } = (await rpc("tools/list")).result;
		expect(tools.length).toBeGreaterThan(0);
		for (const tool of tools) {
			expect(tool.title).toBeTruthy();
			expect(tool.annotations.title).toBeTruthy();
			expect(tool.annotations.readOnlyHint).toBe(true);
		}
	});

	it("has a 512x512 PNG icon and a link to the shared privacy notice", async () => {
		const png = new DataView(await file("icon-512.png").arrayBuffer());
		expect([png.getUint32(0), png.getUint32(16), png.getUint32(20)]).toEqual([0x89504e47, 512, 512]);
		expect(await file("index.html").text()).toContain('href="https://flisk.si/privacy/"');
		expect(await file("_redirects").text()).toContain("/privacy https://flisk.si/privacy/ 301");
	});
});
