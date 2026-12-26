import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { useSideChat } from "./chat/useSideChat";
import { threadEnvironment } from "../state/threads";
import { DEFAULT_RUNTIME_MODE } from "../types";
/** Resolve surface context independently of ChatView so tabs remain usable after the chat closes,
 * and report when their thread is gone. */
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { getMessages, mSource as m, msg, T, useGT } from "gt-react";
import {
  AuthOrchestrationOperateScope,
  AuthPreviewOperateScope,
  AuthTerminalOperateScope,
  AuthTerminalReadScope,
} from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { IssueTrackerKind } from "@t3tools/contracts/issue";
import type { PreviewAnnotationPayload } from "@t3tools/contracts/ipc";
import type { PreviewSessionSnapshot } from "@t3tools/contracts/preview";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { orchestrationV2WorktreePending } from "@t3tools/shared/orchestrationV2ThreadError";
import { projectScriptCwd, resolveProjectScripts } from "@t3tools/shared/projectScripts";
import { resolveTerminalSessionLabel } from "@t3tools/shared/terminalLabelsCopy";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";
import { Unlink2Icon } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

import { isBrowserSettingsReadError } from "../browser/openFileInPreview";
import { type ComposerImageAttachment, useComposerDraftStore } from "../composerDraftStore";
import { useDiffPanelStore } from "../diffPanelStore";
import { isElectron } from "../env";
import { getClientSettings, useEnvironmentSettings } from "../hooks/useSettings";
import { useLayoutPane } from "../layout/layoutPaneContext";
import {
  LayoutPaneTabStrip,
  LayoutPaneTab,
  LayoutNewTabButton,
  useLayoutPaneTabs,
} from "../layout/PaneTabs";
import { PaneNotch, PANE_BODY_UNDER_HEADER_CLASS } from "./PaneNotch";
import type { LauncherSurfaceKind } from "./SurfaceLauncher";
import { THREAD_TERMINAL_SURFACE_ID } from "../layout/layoutModel";
import { terminalTabTitle } from "../layout/surfaceTabLabels";
import {
  useThreadChatBridge,
  useThreadChatBridgeStore,
  waitForThreadChatSendReady,
} from "../layout/threadSurfaceBridge";
import { showThreadChatBeside } from "../layout/openRules";
import { openLayoutSurfaceAt } from "../layout/surfaceSync";
import { shortcutLabelForCommand } from "../keybindings";
import { readLocalApi } from "../localApi";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { browserMiniPlayerSource } from "../previewMiniPlayerStore";
import {
  isPreviewSupportedInRuntime,
  readThreadPreviewState,
  setActivePreviewTab,
} from "../previewStateStore";
import {
  selectActiveRightPanelSurface,
  selectThreadRightPanelState,
  useRightPanelStore,
  type RightPanelSurface,
} from "../rightPanelStore";
import {
  filterNonRolledBackSubagentShells,
  hasAnyThreadSubagents,
  partitionProjectionSubagents,
} from "@t3tools/client-runtime/state/thread-subagents";
import {
  readThreadShell,
  useAllEnvironmentShellsBootstrapped,
  useDescendantSubagentShells,
  useEnvironmentSupportsServerBrowser,
  useProject,
  useServerConfigs,
  useQuietThreadShell,
  useQuietThreadProjection,
} from "../state/entities";
import { deviceEnvironment } from "../state/device";
import { previewEnvironment } from "../state/preview";
import { primaryServerKeybindingsAtom, serverEnvironment } from "../state/server";
import { readEnvironmentScope, useEnvironmentScope, environmentSession } from "../state/session";
import { useThreadTerminalActions } from "./terminal/useThreadTerminalActions";
import { knownTerminalSessionsAtom } from "../state/terminalSessions";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useEnvironmentQuery } from "../state/query";
import { focusActivePanelTerminal, focusTerminal } from "../lib/terminalFocus";
import { useOpenSurfaceInMainView } from "../hooks/useOpenSurfaceInMainView";
import type { TerminalContextSelection } from "../lib/terminalContext";
import { useAtomCommand } from "../state/use-atom-command";
import { vcsEnvironment } from "../state/vcs";
import {
  isThreadlessSurfacesRef,
  threadlessSurfacesProjectRef,
  useThreadlessHome,
} from "../threadlessSurfaces";
import { findProjectForChangeRequest } from "@t3tools/client-runtime/change-request-links";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { MAX_TERMINALS_PER_GROUP } from "../types";
import { agentControlledBrowserCloseConfirmation } from "./ChatView.logic";
import { FileSurfaceFailure } from "./files/fileSurfaceChrome";
import { addBrowserSurface } from "./preview/addBrowserSurface";
import { floatPanelSurfaceOnClose } from "./preview/agentOpenedPreviews";
import { closePreviewSession } from "./preview/closePreviewSession";
import { getConfiguredPreviewUrls } from "./preview/previewEmptyStateLogic";
import { PullRequestDetailGhost } from "./pullRequest/PullRequestGhosts";
import { PullRequestsUnavailableState } from "./pullRequest/PullRequestsUnavailableState";
import { IssueDetailGhost } from "./issue/IssueDetailGhost";
import { IssueGlyph } from "./issue/issuePresentation";
import {
  pullRequestPanelContext,
  threadPullRequestPanelTarget,
} from "./pullRequest/pullRequestDetail.logic";
import { trackRequiredChunkLoad } from "../lib/chunkReloadGuard";
import {
  IssueDetailPanel,
  loadPullRequestDetailPanel,
  ThreadPullRequestsPanel,
} from "./chat/rightPanelSurfacePreload";
import { useThreadPopout, threadPopoutWindow } from "../threadPopoutStore";
import { PoppedOutThreadState } from "./ThreadPopoutHost";
import {
  PersistentThreadTerminalDrawer,
  PersistentThreadTerminalPanel,
} from "./PersistentThreadTerminals";
import { Button } from "./ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "./ui/empty";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { confirmTerminalClose } from "../lib/terminalCloseConfirm";

