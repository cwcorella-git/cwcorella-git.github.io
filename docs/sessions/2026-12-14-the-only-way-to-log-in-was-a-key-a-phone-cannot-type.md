# 2026-12-14 — the only way to log in was a key a phone cannot type

The operator asked what it would take to reuse VG's sign-in here: mobile login was inaccessible, desktop painful, and
they did not want to keep relying on the PAT. Also asked about sharing containers between the sites and about
permanent storage. Separate from today's [video session](2026-12-14-the-videos-landed-on-the-ssd-and-the-drive-that-holds-them-was-unplugged.md).

| # | item | state |
|---|---|---|
| 1 | Open the login on a phone (hold the home footer) | **done, deployed** — `5e40368`; operator signed in |
| 2 | Check WebAuthn PRF on the operator's iPhone | **done** — PASS; test page removed in `eb26f2a` |
| 3 | Nav links collapse into a menu when they do not fit | **done, deployed** — `c17246c`; not confirmed by the operator |
| 4 | Passkey sign-in (content key, PAT, library token) | **deployed, unused** — `eb26f2a`; `static/passkey.json` was 404 at write time |
| 5 | VG sign-in (device flow) | **proposed** — design in `docs/superpowers/specs/2026-11-25-vg-auth-bridge-and-public-links.md` |

## 1. VG sign-in would not have removed the PAT or the content key

VG's device flow could replace the library token. The PAT would go only if `library-api` made the commits, and the
content key only if VG held it, which was advised against. A passkey's PRF output can encrypt all three with no
server, so that was built instead. No VG or `library-api` code changed. Container sharing and permanent storage were
answered in chat only: share through APIs; never put keys or tokens on permanent storage.

## 2. The trade the passkey makes

The key and tokens, encrypted under the passkey's PRF output (HKDF, then AES-GCM), are committed to a public file and
stay in git history. Whoever can use that passkey has full admin.

## 3. The first iPhone attempts failed, and why is inferred

Earlier runs showed `NotAllowedError`, "PRF enabled: not reported" and "no PRF secret came back"; a later passkey
passed. Probably the first was saved to a manager without PRF. Not confirmed.

## 4. Two bugs only the emulated phone showed

Type-check and unit tests passed with both: the login dialog opened under the finger and the release closed it
(now deferred 50 ms), and `.nav-items` lacked `min-width: 0`, so the toolbar was pushed off a phone screen.

## Open

- **Never verified on the iPhone:** saving a passkey, unlocking with it, the collapsed nav. Verified in emulated
  Chrome with a virtual authenticator and a faked GitHub API.
- **Desktop:** an iPhone passkey may not work there; a second passkey can be saved from the desktop.
- After a PAT or content key change, "update saved keys" must be pressed or the passkey restores the old one.
- The operator may still have "PRF test" passkeys to delete.
- `npm run check` has 3 errors in `src/lib/markdown/shared/custom-tags.mjs`, not touched here. 558 tests passed.
- `/code-review` at the start of the session returned no findings and no result; not a clean review.

## Resume here

- Wait for the operator to set up the passkey on the phone: reload, ⊙ admin, enter PAT and library token,
  **new passkey** (then **finish saving** if shown), wait for the deploy, log out, hold `github`, **unlock with
  passkey**. Code: `src/lib/admin/passkey.ts`, `src/lib/components/{PasskeySave,AdminDrawer}.svelte`.
- The save commits `static/passkey.json` from the browser: **pull before pushing**.
- Push over HTTPS (SSH push is refused):
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git main`
- Emulated-browser checks need `executablePath: '/usr/bin/google-chrome'` and
  `scripts/e2e/serve-like-pages.py build <port>`.
- Nothing is running in the background. Nothing unpushed.
