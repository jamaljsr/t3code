# Personal overlay merge: v0.1.13

Upstream source: `v0.1.13` (`bc0f04da94`), which includes v0.1.10 through v0.1.12. Personal source: `1ffe2b6c0b`.
Merge base: `24e77473ec` (`v0.1.9`).

v0.1.13 still speaks orchestration protocol 2. Nothing new is held back.

## Conflict resolutions

| File                                                    | Resolution                                                                                                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/src/vcs/GitVcsDriverCore.ts`               | Personal reader kept in all six reader hunks. Both constants kept in the seventh. The working-tree file read takes upstream's root path trimming (a trailing newline only).                 |
| `apps/server/src/vcs/GitVcsDriverCore.test.ts`          | Personal tests, plus upstream's "cuts long commit subjects without splitting an emoji" and "loads working-tree contents as Git diffs them under the ident attribute", which pass unchanged. |
| `packages/contracts/src/review.ts`                      | Both. The personal `ReviewDiffFileChangeType` is now an alias of upstream's `ReviewDiffChangeType`. File contents input takes upstream's ref and path schemas and keeps `comparisonMode`.   |
| `apps/server/src/ws.ts`                                 | Both: the personal `getDiffFilePatch` handler and upstream's terminal launch.                                                                                                               |
| `apps/server/src/project/AgentSessionScanner.ts`        | Upstream's. It now resolves symlinked base and worktree folders itself, which the personal change did before.                                                                               |
| `apps/web/src/components/DiffPanel.tsx`                 | Kept the re-export of `ThreadDiffPanel.tsx`.                                                                                                                                                |
| `apps/web/src/components/DiffPanel.browser.test.tsx`    | The personal version.                                                                                                                                                                       |
| `apps/web/src/components/ChatView.tsx`                  | Upstream's. See [Diff panel selection](#diff-panel-selection).                                                                                                                              |
| `apps/web/src/components/chat/useRightPanelActions.ts`  | Upstream's `diffAvailable` guard with the personal `unstaged` scope for a new diff tab.                                                                                                     |
| `apps/web/src/components/diffs/AnnotatableCodeView.tsx` | Kept the optional header renderers that also receive the file key and collapsed state. Took upstream's `onFileCollapsedChange` in place of `onRevealSearchMatch`.                           |
| `apps/web/src/timestampFormat.ts` and its test          | Both. The personal month formatters follow upstream's UTC formatters and translated "yesterday at".                                                                                         |
| `apps/web/src/diffPanelStore.test.ts`                   | Both import lists.                                                                                                                                                                          |
| `AGENTS.md`, `docs/user/source-control.md`              | Upstream's rewrites, with the personal lines put back.                                                                                                                                      |
| `docs/internals/glossary.md`                            | Upstream moved it to `00_glossary.md`. The personal review overlay section moved with it.                                                                                                   |
| Package versions                                        | Upstream's, then set to 0.1.13 with `scripts/update-release-package-versions.ts`.                                                                                                           |

## Review requests

Upstream added three optional `getDiffPreview` inputs: `mergeBase` reuses a preview's merge base for a file read, `completionToken` completes a `trackedOnly` read, and `file.changeType` tells the server a file is tracked. The personal reader ignores all three, sends no `mergeBase` or `completionToken`, and returns complete previews. Upstream clients treat that as an older server.

The reader now resolves the repository through upstream's `resolveReviewRepository`, which replaced the helpers it used before.

`files` entries now carry `changeType`, as upstream's do. The whole preview takes it from the manifest. A single-file read takes it from the patch header.

## Diff panel selection

Upstream removed the reset that put the panel back on its default scope each time it opened (#22347). The panel now keeps each thread's last selection. The personal defaults are unchanged where they still exist: a thread with no stored selection opens on uncommitted changes, and so does a new diff tab.

## Changes row

Upstream's git actions Changes row reads its totals from the diff panel's branch comparison (#19553). The personal branch review lists commits only, so that would show zero for a branch with only uncommitted work. `GitActionsControl.tsx` reads status totals instead and no longer requests a preview. The `workspaceMutationId` prop is still accepted and unused.

## Translations

`t3code/no-untranslated-copy` now fails lint on unwrapped UI text. The personal panel, file tree, commit list, hunk controls, and loading notice wrap their text with `gt-react`, reusing upstream's wording where the text matches.

The personal strings are not added to the catalogs in `apps/web/src/i18n/translations`. English renders from the source text, so nothing changes on screen. `vp run i18n:check` reports the personal keys as drift.

## Tests left out or adapted

Left out because they check upstream's reader:

- "lists untracked files for a file the preview called tracked only when it is not" and "rejects a file selector for a different source than the request" (new).
- "keeps an oversized untracked file out of the review diff" (new). The personal reader has no size budget for untracked files.
- The single-file half of "preserves a staged deletion when the removed path still exists". The personal single-file read shows a file removed from the index but still on disk as new.
- The `completionToken` part of "resolves a branch's base once while its refs and branch config are unchanged". The base caching part is kept.
- The merge base reuse assertions in "reuses the cached repository layout for review requests". The file read resolves the branch again.
- The gitlink assertion in "keeps the review working beside a nested repository with no commits".
- `mergeBase` in "preserves renames, unusual paths, modes, and binary statistics".

"reads Changes totals without minimizing and keeps review diffs minimal" keeps its earlier form. Upstream stopped passing `--minimal` to review diffs because large reordered files stalled them (#38308). The personal reader still passes it.

`turnDiffTree.test.ts` drops "normalizes file paths with windows separators", which upstream replaced with a test that keeps backslashes.

## Other repairs

- `ThreadDiffFileTree`, `DiffCommitList`, and `DiffHunkNav` tests are browser tests. Their components read translations, which the unit project does not set up.
- `ThreadDiffPanel.tsx` passes `workspaceRoot` to the path copy button. `ThreadDiffFileTree.tsx` inlines the removed `hasNonZeroStat`.
- Upstream reader helpers the personal reader does not call are removed: the tracked preview cache, `prepareUntrackedReviewIndex`, and `REVIEW_DIFF_ARGS`.
- `knip.jsonc` ignores the unused export of `useCodeViewScrollRestore.ts`, which only upstream's panel calls.
- `GitActionsControl.logic.test.ts` and mobile's `reviewModel.test.ts` build their sources with an empty `manifest`, which the personal contract requires.

## Store compatibility

Contracts were compared between v0.1.9 and v0.1.13 for server-to-client values a client with v0.1.9 schemas would fail to decode. Nothing breaks a stream or snapshot by default, and nothing is held back:

- New thread event types and the `feedback_request` turn item reach old clients through forward-compatible unions.
- New settings keys have decoding defaults. HTTP usage limit sources are stripped for clients without the capability.
- A provider option with `role: "mode"` fails an old client's `ServerProvider` decode. The provider list is forward compatible, so that one provider is dropped. Only ACP registry agents that advertise session modes send it.
- A `pullRequestMergeMethod` of `fast-forward` fails an old client's whole settings decode. The settings screen does not offer it, so it takes a hand-edited `settings.json`.
- New error reasons (`repository-without-project`, `package_manager_missing`, `fields_mismatch`) reach an old client as a decode failure instead of the typed error.

The audit did not check the store app's own schemas, the cloud relay's contract, or how the old HTTP client handles the pull request diff route's 503.

## Verification

- Git driver tests: 418 of 419 passed. "runs background Git in its own lane so user commands never queue behind it" fails on macOS with upstream's unchanged driver and tests too.
- `GitVcsDriver.test.ts`: the three "checkpoint bulk staging cleans operation-owned packs" tests fail on macOS with git 2.56, with upstream's unchanged files too.
- Agent session scanner tests: 105 of 105 passed.
- Review contract, server review manifest, version-sensitive server tests (npm release, model manifest, provider compatibility), and mobile's review model tests passed.
- Web: 157 tests passed across the diff panel browser test, every test under `components/diffs`, the diff libraries, the diff panel store, git actions logic, and timestamps.
- `vp run check:changed v0.1.13` passed format, lint, knip, typecheck (43 packages), and React Compiler coverage. Its test step failed only on the four macOS tests above. Its unused patches step could not run because the local `pnpm` did not report a version.
- A dev server on its own state and a browser at 1440 and 390 pixels wide exercised the personal panel on a fixture repository: working tree, branch and commit reviews, the file tree and commit list, hunk controls, the scope menu, the base picker, the toolbar toggles, and the Changes row. Reopening the panel kept the branch review, and a new diff tab opened on the working tree. Screenshots could not be captured.
- No desktop build or phone was run as part of the merge.