const SideThreadPane = lazy(() => import("./chat/SideThreadPane"));
const LinkedThreadPane = lazy(() =>
  import("./chat/LinkedThreadPane").then((module) => ({ default: module.LinkedThreadPane })),
);
const PreviewPanel = lazy(() =>
  import("./preview/PreviewPanel").then((module) => ({ default: module.PreviewPanel })),
);
const DiffPanel = lazy(() => import("./DiffPanel"));
const DevicePanel = lazy(() =>
  import("./device/DevicePanel").then((module) => ({ default: module.DevicePanel })),
);
const FilePreviewPanel = lazy(() => import("./files/FilePreviewPanel"));
const PullRequestDetailPanel = lazy(() => trackRequiredChunkLoad(loadPullRequestDetailPanel));
const ThreadSubagentsPanel = lazy(() =>
  import("./chat/ThreadSubagentsPanel").then((module) => ({
    default: module.ThreadSubagentsPanel,
  })),
);

const EMPTY_PENDING: ReadonlySet<string> = new Set();

/** What a thread's surfaces work in: its project, checkout and capabilities. */
function useThreadSurfaceContext(threadRef: ScopedThreadRef) {
  const serverThread = useQuietThreadShell(threadRef);
  const draftThread = useComposerDraftStore((store) => store.getDraftThreadByRef(threadRef));
  const draftId = useComposerDraftStore((store) => store.getDraftIdByRef(threadRef));
  const environmentId = threadRef.environmentId;
  const threadless = isThreadlessSurfacesRef(threadRef);
  const projectId =
    serverThread?.projectId ??
    draftThread?.projectId ??
    threadlessSurfacesProjectRef(threadRef)?.projectId ??
    null;
  const projectRef = projectId === null ? null : scopeProjectRef(environmentId, projectId);
  const project = useProject(projectRef);
  const settings = useEnvironmentSettings(environmentId);
  const projectScripts = project ? resolveProjectScripts(settings, project) : [];
  const worktreePath = serverThread?.worktreePath ?? draftThread?.worktreePath ?? null;
  // Without a project, a threadless ref works in the server's home.
  const home = useThreadlessHome(threadRef);
  const workspaceRoot = worktreePath ?? project?.workspaceRoot ?? home;
  const gitCwd = project
    ? projectScriptCwd({ project: { cwd: project.workspaceRoot }, worktreePath })
    : home;
  const serverConfig = useServerConfigs().get(environmentId) ?? null;
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const isServerThread = serverThread !== null;
  return {
    serverThread,
    draftThread,
    isServerThread,
    threadless,
    project,
    projectScripts,
    worktreePath,
    workspaceRoot,
    gitCwd,
    serverConfig,
    projectRef,
    // A threadless surface has no composer, so nothing to comment into.
    composerDraftTarget: threadless
      ? undefined
      : isServerThread
        ? threadRef
        : (draftId ?? threadRef),
    // A threadless ref is gone with its project; one without a project never is.
    gone:
      bootstrapped &&
      (threadless
        ? projectId !== null && project === null
        : serverThread === null && draftThread === null),
  };
}

/**
 * What a thread can open as a surface, and how: the launcher's rows and a
 * surface tab's "+". Each opens through `rightPanelStore`, and the layout
 * gives it a tab (surfaceSync.ts).
 */
