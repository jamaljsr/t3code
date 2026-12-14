import * as DateTime from "effect/DateTime";
import { msg, T, useGT, Var } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import type { FileDiffContentsLoader, FileDiffMetadata } from "@pierre/diffs";
import type { EnvironmentThreadStructure } from "@t3tools/client-runtime/state/shell";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { safeErrorLogAttributes } from "@t3tools/client-runtime/errors";
import type { RunId, ScopedThreadRef } from "@t3tools/contracts";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  Columns2Icon,
  FlaskConicalOffIcon,
  PanelLeftIcon,
  PilcrowIcon,
  RefreshCwIcon,
  Rows3Icon,
  TextWrapIcon,
} from "lucide-react";
import { createRef, useEffect, useEffectEvent, useRef, useState } from "react";
import { isTestChangedFile } from "@t3tools/shared/changedFileKind";
import { useOpenInPreferredEditor } from "../editorPreferences";
import { type DraftId } from "../composerDraftStore";
import { openDiffFilePrimaryAction, resolveDiffPathForWorkspace } from "../diffFileActions";
import { resolvePathLinkTarget } from "@t3tools/shared/fileLinks";
import { isWorkspaceImagePreviewPath } from "@t3tools/shared/mediaPreview";
import { ChatMarkdownAssetImage } from "./chat/ChatMarkdownMedia";
import { workspaceAssetResource } from "./files/filePreviewMode";
import { useFileContextMenuHandler } from "../fileContextMenu";
import { useFilesystemReadAccess } from "~/state/filesystem";
import { toolCallDiff } from "../lib/toolCallDiff";
import { useCheckpointDiff, useTurnItemDetail } from "~/state/queries";
import { cn } from "~/lib/utils";
import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import {
  resolveToolCallDiffTarget,
  selectThreadDiffPanelSelection,
  useDiffPanelStore,
} from "../diffPanelStore";
import { useTheme } from "../hooks/useTheme";
import {
  buildFileDiffRenderKey,
  buildFileDiffContentVersion,
  getDiffLineStat,
  getRenderablePatch,
  useDiffThemeName,
  resolveFileDiffPath,
  DIFF_SURFACE_THEME_UNSAFE_CSS,
} from "../lib/diffRendering";
import { resolveDiffPanelSelectedPath } from "../lib/diffPanelSelection";
import {
  resolveGitFileLoad,
  type GitFileContentsResult,
  type GitFilePatchResult,
} from "../lib/diffPanelGitFileLoad";
import {
  DIFF_FILE_TREE_VISIBLE_BY_DEFAULT,
  canExpandUnchanged,
  firstHunkScrollTarget,
  hunkScrollTarget,
  revealFocusedDiffAfterHydration,
  shouldHoldDiffFileReveal,
  shouldExpandUnchanged,
  shouldRenderDiffHunkNav,
  stepDiffHunkIndex,
  sumManifestDiffStats,
  toGitDiffTreeFiles,
  toTurnDiffTreeFiles,
} from "../lib/diffFileFocus";
import { diffHunkScrollbarMarksForFile } from "../lib/diffHunkScrollbar";
import { shouldShowDiffCommitPane } from "../lib/diffCommitList";
import { LIVE_REFRESH_MIN_INTERVAL_MS, useLiveRefresh } from "../hooks/useLiveRefresh";
import {
  useProject,
  useQuietThreadProjection,
  useQuietThreadVisibleTurnItems,
  useThreadCheckpointSummaries,
  useThreadShell,
} from "../state/entities";
import { useClientSettings, updateClientSettings } from "../hooks/useSettings";
import { m } from "../i18n/messages";
import { formatShortTimestamp } from "../timestampFormat";
import { DiffFilePathCopyButton } from "./DiffFilePathCopyButton";
import { DiffPanelLoadingState, DiffPanelShell, type DiffPanelMode } from "./DiffPanelShell";
import { DiffStatLabel } from "./chat/DiffStatLabel";
import { AnnotatableCodeView, type AnnotatableCodeViewHandle } from "./diffs/AnnotatableCodeView";
import { createDiffFileCache, diffFileCacheKey, type CachedDiffFile } from "../lib/diffFileCache";
import { DiffFileTransition } from "./diffs/DiffFileTransition";
import { DiffFileTreeColumn } from "./diffs/DiffFileTreeColumn";
import { DiffHunkNav } from "./diffs/DiffHunkNav";
import { DiffHunkScrollbarMarks } from "./diffs/DiffHunkScrollbarMarks";
import { useHideTestFiles } from "./diffs/useHideTestFiles";
import { Button } from "./ui/button";
import { ToggleGroup, Toggle } from "./ui/toggle-group";
import { Switch } from "./ui/switch";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "./ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { useEnvironmentQuery, useEnvironmentQueryRefresh } from "../state/query";
import {
  branchChangesStatusRevision,
  revisionedQuery,
} from "@t3tools/client-runtime/state/revisionedQuery";
import { useAtomCommand } from "../state/use-atom-command";
import { serverEnvironment } from "../state/server";
import { reviewEnvironment } from "../state/review";
import { vcsEnvironment } from "../state/vcs";
import { buildBaseRefChoices, filterBaseRefChoices } from "../lib/baseRefChoices";

type DiffThemeType = "light" | "dark";
const AUTOMATIC_BASE_REF = "__automatic_base_ref__";

const EMPTY_COLLAPSED_DIFF_FILE_KEYS: ReadonlySet<string> = new Set();
// Files load one at a time here, so there are no lazy placeholders to keep a draft alive.
const NO_PENDING_DIFF_FILES: ReadonlyArray<FileDiffMetadata> = [];

const DIFF_PANEL_UNSAFE_CSS = `${DIFF_SURFACE_THEME_UNSAFE_CSS}
:is(
  [data-line],
  [data-line-annotation],
  [data-merge-conflict],
  [data-merge-conflict-actions],
  [data-no-newline]
)[data-selected-line] {
  --diffs-line-bg: light-dark(
    color-mix(
      in lab,
      var(--code-background) 88%,
      color-mix(in srgb, var(--code-background) 50%, var(--diffs-modified-base))
    ),
    color-mix(
      in lab,
      var(--code-background) 80%,
      color-mix(in srgb, var(--code-background) 70%, var(--diffs-modified-base))
    )
  ) !important;
}

:is([data-gutter-buffer], [data-column-number])[data-selected-line] {
  --diffs-line-bg: light-dark(
    color-mix(
      in lab,
      var(--code-background) 91%,
      color-mix(in srgb, var(--code-background) 35%, var(--diffs-modified-base))
    ),
    color-mix(
      in lab,
      var(--code-background) 85%,
      color-mix(in srgb, var(--code-background) 60%, var(--diffs-modified-base))
    )
  ) !important;
}

[data-indicators="bars"]
  :is([data-column-number], [data-gutter-buffer="annotation"])[data-selected-line] {
  position: relative;
}

[data-indicators="bars"]
  :is([data-column-number], [data-gutter-buffer="annotation"])[data-selected-line]::before {
  position: absolute !important;
  inset-block: 0 !important;
  inset-inline-start: 0 !important;
  display: block !important;
  width: 4px !important;
  min-width: 4px !important;
  max-width: 4px !important;
  height: auto !important;
  padding: 0 !important;
  content: "" !important;
  background-color: var(--diffs-modified-base) !important;
  background-image: none !important;
}

[data-file-info] {
  background-color: var(--code-background) !important;
  border-block-color: transparent !important;
  color: var(--code-foreground) !important;
}

[data-diffs-header] {
  position: sticky !important;
  top: 0;
  z-index: 4;
  background-color: var(--code-background) !important;
  border-bottom-color: transparent !important;
  align-items: center !important;
  font-family: var(--font-sans) !important;
  font-size: 12px !important;
  line-height: 1 !important;
  min-height: 32px !important;
  padding-block: 6px !important;
  padding-inline: 8px 12px !important;
}

[data-diffs-header]:hover {
  background-color: color-mix(in srgb, var(--code-background) 97%, var(--code-foreground)) !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"]) {
  height: 24px !important;
  margin-block: 0 !important;
  background-color: var(--code-background) !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-separator-wrapper] {
  padding-inline: 8px 12px !important;
  background-color: transparent !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-separator-content] {
  gap: 8px;
  padding-inline: 0 !important;
  background-color: transparent !important;
  color: color-mix(in srgb, var(--code-foreground) 52%, var(--code-background)) !important;
  font-family: var(--font-sans) !important;
  font-size: 11px !important;
  text-decoration: none !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-unmodified-lines] {
  display: flex !important;
  min-width: 0;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-unmodified-lines]::before,
:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-unmodified-lines]::after {
  width: auto;
  height: 1px;
  flex: 1 1 auto;
  content: "";
  background-color: color-mix(in srgb, var(--code-background) 92%, var(--code-foreground));
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])[data-expand-index]
  [data-separator-wrapper] {
  grid-template-columns: 0 minmax(0, 1fr) !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])[data-expand-index]
  [data-separator-content] {
  grid-column: 2 !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"])
  [data-expand-button] {
  display: none !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"]):has(
    [data-expand-button]
  )
  [data-separator-content] {
  cursor: pointer;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"]):has(
    [data-expand-button]
  ):hover
  [data-separator-content] {
  color: color-mix(in srgb, var(--code-foreground) 76%, var(--code-background)) !important;
}

:is([data-separator="line-info"], [data-separator="line-info-basic"]):has(
    [data-expand-button]
  ):hover
  [data-unmodified-lines]::before,
:is([data-separator="line-info"], [data-separator="line-info-basic"]):has(
    [data-expand-button]
  ):hover
  [data-unmodified-lines]::after {
  background-color: color-mix(in srgb, var(--code-background) 84%, var(--code-foreground));
}

[data-diffs-header] [data-header-content] {
  align-items: center !important;
  line-height: 1 !important;
}

[data-diffs-header] [data-metadata] {
  align-items: center !important;
  line-height: 1 !important;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

[data-diffs-header] [data-additions-count],
[data-diffs-header] [data-deletions-count] {
  font-family: var(--font-mono) !important;
  font-size: 11px !important;
  font-variant-numeric: tabular-nums;
  line-height: 1 !important;
}

[data-diffs-header] [data-change-icon],
[data-diffs-header] [data-rename-icon] {
  display: block;
  flex-shrink: 0;
}

[data-title] {
  cursor: pointer;
  transition:
    color 120ms ease,
    text-decoration-color 120ms ease;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 2px;
  font-family: var(--font-sans) !important;
}

[data-title]:hover {
  color: color-mix(in srgb, var(--code-foreground) 84%, var(--primary)) !important;
  text-decoration-color: currentColor;
}
`;

