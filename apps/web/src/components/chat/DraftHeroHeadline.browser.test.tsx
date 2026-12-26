import "~/index.css";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The draft route loads ChatView lazily; importing it here keeps its first transform out of the test's timeout.
import "~/components/ChatView";
import { isMacPlatform } from "~/lib/utils";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import {
  createLayoutState,
  selectFocusedPane,
  selectFocusedTab,
  selectFocusedWorkspace,
  decodePersistedLayoutState,
} from "~/layout/layoutModel";
import { useLayoutStore, saveLayoutNow } from "~/layout/layoutStore";
import {
  ENVIRONMENT_ID,
  PROJECT_ID,
  answerRpc,
  installFakeEnvironment,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { openApp } from "../../../test/openApp";

// The socket is the only fake layer.
vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

it("starting without a project moves focus to the newly mounted No project trigger", async () => {
  const scratchProjectId = ProjectId.make("project-scratch");
  using _environment = installFakeEnvironment([], {
    extraProjects: [{ id: scratchProjectId, title: "scratch" }],
    scratchWorkspaceRoot: "/workspace/scratch",
  });
  using _scratchRpc = answerRpc(WS_METHODS.projectsEnsureScratch, () =>
    Effect.succeed({ projectId: scratchProjectId }),
  );

  const emptyDraft = DraftId.make("draft-scratch-focus-empty");
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), emptyDraft);

  await using _app = await openApp(`/draft/${emptyDraft}`);

  const startScratchButton = page.getByRole("button", { name: "or start without a project" });
  await expect.element(startScratchButton).toBeVisible();
  startScratchButton.element().focus();
  await userEvent.keyboard("{Enter}");

  await expect
    .element(page.getByRole("heading", { name: "What should we work on?" }))
    .toBeVisible();
  await vi.waitFor(() => {
    const trigger = document.querySelector<HTMLElement>("[data-draft-project-trigger]");
    expect(trigger?.textContent).toBe("No project");
    expect(document.activeElement).toBe(trigger);
  });
  await expect.element(page.getByRole("combobox", { name: "No project" })).toHaveFocus();
});

it("lays a right-to-left project name out right to left in the project tooltip", async () => {
  const rtlProjectId = ProjectId.make("project-rtl");
  const projectTitle = "مشروع لوحة التحكم الرئيسية (النسخة 2)";
  using _environment = installFakeEnvironment([], {
    extraProjects: [{ id: rtlProjectId, title: projectTitle }],
  });

  const draftId = DraftId.make("draft-rtl-project-tooltip");
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, rtlProjectId), draftId);

  await using _app = await openApp(`/draft/${draftId}`);

  const trigger = page.getByRole("combobox", { name: projectTitle });
  await expect.element(trigger).toBeVisible();
  await trigger.hover();

  const tooltip = page.getByText(projectTitle, { exact: true }).last();
  await vi.waitFor(() => {
    expect(tooltip.element().closest("[data-slot='tooltip-popup']")).not.toBeNull();
  });
  expect(tooltip.element().closest("[dir]")?.getAttribute("dir")).toBe("rtl");
});

