import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { publishThreadChatBridge, type ThreadChatBridge } from "../../layout/threadSurfaceBridge";

import {
  type ThreadWorkspace,
  useThreadFilesMutationId,
  useThreadWorkspaceRevision,
  useWorkspaceMutationId,
} from "../../hooks/useWorkspaceRevision";
import { FilePreviewDialogHost } from "../files/FilePreviewDialog";
import { WorkspaceMutationIdContext } from "./ChatMarkdownMedia";
import { RightPanelSurfaceContent } from "./RightPanelSurfaceContent";
import { ThreadDetailsPanel } from "./ThreadDetailsPanel";

// Each finished tool changes the workspace mutation id. These read it themselves, so the change
// renders the reader and not the chat view around it.

export function ThreadWorkspaceMutationIdProvider(props: {
  readonly workspace: ThreadWorkspace;
  readonly children: ReactNode;
}) {
  return (
    <WorkspaceMutationIdContext value={useWorkspaceMutationId(props.workspace.detailRef)}>
      {props.children}
    </WorkspaceMutationIdContext>
  );
}

export function ThreadRightPanelSurfaceContent(
  props: Omit<
    ComponentProps<typeof RightPanelSurfaceContent>,
    "workspaceMutationId" | "workspaceRevision"
  > & { readonly workspace: ThreadWorkspace; readonly filesHead: string | null },
) {
  const { workspace, filesHead, ...rest } = props;
  return (
    <RightPanelSurfaceContent
      {...rest}
      workspaceMutationId={useThreadFilesMutationId(workspace.detailRef, filesHead)}
      workspaceRevision={useThreadWorkspaceRevision(workspace)}
    />
  );
}

export function ThreadDetailsPanelHost(
  props: Omit<ComponentProps<typeof ThreadDetailsPanel>, "workspaceMutationId"> & {
    readonly workspace: ThreadWorkspace;
  },
) {
  const { workspace, ...rest } = props;
  return (
    <ThreadDetailsPanel {...rest} workspaceMutationId={useThreadWorkspaceRevision(workspace)} />
  );
}

export function ThreadFilePreviewDialogHost(
  props: Omit<ComponentProps<typeof FilePreviewDialogHost>, "workspaceMutationId"> & {
    readonly workspace: ThreadWorkspace;
    readonly filesHead: string | null;
  },
) {
  const { workspace, filesHead, ...rest } = props;
  return (
    <FilePreviewDialogHost
      {...rest}
      workspaceMutationId={useThreadFilesMutationId(workspace.detailRef, filesHead)}
    />
  );
}

/** Surface tabs share the chat's workspace revisions and draft while it is mounted. */
export function ThreadChatBridgeHost({
  threadRef,
  workspace,
  filesHead,
  bridge,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly workspace: ThreadWorkspace;
  readonly filesHead: string | null;
  readonly bridge: Omit<ThreadChatBridge, "workspaceMutationId" | "workspaceRevision">;
}) {
  const workspaceMutationId = useThreadFilesMutationId(workspace.detailRef, filesHead);
  const workspaceRevision = useThreadWorkspaceRevision(workspace);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the mounted chat to the external surface registry and releases it on cleanup
  useEffect(
    () =>
      publishThreadChatBridge(threadRef, {
        ...bridge,
        workspaceMutationId,
        workspaceRevision,
      }),
    [threadRef, bridge, workspaceMutationId, workspaceRevision],
  );
  return null;
}