export function useThreadSurfaceOpeners(threadRef: ScopedThreadRef) {
  const gt = useGT();
  const ref = threadRef;
  const context = useThreadSurfaceContext(ref);
  const canOperatePreview = useEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope);
  const sessionStatus = useAtomValue(
    environmentSession.sessionStateAtom(threadRef.environmentId),
    (session) => session._tag,
  );
  const canOperateTerminal = useEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope);
  const serverBrowser = useEnvironmentSupportsServerBrowser(threadRef.environmentId);
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const terminalActions = useThreadTerminalActions(ref);
  const launchTerminal = () => {
    const launched = terminalActions.launchTerminal({
      place: (id) => useRightPanelStore.getState().openTerminal(threadRef, id),
    });
    if (launched) focusTerminal(threadRef, launched.terminalId);
    return launched;
  };
  const canOperateThread = useEnvironmentScope(
    threadRef.environmentId,
    AuthOrchestrationOperateScope,
  );
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const sideChat = useSideChat({
    threadRef:
      canOperateThread &&
      context.serverThread !== null &&
      context.serverThread.lineage.sideChat !== true &&
      context.serverThread.lineage.relationshipToParent !== "subagent" &&
      context.serverThread.delegatedFrom === null &&
      !orchestrationV2WorktreePending(context.worktreePath, projection?.runs ?? []) &&
      context.serverConfig?.environment.capabilities.sideChats === true
        ? threadRef
        : null,
    // No composer here, so the side chat takes the parent's saved mode and model.
    readSettings: () => ({
      runtimeMode: context.serverThread?.runtimeMode ?? DEFAULT_RUNTIME_MODE,
      modelSelection: context.serverThread?.modelSelection,
    }),
    onError: (description) =>
      toastManager.add({ type: "error", title: gt`Could not open side chat`, description }),
  });
  const serverConfigLoaded = context.serverConfig !== null;
  const shell = context.serverThread;
  const threadPullRequestTarget =
    shell && serverConfigLoaded
      ? threadPullRequestPanelTarget({
          projectId: shell.projectId,
          pullRequests: shell.pullRequests,
          linkedPullRequest: shell.linkedPullRequest,
          branchPullRequest: shell.branchPullRequest,
        })
      : null;
  // A threadless ref's pull request is the one for its project checkout's branch.
  const projectStatus = useEnvironmentQuery(
    context.threadless && context.gitCwd !== null && serverConfigLoaded
      ? vcsEnvironment.status({
          environmentId: threadRef.environmentId,
          input: { cwd: context.gitCwd },
        })
      : null,
  );
  const pullRequestTarget =
    threadPullRequestTarget ??
    projectPullRequestTarget(
      context.project,
      projectStatus.data?.pr?.url ?? null,
      serverConfigLoaded,
    );
  const linkedCount = visibleThreadPullRequests(shell?.pullRequests ?? []).length;
  const { rolledBackOnlyChildThreadIds } = partitionProjectionSubagents(projection ?? null);
  const rawChildSubagentShells = useDescendantSubagentShells(
    context.isServerThread ? threadRef : null,
  );
  const childSubagentShells = filterNonRolledBackSubagentShells(
    rawChildSubagentShells,
    rolledBackOnlyChildThreadIds,
  );
  const hasPendingSubagentTasks = (shell?.pendingBackgroundTasks ?? []).some(
    (task) => task.kind === "subagent",
  );
  const subagentsAvailable =
    context.isServerThread &&
    (hasPendingSubagentTasks ||
      (shell?.runningSubagentCount ?? 0) > 0 ||
      hasAnyThreadSubagents({
        currentThreadId: threadRef.threadId,
        projection: projection ?? null,
        shells: childSubagentShells,
      }));
  // Why the browser cannot open here: each case its own reason.
  const browserUnavailableReason =
    sessionStatus === "Initial"
      ? gt`Connecting to the environment.`
      : sessionStatus === "Failure"
        ? gt`Can't reach the environment.`
        : !canOperatePreview
          ? gt`Ask the environment owner for preview access.`
          : isPreviewSupportedInRuntime() || serverBrowser
            ? null
            : gt`Only available in the desktop app.`;
  const available: Record<LauncherSurfaceKind, boolean> = {
    browser: browserUnavailableReason === null,
    terminal: context.gitCwd !== null && canOperateTerminal,
    files: context.workspaceRoot !== null,
    // Outside a Git repository it opens on its empty state.
    diff: (context.isServerThread || context.threadless) && context.gitCwd !== null,
    "pull-request": pullRequestTarget !== null,
    "pull-requests":
      context.isServerThread &&
      serverConfigLoaded &&
      (linkedCount > 0 || (shell?.issues?.length ?? 0) > 0),
    device: true,
    subagents: subagentsAvailable,
    "side-chat": sideChat.available,
  };
  const open = (
    kind: LauncherSurfaceKind,
    browserProfileId?: string,
    duplicateFrom?: PreviewSessionSnapshot,
  ) => {
    if (!available[kind]) return;
    const store = useRightPanelStore.getState();
    switch (kind) {
      case "side-chat":
        void sideChat.open();
        return;
      case "diff":
        if (context.threadless) useDiffPanelStore.getState().selectGitScope(threadRef, "unstaged");
        else useDiffPanelStore.getState().selectDefaultScope(threadRef);
        store.open(threadRef, "diff");
        return;
      case "files":
        store.open(threadRef, "files");
        return;
      case "pull-requests":
        store.open(threadRef, "pull-requests");
        return;
      case "subagents":
        store.open(threadRef, "subagents");
        return;
      case "device":
        store.open(threadRef, "device");
        return;
      case "pull-request":
        if (pullRequestTarget) store.openPullRequest(threadRef, pullRequestTarget);
        return;
      case "browser":
        void addBrowserSurface({
          threadRef,
          openPreview,
          ...(browserProfileId === undefined ? {} : { profileId: browserProfileId }),
          ...(duplicateFrom === undefined ? {} : { duplicateFrom }),
        }).then((result) => {
          if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
          const error = squashAtomCommandFailure(result);
          if (isBrowserSettingsReadError(error)) {
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: gt`Unable to open browser`,
                description: error.message,
              }),
            );
          }
        });
        return;
      case "terminal":
        void launchTerminal()?.result;
        return;
    }
  };
  const runShellCommand = (command: string) => {
    const launched = launchTerminal();
    if (!launched) return;
    void launched.result.then((result) => {
      if (result._tag !== "Success") return;
      return terminalActions.writeToTerminal(launched.terminalId, `${command}\n`, () => {
        toastManager.add({ type: "error", title: gt`Could not write to terminal` });
      });
    });
  };
  return {
    available,
    browserUnavailableReason,
    pullRequestNumber: pullRequestTarget?.number ?? null,
    linkedPullRequestCount: linkedCount,
    open,
    runShellCommand,
  };
}

/**
 * A project checkout's branch pull request as a surface target, the way a
 * link to it opens one; null when its URL is not this project's repository.
 */
function projectPullRequestTarget(
  project: EnvironmentProject | null,
  url: string | null,
  threadPullRequests: boolean,
) {
  if (!project || url === null) return null;
  const link = sourceControlClients.parseChangeRequestUrl(url)?.link;
  if (!link || !findProjectForChangeRequest([project], link)) return null;
  return {
    projectId: project.id,
    ...(threadPullRequests ? { host: link.authority ?? link.host } : {}),
    repository: threadPullRequests
      ? link.repository
      : (sourceControlClients.repositorySelector(project.repositoryIdentity) ?? link.repository),
    number: link.number,
    url,
  };
}

/** The terminal keys' labels for its tooltips (new, close), as a focused terminal hears them. */
function useTerminalShortcutLabels() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const options = { context: { terminalFocus: true, terminalOpen: true } };
  const label = (command: "terminal.new" | "terminal.close") =>
    shortcutLabelForCommand(keybindings, command, options) ?? undefined;
  return {
    newShortcutLabel: label("terminal.new"),
    closeShortcutLabel: label("terminal.close"),
  };
}

