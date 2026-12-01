import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { DiffCommitList, type DiffCommitListCommit } from "./DiffCommitList";

const COMMIT: DiffCommitListCommit = {
  oid: "0123456789abcdef0123456789abcdef01234567",
  subject: "add the tree",
  body: "Full description.",
  authorName: "Ada",
  committedAt: "2026-08-14T12:00:00.000Z",
};

const EMPTY_BODY: DiffCommitListCommit = {
  ...COMMIT,
  oid: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  body: "   ",
};

function renderList(
  overrides: Partial<{
    commits: DiffCommitListCommit[];
    commitsTruncated: boolean;
    commitsError: boolean;
    showUncommitted: boolean;
    workingTreeSelected: boolean;
    expandedOids: ReadonlySet<string>;
  }> = {},
) {
  return render(
    <DiffCommitList
      commits={[COMMIT]}
      commitsTruncated={false}
      commitsError={false}
      showUncommitted={false}
      workingTreeSelected={false}
      selectedCommitOid={null}
      onSelectCommit={() => {}}
      onSelectAllChanges={() => {}}
      timestampFormat="24-hour"
      onSelectUncommitted={() => {}}
      {...overrides}
    />,
  );
}

describe("DiffCommitList", () => {
  it("renders nothing when there is nothing to show", async () => {
    await using screen = await renderList({
      commits: [],
      showUncommitted: false,
      commitsError: false,
    });
    expect(screen.container.innerHTML).toBe("");
  });

  it("shows the subject and short oid, and hides the body until expanded", async () => {
    await using screen = await renderList();
    const markup = screen.container.innerHTML;
    expect(markup).toContain("add the tree");
    expect(markup).toContain("0123456");
    expect(markup).toContain("Ada");
    expect(markup).not.toContain("Full description.");
  });

  it("shows the body when the oid is expanded and skips empty bodies", async () => {
    await using expanded = await renderList({ expandedOids: new Set([COMMIT.oid]) });
    expect(expanded.container.innerHTML).toContain("Full description.");
    await using empty = await renderList({
      commits: [EMPTY_BODY],
      expandedOids: new Set([EMPTY_BODY.oid]),
    });
    expect(empty.container.innerHTML).not.toContain("Full description.");
    expect(empty.container.innerHTML).not.toMatch(/data-commit-body/);
  });

  it("highlights Uncommitted when the working tree is selected", async () => {
    await using screen = await renderList({
      commits: [],
      showUncommitted: true,
      workingTreeSelected: true,
    });
    const markup = screen.container.innerHTML;
    expect(markup).toContain("Uncommitted");
    expect(markup).toContain('aria-current="true"');
  });

  it("shows the load-error line and truncated footer", async () => {
    await using screen = await renderList({
      commits: [COMMIT],
      commitsError: true,
      commitsTruncated: true,
    });
    const markup = screen.container.innerHTML;
    expect(markup).toContain("Couldn’t load commits");
    expect(markup).toContain("Showing latest 100 commits");
  });
});
