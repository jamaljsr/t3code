# Personal overlay merge: v0.1.9

Upstream source: `v0.1.9` (`24e77473ec`), which includes v0.1.8. Personal source: `d8ea4783ba`.
Merge base: `322f6544df` (`v0.1.7`).

v0.1.9 still speaks orchestration protocol 2. Nothing new is held back.

## Conflict resolutions

| File                                                    | Resolution                                                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/src/vcs/GitVcsDriverCore.ts`               | Personal reader kept in all five hunks. Upstream fixes outside the reader (#32905, #33695, #32927) merged cleanly.                                                           |
| `apps/server/src/vcs/GitVcsDriverCore.test.ts`          | Personal tests. Upstream's "diffs a root commit against the empty tree but rejects a shallow boundary" stays out, as in the v0.1.6 fold.                                     |
| `packages/contracts/src/review.ts`                      | Both: the personal `commits`, `commitsTruncated`, and `commitsError` fields, and upstream's optional `patchesDeferred`. Upstream's `files` was already on the personal side. |
| `apps/web/src/components/DiffPanel.tsx`                 | Kept the re-export of `ThreadDiffPanel.tsx`.                                                                                                                                 |
| `apps/web/src/components/DiffPanel.browser.test.tsx`    | The personal version.                                                                                                                                                        |
| `apps/web/src/components/diffs/AnnotatableCodeView.tsx` | Kept `unsafeCSSExtra`. `onRevealSearchMatch` moved into `options` with the @pierre/diffs 1.7 upgrade (#33627).                                                               |
| Package versions                                        | Upstream's, then set to 0.1.9 with `scripts/update-release-package-versions.ts`.                                                                                             |

## Diff metadata requests

#30567 adds three optional `getDiffPreview` inputs: `sourceKind` returns one source, `trackedOnly` skips untracked discovery and marks the result `incomplete`, and `metadataOnly` returns file stats with `patchesDeferred` instead of patches. The personal reader ignores all three and returns complete previews. Upstream's client runtime treats a result without `incomplete` as complete ("older servers ignore trackedOnly"), so web and store clients still work.

Left out because they check upstream's reader or panel:

- "returns an incomplete selected tracked preview while untracked discovery is held" (new).
- The `metadataOnly` assertions upstream added to "propagates patch failures instead of reporting an empty complete diff", "keeps tracked changes visible when untracked discovery fails", "keeps tracked changes visible when untracked discovery exceeds the output limit", and "keeps complete stats for files beyond the combined patch limit". The rest of each test is kept.
- "expands an unloaded file on the first click with default collapse %s" in `DiffPanel.browser.test.tsx`. The personal panel never collapses files.

## Other repairs

- #30772 removed the `node:os` import from the git driver tests. The personal "previews a root commit link against the empty tree but rejects a shallow boundary" test now hashes an empty file instead of `os.devNull`, like upstream's fixtures.
- `useReviewFilePatches.browser.test.tsx` builds its source with an empty `manifest`, which the personal contract requires.

## Store compatibility

Contracts were compared between v0.1.7 and v0.1.9 for server-to-client values an older store client would fail to decode. None were found:

- The `snapshot-required` shell stream item is sent only to clients that subscribe with `httpSnapshotFallback`.
- Scheduled tasks gain an optional `threadMode`, including `fresh_session`, in task lists the store app already reads with `ForwardCompatibleArray`.
- New settings keys (tool call visibility, screen reader announcements, voice and speech) have decoding defaults. The auto-settle default moved from 3 to 7 days.
- New review fields are optional, and the personal reader never sends `patchesDeferred` or `incomplete`.
- Other additions are new RPCs, client-to-server inputs, or desktop IPC.

## Verification

- Git driver tests: 264 of 265 passed. "keeps generated worktree folders short without changing long branch names" still fails on macOS (`/var` versus `/private/var`).
- Agent session scanner tests: 68 of 68 passed.
- Review contract, client runtime, diff panel browser, file patch hook, file transition, commit list, hunk nav, file tree, diff cache, diff selection, turn diff tree, and timestamp tests passed.
- Version-sensitive server tests (npm release, Codex adapter, model manifest) passed.
- `vp run check:changed v0.1.9` passed format, lint, knip, typecheck (41 packages), and React Compiler coverage. Its test step failed only on the macOS worktree test above. Its unused patches step fails on an unmet `unenv` peer in `infra/relay`; the lockfile and `infra/relay` are identical to v0.1.9.
- No server, browser, desktop build, or phone was run as part of the merge.