/** A surface tab: the thread's terminal, or one of its `rightPanelStore` surfaces. */
export function ThreadSurfaceTab({
  threadRef,
  surfaceId,
}: {
  threadRef: ScopedThreadRef;
  surfaceId: string;
}) {
  const { tabId } = useLayoutPane();
  const tabs = useLayoutPaneTabs();
  const popout = useThreadPopout(threadRef);
  const conversation = useRightPanelStore((state) => {
    if (!popout) return false;
    const surface = selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.find(
      (item) => item.id === surfaceId,
    );
    return surface?.kind === "thread" || surface?.kind === "linked-thread";
  });
  return (
    <>
      <div className="relative z-10 flex h-[var(--workspace-topbar-height)] shrink-0 items-center">
        <PaneNotch>
          <LayoutPaneTabStrip>
            {/* The strip is shared across surfaces. Release the previous tab's keyboard focus
                when that button becomes a sibling of the new active tab. */}
            {tabs.map((tab) => (
              <LayoutPaneTab key={tab.id === tabId ? `active:${tab.id}` : tab.id} tab={tab} />
            ))}
          </LayoutPaneTabStrip>
          <LayoutNewTabButton tabId={tabId} />
        </PaneNotch>
      </div>
      <div
        data-preview-panel-mode="embedded"
        className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-clip ${PANE_BODY_UNDER_HEADER_CLASS}`}
      >
        {popout && !conversation ? (
          <PoppedOutThreadState threadRef={threadRef} />
        ) : surfaceId === THREAD_TERMINAL_SURFACE_ID ? (
          <ThreadTerminalTab threadRef={threadRef} />
        ) : (
          <ThreadSurfacePane threadRef={threadRef} surfaceId={surfaceId} />
        )}
      </div>
    </>
  );
}

function ThreadTerminalTab({ threadRef }: { threadRef: ScopedThreadRef }) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const bridge = useThreadChatBridge(threadRef);
  const shortcutLabels = useTerminalShortcutLabels();
  const { paneId, visible } = useLayoutPane();
  return (
    <PersistentThreadTerminalDrawer
      threadRef={threadRef}
      threadId={threadRef.threadId}
      active={visible}
      launchContext={bridge?.terminalLaunchContext ?? null}
      {...shortcutLabels}
      keybindings={keybindings}
      onAddTerminalContext={
        isThreadlessSurfacesRef(threadRef)
          ? undefined
          : (selection) => addTerminalContextFromChat(threadRef, paneId, selection)
      }
      paneMode
      composerHeight={0}
      onTerminalOpenChange={(open) =>
        useTerminalUiStateStore.getState().setTerminalOpen(threadRef, open)
      }
      toggleShortcutLabel={undefined}
      splitShortcutLabel={undefined}
      splitVerticalShortcutLabel={undefined}
    />
  );
}

function ThreadSurfacePane({
  threadRef,
  surfaceId,
}: {
  threadRef: ScopedThreadRef;
  surfaceId: string;
}) {
  const surface = useRightPanelStore(
    (state) =>
      selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.find(
        (candidate) => candidate.id === surfaceId,
      ) ?? null,
  );
  const context = useThreadSurfaceContext(threadRef);
  const openers = useThreadSurfaceOpeners(threadRef);
  const { visible, paneId } = useLayoutPane();
  const add = (kind: LauncherSurfaceKind) => {
    const open = () => openers.open(kind);
    if (paneId === null) open();
    else openLayoutSurfaceAt(threadRef, { kind: "pane", paneId }, open);
  };
  const getShortcutContext = () => ({
    terminalFocus: false,
    terminalOpen: false,
    previewFocus: false,
    previewOpen: surface?.kind === "preview",
    isWeb: !isElectron,
    isDesktop: isElectron,
  });
  // A browser tab shown makes its preview the thread's active one.
  const previewResourceId = surface?.kind === "preview" ? surface.resourceId : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep the external preview store active tab aligned with the visible layout surface.
  useEffect(() => {
    if (visible && previewResourceId) setActivePreviewTab(threadRef, previewResourceId);
  }, [previewResourceId, threadRef, visible]);
  if (!surface) return null;
  if (context.gone)
    return (
      <ThreadGoneState
        threadless={context.threadless}
        onClose={() => void closeThreadSurface(threadRef, surface.id)}
      />
    );
  return (
    <ThreadSurfaceContent
      threadRef={threadRef}
      surface={surface}
      context={context}
      visible={visible}
      openers={openers}
      openInPane={add}
      getShortcutContext={getShortcutContext}
    />
  );
}

function ThreadGoneState({ threadless, onClose }: { threadless: boolean; onClose: () => void }) {
  const gt = useGT();
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Unlink2Icon />
        </EmptyMedia>
        <EmptyTitle>{threadless ? gt`Its project is gone` : gt`Its thread is gone`}</EmptyTitle>
        <EmptyDescription>
          {threadless
            ? gt`The project this was opened in no longer exists.`
            : gt`The thread this was opened from no longer exists.`}
        </EmptyDescription>
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="secondary" onClick={onClose}>
            <T>Close tab</T>
          </Button>
        </div>
      </EmptyHeader>
    </Empty>
  );
}

function ThreadSurfaceContent({
  threadRef,
  surface,
  context,
  visible,
  openers,
  openInPane,
  getShortcutContext,
}: {
  threadRef: ScopedThreadRef;
  surface: RightPanelSurface;
  context: ReturnType<typeof useThreadSurfaceContext>;
  visible: boolean;
  openers: ReturnType<typeof useThreadSurfaceOpeners>;
  openInPane: (kind: LauncherSurfaceKind) => void;
  getShortcutContext: () => {
    terminalFocus: boolean;
    terminalOpen: boolean;
    previewFocus: boolean;
    previewOpen: boolean;
    isWeb: boolean;
    isDesktop: boolean;
  };
}) {
  const gt = useGT();
  const bridge = useThreadChatBridge(threadRef);
  const openInMainView = useOpenSurfaceInMainView(threadRef);
  const { paneId } = useLayoutPane();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const availableEditors =
    useAtomValue(serverEnvironment.configValueAtom(threadRef.environmentId))?.availableEditors ??
    [];
  const workspaceMutationId = bridge?.workspaceMutationId ?? null;
  const [pendingFiles, setPendingFiles] = useState<ReadonlySet<string>>(EMPTY_PENDING);
  const onPendingChange = (relativePath: string, pending: boolean) => {
    setPendingFiles((current) => {
      const id = `file:${relativePath}`;
      if (current.has(id) === pending) return current;
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const configuredUrls = getConfiguredPreviewUrls(context.projectScripts);
  const terminal = useTerminalSurfaceActions(threadRef, surface);
  const shortcutLabels = useTerminalShortcutLabels();
  const shell = context.serverThread;
  const sideChatParentPanel: SideChatParentPanel = {
    hostRef: threadRef,
    openToolDiff: (target) => {
      useDiffPanelStore.getState().selectToolCall(threadRef, target);
      useRightPanelStore.getState().open(threadRef, "diff");
    },
    runShellCommand: openers.runShellCommand,
  };

  switch (surface.kind) {
    case "thread":
      return (
        <Suspense fallback={null}>
          <SideThreadPane
            key={surface.id}
            parentRef={threadRef}
            surface={surface}
            parentPanel={sideChatParentPanel}
            onClose={() => void closeThreadSurface(threadRef, surface.id)}
            onBackToSubagents={
              openers.available.subagents ? () => openInPane("subagents") : undefined
            }
            onOpenInMainView={() => openInMainView(surface)}
          />
        </Suspense>
      );
    case "linked-thread":
      return (
        <Suspense fallback={null}>
          <LinkedThreadPane
            key={surface.id}
            panelRef={threadRef}
            surface={surface}
            visible={visible}
            onBackToSubagents={
              openers.available.subagents ? () => openInPane("subagents") : undefined
            }
            onOpenInMainView={() => openInMainView(surface)}
            onClose={() => void closeThreadSurface(threadRef, surface.id)}
          />
        </Suspense>
      );
    case "preview":
      return (
        <Suspense fallback={null}>
          <PreviewPanel
            mode="embedded"
            threadRef={threadRef}
            tabId={surface.resourceId}
            configuredUrls={configuredUrls}
            visible={visible}
            // Annotations go to a chat; a threadless browser has none.
            {...(context.threadless
              ? {}
              : {
                  onSendAnnotation: (
                    annotation: PreviewAnnotationPayload,
                    image: ComposerImageAttachment | null,
                  ) => void sendAnnotationFromChat(threadRef, paneId, annotation, image),
                })}
          />
        </Suspense>
      );
    case "terminal":
      return (
        <PersistentThreadTerminalPanel
          visible={visible}
          threadRef={threadRef}
          surface={surface}
          launchContext={null}
          keybindings={keybindings}
          onAddTerminalContext={
            context.threadless
              ? undefined
              : (selection) => addTerminalContextFromChat(threadRef, paneId, selection)
          }
          onSplitTerminal={terminal.split}
          onSplitTerminalVertical={terminal.splitVertical}
          onNewTerminal={() => openInPane("terminal")}
          onActiveTerminalChange={terminal.activate}
          onCloseTerminal={terminal.close}
          {...shortcutLabels}
        />
      );
    case "diff":
      return (
        <Suspense fallback={null}>
          <DiffPanel
            visible={visible}
            mode="embedded"
            composerDraftTarget={context.composerDraftTarget}
            workspaceMutationId={bridge?.workspaceRevision ?? null}
            threadRef={context.isServerThread || context.threadless ? threadRef : null}
            projectRef={context.threadless ? context.projectRef : null}
            folder={context.threadless && !context.projectRef ? context.workspaceRoot : null}
          />
        </Suspense>
      );
    case "pull-request":
      if (!context.serverConfig) return <PullRequestDetailGhost />;
      return (
        <Suspense fallback={<PullRequestDetailGhost />}>
          <PullRequestDetailPanel
            key={`${surface.host ?? ""}:${surface.repository}#${surface.number}`}
            initialTab={surface.detailTab ?? "summary"}
            revealUrl={surface.revealUrl}
            onRevealSettled={(revealUrl) => {
              useRightPanelStore
                .getState()
                .settlePullRequestReveal(threadRef, surface.id, revealUrl);
            }}
            onTabChange={(tab) =>
              useRightPanelStore.getState().setPullRequestDetailTab(threadRef, surface.id, tab)
            }
            getShortcutContext={getShortcutContext}
            shortcutsEnabled={visible}
            environmentId={
              (surface.environmentId as EnvironmentId | undefined) ?? threadRef.environmentId
            }
            onSelectPullRequest={(reference) =>
              useRightPanelStore.getState().openPullRequest(threadRef, {
                ...(surface.environmentId === undefined
                  ? {}
                  : { environmentId: surface.environmentId }),
                projectId: reference.projectId,
                repository: reference.repository,
                number: reference.number,
                ...(reference.host ? { host: reference.host } : {}),
              })
            }
            threadRef={context.threadless ? null : threadRef}
            reference={{
              projectId: surface.projectId as ProjectId,
              ...(surface.host ? { host: surface.host } : {}),
              repository: surface.repository,
              number: surface.number,
            }}
            context={pullRequestPanelContext(
              {
                projectId: shell?.projectId ?? context.project?.id ?? null,
                pullRequests: visibleThreadPullRequests(shell?.pullRequests ?? []),
                linkedPullRequest: shell?.linkedPullRequest ?? null,
                branchPullRequest: shell?.branchPullRequest ?? null,
              },
              surface,
            )}
            // Threadless, its hand-offs start a thread, as the pull requests page's do.
            {...(context.composerDraftTarget
              ? { composerDraftTarget: context.composerDraftTarget }
              : {})}
            onBack={
              openers.available["pull-requests"] &&
              visibleThreadPullRequests(shell?.pullRequests ?? []).length > 1
                ? () => openInPane("pull-requests")
                : undefined
            }
          />
        </Suspense>
      );
    case "issue":
      if (!context.serverConfig) return <IssueDetailGhost />;
      if (context.serverConfig.environment.capabilities.issues !== true) {
        return (
          <PullRequestsUnavailableState
            icon={<IssueGlyph.issue />}
            title={gt`Issues unavailable`}
            error={gt`Update this environment's T3 Code server to browse issues.`}
          />
        );
      }
      return (
        <Suspense fallback={<IssueDetailGhost />}>
          <IssueDetailPanel
            key={`${surface.environmentId ?? threadRef.environmentId}:${surface.id}`}
            environmentId={
              (surface.environmentId as EnvironmentId | undefined) ?? threadRef.environmentId
            }
            reference={{
              projectId: surface.projectId as ProjectId,
              tracker: surface.tracker as IssueTrackerKind,
              ...(surface.host ? { host: surface.host } : {}),
              scope: surface.scope,
              key: surface.key,
            }}
            threadRef={context.threadless ? null : threadRef}
            onSelectPullRequest={(reference) =>
              useRightPanelStore.getState().openPullRequest(threadRef, {
                ...(surface.environmentId === undefined
                  ? {}
                  : { environmentId: surface.environmentId }),
                projectId: reference.projectId,
                repository: reference.repository,
                number: reference.number,
                ...(reference.host ? { host: reference.host } : {}),
              })
            }
            onSelectIssue={({ host, ...reference }) =>
              useRightPanelStore.getState().openIssue(threadRef, {
                ...(surface.environmentId === undefined
                  ? {}
                  : { environmentId: surface.environmentId }),
                ...reference,
                ...(host ? { host } : {}),
              })
            }
            // Back to the linked items, as a pull request among several goes back to them.
            {...(openers.available["pull-requests"] &&
            visibleThreadPullRequests(shell?.pullRequests ?? []).length +
              (shell?.issues?.length ?? 0) >
              1
              ? {
                  onBack: () => openInPane("pull-requests"),
                  backLabel: gt`Back to linked items`,
                }
              : {})}
          />
        </Suspense>
      );

    case "pull-requests":
      return (
        <Suspense fallback={null}>
          <ThreadPullRequestsPanel threadRef={threadRef} />
        </Suspense>
      );
    case "subagents":
      return (
        <Suspense fallback={null}>
          <ThreadSubagentsPanel key={scopedThreadKey(threadRef)} threadRef={threadRef} />
        </Suspense>
      );
    case "device":
      return (
        <Suspense fallback={null}>
          <DevicePanel
            mode="embedded"
            threadRef={threadRef}
            key={surface.id}
            surface={surface}
            visible={visible}
            onDismissSetup={() => void closeThreadSurface(threadRef, surface.id)}
          />
        </Suspense>
      );
    case "files":
    case "file": {
      const attachment = surface.kind === "file" ? surface.attachment : undefined;
      if (!context.workspaceRoot && !attachment) {
        return (
          <FileSurfaceFailure
            message={gt`This thread has no workspace folder, so there are no files to show.`}
          />
        );
      }
      return (
        <Suspense fallback={null}>
          <FilePreviewPanel
            key={`${threadRef.environmentId}:${
              attachment ? `attachment:${attachment.id}` : context.workspaceRoot
            }`}
            environmentId={threadRef.environmentId}
            cwd={context.workspaceRoot ?? ""}
            projectName={context.project?.title ?? "~"}
            projectId={context.project?.id}
            threadRef={threadRef}
            composerDraftTarget={context.composerDraftTarget}
            keybindings={keybindings}
            availableEditors={availableEditors}
            openInShortcutEnabled={visible}
            relativePath={surface.kind === "file" ? surface.relativePath : null}
            {...(attachment ? { attachment } : {})}
            revealLine={surface.kind === "file" ? (surface.revealLine ?? null) : null}
            revealRequestId={surface.kind === "file" ? surface.revealRequestId : 0}
            onOpenFile={(relativePath, tabMode) =>
              useRightPanelStore.getState().openFile(threadRef, relativePath, undefined, tabMode)
            }
            onAttachFile={bridge?.attachFile}
            onNavigateFolder={(relativePath, folderTrail, keepSource) =>
              useRightPanelStore
                .getState()
                .navigateFolder(threadRef, surface.id, relativePath, folderTrail, keepSource)
            }
            folderTrail={surface.folderTrail}
            onPendingChange={onPendingChange}
            selectedFilePending={surface.kind === "file" && pendingFiles.has(surface.id)}
            workspaceMutationId={workspaceMutationId}
          />
        </Suspense>
      );
    }
  }
}

