# Matching rules

[Back to LinkTern](../README.md)

## The index

Use the repository root as input. LinkTern indexes file names and infers directories from their children. It reads UTF-8 documents ending in `.md`, `.markdown`, `.mdown` or `.mdx`. Only the names of other files matter. It skips `.git`, `.hg`, `.svn`, `.venv`, `node_modules` and `__MACOSX`. The CLI skips symlinks. Generated and untracked files can affect a local scan, so compare with a clean checkout for reproducible results.

For ZIPs, a shared top-level folder is stripped. Select the whole repository when using the folder picker. A ZIP of just one subfolder may change what a root-relative link means.

## Markdown

Supported constructs include single-line links and images, quoted titles, angle-bracket destinations, reference definitions, common HTML `a` and `img` tags with quoted attributes, ATX headings, simple Setext headings and explicit HTML anchors. Reference definitions are checked once, including unused ones. Undefined reference labels are outside scope.

The scanner skips ordinary fenced and four-space-indented code, inline code spans and HTML comments. It is a small source scanner, not a full CommonMark parser. Multiline links, complex code spans, deeply nested lists, blockquotes, HTML blocks and custom extensions can give false positives or missed targets. MDX is checked as plain text.

## Resolution

1. Skip URLs with a scheme and protocol-relative URLs. Split the local destination into path, query and fragment and decode percent escapes.
2. Resolve a relative link from the document containing it. A leading slash starts at the repository root. A fragment without a path stays in the current document. Paths outside the repository are flagged.
3. Check exact spelling, then try case-insensitive matching. For an absent file, propose a move only if the filename identifies one file in the entire index. No file contents are used to infer a move.
4. Validate fragments on Markdown files. IDs are approximated from heading text by lowercasing, stripping common punctuation and replacing spaces with hyphens. Repeated IDs receive numeric suffixes. Unicode letters are kept. Custom slug rules, emoji and complex inline formatting may differ from the hosting platform.
5. For missing headings, prefer a lowercase match, then one unique edit-distance candidate. The allowed distance is zero for fewer than four characters, one for four to seven and two for longer fragments. Expensive fuzzy searches are skipped above 112 characters or 1,500 anchors.

Only file presence is checked for fragments on directories or non-Markdown targets. Repeated identifiers, generated output and custom site routing need human review.

## Limits and privacy

The browser accepts standard, single-disk, unencrypted ZIP files using stored or DEFLATE entries, up to 64 MiB. A recent browser with raw DEFLATE support is needed for compressed archives. ZIP64 and split archives are unsupported. Use a folder for those projects. The browser accepts up to 30,000 entries and 24 MiB of Markdown. Each Markdown file is limited to 2 MiB in both interfaces.

Reports contain paths and link targets. A Git patch also includes nearby source lines. Share only redacted examples in public issues.

## JSON format

`--json` exports a summary and an array of local targets. File paths use forward slashes. Line and column numbers start at one. Columns count UTF-16 code units. A suggestion is a replacement destination, without the surrounding Markdown.

```json
{
  "summary": { "documents": 1, "checked": 1, "valid": 0, "issues": 1, "fixable": 0, "skipped": 0 },
  "rows": [
    { "file": "README.md", "target": "missing.md", "kind": "link", "line": 1, "column": 5, "code": "missing" }
  ]
}
```

The possible codes are `ok`, `case`, `moved`, `anchor`, `missing`, `outside` and `encoding`.
