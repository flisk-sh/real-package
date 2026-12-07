// A report as the text a model reads. Names were validated; everything a publisher wrote stays in blocks marked as data.
import { clean, untrusted } from "../core/text";
import type { Report, Result } from "./score";

const count = (n: number) => n.toLocaleString("en-US");

function facts(p: Result): string {
	if (p.status !== "found") return p.note ?? "";
	return [
		p.ageDays !== undefined ? `first published ${p.created?.slice(0, 10)} (${p.ageDays} days ago)` : "age unknown",
		p.released ? `latest release ${p.released.slice(0, 10)}` : "release date unknown",
		p.weeklyDownloads !== undefined ? `${count(p.weeklyDownloads)} downloads last week` : "downloads unknown",
		p.detailsRead === false ? "deprecation and install scripts unknown" : p.deprecated ? "deprecated" : "not marked deprecated",
		...(p.detailsRead === false ? [] : [p.scripts?.length ? "has install scripts" : p.sourceOnly ? "source only" : "no install script found"]),
	]
		.join("; ");
}

export function reportText(report: Report): string {
	const unscored = report.packages.filter((p) => p.score === null).length;
	const out = [
		report.score === null
			? "Package check: no score, the registry did not give enough to judge."
			: `Package check (${report.ecosystem}): lowest score ${report.score}/100${unscored ? `; ${unscored} of ${report.packages.length} could not be scored` : ""}`,
	];
	const quoted: string[] = [];
	for (const p of report.packages) {
		out.push("", `${p.name}: ${p.verdict}${p.score === null ? "" : ` (${p.score}/100)`}`);
		const line = facts(p);
		if (line) out.push(`  ${line}`);
		if (p.status === "found" && p.note) out.push(`  Note: ${p.note}.`);
		for (const m of p.misses) out.push(`  - [-${m.points}] ${m.problem} Fix: ${m.fix}`);
		if (p.version) quoted.push(`${p.name} latest version: ${JSON.stringify(clean(p.version, 60))}`);
		if (p.deprecated) quoted.push(`${p.name} publisher's message: ${JSON.stringify(clean(p.deprecated, 200))}`);
		for (const s of p.scripts ?? []) quoted.push(`${p.name} ${JSON.stringify(clean(s, 200))}`);
	}
	if (quoted.length) out.push("", untrusted("the package registry, written by package publishers", quoted));
	if (report.packages.some((p) => p.status === "unknown"))
		out.push("", '"unknown" means the registry did not answer. It does not mean the package is missing; ask again later.');
	out.push("", "This reads registry metadata only. A high score does not mean the code is safe.");
	return out.join("\n");
}