async function addTerminalContextFromChat(
  threadRef: ScopedThreadRef,
  paneId: string | null,
  selection: TerminalContextSelection,
): Promise<boolean> {
  let bridge = useThreadChatBridgeStore.getState().byThreadKey[scopedThreadKey(threadRef)] ?? null;
  if (!bridge) {
    showThreadChatBeside(threadRef, paneId);
    bridge = await waitForThreadChatSendReady(threadRef, 15_000);
  }
  if (bridge) {
    bridge.addTerminalContext(selection);
    return true;
  }
  const m = await getMessages();
  toastManager.add({
    type: "error",
    title: m(msg("Could not add terminal output to chat")),
    description: m(
      msg("The chat is not ready. Your terminal selection is still available to add again."),
    ),
  });
  return false;
}

/**
 * Send a browser annotation the way the chat sends anything: from its
 * composer, which already holds the annotation. A closed chat opens beside
 * the browser first and sends once it can.
 */
async function sendAnnotationFromChat(
  threadRef: ScopedThreadRef,
  paneId: string | null,
  annotation: PreviewAnnotationPayload,
  image: ComposerImageAttachment | null,
): Promise<void> {
  const open = useThreadChatBridgeStore.getState().byThreadKey[scopedThreadKey(threadRef)];
  if (open) {
    open.sendAnnotation(annotation, image);
    return;
  }
  showThreadChatBeside(threadRef, paneId);
  const bridge = await waitForThreadChatSendReady(threadRef, 15_000);
  if (bridge) {
    bridge.sendAnnotation(annotation, image);
    return;
  }
  const m = await getMessages();
  toastManager.add(
    stackedThreadToast({
      type: "info",
      title: m(msg("Annotation attached to draft")),
      description: m(msg("The chat could not send it yet. Send it from the chat.")),
    }),
  );
}

