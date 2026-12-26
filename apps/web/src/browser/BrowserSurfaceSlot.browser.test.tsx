import "~/index.css";

import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { RightPanelSheet } from "../components/RightPanelSheet";
import { BrowserSurfaceSlot } from "./BrowserSurfaceSlot";
import { kickBrowserSurfaceTracking } from "./browserSurfaceTracking";
import {
  browserSurfaceElementId,
  syncBrowserSurfaceWrapper,
  useBrowserSurfaceStore,
} from "./browserSurfaceStore";

it("presents a webview in the right panel sheet above the sheet, and its overlays above the webview", async () => {
  const onFind = vi.fn();
  const onClose = vi.fn();
  await using _screen = await render(
    <RightPanelSheet open animationDurationMs={0} onClose={onClose}>
      <BrowserSurfaceSlot tabId="sheet-tab" visible className="h-40 w-40">
        <button type="button" className="pointer-events-auto" onClick={onFind}>
          Find in page
        </button>
      </BrowserSurfaceSlot>
    </RightPanelSheet>,
  );
  const sheet = document.querySelector('[data-slot="sheet-viewport"]');
  const sheetZIndex = Number(getComputedStyle(sheet!).zIndex);
  const webviewZIndex = useBrowserSurfaceStore.getState().byTabId["sheet-tab"]?.zIndex ?? 0;

  expect(sheetZIndex).toBe(46);
  expect(webviewZIndex).toBeGreaterThan(sheetZIndex);
  // The sheet aria-hides the webview's fixed layer, so the slot must own it for screen readers.
  expect(sheet!.querySelector("[data-browser-surface-slot]")?.getAttribute("aria-owns")).toBe(
    browserSurfaceElementId("sheet-tab"),
  );

  const find = page.getByRole("button", { name: "Find in page" });
  await expect.element(find).toBeVisible();
  const layer = find.element().closest<HTMLElement>("[data-browser-surface-overlay]");
  expect(Number(layer && getComputedStyle(layer).zIndex)).toBeGreaterThan(webviewZIndex);

  await find.click();
  expect(onFind).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
});

it("moves a browser with its pane without changing the page size or taking input in overview", async () => {
  const tabId = "moving-tab";
  await using screen = await render(
    <div data-testid="pane" style={{ transformOrigin: "0 0" }}>
      <BrowserSurfaceSlot tabId={tabId} visible className="h-40 w-40" />
    </div>,
  );
  const pane = screen.container.querySelector<HTMLElement>('[data-testid="pane"]')!;
  const slot = pane.querySelector<HTMLElement>("[data-browser-surface-slot]")!;
  const wrapper = document.createElement("div");
  syncBrowserSurfaceWrapper(tabId, wrapper, true);
  try {
    const initial = useBrowserSurfaceStore.getState().byTabId[tabId]?.rect;
    expect(initial?.width).toBeGreaterThan(0);
    pane.style.transform = "translate(32px, 12px) scale(0.5)";
    pane.setAttribute("aria-hidden", "true");
    kickBrowserSurfaceTracking({ now: true });

    const placement = new DOMMatrix(wrapper.style.transform);
    expect(placement.a).toBeCloseTo(0.5);
    expect(placement.e).toBeCloseTo(slot.getBoundingClientRect().x);
    expect(placement.f).toBeCloseTo(slot.getBoundingClientRect().y);
    expect(wrapper.style.pointerEvents).toBe("none");
    expect(useBrowserSurfaceStore.getState().byTabId[tabId]?.rect?.width).toBe(initial?.width);

    pane.removeAttribute("aria-hidden");
    kickBrowserSurfaceTracking({ now: true });
    expect(wrapper.style.pointerEvents).toBe("auto");
  } finally {
    syncBrowserSurfaceWrapper(tabId, null, false);
  }
});
