import type { TimestampFormat } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";
import {
  DIFF_FILE_TREE_DEFAULT_WIDTH,
  DIFF_FILE_TREE_MIN_WIDTH,
  DIFF_FILE_TREE_WIDTH_STORAGE_KEY,
  clampDiffFileTreeMaxWidth,
} from "../../lib/diffFileFocus";
import { type TurnDiffFileChange } from "../../types";
import { DiffCommitList, type DiffCommitListCommit } from "./DiffCommitList";
import { ThreadDiffFileTree } from "./ThreadDiffFileTree";

export interface DiffFileTreeCommitListProps {
  readonly commits: ReadonlyArray<DiffCommitListCommit>;
  readonly commitsTruncated: boolean;
  readonly commitsError: boolean;
  readonly showUncommitted: boolean;
  readonly workingTreeSelected: boolean;
  readonly selectedCommitOid: string | null;
  readonly onSelectCommit: (oid: string) => void;
  readonly onSelectAllChanges: () => void;
  readonly listIdentity: string;
  readonly timestampFormat: TimestampFormat;
  readonly onSelectUncommitted: () => void;
}

interface DiffFileTreeColumnProps {
  readonly files: ReadonlyArray<TurnDiffFileChange>;
  readonly selectedPath: string | null;
  readonly loadingPath?: string | null;
  readonly resolvedTheme: "light" | "dark";
  readonly filesTruncated?: boolean;
  readonly onSelectFile: (path: string) => void;
  readonly commitList?: DiffFileTreeCommitListProps | null;
}

export function DiffFileTreeColumn({
  files,
  selectedPath,
  loadingPath = null,
  resolvedTheme,
  filesTruncated = false,
  onSelectFile,
  commitList = null,
}: DiffFileTreeColumnProps) {
  const gt = useGT();
  const columnRef = useRef<HTMLDivElement>(null);
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const maxWidth =
    panelWidth === null ? Number.POSITIVE_INFINITY : clampDiffFileTreeMaxWidth(panelWidth);
  const { width, handlers } = useResizableWidth({
    storageKey: DIFF_FILE_TREE_WIDTH_STORAGE_KEY,
    defaultWidth: DIFF_FILE_TREE_DEFAULT_WIDTH,
    minWidth: DIFF_FILE_TREE_MIN_WIDTH,
    maxWidth,
    edge: "right",
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tracks the diff panel's DOM width to cap the tree column
  useEffect(() => {
    const parent = columnRef.current?.parentElement;
    if (!parent) return;
    const update = () => setPanelWidth(parent.getBoundingClientRect().width);
    update();
    return observeResize(parent, update);
  }, []);

  return (
    <div
      ref={columnRef}
      className="relative flex h-full min-h-0 shrink-0 flex-col border-r border-border bg-background"
      style={{ width: `${width}px` }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        <ThreadDiffFileTree
          files={files}
          {...(selectedPath !== null ? { selectedPath } : {})}
          {...(loadingPath !== null ? { loadingPath } : {})}
          truncated={filesTruncated}
          resolvedTheme={resolvedTheme}
          onSelectFile={onSelectFile}
        />
      </div>
      {commitList ? (
        <div className="max-h-[40%] min-h-0 shrink-0 overflow-y-auto border-t border-border py-1">
          {/* Expanded commit bodies reset when the list changes. */}
          <DiffCommitList key={commitList.listIdentity} {...commitList} />
        </div>
      ) : null}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={gt("Resize file tree")}
        className="group absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize select-none"
        {...handlers}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition-colors duration-150 group-hover:bg-border group-active:bg-primary/60"
        />
      </div>
    </div>
  );
}