/** A terminal surface's own split, switch and close, as ChatView's panel had them. */
function useTerminalSurfaceActions(threadRef: ScopedThreadRef, surface: RightPanelSurface) {
  const terminalActions = useThreadTerminalActions(threadRef);
  const storeCloseTerminal = useTerminalUiStateStore((state) => state.closeTerminal);
  const split = (direction: "horizontal" | "vertical" = "horizontal") => {
    if (surface.kind !== "terminal" || surface.terminalIds.length >= MAX_TERMINALS_PER_GROUP)
      return;
    const launched = terminalActions.launchTerminal({
      place: (id) =>
        useRightPanelStore.getState().splitTerminal(threadRef, surface.id, id, direction),
    });
    if (!launched) return;
    focusTerminal(threadRef, launched.terminalId);
    void launched.result;
  };
  return {
    split: () => split("horizontal"),
    splitVertical: () => split("vertical"),
    activate: (terminalId: string) => {
      if (surface.kind !== "terminal") return;
      useRightPanelStore.getState().activateTerminal(threadRef, surface.id, terminalId);
      focusTerminal(threadRef, terminalId);
    },
    close: (terminalId: string) => {
      if (!terminalActions.canWrite() || surface.kind !== "terminal") return;
      terminalActions.closeTerminalSession(terminalId);
      storeCloseTerminal(threadRef, terminalId);
      useRightPanelStore.getState().closeTerminal(threadRef, surface.id, terminalId);
      focusActivePanelTerminal(threadRef);
    },
  };
}

