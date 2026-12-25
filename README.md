<img align="right" src="web/scene.svg" alt="A paper tern over a sunset at sea" width="39%">

# LinkTern

**Find broken local links in Markdown and review the fixes as a Git patch.**

Moving a guide, renaming a screenshot, or changing a section title can quietly break other pages. LinkTern checks the files in a repository, reports the exact source locations, and offers changes you can review before applying.

[Quick start](#quick-start) · [GitHub Actions](docs/automation.md) · [How it works](docs/matching.md) · [Contribute](CONTRIBUTING.md)

<br clear="right">

## Quick start

### Try the browser version

1. Download the repository ZIP and extract it. Open **[index.html](index.html)** from the extracted folder in a modern browser. The file also works on its own.
2. Try the built-in **harbor-kit** example. It has 40 local links, five issues, and four proposed fixes. Select **Add to patch**, then **Review patch**.
3. Choose **Open project** to scan your own repository folder or a standard GitHub ZIP. Enter a path or a problem type in the search box to narrow the list.

The browser reads the project locally. It has no server component, external fonts, analytics or network requests. Your input files are never overwritten. JSON reports and patches may contain private paths and source lines, so inspect them before sharing.

### Use the command line

Install Node.js 20 or newer. Run these commands from the LinkTern folder. No package installation is needed.

```sh
node bin/linktern.mjs .
node bin/linktern.mjs ../my-project --json
node bin/linktern.mjs ../my-project --patch > linktern.patch
```

Example output for a fictional project

```text
README.md:7:24  Case mismatch · "docs/Quickstart.md" → "docs/quickstart.md"
README.md:14:23  Moved file · "images/chart.svg" → "assets/chart.svg"
docs/kit.md:2:27  Missing heading · "safety.md#checklst" → "safety.md#checklist"
```

The command returns **0** when all checked links pass, **1** when issues exist (including in patch mode), and **2** on an input or usage error. A document with no local links has nothing to check. Look at the totals when setting up CI.

### Apply a reviewed patch

Always inspect the diff first. For the example above, run the following from LinkTern with a clean working tree in the target repository.

```sh
git -C ../my-project apply --check ../linktern/linktern.patch
git -C ../my-project apply ../linktern/linktern.patch
git -C ../my-project diff
node bin/linktern.mjs ../my-project
```

If the folder names differ, adjust the patch path or use an absolute path. In Windows PowerShell versions that re-encode redirected output, use the browser download or run the redirection in Command Prompt.

## What gets checked?

| Situation | Result |
| --- | --- |
| Letter case differs | Suggest the actual case when unambiguous |
| Referenced image or document moved | Suggest a path only if the filename is unique |
| Heading renamed or misspelled | Look for a unique, close Markdown anchor |
| Missing file, ambiguous candidate or path outside the repository | Report the problem for manual review |
| Web address, email or another external scheme | Count as skipped. No requests are made |

LinkTern checks common Markdown syntax. It does not render static-site routes, execute MDX, fetch URLs or implement every Markdown extension. Read the [matching rules and limitations](docs/matching.md) before enforcing it in a large project.

## Why a patch?

Two files can have the same name. A page might be generated later. A spelling suggestion might point to a different section. A reviewable patch lets maintainers pick only the edits they understand. Fix suggestions never count as passing links until you update the source and scan again.

## Development

```sh
npm test
npm run build
npm run verify
```

The tests use Node's built-in test runner and Git for patch integration. The free-standing HTML file is generated from the same checker used by the CLI. Rebuild it after editing the source. The [contribution guide](CONTRIBUTING.md) explains how to add a regression test.

## License

[MIT](LICENSE)
