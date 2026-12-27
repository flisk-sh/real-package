# Real Package

Does this npm or PyPI package exist, and is it worth a second look before you install it? One tool,
`check_packages(ecosystem, names)`, reads public registry metadata for up to 15 names and answers with existence, age,
latest release, deprecation, weekly downloads where available, install scripts, a similar-name hint and a 0-100 score
with a fix for every miss. No account, key, database or AI model.

Live at https://real-package.flisk.si.

## What to ask

- "Check that every dependency you just added is real."
- "Is the npm package `request` still maintained?"
- "Before I pip install these, check them: requests, beautifulsoup4, reqests."

## Connect

<a href="https://mcps.flisk.si/#real-package"><img width="380" height="200" src="https://mcps.flisk.si/card/real-package.svg" alt="Real Package MCP server"></a>

Remote MCP server, Streamable HTTP, no authentication: `https://real-package.flisk.si/mcp`

- Claude Code: `claude mcp add --transport http real-package https://real-package.flisk.si/mcp`
- claude.ai: Settings, Connectors, Add custom connector, paste the address.

Claude Code plugin (skill and server):
`/plugin marketplace add flisk-sh/real-package`, then `/plugin install real-package@flisk-real-package`.

JSON API: `GET /api/check?ecosystem=npm&names=react,express`
Every call and answer: `/openapi.json` (`public/openapi.json`). Everybody together may start 5,000 new checks a day.

Privacy: [`/privacy`](public/privacy.html).

## Score

Each package starts at 100. The report's score is the lowest of them.

| Miss | Points |
|---|---|
| Does not exist, no installable version, or an npm security placeholder | 100 |
| First published under 30 days ago (under 180 days) | 35 (15) |
| Age could not be read | 15 |
| Deprecated, yanked or marked inactive | 30 |
| Close to a popular name, with under 100,000 weekly downloads | 30 |
| Under 100 weekly downloads (under 1,000) | 20 (10) |
| No release for more than 2 years | 10 |
| npm `preinstall`, `install` or `postinstall` script | 10 |
| PyPI release with no wheel | 10 |

Except for age, a fact that could not be read costs nothing and is reported as unknown. A package the registry did not answer for has
no score, and neither has one whose latest version's details could not be read.

## Limits

- 15 names per call, one registry per call. At most 46 registry requests per check, 5 s each, 15 s in all.
- Size caps: npm latest manifest 256 KB; npm history, only the last 256 KB (a range request); PyPI release feed
  128 KB, file index first 64 KB, version JSON 512 KB. Full packuments and PyPI project JSON are never fetched whole.
- npm age is unknown when the package's history does not fit in that last 256 KB.
- PyPI downloads come from pypistats.org, which rate limits strictly: often unknown, and with long lists some are not
  asked at all.
- 60 uncached checks per client per hour (600 for Anthropic's shared outbound addresses), 8 at once, counted in the
  memory of one Worker isolate. Complete results are cached for 10 minutes; the Cache API keeps nothing on
  `workers.dev`, it needs the custom domain.
- Cloudflare free plan: 100,000 requests a day shared by the account, 10 ms CPU per request.

## What it cannot tell

- Whether the code is safe. It reads no code and no vulnerability database; use `npm audit` or `pip-audit` for known
  vulnerabilities.
- Whether a similar name is an impostor. It is only a hint, from a small built-in list, and most similar names are
  innocent. A name that is not near the list gets no hint.
- Anything about older versions than the latest, dependencies of a package, or private registries.
- PyPI age is an estimate: for projects with 40 or more releases it is the earliest upload among the first files of the
  index. PyPI's "latest" is the highest version number, not a pre-release, among the 40 newest uploads; the release date is
  that of the newest such upload. PEP 792 project status
  (archived, quarantined) is not read.

## Develop

```sh
bun install
bun test
bun run typecheck
bun run dev      # http://localhost:8794 (needs Node: wrangler dev cannot forward requests under Bun)
bun run build    # wrangler deploy --dry-run
```

`src/core/` is reusable (MCP protocol, routes, capped fetch, rate limit and cache, third-party text); `src/product/` is
the tool; `public/` is the static page.

MIT licence.