// Closing

type SurfaceCloser = (threadRef: ScopedThreadRef, surfaces: readonly RightPanelSurface[]) => void;
/** Registered by `ThreadSurfaceServices`: ends what closed surfaces ran. */
let surfaceServices: {
  cleanup: SurfaceCloser;
  endTerminals: (threadRef: ScopedThreadRef, terminalIds: readonly string[]) => void;
} | null = null;

function readTerminalTabTitles(
  threadRef: ScopedThreadRef,
  terminalIds: readonly string[],
): string[] {
  const sessions = readEnvironmentScope(threadRef.environmentId, AuthTerminalReadScope)
    ? appAtomRegistry.get(knownTerminalSessionsAtom(threadRef.environmentId, threadRef.threadId))
    : null;
  return terminalIds.map((terminalId) =>
    terminalTabTitle(
      terminalId,
      resolveTerminalSessionLabel(
        terminalId,
        sessions?.find((session) => session.target.terminalId === terminalId)?.state.summary,
        m,
      ),
      m,
    ),
  );
}

/** Terminal labels that closing this surface will end, or empty when no shell ends. */
export function terminalTitlesForThreadSurface(
  threadRef: ScopedThreadRef,
  surfaceId: string,
): string[] {
  if (!readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)) return [];
  if (surfaceId === THREAD_TERMINAL_SURFACE_ID) {
    const { terminalIds } = selectThreadTerminalUiState(
      useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
      threadRef,
    );
    return readTerminalTabTitles(threadRef, terminalIds);
  }
  const surface = selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  ).surfaces.find((candidate) => candidate.id === surfaceId);
  if (surface?.kind !== "terminal") return [];
  const titles = readTerminalTabTitles(threadRef, surface.terminalIds);
  return titles.length > 0 ? titles : [m(msg("Terminal"))];
}

/** Collect terminal tab labels for any panel or thread terminal surfaces in `surfaceIds`. */
export function readThreadSurfaceTerminalTitles(
  threadRef: ScopedThreadRef,
  surfaceIds: readonly string[],
): string[] {
  return surfaceIds.flatMap((surfaceId) => terminalTitlesForThreadSurface(threadRef, surfaceId));
}

/** Combined agent-controlled browser confirmation across one or more threads' surface tabs. */
export function agentControlledBrowserCloseConfirmationForThreads(
  entries: readonly {
    readonly threadRef: ScopedThreadRef;
    readonly surfaceIds: readonly string[];
  }[],
): string | null {
  const agentSurfaces: RightPanelSurface[] = [];
  const agentDesktopByTabId: Record<string, { controller: "agent" }> = {};
  for (const { threadRef, surfaceIds } of entries) {
    if (surfaceIds.length === 0) continue;
    const panelIds = new Set(surfaceIds.filter((id) => id !== THREAD_TERMINAL_SURFACE_ID));
    if (panelIds.size === 0) continue;
    const { desktopByTabId } = readThreadPreviewState(threadRef);
    const { surfaces } = selectThreadRightPanelState(
      useRightPanelStore.getState().byThreadKey,
      threadRef,
    );
    for (const surface of surfaces) {
      if (
        !panelIds.has(surface.id) ||
        surface.kind !== "preview" ||
        surface.resourceId === null ||
        desktopByTabId[surface.resourceId]?.controller !== "agent"
      ) {
        continue;
      }
      agentSurfaces.push(surface);
      agentDesktopByTabId[surface.resourceId] = { controller: "agent" };
    }
  }
  return agentControlledBrowserCloseConfirmation(agentSurfaces, agentDesktopByTabId);
}

/** Close a batch of surfaces belonging to one thread atomically via `rightPanelStore.closeSurfaces`. */
export async function closeThreadSurfaces(
  threadRef: ScopedThreadRef,
  surfaceIds: readonly string[],
  options: { bulk?: boolean; skipConfirm?: boolean; activeSurfaceId?: string | null } = {},
): Promise<void> {
  if (surfaceIds.length === 0) return;
  if (surfaceIds.length === 1) {
    await closeThreadSurface(threadRef, surfaceIds[0]!, options);
    return;
  }
  const hasThreadTerminal = surfaceIds.includes(THREAD_TERMINAL_SURFACE_ID);
  const panelIds = new Set(surfaceIds.filter((id) => id !== THREAD_TERMINAL_SURFACE_ID));
  const panelState = selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  );
  const activeSurfaceId = options.activeSurfaceId ?? panelState.activeSurfaceId;
  const surfaces = panelState.surfaces.filter((candidate) => panelIds.has(candidate.id));
  if (surfaces.length > 0 && !options.skipConfirm) {
    const message = agentControlledBrowserCloseConfirmation(
      surfaces,
      readThreadPreviewState(threadRef).desktopByTabId,
    );
    if (message) {
      const confirmed = await readLocalApi()
        ?.dialogs.confirm(message, { variant: "destructive" })
        .catch(() => false);
      if (!confirmed) return;
    }
  }
  if (!options.bulk && !options.skipConfirm) {
    const [first, ...rest] = readThreadSurfaceTerminalTitles(threadRef, surfaceIds);
    if (
      first !== undefined &&
      !(await confirmTerminalClose([first, ...rest], threadPopoutWindow(threadRef) ?? window))
    )
      return;
  }
  if (surfaces.length > 0) {
    // Close the tabs before releasing sessions, which can prune the tabs during reconciliation.
    useRightPanelStore.getState().closeSurfaces(
      threadRef,
      surfaces.map((surface) => surface.id),
    );
    // The active tab's session closes last so reopening restores it first.
    const releaseOrder = surfaces.toSorted(
      (left, right) => Number(left.id === activeSurfaceId) - Number(right.id === activeSurfaceId),
    );
    surfaceServices?.cleanup(threadRef, releaseOrder);
  }
  if (hasThreadTerminal) {
    await closeThreadSurface(threadRef, THREAD_TERMINAL_SURFACE_ID, {
      ...options,
      bulk: true,
      skipConfirm: true,
    });
  }
}

