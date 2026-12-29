// Everything from a registry goes in as text; there is no innerHTML here.
const $ = (id) => document.getElementById(id);
const el = (tag, className, ...children) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	node.append(...children);
	return node;
};
const INSTALL = { npm: "npm install", pypi: "pip install" };
const REGISTRY = { npm: "npm", pypi: "PyPI" };
const FACTS = ["First published", "Latest release", "Downloads last week", "Version"];
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const facts = (values) => el("dl", "", ...FACTS.map((name, i) => el("div", "", el("dt", "", name), el("dd", "", values[i]))));

/** A package as a parcel: its name, what the registry knows of it, and what to look at before it is opened. */
function parcel(p, ecosystem) {
	const tone = p.score === null ? "warn" : p.score >= 90 ? "ok" : p.score >= 60 ? "warn" : "bad";
	const isThere = p.status === "found";
	const box = el("li", `card parcel${isThere || p.status === "unknown" ? "" : " gone"}`,
		el("div", "head", el("h3", "", p.name), el("b", tone, p.score === null ? "?" : String(p.score))),
		el("p", `said ${tone}`, `${p.verdict[0].toUpperCase()}${p.verdict.slice(1)}`));
	if (isThere)
		box.append(facts([
			p.created ? day(p.created) : "Not known",
			p.released ? day(p.released) : "Not known",
			p.weeklyDownloads === undefined ? "Not known" : short.format(p.weeklyDownloads),
			p.version ?? "Not known",
		]));
	if (p.note) box.append(el("p", "note", p.note));
	if (p.deprecated) box.append(el("p", "note", `The publisher says: ${p.deprecated}`));
	for (const s of p.scripts ?? []) box.append(el("p", "note", `Install script, ${s}`));
	if (p.misses.length) box.append(el("ul", "misses", ...p.misses.map((m) => el("li", "", el("strong", "", m.problem), ` ${m.fix}`, el("i", "", `-${m.points}`)))));
	const command = `${INSTALL[ecosystem]} ${p.name}`;
	box.append(el("p", "cmd", el("code", "", isThere || p.status === "unknown" ? command : el("s", "", command))));
	return box;
}

/** Before a name is there: empty parcels, moving while a check runs. */
function placeholders(waiting) {
	const sk = (width) => {
		const node = el("span", "sk");
		node.style.width = `${width}px`;
		return node;
	};
	const boxes = [120, 84, 150, 104].map((w) =>
		el("li", `card parcel${waiting ? " wait" : ""}`, el("div", "head", sk(w), sk(34)), el("p", "said", sk(w + 40)), facts([sk(80), sk(74), sk(48), sk(52)]), el("p", "cmd", sk(w + 60))));
	for (const b of boxes) b.setAttribute("aria-hidden", "true");
	$("shown").replaceChildren(el("ul", "parcels", ...boxes));
}

function show(report) {
	const { packages, score, ecosystem } = report;
	$("shown").replaceChildren(el("ul", `parcels${packages.length === 1 ? " one" : ""}`, ...packages.map((p) => parcel(p, ecosystem))));
	$("score").replaceChildren(...(score === null ? ["Not scored"] : [el("b", "", String(score)), " of 100"]));
	const missing = packages.filter((p) => p.status === "missing").length;
	const unscored = packages.filter((p) => p.score === null).length;
	$("facts").textContent = [
		packages.length > 1 && score !== null && "The lowest score counts.",
		missing && `${missing} of ${packages.length} not on ${REGISTRY[ecosystem]}.`,
		unscored && `${unscored} not scored, because the registry did not give enough to judge.`,
	].filter(Boolean).join(" ");
	$("verdict").hidden = false;
	$("score").focus({ preventScroll: true });
}

async function run(ecosystem, names) {
	const buttons = document.querySelectorAll(".btn, .try button");
	for (const b of buttons) b.disabled = true;
	$("verdict").hidden = true;
	$("status").textContent = "Checking...";
	placeholders(true);
	try {
		const response = await fetch(`/api/check?${new URLSearchParams({ ecosystem, names })}`);
		const body = await response.json();
		if (!response.ok) throw new Error(body.error);
		$("status").textContent = "";
		show(body);
	} catch (error) {
		placeholders();
		$("status").textContent = error.message || "The check failed.";
	}
	for (const b of buttons) b.disabled = false;
}

function ask(ecosystem, names) {
	$("form").elements.ecosystem.value = ecosystem;
	$("names").value = names;
	history.replaceState(null, "", `?${new URLSearchParams({ ecosystem, names })}`);
	run(ecosystem, names);
}
$("form").addEventListener("submit", (event) => {
	event.preventDefault();
	ask($("form").elements.ecosystem.value, $("names").value.trim());
});
for (const button of document.querySelectorAll("[data-try]")) button.addEventListener("click", () => ask("npm", button.dataset.try));

const asked = new URLSearchParams(location.search);
if (asked.get("names")) ask(asked.get("ecosystem") === "pypi" ? "pypi" : "npm", asked.get("names"));
else placeholders();
