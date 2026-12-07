// The same facts on the same day give the same score. 100 minus a fixed number of points per miss; a package that is not
// there scores 0, and a package the registry did not answer for gets no score at all.
import { nearName } from "./popular";
import type { Ecosystem, Facts } from "./registry";

export interface Miss {
	points: number;
	problem: string;
	fix: string;
}

export interface Result extends Facts {
	score: number | null;
	verdict: string;
	ageDays?: number;
	releaseAgeDays?: number;
	similarTo?: string;
	misses: Miss[];
}

export interface Report {
	ecosystem: Ecosystem;
	/** The lowest package score, or null when no package could be scored. */
	score: number | null;
	packages: Result[];
}

/** At this many weekly downloads a similar name is not worth mentioning. */
const WIDELY_USED = 100_000;

const days = (iso: string | undefined, now: number) =>
	iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000)) : undefined;

export function scorePackage(ecosystem: Ecosystem, f: Facts, now: number): Result {
	const ageDays = days(f.created, now);
	const releaseAgeDays = days(f.released, now);
	const downloads = f.weeklyDownloads;
	const near =
		f.status === "unknown" || (downloads ?? 0) >= WIDELY_USED ? undefined : nearName(ecosystem, f.name);
	const misses: Miss[] = [];
	const miss = (points: number, problem: string, fix: string) => misses.push({ points, problem, fix });
	const meant = near ? ` If you meant "${near}", use that name.` : "";
	const base = { ...f, ageDays, releaseAgeDays, similarTo: near, misses };

	if (f.status === "unknown") return { ...base, score: null, verdict: "unknown" };
	if (f.status === "missing") {
		miss(100, `No package with this name on ${ecosystem}.`, `Do not install it or add it to a manifest. Check the spelling against the project's own documentation.${meant}`);
		return { ...base, score: 0, verdict: "does not exist" };
	}
	if (f.status === "unpublished") {
		miss(100, "The name is registered but has no version to install (unpublished or never released).", `Remove it and find a maintained replacement.${meant}`);
		return { ...base, score: 0, verdict: "no installable version" };
	}
	if (f.status === "placeholder") {
		miss(100, "npm holds this name with a security placeholder, not a real package.", `Remove it from your manifest and lockfile.${meant}`);
		return { ...base, score: 0, verdict: "security placeholder" };
	}

	if (near)
		miss(30, `The name is close to the popular package "${near}". This is only a hint: it may well be unrelated and fine.`, `Confirm you meant "${f.name}" and not "${near}" by reading the project's page and repository.`);
	if (ageDays !== undefined && ageDays < 180)
		miss(ageDays < 30 ? 35 : 15, `First published ${ageDays} days ago.`, "Check who publishes it and read the source before installing; pin the exact version.");
	if (ageDays === undefined)
		miss(15, "Age unknown, so a very new package cannot be ruled out.", "Check the first release date on the package's registry page before installing.");
	if (f.deprecated)
		miss(30, "Deprecated, yanked or marked inactive by its publisher.", "Use the replacement named in the publisher's message, or pick a maintained package.");
	if (releaseAgeDays !== undefined && releaseAgeDays > 730)
		miss(10, `No release for ${Math.floor(releaseAgeDays / 365)} years.`, "Check the repository for open security issues, or choose a maintained package.");
	if (downloads !== undefined && downloads < 1000)
		miss(downloads < 100 ? 20 : 10, `Only ${downloads} downloads last week.`, "Make sure it is the package its documentation names, and read the source before installing.");
	if (f.scripts?.length)
		miss(10, "Runs a script when installed.", "Read the script first; install with `npm install --ignore-scripts` if you do not need it. Many native packages need theirs.");
	if (f.sourceOnly)
		miss(10, "No wheel: installing runs the package's own build code.", "Read the source distribution first, or require wheels with `pip install --only-binary :all:`.");

	// Deprecation and install scripts are the point of the check: without them there is no score to call a pass.
	if (f.detailsRead === false) return { ...base, score: null, verdict: "exists, details unknown" };

	const score = Math.max(0, 100 - misses.reduce((n, m) => n + m.points, 0));
	const verdict = score >= 90 ? "exists, nothing notable" : score >= 60 ? "exists, worth a look" : "exists, check before installing";
	return { ...base, score, verdict };
}

export function score(ecosystem: Ecosystem, facts: Facts[], now = Date.now()): Report {
	const packages = facts.map((f) => scorePackage(ecosystem, f, now));
	const scores = packages.flatMap((p) => (p.score === null ? [] : [p.score]));
	return { ecosystem, score: scores.length ? Math.min(...scores) : null, packages };
}
