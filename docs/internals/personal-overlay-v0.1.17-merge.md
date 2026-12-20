# Personal overlay merge: v0.1.17

Merge `3588299530` combines `personal` at `ed2a430623` with upstream `v0.1.17` at `7d83e0cad9`. The merge base is `v0.1.16` at `64fe9a63cd`. The release packages report `0.1.17`.

## Review panel

`DiffPanel.tsx` exports the personal single-file viewer and keeps its browser test. Working tree includes untracked files. Branch changes shows commits only, so the Changes row in Git actions reads Git status. The panel and commit dates use the source message resolver for fallback text. Knip keeps the personal panel exceptions and the shared HTML entries.

The panel reads the thread's saved width first, then the last width chosen in any thread. Upstream's **Shared panel width** stays off by default. Turning it on uses the app-wide key without overwriting individual thread widths.

## Git reads

The patch and file tree share one untracked file listing. Otherwise a build can change what Git ignores between reads and leave the panel showing a complete patch for an incomplete list. The temporary index uses upstream's file size budget. The personal file tree still lists files that exceed it.

Review reads disable Git's automatic index refresh. With optional locks off, a diff can still save a clean timestamp that hides a later edit of the same size and timestamp. The regression test checks the edit and the original index.

The CRLF test checks the full and single-file patches against the staged content. Upstream's fingerprint assertions apply only to its cached reader. The branch search test uses the same directory spelling for both refs because macOS can store only one spelling on a case-insensitive volume.

## Compatibility

The orchestration protocol remains at 2. The server routes the personal commit and file patch requests alongside the other review handlers. The phone still gets numeric counts in `files` and the desktop reads `manifest`. Only clients that request the project check receive the new worktree setup stage. Older clients can ignore the new Git failure reason, and mobile omits keybindings. Nothing new is held back.

On the first server start, migration 149 marks existing widget tool output for inline display. Migration 163 indexes adjacent CJK character pairs for message searches. Both update existing rows and leave message text intact.

## Verification

The focused Git, review, migration, client runtime, mobile review model, web, and release checks passed. The Linux OOM score test skips on macOS.

An isolated web scenario checked empty, single-file, and 81-file working trees at desktop and phone widths. It opened the branch diff and a commit, then returned to Uncommitted. The second thread inherited 720 px and kept its own 620 px width after resizing. The first thread reopened at 720 px. The installed desktop app and the paired App Store client were not exercised.
