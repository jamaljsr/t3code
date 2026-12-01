import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { DiffHunkNav } from "./DiffHunkNav";

function button(container: HTMLElement, label: string) {
  return container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
}

describe("DiffHunkNav", () => {
  it("hides when the file has only one hunk", async () => {
    await using screen = await render(
      <DiffHunkNav hunkIndex={0} hunkCount={1} onPrevious={() => {}} onNext={() => {}} />,
    );
    expect(screen.container.innerHTML).toBe("");
  });

  it("shows a 1-based hunk count and disables the first-hunk previous button", async () => {
    await using screen = await render(
      <DiffHunkNav hunkIndex={0} hunkCount={3} onPrevious={() => {}} onNext={() => {}} />,
    );
    expect(screen.container.textContent).toContain("1 of 3");
    expect(button(screen.container, "Previous hunk")?.disabled).toBe(true);
    expect(button(screen.container, "Next hunk")?.disabled).toBe(false);
  });

  it("disables next on the last hunk", async () => {
    await using screen = await render(
      <DiffHunkNav hunkIndex={2} hunkCount={3} onPrevious={() => {}} onNext={() => {}} />,
    );
    expect(screen.container.textContent).toContain("3 of 3");
    expect(button(screen.container, "Next hunk")?.disabled).toBe(true);
    expect(button(screen.container, "Previous hunk")?.disabled).toBe(false);
  });
});
