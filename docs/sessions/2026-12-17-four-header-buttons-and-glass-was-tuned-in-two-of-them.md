# 2026-12-17 — four header buttons, and glass was tuned in two of them

Follows `2026-12-14-the-only-way-to-log-in-was-a-key-a-phone-cannot-type.md`. Ask: consolidate and redesign theme,
nav, scene and admin, adapting to visitor or admin.

| # | item | state |
|---|---|---|
| 1 | One admin panel `⊙`: look / nav / keys tabs | **done, deployed** — `3605aa1` |
| 2 | Visitors get only `◐`, one-tap sky/ink | **done, deployed** — `3605aa1` |
| 3 | One publish for scene, glass and nav | **done, deployed** — `3605aa1`; never run against the real GitHub |
| 4 | Passkey sign-in on the iPhone (from 12-14) | **blocked** — on the operator |
| 5 | VG sign-in, device flow (from 12-14) | **proposed** — not started |
| 6 | Passkey text in the keys tab is larger than the rest | **proposed** — seen in a phone screenshot |

## 1. The buttons were split by when each was added

Glass was tuned in two places (`glass day/night` in scene, five more sliders in admin) and there were three
publish buttons. `ink` was on offer to visitors although ruling R8 made it a VG formatting check.

## 2. What the operator picked

Three tabs under one `⊙`; one publish; for visitors **a `◐` dark toggle**, not the recommended "no buttons".
So `ink` stays public, and `◐` shows for everyone, which is why the look tab has no palette picker.

## 3. What changed

- `AdminPanel.svelte` (new) is one docked panel that stays open over the page; closes with ×, `⊙` or Escape.
  On a phone it is a bottom sheet, shorter on the look tab so the garden stays in view.
- `ScenePanel` → `LookTab` (now holds the glass sliders), `NavPanel` → `NavTab`, `SettingsPanel` → `KeysTab`.
  `ThemePanel` is deleted.
- `admin/publish.svelte.ts` commits whichever of `static/scene.json`, `static/glass.json`, `nav.json` differ, in one
  commit, after a confirm that names newly public links.
- Checked in system Chrome at 1200 and 390 px with a faked GitHub API: visitor and admin buttons, toggle, glass and
  nav publish in one tree, Escape, no page errors. One first run showed the publish footer still up; with a longer
  wait it cleared on two reruns, so it was read too early. 562 tests passed; `npm run check` has the same 3 errors in
  `src/lib/markdown/shared/custom-tags.mjs`. Deploy succeeded.

## Open

- **Never verified:** a real publish; the scene part of a publish; "hide page" after the move; anything on the iPhone.
- **Watch:** "unpublished" means this browser differs from the site. A browser with old slider settings will show it
  at once, and publishing would push those settings to every visitor. Use "reset look" first if that is unwanted.

## Resume here

- Nothing is queued. Waiting on the operator: try the new header on the phone, and set up the passkey:
  `⊙` → **keys** → enter PAT and library token → **new passkey** (then **finish saving** if shown) → wait for the
  deploy → log out → hold `github` → **unlock with passkey**. This replaces the steps in the 12-14 doc.
- Passkey save and `publish` commit from the browser: **pull before pushing**.
- Push over HTTPS:
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git main`
- Nothing is running in the background. No unlanded work.
