# Contributing

Thanks for taking the time. Corrections to a figure, a clearer sentence in either language, a probe that misreads a server and a fix for the site are all welcome.

## Before you start

The project has a few rules that are not up for debate in a pull request, because the figures are only worth quoting while they hold:

- **No domain is named next to a result.** Nothing published lists, ranks or singles out an organisation. The live check answers for the one domain someone typed and keeps nothing.
- **The states are never ranked or set side by side.** The home page shows the Arabian Gulf as a whole; each state has its own page with its own figures.
- **Every word exists in Arabic and in English.** Words live in `data/src/ui.json` and `data/src/checks.json`, and a test fails when one language is missing.
- **Arabic is written as Arabic, never translated word for word.** A sentence ends with one full stop, its clauses are joined with connectives (و، ف، ثم، لكن، بينما، لذلك) and parted by the Arabic comma. An Arabic word stands before every Latin name, so a one letter word never leans on one, and no sentence runs past 36 words. `test/helpers.mjs` holds these rules with the list of words readers stumbled on, and the tests fail when one comes back. The terms follow the Gulf regulators' own publications.
- **The Gulf is the Arabian Gulf**, in every language and every file, photograph credits and metadata included. A test reads them all.

## Setting up

You need Node.js 22.20 or later, which bundles the OpenSSL that can offer ML-KEM. There are no dependencies to install. Playwright is only needed for the browser checks and the README pictures.

```sh
npm test            # engine, probes against local TLS servers, pipeline, data, MCP, site
npm run test:ui     # the site in a browser, in both languages, on a desktop and a phone
npm run preflight   # all of it, plus the structural guards and the link check
```

## Where things are

- **A check** is described in `data/src/checks.json` (names, levels, how to fix it, the standards it cites) and evaluated in `docs/assets/engine/checks.js`. The probes that feed the website checks are in `src/probe.mjs`.
- **Pages** are trees built in `docs/assets/views.js` and printed to HTML by `scripts/prerender.mjs`. After changing either, run `node scripts/build.mjs` and `node scripts/prerender.mjs`; CI fails when the printed pages do not match the data.
- **Published data** under `docs/data/` is written by the weekly and readiness workflows. Please do not edit it by hand.
- **The README pictures** come from `npm run shots`, which photographs the printed site and the live check.

## Pull requests

Keep a pull request to one change, say in plain words what it changes and why, and include a test when it changes what is measured or how a page reads. If a figure moves because of your change, say which and by roughly how much.

## Reporting

- Something wrong on the site or in the tools: open an issue.
- A security problem in this project: use the Security tab, as [SECURITY.md](SECURITY.md) explains. Please do not open a public issue for it.
- A domain to add to or remove from the inventory: open an issue with the scope form.
