// Real Package on the reusable parts: one MCP tool and one API route around the registry look-up.
import { createChecker, type SharedCache } from "../core/checker";
import { type App, json } from "../core/http";
import { lookUp, MAX_NAMES, packageName, type Ecosystem } from "./registry";
import { reportText } from "./report";
import { type Report, score } from "./score";
import { SITE } from "./site";

const INSTRUCTIONS =
	"Use check_packages before installing or recommending npm or PyPI packages, when someone asks whether a package is real, safe to add, maintained or deprecated, or after writing code that adds dependencies (a name that sounds right may not exist). It reads public registry metadata and returns, per name, whether it exists, age, latest release, deprecation, weekly downloads where available, install scripts, a similar-name hint and a 0-100 score with fixes. It does not read the code or look up vulnerabilities, and 'unknown' never means 'does not exist'.";

const TOOL = {
	name: "check_packages",
	title: "Check that packages are real",
	description: `Use before installing or suggesting dependencies, or when asked if an npm or PyPI package exists, is new, abandoned or deprecated. Takes up to ${MAX_NAMES} names from one registry. Returns existence, age, latest release, deprecation, weekly downloads where available, install scripts, a hint when a name is close to a popular one, and a 0-100 score with a fix for every miss. Registry metadata only: no code review, no vulnerability database.`,
	inputSchema: {
		type: "object",
		properties: {
			ecosystem: { type: "string", enum: ["npm", "pypi"] },
			names: {
				type: "array",
				items: { type: "string" },
				minItems: 1,
				maxItems: MAX_NAMES,
				description: 'Package names without versions, for example ["react", "@types/node"]',
			},
		},
		required: ["ecosystem", "names"],
	},
	annotations: {
		title: "Check that packages are real",
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: true,
	},
};

/** The check a visitor means, as its cache key, or why there is none. */
export function target(ecosystem: unknown, names: unknown): { key: string } | { error: string } {
	if (ecosystem !== "npm" && ecosystem !== "pypi") return { error: 'Give ecosystem as "npm" or "pypi".' };
	if (!Array.isArray(names) || names.length === 0) return { error: "Give at least one package name in names." };
	if (names.length > MAX_NAMES) return { error: `At most ${MAX_NAMES} names at once. Split the list.` };
	const valid = names.map((n) => packageName(ecosystem, n));
	const bad = valid.indexOf(undefined);
	// The bad value is not echoed back: it is not a package name, and could be anything.
	if (bad >= 0) return { error: `Name number ${bad + 1} is not a valid ${ecosystem} package name. Send names without versions or spaces.` };
	return { key: `${ecosystem} ${[...new Set(valid)].join(" ")}` };
}

export function createApp(deps: { cache?: SharedCache; dayWait?: () => Promise<number> } = {}): App {
	const check = createChecker<Report>(
		async (key) => {
			const [ecosystem, ...names] = key.split(" ") as [Ecosystem, ...string[]];
			return score(ecosystem, await lookUp(ecosystem, names));
		},
		{ cache: deps.cache, dayWait: deps.dayWait, cacheable: (r: Report) => !r.packages.some((p) => p.partial) },
	);
	return {
		mcp: (ip) => ({
			info: { name: SITE.id, title: `${SITE.name} MCP`, version: SITE.version },
			instructions: INSTRUCTIONS,
			tools: [
				{
					definition: TOOL,
					async run(args) {
						const wanted = target(args.ecosystem, args.names);
						if ("error" in wanted) return wanted;
						const report = await check(wanted.key, ip);
						return "packages" in report ? reportText(report) : { error: report.error };
					},
				},
			],
		}),
		api: {
			"/api/check": async (url, ip) => {
				const names = (url.searchParams.get("names") ?? "").split(/[\s,]+/).filter(Boolean);
				const wanted = target(url.searchParams.get("ecosystem") ?? "npm", names);
				if ("error" in wanted) return json(wanted, 400);
				const report = await check(wanted.key, ip);
				return "packages" in report
					? json(report)
					: json({ error: report.error }, report.status, { "retry-after": String(report.retryAfter) });
			},
		},
	};
}
