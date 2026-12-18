// What the npm and PyPI registries say about a list of names. Full npm packuments and PyPI project JSON run to many
// megabytes and are never fetched whole: every request has a size cap. Only an HTTP 404 means "does not exist"; any other
// failure is "unknown".
import { Buffer } from "node:buffer";
import { createGet, type Get, type Got, pool } from "../core/fetch";
import { clean } from "../core/text";
import { SITE } from "./site";

export type Ecosystem = "npm" | "pypi";
export const MAX_NAMES = 15;
/** The free plan allows 50 subrequests; two are kept for the Cache API. */
export const FETCH_BUDGET = 46;
const MANIFEST_MAX = 256 * 1024;
/** The end of an npm packument, where its `time` object is: 200 KB from the end for react, next and typescript. */
export const TAIL_BYTES = 256 * 1024;
const VERSION_JSON_MAX = 512 * 1024;

export interface Facts {
	name: string;
	status: "found" | "missing" | "unpublished" | "placeholder" | "unknown";
	/** Why the status or the details are unknown. */
	note?: string;
	/** True when a registry did not answer something that matters, so the result must not be cached. */
	partial?: boolean;
	version?: string;
	/** ISO dates. */
	created?: string;
	released?: string;
	/** Set when the package is deprecated, yanked or marked inactive; the publisher's own words. */
	deprecated?: string;
	weeklyDownloads?: number;
	/** npm install scripts as "hook: command". */
	scripts?: string[];
	/** PyPI: no wheel, so installing runs the package's own build code. */
	sourceOnly?: boolean;
	/** False when the version's details could not be read, so deprecation and scripts are not known. */
	detailsRead?: boolean;
}

const NPM = "https://registry.npmjs.org/";
const NPM_DOWNLOADS = "https://api.npmjs.org/downloads/point/last-week/";
const PYPI = "https://pypi.org/";

/** The name as the registry spells it, or undefined when it cannot be a package name. */
export function packageName(ecosystem: Ecosystem, input: unknown): string | undefined {
	if (typeof input !== "string") return undefined;
	const name = input.trim();
	if (ecosystem === "npm")
		return name !== "-" && name.length <= 214 && /^(@[\w~-][\w.~-]*\/)?[\w~-][\w.~-]*$/.test(name)
			? name
			: undefined;
	// PEP 503: case, "-", "_" and "." do not tell PyPI names apart.
	return name.length <= 100 && /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i.test(name)
		? name.toLowerCase().replace(/[-_.]+/g, "-")
		: undefined;
}

function parse(got: Got): any {
	if (got.status !== 200 || got.truncated) return undefined;
	try {
		return JSON.parse(new TextDecoder().decode(got.bytes));
	} catch {
		return undefined;
	}
}

const date = (value: unknown): string | undefined => {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isNaN(at) ? undefined : new Date(at).toISOString();
};

const why = (got: Got): string =>
	got.status === 429
		? "the registry is rate limiting; try again later"
		: got.status
			? `the registry answered HTTP ${got.status}`
			: "the registry did not answer in time";

const unknown = (name: string, got: Got): Facts => ({
	name,
	status: "unknown",
	note: why(got),
	partial: true,
});

/** `created` and the release date of `version` from the end of a packument, without parsing the whole thing. */
export function readTime(bytes: Uint8Array, version?: string) {
	const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const at = buffer.lastIndexOf('"time":{');
	if (at < 0) return {};
	const end = buffer.indexOf("}", at);
	// An unpublished package's time object holds a nested object; the part before its first "}" is enough.
	const time = buffer.toString("utf8", at, end < 0 ? buffer.length : end);
	const value = (key: string) =>
		date(time.split(`${JSON.stringify(key)}:"`)[1]?.split('"')[0]);
	return {
		created: value("created"),
		released: version ? value(version) : undefined,
		unpublished: time.includes('"unpublished":{'),
	};
}

