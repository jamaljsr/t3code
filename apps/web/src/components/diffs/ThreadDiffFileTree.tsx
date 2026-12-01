import { msg, T, useMessages } from "gt-react";
import { memo, useState } from "react";
import { ChevronRightIcon, FolderClosedIcon, FolderIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { buildTurnDiffTree, type TurnDiffTreeNode } from "../../lib/turnDiffTree";
import type { TurnDiffFileChange } from "../../types";
import { DiffStatLabel } from "../chat/DiffStatLabel";
import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const EMPTY_DIRECTORY_OVERRIDES: Record<string, boolean> = {};
const FILE_STATUS_INDICATORS = {
  added: {
    label: msg("Added", { $context: "file change status" }),
    marker: "A",
    className: "text-diff-addition",
  },
  modified: {
    label: msg("Modified", { $context: "file change status" }),
    marker: "M",
    className: "text-warning",
  },
  deleted: {
    label: msg("Deleted", { $context: "file change status" }),
    marker: "D",
    className: "text-diff-deletion",
  },
  renamed: {
    label: msg("Renamed", { $context: "file change status" }),
    marker: "R",
    className: "text-info",
  },
};

export const ThreadDiffFileTree = memo(function ThreadDiffFileTree(props: {
  files: ReadonlyArray<TurnDiffFileChange>;
  allDirectoriesExpanded?: boolean;
  resolvedTheme: "light" | "dark";
  selectedPath?: string;
  loadingPath?: string;
  truncated?: boolean;
  onSelectFile: (path: string) => void;
}) {
  const {
    files,
    allDirectoriesExpanded = true,
    onSelectFile,
    resolvedTheme,
    selectedPath,
    loadingPath,
    truncated = false,
  } = props;
  const treeNodes = buildTurnDiffTree(files);
  const directoryPathsKey = collectDirectoryPaths(treeNodes).join("\u0000");
  const hasDirectoryNodes = directoryPathsKey.length > 0;
  const expansionStateKey = `${allDirectoriesExpanded ? "expanded" : "collapsed"}\u0000${directoryPathsKey}`;
  const messages = useMessages();
  const [directoryExpansionState, setDirectoryExpansionState] = useState<{
    key: string;
    overrides: Record<string, boolean>;
  }>(() => ({
    key: expansionStateKey,
    overrides: {},
  }));
  const expandedDirectories =
    directoryExpansionState.key === expansionStateKey
      ? directoryExpansionState.overrides
      : EMPTY_DIRECTORY_OVERRIDES;

  const toggleDirectory = (pathValue: string) => {
    setDirectoryExpansionState((current) => {
      const nextOverrides = current.key === expansionStateKey ? current.overrides : {};
      return {
        key: expansionStateKey,
        overrides: {
          ...nextOverrides,
          [pathValue]: !(nextOverrides[pathValue] ?? allDirectoriesExpanded),
        },
      };
    });
  };

  const renderTreeNode = (node: TurnDiffTreeNode, depth: number) => {
    const leftPadding = 8 + depth * 14;
    if (node.kind === "directory") {
      const isExpanded = expandedDirectories[node.path] ?? allDirectoriesExpanded;
      return (
        <div key={`dir:${node.path}`}>
          <button
            type="button"
            data-scroll-anchor-ignore
            className="group flex w-full items-center gap-1.5 rounded-xl py-1 pr-3 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            style={{ paddingLeft: `${leftPadding}px` }}
            onClick={() => toggleDirectory(node.path)}
          >
            <ChevronRightIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:text-foreground/80",
                isExpanded && "rotate-90",
              )}
            />
            {isExpanded ? (
              <FolderIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
            ) : (
              <FolderClosedIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
            )}
            <span className="truncate font-mono text-2xs text-muted-foreground/90 group-hover:text-foreground/90">
              {node.name}
            </span>
            {(node.stat.additions > 0 || node.stat.deletions > 0) && (
              <span className="ml-auto shrink-0 font-mono text-3xs tabular-nums">
                <DiffStatLabel additions={node.stat.additions} deletions={node.stat.deletions} />
              </span>
            )}
          </button>
          {isExpanded && (
            <div className="space-y-0.5">
              {node.children.map((childNode) => renderTreeNode(childNode, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const selected = selectedPath === node.path;
    const loading = loadingPath === node.path;
    const status = node.status === null ? null : FILE_STATUS_INDICATORS[node.status];

    return (
      <button
        key={`file:${node.path}`}
        type="button"
        aria-busy={loading || undefined}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "group flex w-full items-center gap-1.5 rounded-xl py-1 pr-3 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected && "bg-accent/60",
        )}
        style={{ paddingLeft: `${leftPadding}px` }}
        onClick={() => onSelectFile(node.path)}
      >
        {hasDirectoryNodes || depth > 0 ? (
          <span aria-hidden="true" className="size-3.5 shrink-0" />
        ) : null}
        {loading ? (
          <Spinner size="sm" tone="muted" className="shrink-0" />
        ) : (
          <PierreEntryIcon
            pathValue={node.path}
            kind="file"
            theme={resolvedTheme}
            className="size-3.5 text-muted-foreground/70"
          />
        )}
        <span className="truncate font-mono text-2xs text-muted-foreground/80 group-hover:text-foreground/90">
          {node.name}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 font-mono text-3xs tabular-nums">
          {status ? (
            <Tooltip>
              <TooltipTrigger render={<span />} tabIndex={-1} className="w-[1ch] text-center">
                <span aria-hidden="true" className={status.className}>
                  {status.marker}
                </span>
                <span className="sr-only">{messages(status.label)}</span>
              </TooltipTrigger>
              <TooltipPopup>{messages(status.label)}</TooltipPopup>
            </Tooltip>
          ) : (
            <span aria-hidden="true" className="w-[1ch]" />
          )}
          {node.stat && (
            <DiffStatLabel additions={node.stat.additions} deletions={node.stat.deletions} />
          )}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-0.5">
      {treeNodes.map((node) => renderTreeNode(node, 0))}
      {truncated ? (
        <p className="px-3 py-1.5 text-3xs text-muted-foreground">
          <T>File list truncated</T>
        </p>
      ) : null}
    </div>
  );
});

function collectDirectoryPaths(nodes: ReadonlyArray<TurnDiffTreeNode>): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.kind !== "directory") continue;
    paths.push(node.path);
    paths.push(...collectDirectoryPaths(node.children));
  }
  return paths;
}
