# 2026-12-17 — papers: a view-only container, and one page has no view

Asked for by the operator, relayed by the veritable-games site session. Decisions (operator, in this
session): stored like `/photos` (unencrypted, operator token), folders plus tags, PDF copies for other types.

| # | item | state |
|---|---|---|
| 1 | `/papers` page | **done, deployed** — `3b62aa2`, `ba5a6a1` |
| 2 | `/papers*` in library-api | **done, deployed** — `a27d7b4` (three files copied into the live tree) |
| 3 | Import from the laptop folder | **done** — 94 files, 89 stored, 5 identical copies noted |
| 4 | Viewing copy for the one HTML file | **not done** — LibreOffice hung on it, headless Chrome printed nothing; "save copy" works |

## 1. The newest pdfjs does not build here

`pdfjs-dist` 6 needs Node 22; the deploy runs Node 20, so the first push failed to deploy. Pinned to 4.10.
Local tests and build had passed on a newer Node, which hid it.

## 2. LibreOffice can hang for good on one file

The first import sat on one conversion until the nine-minute limit, leaving processes on the laptop
(killed, temp folder removed). Each conversion now needs its own `timeout`.

## 3. Checked

Every source checksum is stored and every stored original matches its checksum. The page was driven in a
real browser against a temporary service with an invented PDF. The laptop folder was only read.

## Open

- **Never verified:** the live page signed in, on the operator's phone; no imported document was opened by eye.
- **Backup:** no offsite copy of `/home/user/papers-container` is known. The laptop folder is still the other copy.
- No file names or contents belong in this repo (CLAUDE.md, fourth exception).

## Resume here

Nothing queued or running. Waiting on the operator to open cwcorella.com/papers.
