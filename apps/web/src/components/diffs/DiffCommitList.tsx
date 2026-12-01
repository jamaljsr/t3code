import { T, useGT } from "gt-react";
import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import type { TimestampFormat } from "@t3tools/contracts/settings";

import { cn } from "~/lib/utils";
import { formatDayAwareMonthTimestamp } from "../../timestampFormat";
import { shouldShowDiffCommitPane, toggleExpandedCommitOid } from "../../lib/diffCommitList";

export interface DiffCommitListCommit {
  readonly oid: string;
  readonly subject: string;
  readonly body: string;
  readonly authorName: string;
  readonly committedAt: string;
}

export function DiffCommitList(props: {
  readonly commits: ReadonlyArray<DiffCommitListCommit>;
  readonly commitsTruncated: boolean;
  readonly commitsError: boolean;
  readonly showUncommitted: boolean;
  readonly workingTreeSelected: boolean;
  readonly selectedCommitOid: string | null;
  readonly onSelectCommit: (oid: string) => void;
  readonly onSelectAllChanges: () => void;
  readonly timestampFormat: TimestampFormat;
  readonly onSelectUncommitted: () => void;
  readonly expandedOids?: ReadonlySet<string>;
}) {
  const {
    commits,
    commitsTruncated,
    commitsError,
    showUncommitted,
    workingTreeSelected,
    selectedCommitOid,
    onSelectCommit,
    onSelectAllChanges,
    timestampFormat,
    onSelectUncommitted,
    expandedOids: expandedOidsProp,
  } = props;
  const gt = useGT();
  const [expandedOids, setExpandedOids] = useState<ReadonlySet<string>>(() => new Set());
  const expanded = expandedOidsProp ?? expandedOids;

  if (
    !shouldShowDiffCommitPane({
      isPatchSelection: false,
      selectedCommitOid,
      commitCount: commits.length,
      showUncommitted,
      commitsError,
    })
  ) {
    return null;
  }

  return (
    <div className="flex min-h-0 flex-col">
      {commitsError ? (
        <p className="px-3 py-1.5 text-2xs text-muted-foreground">
          <T>Couldn’t load commits</T>
        </p>
      ) : null}
      {showUncommitted ? (
        <button
          type="button"
          aria-current={workingTreeSelected ? "true" : undefined}
          className={cn(
            "flex w-full items-center rounded-xl px-3 py-1 text-left text-2xs transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            workingTreeSelected && "bg-accent/60",
          )}
          onClick={onSelectUncommitted}
        >
          <T>Uncommitted</T>
        </button>
      ) : null}
      <button
        type="button"
        aria-current={!workingTreeSelected && selectedCommitOid === null ? "true" : undefined}
        className={cn(
          "flex w-full items-center rounded-xl px-3 py-1 text-left text-2xs transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          !workingTreeSelected && selectedCommitOid === null && "bg-accent/60",
        )}
        onClick={onSelectAllChanges}
      >
        <T>All Changes</T>
      </button>
      {commits.map((commit) => {
        const isExpanded = expanded.has(commit.oid);
        const body = commit.body.trim();
        return (
          <div key={commit.oid}>
            <div
              className={cn(
                "flex items-start rounded-xl",
                selectedCommitOid === commit.oid && "bg-accent/60",
              )}
            >
              {body.length > 0 ? (
                <button
                  type="button"
                  aria-label={
                    isExpanded
                      ? gt("Collapse commit message: {subject}", { subject: commit.subject })
                      : gt("Expand commit message: {subject}", { subject: commit.subject })
                  }
                  aria-expanded={isExpanded}
                  className="mt-1 ml-3 shrink-0 rounded-sm text-muted-foreground/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => {
                    if (expandedOidsProp) return;
                    setExpandedOids((current) => toggleExpandedCommitOid(current, commit.oid));
                  }}
                >
                  <ChevronRightIcon
                    aria-hidden
                    className={cn("size-3.5", isExpanded && "rotate-90")}
                  />
                </button>
              ) : (
                <span aria-hidden className="ml-3 w-3.5 shrink-0" />
              )}
              <button
                type="button"
                aria-current={selectedCommitOid === commit.oid ? "true" : undefined}
                className="flex min-w-0 flex-1 rounded-xl py-1 pr-3 pl-1.5 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => onSelectCommit(commit.oid)}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate text-2xs text-foreground/90">
                      {commit.subject}
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-3xs text-muted-foreground">
                      {commit.oid.slice(0, 7)}
                    </span>
                  </span>
                  <span className="block truncate text-3xs text-muted-foreground">
                    {commit.authorName} ·{" "}
                    {formatDayAwareMonthTimestamp(commit.committedAt, timestampFormat)}
                  </span>
                </span>
              </button>
            </div>
            {isExpanded && body.length > 0 ? (
              <p
                data-commit-body
                className="whitespace-pre-wrap px-8 pb-2 text-2xs text-muted-foreground"
              >
                {body}
              </p>
            ) : null}
          </div>
        );
      })}
      {commitsTruncated ? (
        <p className="px-3 py-1.5 text-3xs text-muted-foreground">
          <T>Showing latest 100 commits</T>
        </p>
      ) : null}
    </div>
  );
}