/** Closing a surface ends its resources; cmd+J preserves the thread terminal's shells. */
export async function closeThreadSurface(
  threadRef: ScopedThreadRef,
  surfaceId: string,
  options: { bulk?: boolean; skipConfirm?: boolean } = {},
): Promise<void> {
  if (surfaceId === THREAD_TERMINAL_SURFACE_ID) {
    if (readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)) {
      const { terminalIds } = selectThreadTerminalUiState(
        useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
        threadRef,
      );
      const [first, ...rest] = readTerminalTabTitles(threadRef, terminalIds);
      if (first !== undefined) {
        if (
          !options.bulk &&
          !options.skipConfirm &&
          !(await confirmTerminalClose([first, ...rest], threadPopoutWindow(threadRef) ?? window))
        ) {
          return;
        }
        surfaceServices?.endTerminals(threadRef, terminalIds);
      }
    }
    useTerminalUiStateStore.getState().setTerminalOpen(threadRef, false);
    return;
  }
  const surface = selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  ).surfaces.find((candidate) => candidate.id === surfaceId);
  if (!surface) return;
  const finish = () => {
    useRightPanelStore.getState().closeSurface(threadRef, surface.id);
    surfaceServices?.cleanup(threadRef, [surface]);
  };
  if (surface.kind === "preview" && !options.skipConfirm) {
    const message = agentControlledBrowserCloseConfirmation(
      [surface],
      readThreadPreviewState(threadRef).desktopByTabId,
    );
    if (message) {
      const confirmed = await readLocalApi()
        ?.dialogs.confirm(message, { variant: "destructive" })
        .catch(() => false);
      if (!confirmed) return;
    }
    finish();
    return;
  }
  if (
    surface.kind === "terminal" &&
    !options.bulk &&
    !options.skipConfirm &&
    readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)
  ) {
    const [first = m(msg("Terminal")), ...rest] = readTerminalTabTitles(
      threadRef,
      surface.terminalIds,
    );
    if (!(await confirmTerminalClose([first, ...rest], threadPopoutWindow(threadRef) ?? window)))
      return;
  }
  finish();
}

/**
 * Take a thread's surface tabs off the layout, its terminal tab included.
 * Nothing they run ends; alt+cmd+B and cmd+J bring them back.
 */
export function hideThreadSurfaceTabs(threadRef: ScopedThreadRef): void {
  useRightPanelStore.getState().close(threadRef);
  useTerminalUiStateStore.getState().setTerminalOpen(threadRef, false);
}

/**
 * Close every surface of a thread without asking, because the thread itself is
 * being discarded: browsers and terminals end, and its terminal tab hides.
 */
export function discardThreadSurfaces(threadRef: ScopedThreadRef): void {
  const { surfaces } = selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  );
  surfaceServices?.cleanup(threadRef, surfaces);
  useRightPanelStore.getState().closeAllSurfaces(threadRef);
  useTerminalUiStateStore.getState().setTerminalOpen(threadRef, false);
}

/**
 * Hide a thread's surfaces (alt+cmd+B): when Auto-show floating preview is on,
 * a live browser or device on screen floats in its mini player instead of disappearing.
 */
export function hideThreadSurfaces(threadRef: ScopedThreadRef): void {
  const active = selectActiveRightPanelSurface(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  );
  const source =
    active?.kind === "preview" && active.resourceId
      ? browserMiniPlayerSource(active.resourceId)
      : active?.kind === "device" && active.target
        ? ({ kind: "device", ...active.target } as const)
        : null;
  if (source) {
    floatPanelSurfaceOnClose(threadRef, source, {
      autoShowFloatingPreview: getClientSettings().browserAutoShowFloatingPreview,
      previewState: readThreadPreviewState(threadRef),
      deviceState:
        source.kind === "device"
          ? AsyncResult.getOrElse(
              appAtomRegistry.get(
                deviceEnvironment.state({ environmentId: threadRef.environmentId, input: {} }),
              ),
              () => null,
            )
          : null,
    });
  }
  useRightPanelStore.getState().close(threadRef);
}

/**
 * Mounted once with the layout host: ends what closed surfaces ran (preview
 * sessions, terminal sessions) through this client's connections.
 */
export function ThreadSurfaceServices() {
  const deleteThread = useAtomCommand(threadEnvironment.delete, { reportFailure: false });
  const closePreview = useAtomCommand(previewEnvironment.close, "preview close");
  const { closeTerminalSession } = useThreadTerminalActions(null);
  const storeCloseTerminal = useTerminalUiStateStore((state) => state.closeTerminal);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Register mounted surface resource closers with the external lifecycle registry.
  useEffect(() => {
    const end = (threadRef: ScopedThreadRef, terminalIds: readonly string[]) => {
      if (!readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)) return;
      for (const terminalId of terminalIds) {
        storeCloseTerminal(threadRef, terminalId);
        closeTerminalSession(terminalId, threadRef);
      }
    };
    const closer: SurfaceCloser = (threadRef, surfaces) => {
      for (const surface of surfaces) {
        if (
          surface.kind === "thread" &&
          // Only a side chat the shell still lists is thrown away with its tab; a subagent belongs
          // to its parent's work, and an unlisted side chat is already deleted.
          readThreadShell(scopeThreadRef(threadRef.environmentId, surface.threadId))?.lineage
            .sideChat === true &&
          readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)
        ) {
          void deleteThread({
            environmentId: threadRef.environmentId,
            input: { threadId: surface.threadId, onlyIfUnused: true },
          });
        }
        if (
          surface.kind === "preview" &&
          surface.resourceId &&
          readEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope)
        ) {
          void closePreviewSession({
            closePreview,
            snapshot: readThreadPreviewState(threadRef).sessions[surface.resourceId] ?? null,
            tabId: surface.resourceId,
            threadRef,
          });
        }
        if (
          surface.kind === "terminal" &&
          readEnvironmentScope(threadRef.environmentId, AuthTerminalOperateScope)
        ) {
          end(threadRef, surface.terminalIds);
        }
      }
    };
    const services = { cleanup: closer, endTerminals: end };
    surfaceServices = services;
    return () => {
      if (surfaceServices === services) surfaceServices = null;
    };
  }, [closePreview, closeTerminalSession, storeCloseTerminal, deleteThread]);
  return null;
}