async function npmPackage(name: string, get: Get): Promise<Facts> {
	const path = name.replace("/", "%2F");
	const manifest = await get(`${NPM}${path}/latest`, MANIFEST_MAX);
	if (manifest.status !== 200 && manifest.status !== 404) return unknown(name, manifest);
	const tail = await get(NPM + path, TAIL_BYTES, { range: `bytes=-${TAIL_BYTES}` });
	const tailOk = (tail.status === 200 && !tail.truncated) || tail.status === 206;

	if (manifest.status === 404) {
		if (tail.status === 404) return { name, status: "missing" };
		if (!tailOk) return unknown(name, tail);
		const time = readTime(tail.bytes);
		return time.unpublished
			? { name, status: "unpublished", created: time.created }
			: { name, status: "unknown", note: "the name is registered but has no latest version", partial: true };
	}

	const data = parse(manifest);
	const version = typeof data?.version === "string" ? data.version : undefined;
	// A 200 that is not a manifest (an error page, say) tells nothing about the package.
	if (!manifest.truncated && !version)
		return { name, status: "unknown", note: "the registry's answer could not be read", partial: true };
	const time = tailOk ? readTime(tail.bytes, version) : {};
	const facts: Facts = {
		name,
		status: "found",
		version: version && clean(version, 60),
		created: time.created,
		released: time.released,
		detailsRead: data !== undefined,
		...((!data || !tailOk) && { partial: true }),
	};
	if (!data) facts.note = "the latest version's details could not be read";
	else if (!time.created)
		facts.note = tailOk
			? "age unknown: the package history is too long to read within the size cap"
			: `age unknown: ${why(tail)}`;
	// npm's holding packages are published as 0.0.1-security; a later "-security" version can be a real release.
	if (version && /^0\.0\.\d+-security(\.\d+)?$/.test(version)) facts.status = "placeholder";
	if (data?.deprecated) facts.deprecated = clean(String(data.deprecated), 200);
	facts.scripts = ["preinstall", "install", "postinstall"]
		.filter((hook) => typeof data?.scripts?.[hook] === "string")
		.map((hook) => `${hook}: ${clean(data.scripts[hook], 200)}`);
	return facts;
}

/** One request for all unscoped names; scoped names are only answered one at a time. */
async function npmDownloads(found: Facts[], get: Get): Promise<void> {
	const plain = found.filter((f) => !f.name.startsWith("@"));
	const single = (f: Facts) => ({ list: [f], bulk: false });
	const groups = found.filter((f) => f.name.startsWith("@")).map(single);
	if (plain.length === 1) groups.push(single(plain[0]));
	else if (plain.length) groups.push({ list: plain, bulk: true });
	await pool(groups, 6, async ({ list, bulk }) => {
		const data = parse(
			await get(NPM_DOWNLOADS + list.map((f) => f.name).join(","), 64 * 1024),
		);
		for (const f of list) {
			const count = bulk ? data?.[f.name]?.downloads : data?.downloads;
			if (Number.isFinite(count)) f.weeklyDownloads = count;
		}
	});
}

/** Releases from the RSS feed, newest first. It holds the latest 40, so fewer than that is the whole history. */
export function readFeed(xml: string): { version: string; at?: string }[] {
	return xml
		.split("<item>")
		.slice(1)
		.map((item) => ({
			version: /<title>([^<]{1,80})<\/title>/.exec(item)?.[1].trim() ?? "",
			at: date(/<pubDate>([^<]+)<\/pubDate>/.exec(item)?.[1]),
		}))
		.filter((r) => r.version);
}

const FEED_LENGTH = 40;
const PRERELEASE = /\d[.-]?(a|b|rc|alpha|beta|dev|pre)\d*/i;

const parts = (version: string) => (version.match(/\d+/g) ?? []).map(Number);

