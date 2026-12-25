# Contributing to LinkTern

A good first contribution is a tiny example of a link that the checker gets wrong. Please use fictional paths and text. Never post a private repository, token or unredacted report.

## Run locally

Requirements are Node.js 20 or newer and Git. The project has no runtime packages to install.

1. Add a failing case to [the scanner tests](test/check.test.mjs) or [the CLI tests](test/cli.test.mjs).
2. Run `npm test` to reproduce it.
3. Make the smallest change that fixes the result. Run `npm run build` to refresh [the single-file app](index.html).
4. Run `npm run verify` and include the updated HTML in the same pull request.
5. Explain the expected behaviour, what you checked and any remaining limitations.

## Where things live

| File | Responsibility |
| --- | --- |
| [Markdown scanner](lib/markdown.mjs) | Text positions, links and heading IDs |
| [Resolver](lib/scan.mjs) | Repository index and ranked suggestions |
| [Patch writer](lib/patch.mjs) | Unified diff generation with context |
| [Command line](bin/linktern.mjs) | Disk input, exit codes and GitHub annotations |
| [Importers](web/import.mjs) | Browser folder and ZIP reading |
| [Interface](web/app.mjs) | Filters, review and downloads |
| [Build script](scripts/build.mjs) | Inline the local scripts, art and styles |

## Manual release check

Open the generated HTML offline. The demo should report 35 valid links and five issues. Add the first suggestion and review the diff. Add the remaining suggestions, clear them, and try the same project as both a ZIP and a folder. Confirm the totals agree with the CLI. Test keyboard navigation, search and a narrow screen.

Keep the scanner read-only, keep network requests out of the browser app and treat suggestions as proposals. Please do not introduce silent edits.
