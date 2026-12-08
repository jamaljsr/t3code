# Personal overlay merge: v0.1.15

Upstream source: `v0.1.15` (`4a68c84103`), which includes v0.1.14. Personal source: `1c098e4288`.
Merge base: `bc0f04da94` (`v0.1.13`).

v0.1.15 still speaks orchestration protocol 2. Nothing new is held back.

## Conflict resolutions

| File                                                      | Resolution                                                                                                                                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/server/src/vcs/GitVcsDriverCore.ts`                 | The personal `getReviewDiffPreview` replaces upstream's whole reader region, including its tracked preview cache. Upstream's `node:fs` import is kept for its index swap; its fingerprint constants are not. |
| `apps/server/src/vcs/GitVcsDriverCore.test.ts`            | Rebuilt from upstream's file. See [Tests left out or adapted](#tests-left-out-or-adapted).                                                                                                                   |
| `packages/contracts/src/review.ts`                        | Both. The personal commit preview and file patch inputs take upstream's `NonBlankString` for `cwd`, so a path's surrounding spaces survive as they do in upstream's review requests.                         |
| `packages/client-runtime/src/state/review.ts`             | Both: the personal `commitDiffPreview` query and upstream's `markDiffPreviewUserRefresh`.                                                                                                                    |
| `apps/web/src/components/DiffPanel.tsx`                   | Kept the re-export of `ThreadDiffPanel.tsx`. See [Ported panel fixes](#ported-panel-fixes).                                                                                                                  |
| `apps/web/src/components/DiffPanel.browser.test.tsx`      | The personal version.                                                                                                                                                                                        |
| `apps/web/src/components/GitActionsControl.tsx`           | The personal status totals. Upstream's branch preview query is not taken.                                                                                                                                    |
| `apps/web/src/components/GitActionsControl.logic.test.ts` | Upstream's. It deleted the two tests that built review sources.                                                                                                                                              |
| `apps/web/src/components/chat/DiffStatLabel.tsx`          | The personal dash for a zero count, with upstream's locale decimal separator.                                                                                                                                |
| `apps/web/src/components/chat/useRightPanelActions.ts`    | Upstream's guard, which no longer requires a server thread, with the personal `unstaged` scope for a new diff tab.                                                                                           |
| `apps/web/src/hooks/useResizableWidth.ts` and its test    | The last-used width fallback, without clamping at read time (upstream #46083). The test keeps the personal last-used case; upstream deleted the click-and-drag test.                                         |
| `apps/web/src/timestampFormat.ts` and its test            | The personal month formatters with v12's tagged `msg`. The test keeps the month cases; upstream deleted the time zone cases.                                                                                 |
| `apps/web/src/diffPanelStore.test.ts`                     | Both import lists. `selectCommit` calls pass a `null` repository path.                                                                                                                                       |
| `apps/web/src/lib/turnDiffTree.test.ts`                   | The personal change status case. Upstream deleted the sorting and backslash cases.                                                                                                                           |
| Package versions                                          | Upstream's, then set to 0.1.15 with `scripts/update-release-package-versions.ts`.                                                                                                                            |

## Review requests

Upstream clients now ask for file fingerprints (`includeFileFingerprints`) and read a preview in two passes (`trackedOnly`, then `completionToken` with `completionDelta`). The personal reader ignores all of these and returns complete previews with no fingerprints or completion token. The client runtime then does one complete read and re-reads loaded patches on refresh, because it cannot prove them unchanged.

## Translations

Upstream moved to General Translation v12, which accepts only tagged template calls. The personal panel, file tree, commit list, hunk controls, and file tree resize handle now call `gt` and `msg` that way. Their strings are still not in the catalogs, so `vp run i18n:check` reports them as drift.

## Ported panel fixes

Upstream fixes to its own `DiffPanel.tsx` that also apply to `ThreadDiffPanel.tsx`:

- Imported VS Code themes color the diff with their own syntax colors (#46111).
- The base picker filters its rows with the search query (#45446), and Enter selects the first match (#46400).
- Opening a file from its menu keeps a leading space in its name (#47410).
- A skipped Changes read starts no refresh cooldown (#46685).
- The scope menu hides an empty Turn submenu (#48056).
- The diff preview is read under the Git status revision, so a commit or checkout from the Git menu or a terminal updates the Uncommitted list and commit list (#46714). While the panel is hidden it reads without the workspace mutation id or status revision, so changes made then refetch once when it is shown (#48480).
- A changed image shows the file itself instead of "Cannot preview binary file." when the working tree holds the version under review: an uncommitted change, or a branch change with no uncommitted edit (#44556).

Not ported, because they depend on upstream's panel, which lists every file in one scrolling view: deferred patch loading, collapsed file headers and their render fix (#48554), scroll restore (#47623, #47636), and nested repository selection (#47394, #47399).

## Tests left out or adapted

`GitVcsDriverCore.test.ts` starts from upstream's file, which deleted 105 tests the personal file still had. It then:

- Adds back the 26 personal reader tests, the `parseReviewDiffCommitLog` block, and three upstream tests the personal file had adapted to its reader and upstream deleted: "propagates patch failures instead of reporting an empty complete diff", "preserves a staged deletion when the removed path still exists", and "Changes compares the default branch with its tracking upstream, not origin".
- Keeps the personal versions of nine tests both sides still have.
- Leaves out the upstream tests the personal file had already dropped, including "keeps an oversized untracked file out of the review diff".
- Leaves out the new upstream tests for fingerprints and completion reads: "returns completionDelta unchanged or append-files on completionToken pass 2 and falls back on renames" and eleven fingerprint tests.

Upstream reader helpers the personal reader does not call are removed (`diffAppendedReviewFiles`). `knip.jsonc` ignores the unused export of `branchChangesStatusRevision`, which only upstream's panel and Changes row read.

`runtime.test.ts` in the client runtime and the wire transfer benchmark build their sources with an empty `manifest`, which the personal contract requires.

## Store compatibility

Contracts were compared between v0.1.13 and v0.1.15 for server-to-client values a client with v0.1.13 schemas would fail to decode. Nothing breaks a response by default, and nothing is held back:

- The new `handoff_request` turn item and `thread.tool-overrides-updated` event reach old clients through forward-compatible arrays and the unknown event path, so only that item or event is dropped.
- The `devin` editor id is dropped from a forward-compatible list.
- Path and name fields that are no longer trimmed still decode on old clients, which trim them. A value made only of whitespace would fail.
- New stream kinds and compact forms (sparse settings, shell deltas, text deltas, compact shell, omitted results) are sent only to clients that request them.

The audit did not check the store app's own schemas, desktop IPC, the relay, or peer links.

## Verification

- Git driver tests: 221 of 222 passed. "runs background Git in its own lane so user commands never queue behind it" fails on macOS, as recorded for v0.1.13.
- Review contract, client runtime, web diff panel and file tree, diff panel store, git actions logic, timestamps, right panel width, turn diff tree, server review, and version-sensitive server tests (model manifest, provider compatibility, npm release) passed.
- `vp run check:changed v0.1.15`: typecheck (54 packages), React Compiler coverage, GraphQL, and unused patches passed. Format, lint, and knip passed after the repairs above. i18n reports the known personal drift. The test step covered 2,193 files and stopped at its 15 minute limit.
- A dev server on its own state and a browser at 1280 and 390 pixels wide exercised the personal panel on a fixture repository: the working tree with an untracked file, the branch review listing only committed files, a file diff, the commit list, base picker filtering, and Refresh after an outside commit. The Changes row showed status totals.
- No desktop build or phone was run as part of the merge.