/** Orders final versions by their numbers, so a backport uploaded today (5.2.9) does not pass for the latest (6.0). */
export function compareVersions(a: string, b: string): number {
	const [x, y] = [parts(a), parts(b)];
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const d = (x[i] ?? 0) - (y[i] ?? 0);
		if (d) return d;
	}
	return 0;
}

async function pypiPackage(name: string, get: Get): Promise<Facts> {
	const feed = await get(`${PYPI}rss/project/${name}/releases.xml`, 128 * 1024);
	if (feed.status === 404) return { name, status: "missing" };
	if (feed.status !== 200) return unknown(name, feed);
	const xml = new TextDecoder().decode(feed.bytes);
	if (!xml.includes("<rss"))
		return { name, status: "unknown", note: "the registry's answer could not be read", partial: true };
	const releases = readFeed(xml);
	// A long feed cut at the size cap still holds the newest releases; an empty one has none to install.
	const finals = releases.filter((r) => !PRERELEASE.test(r.version));
	const newest = finals[0] ?? releases[0];
	if (!newest)
		return { name, status: "unpublished", note: "the name is registered but lists no release" };
	const latest = finals.length ? [...finals].sort((a, b) => compareVersions(b.version, a.version))[0] : newest;

	const facts: Facts = {
		name,
		status: "found",
		version: clean(latest.version, 60),
		released: newest.at,
	};
	const dates = (list: (string | undefined)[]) => list.filter((d): d is string => !!d).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0];
	if (releases.length < FEED_LENGTH) facts.created = dates(releases.map((r) => r.at));
	else {
		// A long history: the first files of the simple index are the lowest versions.
		const index = await get(`${PYPI}simple/${name}/`, 64 * 1024, {
			accept: "application/vnd.pypi.simple.v1+json",
			range: "bytes=0-65535",
		});
		if (index.status === 200 || index.status === 206) {
			const text = new TextDecoder().decode(index.bytes);
			facts.created = dates([...text.matchAll(/"upload-time":\s*"([^"]+)"/g)].map((m) => date(m[1])));
		}
		if (!facts.created) {
			facts.note = "age unknown: the file index could not be read";
			facts.partial = true;
		}
	}

	const got = await get(`${PYPI}pypi/${name}/${encodeURIComponent(latest.version)}/json`, VERSION_JSON_MAX);
	const data = parse(got);
	facts.detailsRead = data !== undefined;
	if (!data) {
		facts.note = "the latest version's details could not be read";
		facts.partial = true;
		return facts;
	}
	const files: any[] = Array.isArray(data.urls) ? data.urls : [];
	if (data.info?.yanked)
		facts.deprecated = `yanked: ${clean(String(data.info.yanked_reason || "no reason given"), 200)}`;
	else if (data.info?.classifiers?.includes("Development Status :: 7 - Inactive"))
		facts.deprecated = "marked Development Status :: 7 - Inactive";
	facts.sourceOnly = files.length > 0 && !files.some((f) => f?.packagetype === "bdist_wheel");
	return facts;
}

/** pypistats.org is a separate, strictly rate limited service: asked only with what is left of the budget. */
async function pypiDownloads(found: Facts[], get: Get): Promise<void> {
	await pool(found, 3, async (f) => {
		const data = parse(await get(`https://pypistats.org/api/packages/${f.name}/recent`, 16 * 1024));
		const count = data?.data?.last_week;
		if (Number.isFinite(count)) f.weeklyDownloads = count;
	});
}

export async function lookUp(
	ecosystem: Ecosystem,
	names: string[],
	signal = AbortSignal.timeout(15_000),
): Promise<Facts[]> {
	const get = createGet({ userAgent: SITE.userAgent, budget: FETCH_BUDGET, signal });
	const one = ecosystem === "npm" ? npmPackage : pypiPackage;
	const facts = await pool(names, 6, (name) => one(name, get));
	const found = facts.filter((f) => f.status === "found");
	await (ecosystem === "npm" ? npmDownloads : pypiDownloads)(found, get);
	return facts;
}
