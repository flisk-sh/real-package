// Everything from a registry goes in with textContent; there is no innerHTML here.
const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => {
	const node = document.createElement(tag);
	if (text) node.textContent = text;
	if (className) node.className = className;
	return node;
};

function item(p) {
	const li = el("li");
	const tone = p.score === null ? "warn" : p.score >= 90 ? "ok" : p.score >= 60 ? "warn" : "bad";
	li.append(el("strong", `${p.name}: `), el("span", p.score === null ? p.verdict : `${p.verdict} (${p.score}/100)`, tone));
	const facts = [
		p.version && `version ${p.version}`,
		p.created && `first published ${p.created.slice(0, 10)}`,
		p.released && `latest release ${p.released.slice(0, 10)}`,
		p.weeklyDownloads !== undefined && `${p.weeklyDownloads.toLocaleString("en-US")} downloads last week`,
	].filter(Boolean);
	if (facts.length) li.append(el("div", facts.join(", "), "note"));
	if (p.note) li.append(el("div", p.note, "note"));
	if (p.deprecated) li.append(el("div", `Publisher's message: ${p.deprecated.slice(0, 200)}`));
	for (const s of p.scripts ?? []) li.append(el("div", `Install script, ${s.slice(0, 200)}`));
	const misses = el("ul");
	misses.append(...p.misses.map((m) => el("li", `${m.problem} ${m.fix} (-${m.points})`)));
	if (p.misses.length) li.append(misses);
	return li;
}

async function run(ecosystem, names) {
	const button = $("form").querySelector("button");
	button.disabled = true;
	$("result").hidden = true;
	$("status").textContent = "Checking...";
	try {
		const response = await fetch(`/api/check?${new URLSearchParams({ ecosystem, names })}`);
		const body = await response.json();
		if (!response.ok) throw new Error(body.error);
		const unscored = body.packages.filter((p) => p.score === null).length;
		$("score").textContent = body.score === null ? "No score: the registry did not give enough to judge" : `Lowest score: ${body.score} / 100${unscored ? `, ${unscored} not scored` : ""}`;
		$("packages").replaceChildren(...body.packages.map(item));
		$("status").textContent = "";
		$("result").hidden = false;
		$("score").focus();
	} catch (error) {
		$("status").textContent = error.message || "The check failed.";
	}
	button.disabled = false;
}

$("form").addEventListener("submit", (event) => {
	event.preventDefault();
	const ecosystem = $("ecosystem").value;
	const names = $("names").value.trim();
	history.replaceState(null, "", `?${new URLSearchParams({ ecosystem, names })}`);
	run(ecosystem, names);
});

const asked = new URLSearchParams(location.search);
if (asked.get("names")) {
	$("names").value = asked.get("names");
	$("ecosystem").value = asked.get("ecosystem") === "pypi" ? "pypi" : "npm";
	run($("ecosystem").value, $("names").value);
}
