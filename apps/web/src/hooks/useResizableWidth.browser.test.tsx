import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../test/render";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "./useResizableWidth";

const STORAGE_KEY = "test:responsive-panel-width";

const LAST_USED_KEY = "test:responsive-panel-width:last-used";

function Panel({
  defaultWidth,
  storageKey = STORAGE_KEY,
  lastUsedStorageKey,
}: {
  defaultWidth: number;
  storageKey?: string;
  lastUsedStorageKey?: string;
}) {
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey,
    ...(lastUsedStorageKey === undefined ? {} : { lastUsedStorageKey }),
    defaultWidth,
    minWidth: 160,
    maxWidth: 560,
    edge: "left",
  });
  return (
    <>
      <button onClick={() => setWidth(350)}>{width}</button>
      <div role="separator" style={{ width: 8, height: 40 }} {...handlers} />
    </>
  );
}

describe("useResizableWidth", () => {
  it("follows a responsive default until the user saves a width", async () => {
    const previous = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    try {
      // This hook only needs browser storage and React; no navigation is involved.
      await using screen = await render(<Panel defaultWidth={320} />, { router: false });
      expect(screen.container.textContent).toBe("320");
      await screen.rerender(<Panel defaultWidth={200} />);
      expect(screen.container.textContent).toBe("200");

      await act(() => screen.container.querySelector("button")!.click());
      await screen.rerender(<Panel defaultWidth={180} />);
      expect(screen.container.textContent).toBe("350");

      await screen.unmount();
      await using restored = await render(<Panel defaultWidth={200} />, { router: false });
      expect(restored.container.textContent).toBe("350");
    } finally {
      if (previous === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previous);
    }
  });

  it("keeps the default responsive after a stationary click and persists an actual drag", async () => {
    const previous = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    try {
      // This hook only needs browser storage and React; no navigation is involved.
      await using screen = await render(<Panel defaultWidth={240} />, { router: false });
      await screen.getByRole("separator").click();
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      await screen.rerender(<Panel defaultWidth={256} />);
      expect(screen.container.textContent).toBe("256");

      const handle = screen.container.querySelector<HTMLElement>('[role="separator"]')!;
      // Synthetic drag events have no active browser pointer to capture.
      using _capture = vi.spyOn(handle, "setPointerCapture").mockImplementation(() => {});
      const pointer = { bubbles: true, pointerId: 1, button: 0 };
      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 500 }));
      });
      await screen.rerender(<Panel defaultWidth={280} />);
      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 500 }));
      });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(screen.container.style.getPropertyValue(RESIZABLE_WIDTH_PROPERTY)).toBe("280px");

      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 500 }));
        handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 450 }));
      });
      expect(localStorage.getItem(STORAGE_KEY)).toBe("330");
      await screen.rerender(<Panel defaultWidth={200} />);
      expect(screen.container.textContent).toBe("330");
    } finally {
      if (previous === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previous);
    }
  });

  it("starts a key with no saved width at the last width saved under another key", async () => {
    const keys = ["test:panel-a", "test:panel-b", LAST_USED_KEY];
    const previous = keys.map((key) => localStorage.getItem(key));
    for (const key of keys) localStorage.removeItem(key);
    try {
      const panel = (storageKey: string) => (
        <Panel defaultWidth={200} storageKey={storageKey} lastUsedStorageKey={LAST_USED_KEY} />
      );
      // This hook only needs browser storage and React; no navigation is involved.
      await using screen = await render(panel("test:panel-a"), { router: false });
      expect(screen.container.textContent).toBe("200");
      await act(() => screen.container.querySelector("button")!.click());
      expect(screen.container.textContent).toBe("350");

      await screen.rerender(panel("test:panel-b"));
      expect(screen.container.textContent).toBe("350");
      expect(localStorage.getItem("test:panel-b")).toBeNull();

      // A key keeps its own width once it has one, whatever was used last elsewhere.
      localStorage.setItem(LAST_USED_KEY, "500");
      await screen.rerender(panel("test:panel-a"));
      expect(screen.container.textContent).toBe("350");
    } finally {
      keys.forEach((key, index) => {
        const value = previous[index] ?? null;
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      });
    }
  });
});
