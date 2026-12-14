# Personal overlay merge: v0.1.16

Merge `687055e066` combines `personal` at `fd97f61217` with upstream `v0.1.16` at `64fe9a63cd`. The merge base is `v0.1.15` at `4a68c84103`. The release packages report `0.1.16`.

## Review panel

`DiffPanel.tsx` exports the personal single-file viewer. The panel and its browser test take the thread from the right panel so a pop-out can review a different checkout from the main window. File header clicks and context menus accept elements from either window. The editor gets the exact filename, including a trailing colon and digits.

The scope menu sets the default for new threads and tabs. Both the right panel actions and proactive panels read it from `diffPanelStore.ts`. Working tree is the initial default and the fallback after a rewind discards the selected edit. The store tests cover both the personal default and upstream's saved scope behavior.

`diffRendering.ts` keeps the exported cache key that the personal viewer uses and computes both hashes in one pass. The shared code view handles quotes and moves review comments with the lines they reference.

## Git previews and compatibility

The personal Git reader keeps working tree changes separate from committed changes. It uses upstream's binary format detection for file counts and patches. The over-budget test checks that Git stops at the patch limit and that the manifest still lists untracked files. The macOS scheduling test uses the queue assertions from upstream #54340.

The orchestration protocol remains at 2. The review contract still sends numeric counts in `files` and the desktop file list in `manifest`. Thread groups and merge queue details are optional. Large attachments cap the encoded `sizeBytes` for older clients and put the actual size in `fullSizeBytes`. No new values are held back.

Migration 134 updates the search index for completed messages whose link labels decode differently. It leaves message content intact. Migration 135 adds the optional gate script column to scheduled tasks.

## Verification

The targeted Git, review, migration, web, and release checks passed. The browser tests render components in isolation. The installed desktop app and the paired App Store client still need an integrated check.