it("focuses the current project and replaces only the launcher when starting in another project", async () => {
  const otherProject = ProjectId.make("project-two");
  using _environment = installFakeEnvironment([], {
    extraProjects: [{ id: otherProject, title: "second" }],
  });
  const original = useLayoutStore.getState().layout;
  const tourKey = "t3code:layout-tour:v1";
  const tour = localStorage.getItem(tourKey);
  localStorage.setItem(tourKey, "true");
  useLayoutStore.setState({ layout: createLayoutState() });
  try {
    const draftId = DraftId.make("first-draft");
    useComposerDraftStore
      .getState()
      .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), draftId);
    await using _app = await openApp(`/draft/${draftId}`);
    await expect.element(page.getByRole("combobox", { name: "render" })).toBeVisible();
    const layout = () => useLayoutStore.getState().layout;
    const first = selectFocusedTab(layout());
    expect(first?.content).toMatchObject({ kind: "chat", target: { kind: "draft", draftId } });
    await userEvent.click(page.getByRole("button", { name: "New tab", exact: true }));
    const launcher = page.getByRole("list", { name: "New tab" });
    await expect.element(launcher.getByRole("button", { name: /render/ })).toHaveFocus();
    const second = selectFocusedTab(layout());
    expect(second?.content.kind).toBe("launcher");
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(launcher.getByRole("button", { name: /second/ })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("combobox", { name: "second" })).toBeVisible();
    expect(selectFocusedPane(layout())?.tabs.map((tab) => tab.id)).toEqual([first?.id, second?.id]);
    const next = selectFocusedTab(layout());
    expect(next?.id).toBe(second?.id);
    expect(next?.content).toMatchObject({ kind: "chat", target: { kind: "draft" } });
  } finally {
    useLayoutStore.setState({ layout: original });
    if (tour === null) localStorage.removeItem(tourKey);
    else localStorage.setItem(tourKey, tour);
  }
});

it("preserves both project drafts when focus moves between columns and the layout reloads", async () => {
  await page.viewport(1440, 860);
  const otherProject = ProjectId.make("column-two");
  using _environment = installFakeEnvironment([], {
    extraProjects: [{ id: otherProject, title: "second" }],
  });
  const original = useLayoutStore.getState().layout;
  const tourKey = "t3code:layout-tour:v1";
  const tour = localStorage.getItem(tourKey);
  localStorage.setItem(tourKey, "true");
  useLayoutStore.setState({ layout: createLayoutState() });
  try {
    const draftId = DraftId.make("left-draft");
    useComposerDraftStore
      .getState()
      .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), draftId);
    await using _app = await openApp(`/draft/${draftId}`);
    const left = page.getByRole("combobox", { name: "render" });
    await expect.element(left).toBeVisible();
    const layout = () => useLayoutStore.getState().layout;
    const first = selectFocusedTab(layout())!;
    const mac = isMacPlatform(navigator.platform);
    const split = new KeyboardEvent("keydown", {
      key: "\\",
      code: "Backslash",
      ctrlKey: !mac,
      metaKey: mac,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement?.dispatchEvent(split);
    expect(split.defaultPrevented).toBe(true);
    const launcher = page.getByRole("list", { name: "New tab" });
    await expect.element(launcher.getByRole("button", { name: /second/ })).toBeVisible();
    await userEvent.click(launcher.getByRole("button", { name: /second/ }));
    const right = page.getByRole("combobox", { name: "second" });
    await expect.element(right).toBeVisible();
    await expect.element(left).toBeVisible();
    const second = selectFocusedTab(layout())!;
    expect(second.content).toMatchObject({ kind: "chat", target: { kind: "draft" } });
    expect(second.id).not.toBe(first.id);
    const columns = selectFocusedWorkspace(layout()).columns;
    expect(columns.map((col) => col.panes[0]?.activeTabId)).toEqual([first.id, second.id]);
    const leftBounds = left.element().getBoundingClientRect();
    await vi.waitFor(() =>
      expect(right.element().getBoundingClientRect().left).toBeGreaterThan(leftBounds.right),
    );
    await userEvent.click(left);
    await vi.waitFor(() => expect(selectFocusedTab(layout())?.id).toBe(first.id));
    await userEvent.keyboard("{Escape}");
    saveLayoutNow();
    const saved = JSON.parse(localStorage.getItem("t3code:layout-state:v2")!);
    const restored = decodePersistedLayoutState(saved.state.layout);
    expect(selectFocusedTab(restored)?.id).toBe(first.id);
    expect(selectFocusedWorkspace(restored).columns).toEqual(columns);
  } finally {
    useLayoutStore.setState({ layout: original });
    if (tour === null) localStorage.removeItem(tourKey);
    else localStorage.setItem(tourKey, tour);
  }
});
