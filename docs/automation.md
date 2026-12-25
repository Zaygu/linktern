# GitHub Actions

[Back to LinkTern](../README.md)

LinkTern includes a [composite action](../action.yml). It reads the checked-out files and emits an annotation on each source line with an issue. Its process exits with status 1 if any issues remain. It needs no API token or write permission.

## In this repository

The [checks workflow](../.github/workflows/ci.yml) runs the test suite, checks the offline build and calls the local action on pushes and pull requests. Reproduce the checks with `npm run verify`.

## In another repository

Copy the workflow below to `.github/workflows/markdown.yml` in the project to check. Replace `OWNER` with the owner of the LinkTern repository and `COMMIT_SHA` with the full hash of the version you reviewed. The example is deliberately unpinned until you choose a real commit.

```yaml
name: Markdown links
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - uses: OWNER/linktern@COMMIT_SHA
```

Start with a clean local scan before making this a required check. Site generators can create pages that do not exist in the source checkout. Review the [matching rules](matching.md) if generated links are flagged.

To run LinkTern from a different CI provider, keep a reviewed copy outside the checkout, invoke `node /path/to/linktern/bin/linktern.mjs . --json` and retain the report privately. Handle nonzero exit codes explicitly.
