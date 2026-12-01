import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { ThreadDiffFileTree } from "./ThreadDiffFileTree";

const NESTED_FILES = [
  { path: "apps/web/src/index.ts", kind: "modified", additions: 2, deletions: 1 },
  { path: "apps/web/src/main.ts", kind: "modified", additions: 3, deletions: 0 },
];

describe("ThreadDiffFileTree", () => {
  it("hides nested files when folders start collapsed", async () => {
    await using screen = await render(
      <ThreadDiffFileTree
        files={NESTED_FILES}
        allDirectoriesExpanded={false}
        resolvedTheme="light"
        onSelectFile={() => {}}
      />,
    );
    const markup = screen.container.innerHTML;
    expect(markup).toContain("apps/web/src");
    expect(markup).not.toContain("index.ts");
    expect(markup).not.toContain("main.ts");
  });

  it("shows nested files when folders start expanded", async () => {
    await using screen = await render(
      <ThreadDiffFileTree
        files={NESTED_FILES}
        allDirectoriesExpanded
        resolvedTheme="light"
        onSelectFile={() => {}}
      />,
    );
    const markup = screen.container.innerHTML;
    expect(markup).toContain("apps/web/src");
    expect(markup).toContain("index.ts");
    expect(markup).toContain("main.ts");
  });

  it("marks the selected file", async () => {
    await using screen = await render(
      <ThreadDiffFileTree
        files={NESTED_FILES}
        allDirectoriesExpanded
        resolvedTheme="light"
        selectedPath="apps/web/src/main.ts"
        onSelectFile={() => {}}
      />,
    );
    const markup = screen.container.innerHTML;
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain("main.ts");
  });

  it("shows a footer when the file list is truncated", async () => {
    await using screen = await render(
      <ThreadDiffFileTree
        files={NESTED_FILES}
        truncated
        resolvedTheme="light"
        onSelectFile={() => {}}
      />,
    );
    expect(screen.container.innerHTML).toContain("File list truncated");
  });

  it("marks only the loadingPath row as busy", async () => {
    await using screen = await render(
      <ThreadDiffFileTree
        files={NESTED_FILES}
        allDirectoriesExpanded
        resolvedTheme="light"
        selectedPath="apps/web/src/main.ts"
        loadingPath="apps/web/src/main.ts"
        onSelectFile={() => {}}
      />,
    );
    const markup = screen.container.innerHTML;
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("Loading");
    expect(markup.match(/aria-busy="true"/g)?.length).toBe(1);
  });
});