interface DiffPanelProps {
  threadRef: ScopedThreadRef | null;
  mode?: DiffPanelMode;
  composerDraftTarget: ScopedThreadRef | DraftId;
  workspaceMutationId: string | null;
  visible: boolean;
}

export default function DiffPanel({
  threadRef,
  mode = "inline",
  composerDraftTarget,
  workspaceMutationId,
  visible,
}: DiffPanelProps) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const diffThemeName = useDiffThemeName(resolvedTheme);
  const settings = useClientSettings();
  const diffRenderMode = settings.diffLayout;
  const setDiffRenderMode = (diffLayout: "stacked" | "split") =>
    updateClientSettings({ diffLayout });
  const [wordWrap, setWordWrap] = useState(settings.wordWrap);
  const [diffIgnoreWhitespace, setDiffIgnoreWhitespace] = useState(settings.diffIgnoreWhitespace);
  const [baseRefQuery, setBaseRefQuery] = useState("");
  const [fileTreeVisible, setFileTreeVisible] = useState(DIFF_FILE_TREE_VISIBLE_BY_DEFAULT);
  const [hideTestFiles, setHideTestFiles] = useHideTestFiles();
  const [treeFocus, setTreeFocus] = useState<{
    readonly path: string;
    readonly requestId: number;
  } | null>(null);
  const [gitFilePane, setGitFilePane] = useState<{
    readonly displayedFile:
      | (CachedDiffFile & {
          readonly threadKey: string | null;
          readonly sourceId: string;
          readonly diffHash: string;
        })
      | null;
    readonly loadingPath: string | null;
    readonly fileError: string | null;
  }>({
    displayedFile: null,
    loadingPath: null,
    fileError: null,
  });
  const [focusedHunks, setFocusedHunks] = useState<{
    readonly scopeKey: string | null;
    readonly indexes: ReadonlyMap<string, number>;
  }>({ scopeKey: null, indexes: new Map() });
  const [revealedFile, setRevealedFile] = useState<{
    readonly fileKey: string;
    readonly mountKey: string;
  } | null>(null);
  const [gitFileCache] = useState(() => createDiffFileCache());
  const [previousSelectedPath, setPreviousSelectedPath] = useState<string | null>(null);
  const [seenFileReveal, setSeenFileReveal] = useState<{
    readonly path: string | null;
    readonly requestId: number;
  } | null>(null);
  const [shownGitFileTargetKey, setShownGitFileTargetKey] = useState<string | null>(null);
  const gitFileLoadRequestIdRef = useRef(0);

  const activeThreadId = threadRef?.threadId ?? null;
  const activeThread = useThreadShell(threadRef);
  const activeProjectId = activeThread?.projectId ?? null;
  const activeProject = useProject(
    activeThread && activeProjectId
      ? {
          environmentId: activeThread.environmentId,
          projectId: activeProjectId,
        }
      : null,
  );
  const activeCwd = activeThread?.worktreePath ?? activeProject?.workspaceRoot;
  const activeRepositoryRoot = activeThread?.worktreePath
    ? undefined
    : activeProject?.repositoryIdentity?.rootPath;
  const serverConfig = useAtomValue(
    serverEnvironment.configValueAtom(activeThread?.environmentId ?? null),
  );
  const openInPreferredEditor = useOpenInPreferredEditor(
    activeThread?.environmentId ?? null,
    serverConfig?.availableEditors ?? [],
  );
  const fileAccess = useFilesystemReadAccess(activeThread?.environmentId ?? null);
  const { canReadFiles } = fileAccess;
  const onFileContextMenu = useFileContextMenuHandler(activeThread?.environmentId ?? null);
  const getDiffFileContents = useAtomCommand(reviewEnvironment.diffFileContents);
  const getDiffFilePatch = useAtomCommand(reviewEnvironment.getDiffFilePatch);
  const gitStatusQuery = useEnvironmentQuery(
    activeThread !== null && activeThread !== undefined && activeCwd != null
      ? vcsEnvironment.status({
          environmentId: activeThread.environmentId,
          input: { cwd: activeCwd },
        })
      : null,
  );
  const storedDiffSelection = useDiffPanelStore((state) =>
    selectThreadDiffPanelSelection(state, threadRef),
  );
  const toolCallSelection = storedDiffSelection.kind === "tool-call" ? storedDiffSelection : null;
  const toolCallItems = useQuietThreadVisibleTurnItems(toolCallSelection ? threadRef : null);
  const toolCallDetail = useTurnItemDetail(
    toolCallSelection && threadRef
      ? {
          ...resolveToolCallDiffTarget(toolCallSelection, toolCallItems),
          environmentId: threadRef.environmentId,
        }
      : null,
  );
  const toolCallItem = toolCallDetail.data?.item;
  const isGitRepo = gitStatusQuery.data?.isRepo ?? true;
  const turnDiffSummaries = useThreadCheckpointSummaries(threadRef);
  const orderedTurnDiffSummaries = turnDiffSummaries.toSorted((left, right) => {
    if (left.checkpointTurnCount !== right.checkpointTurnCount) {
      return right.checkpointTurnCount - left.checkpointTurnCount;
    }
    return right.completedAt.localeCompare(left.completedAt);
  });

  const latestTurn = orderedTurnDiffSummaries[0];
  const diffSelection =
    storedDiffSelection.kind === "latest-turn"
      ? latestTurn
        ? { kind: "turn" as const, turnId: latestTurn.runId, filePath: null, revealRequestId: 0 }
        : { kind: "unstaged" as const }
      : storedDiffSelection;
  const repositoryStructure = useQuietThreadProjection(toolCallSelection ? threadRef : null);
  // A side chat's or subagent's tool call lives on its own thread, whose runs the parent lacks.
  const toolCallThread = useQuietThreadProjection(
    toolCallSelection && threadRef && toolCallSelection.threadId !== threadRef.threadId
      ? scopeThreadRef(threadRef.environmentId, toolCallSelection.threadId)
      : null,
  );
  const runRolledBack = (
    thread: EnvironmentThreadStructure | null,
    runId: RunId | null | undefined,
  ) =>
    thread?.projection.runs.some((run) => run.id === runId && run.status === "rolled_back") ??
    false;
  const toolCallRolledBack =
    toolCallSelection !== null &&
    (runRolledBack(toolCallThread ?? repositoryStructure, toolCallItem?.runId) ||
      (repositoryStructure?.projection.subagents.some(
        (subagent) =>
          subagent.childThreadId === toolCallSelection.threadId &&
          runRolledBack(repositoryStructure, subagent.runId),
      ) ??
        false));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A rewind can invalidate the persisted turn or tool call.
  useEffect(() => {
    if (!threadRef) return;
    if (toolCallRolledBack) {
      useDiffPanelStore.getState().selectGitScope(threadRef, "unstaged");
    } else if (storedDiffSelection.kind === "turn") {
      useDiffPanelStore.getState().reconcileTurnSelection(
        threadRef,
        orderedTurnDiffSummaries.map((summary) => summary.runId),
      );
    }
  }, [storedDiffSelection, orderedTurnDiffSummaries, threadRef, toolCallRolledBack]);

  const selectedTurnId = diffSelection.kind === "turn" ? diffSelection.turnId : null;
  // Turns and tool calls render a recorded patch instead of reading the repository.
  const isPatchSelection = selectedTurnId !== null || toolCallSelection !== null;
  const selectedGitScope = diffSelection.kind === "unstaged" ? "unstaged" : "branch";
  const selectedBaseRef = useDiffPanelStore((state) =>
    diffSelection.kind === "branch" || diffSelection.kind === "commit"
      ? diffSelection.baseRef
      : threadRef
        ? (state.branchBaseRefByThreadKey[scopedThreadKey(threadRef)] ?? null)
        : null,
  );
  const canRefreshGitDiff =
    isGitRepo && !isPatchSelection && activeThread != null && activeCwd != null;
  const branchDiffPreviewQuery =
    canReadFiles && !isPatchSelection && activeThread && activeCwd
      ? reviewEnvironment.diffPreview({
          environmentId: activeThread.environmentId,
          input: {
            cwd: activeCwd,
            ...(selectedBaseRef ? { baseRef: selectedBaseRef } : {}),
            ignoreWhitespace: diffIgnoreWhitespace,
          },
        })
      : null;
  // A commit or checkout from the Git menu changes status but not the workspace mutation id, so
  // the preview follows status too. While hidden it follows neither, and showing it refetches
  // once if either moved.
  const statusRevision = branchChangesStatusRevision(gitStatusQuery.data);
  const branchDiffPreviewAtom =
    branchDiffPreviewQuery && visible && canRefreshGitDiff
      ? revisionedQuery(
          branchDiffPreviewQuery,
          workspaceMutationId,
          statusRevision === undefined ? {} : { detail: statusRevision },
        )
      : branchDiffPreviewQuery;
  const branchDiffPreview = useEnvironmentQuery(branchDiffPreviewAtom);
  const branchDiffPreviewIsPending = useEnvironmentQueryRefresh(branchDiffPreviewAtom).isPending;
  const workingTreeSource = branchDiffPreview.data?.sources.find(
    (source) => source.kind === "working-tree",
  );
  const branchRangeSource = branchDiffPreview.data?.sources.find(
    (source) => source.kind === "branch-range",
  );
  const showUncommitted = (workingTreeSource?.manifest.length ?? 0) > 0;
  const branchCommits = branchRangeSource?.commits ?? [];
  const selectedCommitOid = diffSelection.kind === "commit" ? diffSelection.sha : null;
  const branchChangesSelected =
    !isPatchSelection && selectedGitScope === "branch" && selectedCommitOid === null;
  const selectedFilePath = diffSelection.kind === "turn" ? diffSelection.filePath : null;
  const selectedFileRevealRequestId =
    diffSelection.kind === "turn" ? diffSelection.revealRequestId : 0;
  const selectedTurn =
    selectedTurnId === null
      ? undefined
      : (orderedTurnDiffSummaries.find((summary) => summary.runId === selectedTurnId) ??
        orderedTurnDiffSummaries[0]);
  const selectedCheckpointTurnCount = selectedTurn?.checkpointTurnCount;
  const selectedScopeLabel = toolCallSelection
    ? gt`Tool call`
    : selectedTurnId === null
      ? selectedCommitOid
        ? gt`Commit ${{ sha: selectedCommitOid.slice(0, 7) }}`
        : selectedGitScope === "unstaged"
          ? gt`Working tree`
          : gt`Branch changes`
      : selectedTurn?.runId === latestTurn?.runId
        ? gt`Latest turn`
        : gt`Turn ${{ count: selectedCheckpointTurnCount ?? "?" }}`;
  const reviewSectionId = toolCallSelection
    ? `tool-call:${toolCallSelection.threadId}:${toolCallSelection.itemId}`
    : selectedTurn
      ? `turn:${selectedTurn.runId}`
      : selectedCommitOid
        ? `commit:${selectedCommitOid}`
        : selectedGitScope;
  const collapseScopeKey = threadRef
    ? `${threadRef.environmentId}:${threadRef.threadId}:${reviewSectionId}`
    : null;
  const codeViewMountKey = collapseScopeKey ?? reviewSectionId;

  // Hunk positions belong to one review scope; another scope starts from each file's first hunk.
  if (focusedHunks.scopeKey !== collapseScopeKey) {
    setFocusedHunks({ scopeKey: collapseScopeKey, indexes: new Map() });
  }
  const focusedHunkIndexes = focusedHunks.indexes;

  // A file chosen outside the panel, such as from the timeline, focuses it in the tree.
  if (
    seenFileReveal === null ||
    seenFileReveal.path !== selectedFilePath ||
    seenFileReveal.requestId !== selectedFileRevealRequestId
  ) {
    setSeenFileReveal({ path: selectedFilePath, requestId: selectedFileRevealRequestId });
    if (selectedFilePath !== null) {
      setTreeFocus((current) => ({
        path: selectedFilePath,
        requestId: (current?.requestId ?? 0) + 1,
      }));
    }
  }

  const reviewSectionTitle = toolCallSelection
    ? "Tool call"
    : selectedTurn
      ? `Turn ${selectedCheckpointTurnCount ?? "?"}`
      : selectedCommitOid
        ? `Commit ${selectedCommitOid.slice(0, 7)}`
        : selectedGitScope === "unstaged"
          ? "Working tree"
          : "Branch changes";
  const selectedCheckpointRange =
    typeof selectedCheckpointTurnCount === "number"
      ? {
          fromTurnCount: Math.max(0, selectedCheckpointTurnCount - 1),
          toTurnCount: selectedCheckpointTurnCount,
        }
      : null;
  const activeCheckpointDiff = useCheckpointDiff(
    {
      environmentId: activeThread?.environmentId ?? null,
      threadId: activeThreadId,
      fromTurnCount: selectedCheckpointRange?.fromTurnCount ?? null,
      toTurnCount: selectedCheckpointRange?.toTurnCount ?? null,
      ignoreWhitespace: diffIgnoreWhitespace,
      cacheScope: selectedTurn ? `turn:${selectedTurn.runId}` : null,
    },
    { enabled: isGitRepo && selectedTurn !== undefined },
  );
  const refreshBranchDiffPreview = branchDiffPreview.refresh;
  const activeThreadRefreshKey = threadRef
    ? `${threadRef.environmentId}:${threadRef.threadId}`
    : null;

  const diffRefreshKey = `diff:${activeThreadRefreshKey ?? ""}`;

  // The panel stays mounted while hidden, so showing it revalidates the diff; that also stands in
  // for focus events missed while hidden. A git diff is too costly to repeat on a timer. A diff
  // read within the floor, such as a workspace mutation's refresh, already counts as that
  // revalidation.
  useLiveRefresh(
    branchDiffPreview.data !== null && !branchDiffPreview.isPending
      ? () => {
          // A read that began after this render, such as a stale revision's refetch, is that
          // revalidation.
          if (branchDiffPreviewIsPending()) return false;
          if (Date.now() - branchDiffPreview.dataUpdatedAt < LIVE_REFRESH_MIN_INTERVAL_MS) {
            return false;
          }
          refreshBranchDiffPreview();
          return true;
        }
      : null,
    {
      enabled: visible && canRefreshGitDiff,
      key: diffRefreshKey,
      intervalMs: null,
      refreshOnShow: true,
    },
  );

  const commitPreviewCwd = activeCwd;
  const commitDiffPreview = useEnvironmentQuery(
    canReadFiles && selectedCommitOid && activeThread && commitPreviewCwd
      ? reviewEnvironment.commitDiffPreview({
          environmentId: activeThread.environmentId,
          input: {
            cwd: commitPreviewCwd,
            commitOid: selectedCommitOid,
            ignoreWhitespace: diffIgnoreWhitespace,
          },
        })
      : null,
  );
  const selectedGitPreview = selectedCommitOid ? commitDiffPreview : branchDiffPreview;
  const isRefreshingGitDiff =
    branchDiffPreview.isPending || (selectedCommitOid !== null && commitDiffPreview.isPending);
  const selectedGitSource = selectedGitPreview.data?.sources.find(
    (source) => source.kind === (selectedGitScope === "unstaged" ? "working-tree" : "branch-range"),
  );
  const showCommitList = shouldShowDiffCommitPane({
    isPatchSelection,
    selectedCommitOid,
    commitCount: branchCommits.length,
    showUncommitted,
    commitsError: branchRangeSource?.commitsError === true,
  });
  const comparisonHeadRef = selectedGitSource?.headRef ?? gitStatusQuery.data?.refName ?? "HEAD";
  const comparisonBaseRef = selectedGitSource?.baseRef ?? selectedBaseRef ?? "Automatic";
  const canSelectBranchBase = canReadFiles && canRefreshGitDiff && branchChangesSelected;
  const branchRefsCwd = branchDiffPreview.data?.cwd ?? activeCwd;
  const localBranchRefs = useEnvironmentQuery(
    canSelectBranchBase && activeThread && branchRefsCwd
      ? vcsEnvironment.listRefs({
          environmentId: activeThread.environmentId,
          input: {
            cwd: branchRefsCwd,
            includeMatchingRemoteRefs: true,
            refKind: "local",
            ...(baseRefQuery.trim().length > 0 ? { query: baseRefQuery.trim() } : {}),
            limit: 100,
          },
        })
      : null,
  );
  const remoteBranchRefs = useEnvironmentQuery(
    canSelectBranchBase && activeThread && branchRefsCwd
      ? vcsEnvironment.listRefs({
          environmentId: activeThread.environmentId,
          input: {
            cwd: branchRefsCwd,
            includeMatchingRemoteRefs: true,
            refKind: "remote",
            ...(baseRefQuery.trim().length > 0 ? { query: baseRefQuery.trim() } : {}),
            limit: 100,
          },
        })
      : null,
  );
  const baseRefChoices = buildBaseRefChoices(
    localBranchRefs.data?.refs.filter((ref) => ref.name !== comparisonHeadRef) ?? [],
    remoteBranchRefs.data?.refs ?? [],
  );
  const matchingBaseRefChoices = filterBaseRefChoices(baseRefChoices, baseRefQuery);
  const valueForBaseRefChoice = (choice: (typeof baseRefChoices)[number]) =>
    selectedBaseRef && selectedBaseRef === choice.remote?.name
      ? selectedBaseRef
      : (choice.local?.name ?? choice.remote?.name ?? choice.id);
  const baseRefChoiceByItem = new Map(
    baseRefChoices.map((choice) => [valueForBaseRefChoice(choice), choice]),
  );
  const baseRefItems = [AUTOMATIC_BASE_REF, ...baseRefChoiceByItem.keys()];
  const filteredBaseRefItems = [
    ...(baseRefQuery.trim().length === 0 ? [AUTOMATIC_BASE_REF] : []),
    ...matchingBaseRefChoices.map(valueForBaseRefChoice),
  ];
  const toolCallPreview =
    toolCallSelection && toolCallItem?.type === "file_change" ? toolCallDiff(toolCallItem) : null;
  const selectedPatch = toolCallSelection
    ? toolCallPreview?.patch
    : selectedTurn
      ? activeCheckpointDiff.data?.diff
      : undefined;
  const isLoadingSelectedPatch = toolCallSelection
    ? toolCallDetail.isPending && toolCallDetail.data === null
    : selectedTurn
      ? activeCheckpointDiff.isPending
      : selectedGitPreview.isPending;
  const selectedPatchError = toolCallSelection
    ? toolCallDetail.error
    : selectedTurn
      ? activeCheckpointDiff.error
      : selectedGitPreview.error;
  const hasResolvedPatch = typeof selectedPatch === "string";
  const hasNoNetChanges = isPatchSelection
    ? hasResolvedPatch && selectedPatch.trim().length === 0
    : !isLoadingSelectedPatch &&
      selectedPatchError == null &&
      (selectedGitSource?.manifest.length ?? 0) === 0;
  const turnRenderablePatch = isPatchSelection
    ? getRenderablePatch(selectedPatch, `diff-panel:${resolvedTheme}`, {
        compactPartialHunkOffsets: false,
        ...(toolCallSelection ? { ignoreWhitespace: diffIgnoreWhitespace } : {}),
      })
    : null;
  const renderableFiles =
    !turnRenderablePatch || turnRenderablePatch.kind !== "files"
      ? []
      : turnRenderablePatch.files.toSorted((left, right) =>
          resolveFileDiffPath(left).localeCompare(resolveFileDiffPath(right), undefined, {
            numeric: true,
            sensitivity: "base",
          }),
        );
  const allTreeFiles = !isPatchSelection
    ? toGitDiffTreeFiles(selectedGitSource?.manifest ?? [])
    : toTurnDiffTreeFiles(
        renderableFiles.map((fileDiff) => ({
          fileDiff,
          filePath: resolveFileDiffPath(fileDiff),
        })),
      );
  const testFileCount = allTreeFiles.filter((file) => isTestChangedFile(file.path)).length;
  const requestedPath = treeFocus?.path ?? selectedFilePath;
  // A file requested from outside the panel stays listed while tests are hidden.
  const treeFiles = hideTestFiles
    ? allTreeFiles.filter((file) => file.path === requestedPath || !isTestChangedFile(file.path))
    : allTreeFiles;
  const treePaths = treeFiles.map((file) => file.path);
  const selectedPath = resolveDiffPanelSelectedPath({
    paths: treePaths,
    requestedPath,
    previousPath: previousSelectedPath,
  });
  // The last shown file stays selected when the requested one leaves the list.
  if (selectedPath !== null && selectedPath !== previousSelectedPath) {
    setPreviousSelectedPath(selectedPath);
  }
  const selectedGitFile =
    !isPatchSelection && selectedGitSource && selectedPath
      ? selectedGitSource.manifest.find((file) => file.path === selectedPath)
      : undefined;
  const showBinaryGitFile = selectedGitFile?.binary === true;
  // Git sends no patch for an image, so show the file itself when the working tree holds the
  // version being reviewed: an uncommitted change, or a branch change with no uncommitted edit.
  const binaryImagePath = (() => {
    if (
      !showBinaryGitFile ||
      !selectedGitFile ||
      selectedCommitOid !== null ||
      selectedGitFile.changeType === "deleted" ||
      !activeCwd ||
      !isWorkspaceImagePreviewPath(selectedGitFile.path)
    ) {
      return null;
    }
    if (
      selectedGitScope === "branch" &&
      workingTreeSource?.manifest.some((file) => file.path === selectedGitFile.path)
    ) {
      return null;
    }
    const workspacePath = resolveDiffPathForWorkspace({
      filePath: selectedGitFile.path,
      workspaceRoot: activeCwd,
      repositoryRoot: activeRepositoryRoot,
    });
    return workspacePath === null ? null : resolvePathLinkTarget(workspacePath, activeCwd);
  })();
  const binaryImageAsset =
    binaryImagePath !== null && threadRef && activeCwd
      ? workspaceAssetResource({
          kind: "workspace-file",
          threadRef,
          draft: false,
          workspaceRoot: activeCwd,
          absolutePath: binaryImagePath,
        })
      : null;
  const binaryImageResource =
    binaryImageAsset?._tag === "workspace-file" || binaryImageAsset?._tag === "media-file"
      ? binaryImageAsset
      : null;
  const displayedGitFile = gitFilePane.displayedFile;
  const gitRenderablePatch =
    isPatchSelection ||
    showBinaryGitFile ||
    displayedGitFile === null ||
    displayedGitFile.threadKey !== activeThreadRefreshKey ||
    displayedGitFile.sourceId !== selectedGitSource?.id
      ? null
      : displayedGitFile.renderablePatch;
  const renderablePatch = isPatchSelection ? turnRenderablePatch : gitRenderablePatch;
  const recordedToolCallFileCount =
    toolCallSelection && toolCallItem?.type === "file_change"
      ? (toolCallItem.changes?.length ?? 0)
      : 0;
  const omittedToolCallFiles =
    renderablePatch?.kind === "files"
      ? Math.max(0, recordedToolCallFileCount - renderablePatch.files.length)
      : 0;
  const previewCwd = selectedGitPreview.data?.cwd;
  const selectedGitFilePath = selectedGitFile?.path ?? null;
  const selectedGitFileOldPath = selectedGitFile?.oldPath ?? null;
  const selectedGitFileChangeType = selectedGitFile?.changeType;
  const selectedGitFileBinary = selectedGitFile?.binary === true;
  const selectedGitSourceId = selectedGitSource?.id ?? null;
  const selectedGitSourceKind = selectedGitSource?.kind;
  const selectedGitSourceBaseRef = selectedGitSource?.baseRef ?? null;
  const selectedGitSourceHeadRef = selectedGitSource?.headRef ?? null;
  const selectedGitSourceDiffHash = selectedGitSource?.diffHash ?? null;
  const environmentId = activeThread?.environmentId ?? null;
  const previewVersion = selectedGitPreview.data
    ? DateTime.toEpochMillis(selectedGitPreview.data.generatedAt)
    : 0;

  const gitFileCacheKey =
    isPatchSelection ||
    environmentId === null ||
    previewCwd === undefined ||
    selectedGitSourceId === null ||
    selectedGitSourceDiffHash === null ||
    selectedGitFilePath === null
      ? null
      : diffFileCacheKey({
          environmentId,
          cwd: previewCwd,
          sourceId: selectedGitSourceId,
          baseRef: selectedGitSourceBaseRef,
          headRef: selectedGitSourceHeadRef,
          diffHash: selectedGitSourceDiffHash,
          oldPath: selectedGitFileOldPath ?? selectedGitFilePath,
          newPath: selectedGitFilePath,
          ignoreWhitespace: diffIgnoreWhitespace,
          commitOid: selectedCommitOid,
          previewVersion,
          mutationId: workspaceMutationId,
        });
  const loadableGitFileCacheKey =
    selectedGitSourceKind === undefined || selectedGitFileChangeType === undefined
      ? null
      : gitFileCacheKey;
  // Everything that decides what the file pane shows; the load effect only fetches.
  const gitFileTargetKey =
    loadableGitFileCacheKey === null
      ? null
      : [
          selectedGitFileBinary ? "binary" : "text",
          selectedGitFileChangeType,
          selectedGitSourceKind,
          activeThreadRefreshKey ?? "",
          loadableGitFileCacheKey,
        ].join("\0");
  if (shownGitFileTargetKey !== gitFileTargetKey) {
    setShownGitFileTargetKey(gitFileTargetKey);
    const cached =
      loadableGitFileCacheKey === null || selectedGitFileBinary
        ? undefined
        : gitFileCache.get(loadableGitFileCacheKey);
    if (loadableGitFileCacheKey === null) {
      setGitFilePane((current) =>
        current.loadingPath === null && current.fileError === null
          ? current
          : { ...current, loadingPath: null, fileError: null },
      );
    } else if (selectedGitFileBinary) {
      setGitFilePane({ displayedFile: null, loadingPath: null, fileError: null });
    } else if (cached && selectedGitSourceId !== null && selectedGitSourceDiffHash !== null) {
      setGitFilePane({
        displayedFile: {
          ...cached,
          threadKey: activeThreadRefreshKey,
          sourceId: selectedGitSourceId,
          diffHash: selectedGitSourceDiffHash,
        },
        loadingPath: null,
        fileError: null,
      });
    } else {
      setGitFilePane((current) => ({
        ...current,
        loadingPath: selectedGitFilePath,
        fileError: null,
      }));
    }
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the selected file patch and contents from the server and drops stale responses
  useEffect(() => {
    if (
      environmentId === null ||
      previewCwd === undefined ||
      selectedGitSourceId === null ||
      selectedGitSourceKind === undefined ||
      selectedGitSourceDiffHash === null ||
      selectedGitFilePath === null ||
      selectedGitFileChangeType === undefined ||
      loadableGitFileCacheKey === null ||
      selectedGitFileBinary ||
      gitFileCache.get(loadableGitFileCacheKey) !== undefined
    ) {
      gitFileLoadRequestIdRef.current += 1;
      return;
    }

    const requestId = ++gitFileLoadRequestIdRef.current;
    const cacheKey = loadableGitFileCacheKey;
    const newPath = selectedGitFilePath;
    const oldPath = selectedGitFileOldPath ?? selectedGitFilePath;
    const sourceId = selectedGitSourceId;
    const sourceDiffHash = selectedGitSourceDiffHash;
    const threadKey = activeThreadRefreshKey;
    const sharedInput = {
      cwd: previewCwd,
      sourceKind: selectedGitSourceKind,
      ...(selectedCommitOid ? { comparisonMode: "direct" as const } : {}),
      changeType: selectedGitFileChangeType,
      baseRef: selectedGitSourceBaseRef,
      headRef: selectedGitSourceHeadRef,
      oldPath,
      newPath,
    };

    void (async () => {
      const [patchSettled, contentsSettled] = await Promise.all([
        settleGitFileCommandResult(() =>
          getDiffFilePatch({
            environmentId,
            input: {
              ...sharedInput,
              ignoreWhitespace: diffIgnoreWhitespace,
            },
          }),
        ),
        settleGitFileCommandResult(() =>
          getDiffFileContents({
            environmentId,
            input: sharedInput,
          }),
        ),
      ]);
      const patch: GitFilePatchResult = patchSettled.ok
        ? { ok: true, diff: patchSettled.value.diff }
        : { ok: false, error: patchSettled.error };
      const contents: GitFileContentsResult = contentsSettled.ok
        ? {
            ok: true,
            oldContents: contentsSettled.value.oldContents,
            newContents: contentsSettled.value.newContents,
          }
        : { ok: false, error: contentsSettled.error };
      const resolved = resolveGitFileLoad({
        requestId,
        latestRequestId: gitFileLoadRequestIdRef.current,
        patch,
        contents,
      });
      if (resolved.status === "stale" || resolved.status === "pending") {
        return;
      }
      if (resolved.status === "error") {
        setGitFilePane((current) => ({
          ...current,
          loadingPath: null,
          fileError: resolved.error,
        }));
        return;
      }
      setGitFilePane({
        displayedFile: {
          threadKey,
          sourceId,
          diffHash: sourceDiffHash,
          ...gitFileCache.set(cacheKey, resolved),
        },
        loadingPath: null,
        fileError: null,
      });
    })();
  }, [
    activeThreadRefreshKey,
    diffIgnoreWhitespace,
    environmentId,
    getDiffFileContents,
    getDiffFilePatch,
    gitFileCache,
    gitFileLoadRequestIdRef,
    loadableGitFileCacheKey,
    previewCwd,
    selectedGitFileBinary,
    selectedGitFileChangeType,
    selectedGitFileOldPath,
    selectedGitFilePath,
    selectedGitSourceBaseRef,
    selectedGitSourceDiffHash,
    selectedGitSourceHeadRef,
    selectedGitSourceId,
    selectedGitSourceKind,
    selectedCommitOid,
  ]);

  const loadDiffFiles: FileDiffContentsLoader | undefined = (() => {
    if (
      isPatchSelection ||
      displayedGitFile === null ||
      selectedGitSource === undefined ||
      displayedGitFile.threadKey !== activeThreadRefreshKey ||
      displayedGitFile.sourceId !== selectedGitSource.id
    ) {
      return undefined;
    }
    const { diffHash, oldContents, newContents } = displayedGitFile;
    return async (fileDiff) => {
      const newPath = resolveFileDiffPath(fileDiff);
      const oldPath = fileDiff.prevName
        ? resolveFileDiffPath({ ...fileDiff, name: fileDiff.prevName })
        : newPath;
      const newFile = {
        name: newPath,
        contents: newContents,
        cacheKey: `${diffHash}:new:${newPath}`,
      };
      if (fileDiff.type === "rename-pure") {
        return { oldFile: null, newFile };
      }
      return {
        oldFile: {
          name: oldPath,
          contents: oldContents,
          cacheKey: `${diffHash}:old:${oldPath}`,
        },
        newFile,
      };
    };
  })();
  const codeViewFiles = (() => {
    if (!isPatchSelection) {
      if (!gitRenderablePatch || gitRenderablePatch.kind !== "files") {
        return [];
      }
      const fileDiff =
        gitRenderablePatch.files.find(
          (candidate) => resolveFileDiffPath(candidate) === selectedPath,
        ) ?? gitRenderablePatch.files[0];
      if (!fileDiff) {
        return [];
      }
      const filePath = resolveFileDiffPath(fileDiff);
      return [
        {
          fileDiff,
          filePath,
          fileKey: buildFileDiffRenderKey(fileDiff),
          fileVersion: buildFileDiffContentVersion(fileDiff),
          collapsed: false,
        },
      ];
    }
    if (selectedPath === null) {
      return [];
    }
    const fileDiff = renderableFiles.find(
      (candidate) => resolveFileDiffPath(candidate) === selectedPath,
    );
    if (!fileDiff) {
      return [];
    }
    return [
      {
        fileDiff,
        filePath: selectedPath,
        fileKey: buildFileDiffRenderKey(fileDiff),
        fileVersion: buildFileDiffContentVersion(fileDiff),
        collapsed: false,
      },
    ];
  })();
  const viewerIdentity = codeViewFiles[0]?.fileKey ?? "empty";
  // Each viewer gets its own ref, so the incoming and outgoing viewers can both stay mounted.
  const viewerRefKey = `${codeViewMountKey}\0${viewerIdentity}`;
  const [codeViewRefKey, setCodeViewRefKey] = useState(viewerRefKey);
  const [codeViewRef, setCodeViewRef] = useState(() => createRef<AnnotatableCodeViewHandle>());
  if (codeViewRefKey !== viewerRefKey) {
    setCodeViewRefKey(viewerRefKey);
    setCodeViewRef(createRef<AnnotatableCodeViewHandle>());
  }
  const diffFileKeys = codeViewFiles.map((file) => file.fileKey);
  const showFileTree = fileTreeVisible && (treeFiles.length > 0 || showCommitList);
  const focusedFile =
    selectedPath === null
      ? null
      : (codeViewFiles.find((file) => file.filePath === selectedPath) ?? null);
  const expandUnchanged =
    !isPatchSelection && loadDiffFiles != null
      ? true
      : shouldExpandUnchanged({
          canExpand: canExpandUnchanged({
            hasGitLoader: loadDiffFiles != null,
            isPatchSelection,
          }),
          focusedFileKey: focusedFile?.fileKey ?? null,
          collapsedFileKeys: EMPTY_COLLAPSED_DIFF_FILE_KEYS,
          fileKeys: diffFileKeys,
        });
  const focusedFileDiff = focusedFile?.fileDiff ?? codeViewFiles[0]?.fileDiff;
  const hunkScrollbarMarks = focusedFileDiff ? diffHunkScrollbarMarksForFile(focusedFileDiff) : [];
  const handleSelectTreeFile = (path: string) => {
    setTreeFocus((current) => ({
      path,
      requestId: (current?.requestId ?? 0) + 1,
    }));
  };
  const goToHunk = (
    fileDiff: (typeof codeViewFiles)[number]["fileDiff"],
    fileKey: string,
    step: number,
  ) => {
    const nextIndex = stepDiffHunkIndex(
      focusedHunkIndexes.get(fileKey) ?? 0,
      fileDiff.hunks.length,
      step,
    );
    setFocusedHunks({
      scopeKey: collapseScopeKey,
      indexes: new Map(focusedHunkIndexes).set(fileKey, nextIndex),
    });
    codeViewRef.current?.scrollTo(hunkScrollTarget(fileDiff, fileKey, nextIndex));
  };
  const diffLineStat = !isPatchSelection
    ? sumManifestDiffStats(selectedGitSource?.manifest ?? [])
    : getDiffLineStat(renderableFiles);
  const selectedDiffFileKey = focusedFile?.fileKey ?? null;
  const holdFileReveal = shouldHoldDiffFileReveal({
    selectedFileKey: selectedDiffFileKey,
    revealedFileKey: revealedFile?.fileKey ?? null,
    mountKey: codeViewMountKey,
    revealedMountKey: revealedFile?.mountKey ?? null,
  });

  const isSwitchingFile =
    holdFileReveal ||
    gitFilePane.loadingPath !== null ||
    codeViewFiles[0]?.filePath !== selectedPath;

  // Reads the latest file, loader, and viewer when a reveal runs, without re-running it for them.
  const revealFocusedFile = useEffectEvent(
    (request: { readonly mountKey: string; readonly treeFocusRequestId: number }) => {
      if (!focusedFile) return;
      const target = firstHunkScrollTarget(focusedFile.fileDiff, focusedFile.fileKey);
      const needsHydration = Boolean(expandUnchanged && loadDiffFiles);
      const revealed = { fileKey: focusedFile.fileKey, mountKey: request.mountKey };
      const viewerRef = codeViewRef;
      let cancelled = false;
      void revealFocusedDiffAfterHydration({
        fileDiff: focusedFile.fileDiff,
        needsHydration,
        isCancelled: () => cancelled,
        scroll: () => {
          viewerRef.current?.scrollTo(target);
          if (!cancelled) {
            setRevealedFile(revealed);
          }
        },
      });
      return () => {
        cancelled = true;
      };
    },
  );
  const focusedFileKey = focusedFile?.fileKey ?? null;
  // Choosing the same file again bumps the tree focus request, which reveals it again.
  const treeFocusRequestId = treeFocus?.requestId ?? 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the code viewer to the focused file after its diff DOM hydrates
  useEffect(() => {
    if (focusedFileKey === null) return;
    return revealFocusedFile({ mountKey: codeViewMountKey, treeFocusRequestId });
  }, [codeViewMountKey, focusedFileKey, treeFocusRequestId]);

  const openDiffFile = (filePath: string) => {
    openDiffFilePrimaryAction({
      threadRef,
      filePath,
      activeCwd,
      repositoryRoot: activeRepositoryRoot,
      openInEditor: (targetPath, options) => {
        void (async () => {
          const result = await openInPreferredEditor(targetPath, options);
          if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
            console.warn("Failed to open diff file in editor.", {
              operation: "open-diff-file",
              ...(threadRef
                ? {
                    environmentId: threadRef.environmentId,
                    threadId: threadRef.threadId,
                  }
                : {}),
              ...safeErrorLogAttributes(squashAtomCommandFailure(result)),
            });
          }
        })();
      },
    });
  };
  const selectTurn = (runId: RunId) => {
    if (!threadRef) return;
    useDiffPanelStore.getState().selectTurn(threadRef, runId);
  };
  const selectGitScope = (scope: "branch" | "unstaged") => {
    if (!threadRef) return;
    useDiffPanelStore.getState().selectGitScope(threadRef, scope);
  };
  const selectBranchBaseRef = (baseRef: string | null) => {
    if (!threadRef) return;
    useDiffPanelStore.getState().selectBranchBaseRef(threadRef, baseRef);
  };

  // The scope menu has two radio groups: the top-level one treats the latest
  // turn as "latest", while the turn sub-menu keys every turn by id so the
  // latest turn is also marked there. A selected commit leaves branch unmarked.
  const selectedTurnValue = selectedTurn ? `turn:${selectedTurn.runId}` : "";
  const selectedScopeValue =
    selectedTurnId === null
      ? selectedGitScope === "unstaged"
        ? "unstaged"
        : branchChangesSelected
          ? "branch"
          : ""
      : selectedTurn?.runId === latestTurn?.runId
        ? "latest"
        : selectedTurnValue;
  const selectScopeValue = (value: string) => {
    if (value === "unstaged" || value === "branch") {
      useDiffPanelStore.getState().setDefaultScope(value);
      selectGitScope(value);
    } else if (value === "latest") {
      useDiffPanelStore.getState().setDefaultScope("latest-turn");
      if (latestTurn) selectTurn(latestTurn.runId);
    } else {
      const turn = orderedTurnDiffSummaries.find((summary) => `turn:${summary.runId}` === value);
      if (turn) selectTurn(turn.runId);
    }
  };

  const headerRow = (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-3 [-webkit-app-region:no-drag]">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="xs" variant="secondary" />}
            className="max-w-full"
            aria-label={gt`Diff scope: ${{ scope: selectedScopeLabel }}`}
            data-workspace-focus-default
          >
            <span className="truncate">{selectedScopeLabel}</span>
            <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup value={selectedScopeValue} onValueChange={selectScopeValue}>
              <DropdownMenuRadioItem value="unstaged" closeOnClick>
                <span>
                  <T>Working tree</T>
                </span>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="branch" closeOnClick>
                <span>
                  <T>Branch changes</T>
                </span>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="latest" closeOnClick>
                <span>
                  <T>Latest turn</T>
                </span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            {orderedTurnDiffSummaries.length > 0 ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <T context="agent turn">Turn</T>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={selectedTurnValue}
                    onValueChange={selectScopeValue}
                  >
                    {orderedTurnDiffSummaries.map((summary) => {
                      const turnCount = summary.checkpointTurnCount;
                      return (
                        <DropdownMenuRadioItem
                          key={summary.runId}
                          value={`turn:${summary.runId}`}
                          closeOnClick
                        >
                          <span className="flex items-center gap-2">
                            <span>
                              <T>
                                Turn <Var>{turnCount}</Var>
                              </T>
                            </span>
                            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                              {formatShortTimestamp(summary.completedAt, settings.timestampFormat)}
                            </span>
                          </span>
                        </DropdownMenuRadioItem>
                      );
                    })}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {canSelectBranchBase && (
          <div
            className="flex min-w-0 max-w-full items-center gap-2 overflow-hidden text-xs text-muted-foreground"
            aria-label={gt`Comparing ${{ head: comparisonHeadRef }} against ${{ base: comparisonBaseRef }}`}
          >
            <Tooltip>
              <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" />}>
                <span className="min-w-0 max-w-48 truncate">{comparisonHeadRef}</span>
                <ArrowRightIcon className="size-3.5 shrink-0 opacity-70" />
              </TooltipTrigger>
              <TooltipPopup side="top">
                {`${comparisonHeadRef} → ${comparisonBaseRef}`}
              </TooltipPopup>
            </Tooltip>
            <Combobox
              items={baseRefItems}
              filteredItems={filteredBaseRefItems}
              value={selectedBaseRef ?? AUTOMATIC_BASE_REF}
              onOpenChange={(open) => {
                if (!open) setBaseRefQuery("");
              }}
              onValueChange={(value) => {
                if (!value) return;
                selectBranchBaseRef(value === AUTOMATIC_BASE_REF ? null : value);
              }}
              autoHighlight
            >
              <ComboboxTrigger
                render={<Button variant="ghost-muted" size="xs" />}
                className="min-w-0 max-w-48"
                aria-label={gt`Change comparison target. Currently ${{ base: comparisonBaseRef }}`}
              >
                <span className="min-w-0 truncate">{comparisonBaseRef}</span>
                <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
              </ComboboxTrigger>
              <ComboboxPopup
                align="start"
                className="w-72 min-w-0 max-w-[calc(100vw-1rem)] overflow-hidden"
              >
                <ComboboxSearchInput
                  placeholder={gt`Search refs...`}
                  value={baseRefQuery}
                  onChange={(event) => setBaseRefQuery(event.target.value)}
                />
                <div className="grid shrink-0 grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 border-b border-border/70 ps-3 pe-6.5 pt-2 pb-1.5 font-medium text-3xs text-muted-foreground uppercase tracking-wide">
                  <span aria-hidden="true" />
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center">
                    <span>
                      <T context="git branch">Branch</T>
                    </span>
                    <span className="text-right">
                      <T context="git remote">Remote</T>
                    </span>
                  </div>
                </div>
                <ComboboxEmpty>
                  <T>No matching refs.</T>
                </ComboboxEmpty>
                <ComboboxList className="max-h-64 min-w-0 overflow-x-hidden">
                  {(item: string) => {
                    if (item === AUTOMATIC_BASE_REF) {
                      return (
                        <ComboboxItem
                          key={AUTOMATIC_BASE_REF}
                          className="w-full min-w-0 grid-cols-[1rem_minmax(0,1fr)]"
                          value={AUTOMATIC_BASE_REF}
                        >
                          <span className="block min-w-0 truncate">
                            <T context="compare against the default base ref">Automatic</T>
                          </span>
                        </ComboboxItem>
                      );
                    }
                    const choice = baseRefChoiceByItem.get(item);
                    if (!choice) return null;
                    const hasBoth = choice.local !== null && choice.remote !== null;
                    const useRemote = choice.remote?.name === item;
                    return (
                      <ComboboxItem
                        key={choice.id}
                        className="w-full min-w-0 grid-cols-[1rem_minmax(0,1fr)]"
                        value={item}
                      >
                        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center overflow-hidden">
                          <span className="block min-w-0 truncate pe-2">{choice.label}</span>
                          {hasBoth ? (
                            <div
                              className="flex justify-end"
                              onClick={(event) => event.stopPropagation()}
                              onPointerDown={(event) => event.stopPropagation()}
                            >
                              <Switch
                                aria-label={gt`Use remote version of ${{ ref: choice.label }}`}
                                checked={useRemote}
                                className="[--thumb-size:--spacing(3)]"
                                onCheckedChange={(checked) => {
                                  const nextRef = checked
                                    ? choice.remote?.name
                                    : choice.local?.name;
                                  if (nextRef) selectBranchBaseRef(nextRef);
                                }}
                              />
                            </div>
                          ) : choice.remote ? (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <span className="flex justify-end text-muted-foreground">
                                    <CheckIcon
                                      role="img"
                                      aria-label={gt`Remote only`}
                                      className="size-3"
                                    />
                                  </span>
                                }
                              />
                              <TooltipPopup side="top">
                                <T>Remote only</T>
                              </TooltipPopup>
                            </Tooltip>
                          ) : null}
                        </div>
                      </ComboboxItem>
                    );
                  }}
                </ComboboxList>
              </ComboboxPopup>
            </Combobox>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
        {treeFiles.length > 0 && (
          <DiffStatLabel
            additions={diffLineStat.additions}
            deletions={diffLineStat.deletions}
            className="mr-1 text-2xs"
            layout="inline"
          />
        )}
        {canRefreshGitDiff && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={isRefreshingGitDiff ? gt`Refreshing diff` : gt`Refresh diff`}
                  onClick={() => {
                    refreshBranchDiffPreview();
                    if (selectedCommitOid) commitDiffPreview.refresh();
                  }}
                />
              }
            >
              <RefreshCwIcon className={cn("size-3.5", isRefreshingGitDiff && "animate-spin")} />
            </TooltipTrigger>
            <TooltipPopup side="top">
              {isRefreshingGitDiff ? gt`Refreshing diff…` : gt`Refresh diff`}
            </TooltipPopup>
          </Tooltip>
        )}
        {testFileCount > 0 && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  aria-label={gt`Hide test files`}
                  variant="ghost"
                  size="sm"
                  pressed={hideTestFiles}
                  onPressedChange={(pressed) => setHideTestFiles(Boolean(pressed))}
                />
              }
            >
              <FlaskConicalOffIcon className="size-3.5" />
            </TooltipTrigger>
            <TooltipPopup side="top">
              {hideTestFiles
                ? gt`{count, plural, one {Show ${{ count: testFileCount }} hidden test file} other {Show ${{ count: testFileCount }} hidden test files}}`
                : gt`Hide test files`}
            </TooltipPopup>
          </Tooltip>
        )}
        {(treeFiles.length > 0 || showCommitList) && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  aria-label={fileTreeVisible ? gt`Hide file tree` : gt`Show file tree`}
                  variant="ghost"
                  size="sm"
                  pressed={fileTreeVisible}
                  onPressedChange={(pressed) => setFileTreeVisible(Boolean(pressed))}
                />
              }
            >
              <PanelLeftIcon className="size-3.5" />
            </TooltipTrigger>
            <TooltipPopup side="top">
              {fileTreeVisible ? gt`Hide file tree` : gt`Show file tree`}
            </TooltipPopup>
          </Tooltip>
        )}
        <ToggleGroup
          aria-label={gt`Diff layout`}
          className="shrink-0"
          variant="segmented"
          value={[diffRenderMode]}
          onValueChange={(value) => {
            const next = value[0];
            if (next === "stacked" || next === "split") {
              setDiffRenderMode(next);
            }
          }}
        >
          <Toggle aria-label={gt`Stacked diff view`} value="stacked">
            <Rows3Icon className="size-3.5" />
          </Toggle>
          <Toggle aria-label={gt`Split diff view`} value="split">
            <Columns2Icon className="size-3.5" />
          </Toggle>
        </ToggleGroup>
        <Tooltip>
          <TooltipTrigger
            render={
              <Toggle
                aria-label={
                  wordWrap ? gt`Disable diff line wrapping` : gt`Enable diff line wrapping`
                }
                variant="ghost"
                size="sm"
                pressed={wordWrap}
                onPressedChange={(pressed) => {
                  setWordWrap(Boolean(pressed));
                }}
              />
            }
          >
            <TextWrapIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">
            {wordWrap ? gt`Disable line wrapping` : gt`Enable line wrapping`}
          </TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Toggle
                aria-label={
                  diffIgnoreWhitespace ? gt`Show whitespace changes` : gt`Hide whitespace changes`
                }
                variant="ghost"
                size="sm"
                pressed={diffIgnoreWhitespace}
                onPressedChange={(pressed) => {
                  setDiffIgnoreWhitespace(Boolean(pressed));
                }}
              />
            }
          >
            <PilcrowIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">
            {diffIgnoreWhitespace ? gt`Show whitespace changes` : gt`Hide whitespace changes`}
          </TooltipPopup>
        </Tooltip>
      </div>
    </>
  );

  return (
    <DiffPanelShell mode={mode} header={headerRow}>
      {!activeThread ? (
        <div className="flex flex-1 items-center justify-center px-5 text-center text-xs text-muted-foreground/70">
          <T>Select a thread to inspect turn diffs.</T>
        </div>
      ) : !isGitRepo && !toolCallSelection ? (
        <div className="flex flex-1 items-center justify-center px-5 text-center text-xs text-muted-foreground/70">
          <T>Turn diffs are unavailable because this project is not a git repository.</T>
        </div>
      ) : selectedTurnId !== null && orderedTurnDiffSummaries.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-5 text-center text-xs text-muted-foreground/70">
          <T>No completed turns yet.</T>
        </div>
      ) : !isPatchSelection && !canReadFiles ? (
        fileAccess.isPending ? (
          <DiffPanelLoadingState label={gt`Checking file access...`} />
        ) : (
          <div className="flex flex-1 items-center justify-center px-5 text-center text-xs text-muted-foreground/70">
            {fileAccess.error ?? gt`This connection cannot read local diffs.`}
          </div>
        )
      ) : (
        <>
          <div
            className={cn(
              "diff-panel-viewport flex min-h-0 min-w-0 flex-1 overflow-hidden",
              showFileTree ? "flex-row" : "flex-col",
            )}
          >
            {showFileTree ? (
              <DiffFileTreeColumn
                files={treeFiles}
                selectedPath={selectedPath}
                loadingPath={gitFilePane.loadingPath}
                resolvedTheme={resolvedTheme}
                filesTruncated={selectedGitSource?.truncated === true}
                onSelectFile={handleSelectTreeFile}
                commitList={
                  showCommitList
                    ? {
                        commits: branchCommits,
                        commitsTruncated: branchRangeSource?.commitsTruncated === true,
                        commitsError: branchRangeSource?.commitsError === true,
                        showUncommitted,
                        workingTreeSelected: selectedGitScope === "unstaged",
                        selectedCommitOid,
                        onSelectAllChanges: () => selectGitScope("branch"),
                        onSelectCommit: (oid) => {
                          if (!threadRef) return;
                          useDiffPanelStore.getState().selectCommit(threadRef, oid, null);
                        },
                        listIdentity: `${branchRangeSource?.diffHash ?? ""}:${branchRangeSource?.baseRef ?? ""}`,
                        timestampFormat: settings.timestampFormat,
                        onSelectUncommitted: () => selectGitScope("unstaged"),
                      }
                    : null
                }
              />
            ) : null}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {toolCallPreview?.truncated && (
                <p className="shrink-0 border-b border-border/70 bg-muted/40 px-3 py-1.5 text-2xs text-muted-foreground">
                  <T>This preview exceeds the size limit. Changes shown are incomplete.</T>
                </p>
              )}
              {omittedToolCallFiles > 0 && (
                <p className="shrink-0 border-b border-border/70 bg-muted/40 px-3 py-1.5 text-2xs text-muted-foreground">
                  {gt`This tool call changed ${{ recorded: recordedToolCallFileCount }} files. The recorded patch omits ${{ omitted: omittedToolCallFiles }} of them.`}
                </p>
              )}
              {(selectedPatchError && !renderablePatch) || gitFilePane.fileError ? (
                <div className="px-3">
                  {selectedPatchError && !renderablePatch && (
                    <p className="mb-2 text-2xs text-error/80">{selectedPatchError}</p>
                  )}
                  {gitFilePane.fileError ? (
                    <p className="mb-2 text-2xs text-error/80">{gitFilePane.fileError}</p>
                  ) : null}
                </div>
              ) : null}
              {binaryImageResource && threadRef && selectedGitFile ? (
                <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto scrollbar-gutter-both p-3">
                  <ChatMarkdownAssetImage
                    environmentId={threadRef.environmentId}
                    resource={binaryImageResource}
                    alt={selectedGitFile.path}
                    workspaceRoot={activeCwd}
                    // A binary change keeps the same manifest entry, so follow each diff fetch
                    // and Refresh re-reads the image too.
                    workspaceMutationId={`${workspaceMutationId ?? ""}:${branchDiffPreview.dataUpdatedAt}`}
                  />
                </div>
              ) : showBinaryGitFile ? (
                <div className="flex h-full items-center justify-center px-3 py-2 text-xs text-muted-foreground/70">
                  <p>
                    <T>Cannot preview binary file.</T>
                  </p>
                </div>
              ) : !renderablePatch && toolCallPreview && toolCallPreview.content.length > 0 ? (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-xs">
                  <p className="text-muted-foreground">
                    <T>The provider recorded file content without a diff.</T>
                  </p>
                  {toolCallPreview.content.map(({ label, text }) => (
                    <div key={label} className="space-y-1">
                      <p className="text-muted-foreground">{label}</p>
                      <pre
                        className={cn(
                          "overflow-auto font-mono text-2xs",
                          wordWrap && "whitespace-pre-wrap wrap-break-word",
                        )}
                      >
                        {text === "" ? gt`Empty content.` : text}
                      </pre>
                    </div>
                  ))}
                </div>
              ) : !renderablePatch ? (
                isLoadingSelectedPatch || gitFilePane.loadingPath !== null ? (
                  <DiffPanelLoadingState
                    label={
                      toolCallSelection
                        ? gt`Loading tool call diff...`
                        : selectedTurn
                          ? gt`Loading checkpoint diff...`
                          : selectedCommitOid
                            ? gt`Loading commit diff...`
                            : selectedGitScope === "unstaged"
                              ? gt`Loading working tree diff...`
                              : gt`Loading branch diff...`
                    }
                  />
                ) : isPatchSelection || hasNoNetChanges ? (
                  <div className="flex h-full items-center justify-center px-3 py-2 text-xs text-muted-foreground/70">
                    <p>
                      {hasNoNetChanges
                        ? gt`No net changes in this selection.`
                        : gt`No patch available for this selection.`}
                    </p>
                  </div>
                ) : null
              ) : renderablePatch.kind === "files" ? (
                <DiffFileTransition
                  key={codeViewMountKey}
                  identity={viewerIdentity}
                  ready={!holdFileReveal}
                  loadingPath={isSwitchingFile && !gitFilePane.fileError ? selectedPath : null}
                  disableInteraction={isSwitchingFile}
                >
                  <div
                    className="relative flex min-h-0 flex-1 flex-col"
                    onClickCapture={(event) => {
                      const composedPath = event.nativeEvent.composedPath?.() ?? [];
                      for (const node of composedPath) {
                        if (!isElementOfAnyWindow(node)) continue;
                        if (node.matches("button, a")) {
                          return;
                        }
                      }
                      const title = composedPath.find(
                        (node): node is Element =>
                          isElementOfAnyWindow(node) && node.hasAttribute("data-title"),
                      );
                      const filePath = title?.textContent;
                      // The filename remains the explicit "open in editor" affordance.
                      if (filePath) {
                        openDiffFile(filePath);
                      }
                    }}
                    onContextMenuCapture={(event) => {
                      const composedPath = event.nativeEvent.composedPath?.() ?? [];
                      const title = composedPath.find(
                        (node): node is Element =>
                          isElementOfAnyWindow(node) && node.hasAttribute("data-title"),
                      );
                      const filePath = title?.textContent;
                      if (!filePath) return;
                      event.preventDefault();
                      onFileContextMenu(
                        {
                          environmentId: activeThread?.environmentId ?? null,
                          filePath,
                          workspaceRoot: activeCwd,
                          repositoryRoot: activeRepositoryRoot,
                        },
                        event,
                      );
                    }}
                  >
                    <AnnotatableCodeView
                      key={collapseScopeKey ?? reviewSectionId}
                      viewerRef={codeViewRef}
                      codeViewKey={codeViewMountKey}
                      className="diff-render-surface h-full min-h-0 overflow-auto"
                      files={codeViewFiles}
                      pendingFiles={NO_PENDING_DIFF_FILES}
                      sectionId={reviewSectionId}
                      sectionTitle={reviewSectionTitle}
                      composerDraftTarget={composerDraftTarget}
                      renderHeaderPrefix={() => null}
                      renderHeaderFilenameSuffix={(fileDiff) => (
                        <span data-diff-copy-path className="inline-flex">
                          <DiffFilePathCopyButton
                            filePath={resolveFileDiffPath(fileDiff)}
                            workspaceRoot={activeCwd}
                          />
                        </span>
                      )}
                      // Files never collapse in this panel.
                      onFileCollapsedChange={() => {}}
                      unsafeCSSExtra={DIFF_PANEL_UNSAFE_CSS}
                      renderHeaderMetadata={(fileDiff, fileKey, collapsed) => {
                        if (
                          !shouldRenderDiffHunkNav({
                            collapsed,
                            hunkCount: fileDiff.hunks.length,
                          })
                        ) {
                          return null;
                        }
                        return (
                          <DiffHunkNav
                            hunkIndex={stepDiffHunkIndex(
                              focusedHunkIndexes.get(fileKey) ?? 0,
                              fileDiff.hunks.length,
                              0,
                            )}
                            hunkCount={fileDiff.hunks.length}
                            onPrevious={() => goToHunk(fileDiff, fileKey, -1)}
                            onNext={() => goToHunk(fileDiff, fileKey, 1)}
                          />
                        );
                      }}
                      options={{
                        diffStyle: diffRenderMode === "split" ? "split" : "unified",
                        lineDiffType: "none",
                        overflow: wordWrap ? "wrap" : "scroll",
                        theme: diffThemeName,
                        themeType: resolvedTheme as DiffThemeType,
                        stickyHeaders: true,
                        ...(loadDiffFiles ? { loadDiffFiles } : {}),
                        expandUnchanged,
                      }}
                    />
                    <DiffHunkScrollbarMarks marks={hunkScrollbarMarks} />
                  </div>
                </DiffFileTransition>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto p-2">
                  <div className="space-y-2">
                    <p className="text-2xs text-muted-foreground/75">{renderablePatch.reason}</p>
                    <pre
                      className={cn(
                        "max-h-[72vh] rounded-md border border-border/70 bg-background/70 p-3 font-mono text-2xs leading-relaxed text-muted-foreground/90",
                        wordWrap
                          ? "overflow-auto whitespace-pre-wrap wrap-break-word"
                          : "overflow-auto",
                      )}
                    >
                      {renderablePatch.text}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </DiffPanelShell>
  );
}

function gitFileLoadErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }
  return m(msg`Failed to load file diff.`);
}

async function settleGitFileCommandResult<A, E>(
  execute: () => Promise<AtomCommandResult<A, E>>,
): Promise<
  { readonly ok: true; readonly value: A } | { readonly ok: false; readonly error: string }
> {
  try {
    const result = await execute();
    if (result._tag === "Success") {
      return { ok: true, value: result.value };
    }
    return { ok: false, error: gitFileLoadErrorMessage(squashAtomCommandFailure(result)) };
  } catch (error) {
    return { ok: false, error: gitFileLoadErrorMessage(error) };
  }
}
