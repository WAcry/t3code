import { scopedThreadKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useMessages } from "gt-react";
import {
  ArrowUpIcon,
  GitBranchIcon,
  ListFilterIcon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
} from "lucide-react";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { memo, type ReactNode, useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { peekRememberedThreadTimeline } from "../components/ChatView.logic";
import { PaneNotch, PANE_TAB_CLASS } from "../components/PaneNotch";
import { DEFAULT_COMPOSER_PLACEHOLDER } from "../composerPlaceholder";
import { ChatPaneHeaderControls, chatPaneHeaderClassName } from "../components/chat/ChatPaneHeader";
import { ComposerSurface, composerMainSurfaceClassName } from "../components/chat/ComposerSurface";
import { useEnvironment } from "../state/environments";
import { Button } from "../components/ui/button";
import { Toggle } from "../components/ui/toggle";
import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { cn } from "../lib/utils";
import type { TimelineEntry } from "../session-logic";
import { useProject, useThreadShell } from "../state/entities";
import type { LayoutTab } from "./layoutModel";
import {
  LAYOUT_TAB_ICON_CLASS,
  LAYOUT_TAB_SLOT_CLASS,
  LayoutPaneTab,
  usePaneSiblingTabs,
  useLayoutTabLabel,
} from "./PaneTabs";

/** The last messages a chat thumbnail draws; the rest would sit above the pane's top. */
const THUMBNAIL_MESSAGES = 10;
/** Each message's last characters, enough to fill a pane at any width. */
const THUMBNAIL_MESSAGE_CHARS = 1200;

/**
 * The icons thumbnails draw, defined once: each thumbnail points at them with
 * <use> instead of carrying every icon's paths, so a 50-pane overview keeps
 * its node count, and with it every keypress and layout, close to the panes'.
 */
const THUMBNAIL_ICONS = {
  "arrow-up": ArrowUpIcon,
  "git-branch": GitBranchIcon,
  "list-filter": ListFilterIcon,
  mic: MicIcon,
  paperclip: PaperclipIcon,
  plus: PlusIcon,
};

function ThumbnailIconSprite() {
  return (
    <svg aria-hidden className="pointer-events-none absolute size-0 overflow-hidden">
      {Object.entries(THUMBNAIL_ICONS).map(([name, Icon]) => (
        <symbol key={name} id={`t3-thumbnail-${name}`} viewBox="0 0 24 24">
          <Icon />
        </symbol>
      ))}
    </svg>
  );
}

function ThumbnailIcon({
  name,
  className,
}: {
  name: keyof typeof THUMBNAIL_ICONS;
  className?: string;
}) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <use href={`#t3-thumbnail-${name}`} />
    </svg>
  );
}

/** Keep one icon sprite for all mounted thumbnails. */
export function PaneThumbnailServices() {
  const hasThumbnails = useSyncExternalStore(subscribeThumbnails, () => mountedThumbnails > 0);
  return hasThumbnails ? <ThumbnailIconSprite /> : null;
}

let mountedThumbnails = 0;
const thumbnailListeners = new Set<() => void>();

function notifyThumbnails(): void {
  for (const listener of thumbnailListeners) listener();
}

function subscribeThumbnails(listener: () => void): () => void {
  thumbnailListeners.add(listener);
  return () => {
    thumbnailListeners.delete(listener);
  };
}

/** Use inert store-backed thumbnails until a chat mounts; a live list and editor per unseen pane
 * would make overview expensive. */
export const PaneThumbnail = memo(function PaneThumbnail({
  tab,
  paneId,
  leadingEdge,
  trailingEdge,
  covering = false,
  hidden = false,
}: {
  tab: LayoutTab;
  paneId: string | null;
  /** The pane's edges against the window (see LayoutPaneState). */
  leadingEdge: boolean;
  trailingEdge: boolean;
  /** Over its live chat, until the chat has loaded. */
  covering?: boolean;
  /**
   * Kept for the overview but not shown: the pane's flat surface. Its
   * contents skip style and layout, so resizing or sliding the strip's
   * panes does not lay out every thumbnail.
   */
  hidden?: boolean;
}) {
  const content = tab.content;
  const target = content.kind === "chat" ? content.target : null;
  // Hidden, its contents skip style and layout. Drawn hidden, it is styled
  // and laid out once first: hidden from the start, the overview would have
  // to style every one as it opens.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const styledRef = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Prime the committed thumbnail layout once before applying DOM content visibility.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (hidden && !styledRef.current) root.getBoundingClientRect();
    styledRef.current = true;
    root.style.contentVisibility = hidden ? "hidden" : "";
  }, [hidden]);
  return (
    // Inert on its own, so the pane turning inert under the overview does not
    // restyle everything in it.
    <div
      ref={(node) => {
        rootRef.current = node;
        if (!node) return;
        mountedThumbnails += 1;
        if (mountedThumbnails === 1) notifyThumbnails();
        return () => {
          mountedThumbnails -= 1;
          if (mountedThumbnails === 0) notifyThumbnails();
          if (rootRef.current === node) rootRef.current = null;
        };
      }}
      aria-hidden
      inert
      className={cn(
        "flex min-h-0 flex-1 flex-col bg-background",
        covering && "absolute inset-0 z-50",
      )}
    >
      <PaneThumbnailHeader
        tab={tab}
        paneId={paneId}
        leadingEdge={leadingEdge}
        trailingEdge={trailingEdge}
        hidden={hidden}
      />
      {target?.kind === "draft" ? (
        <DraftThumbnailBody draftId={target.draftId} />
      ) : target?.kind === "server" ? (
        <ThreadThumbnailBody threadRef={target.threadRef} />
      ) : null}
    </div>
  );
});

/** The pane header's notch, as the chat and the launcher draw it. */
function PaneThumbnailHeader({
  tab,
  paneId,
  leadingEdge,
  trailingEdge,
  hidden,
}: {
  tab: LayoutTab;
  paneId: string | null;
  leadingEdge: boolean;
  trailingEdge: boolean;
  hidden: boolean;
}) {
  const label = useLayoutTabLabel(tab);
  const siblingTabs = usePaneSiblingTabs(paneId, tab.id);
  return (
    <header
      data-pane-header=""
      // The live chat's header box, Electron's included, so the notch stays put
      // when the chat takes over.
      className={chatPaneHeaderClassName({
        leadingEdge,
        trailingEdge,
        reserveNativeControlsInset: true,
      })}
    >
      {tab.content.kind === "chat" ? (
        // Where ChatView puts its pane's thread details toggle.
        <ChatPaneHeaderControls local marksHost={!hidden}>
          <Toggle variant="ghost" size="sm" tabIndex={-1}>
            <ThumbnailIcon name="list-filter" className="size-3.5" />
          </Toggle>
        </ChatPaneHeaderControls>
      ) : null}
      {/* Hidden, it leaves its pane unmarked: a marked pane draws its notch cuts. */}
      <PaneNotch marksHost={!hidden}>
        <div className="flex min-w-0 items-center gap-1 overflow-hidden">
          {siblingTabs.before.map((sibling) => (
            <LayoutPaneTab key={sibling.id} tab={sibling} />
          ))}
          <span className={LAYOUT_TAB_SLOT_CLASS}>
            <div className={PANE_TAB_CLASS}>
              <span className={LAYOUT_TAB_ICON_CLASS}>{label.icon}</span>
              <span className="min-w-0 truncate">{label.title}</span>
            </div>
          </span>
          {siblingTabs.after.map((sibling) => (
            <LayoutPaneTab key={sibling.id} tab={sibling} />
          ))}
        </div>
        {tab.content.kind === "chat" ? (
          <Button variant="ghost" size="icon-xs" data-pane-notch-add="" tabIndex={-1}>
            <ThumbnailIcon name="plus" />
          </Button>
        ) : null}
      </PaneNotch>
    </header>
  );
}

/** The draft uses a closed project combobox. Paint just its heading and
 * project name so the overview never mounts a second live picker. */
const DraftThumbnailBody = memo(function DraftThumbnailBody({ draftId }: { draftId: DraftId }) {
  const gt = useGT();
  const session = useComposerDraftStore((store) => store.getDraftSession(draftId));
  const prompt = useComposerDraftStore((store) => store.getComposerDraft(draftId)?.prompt ?? "");
  const projectRef = session ? scopeProjectRef(session.environmentId, session.projectId) : null;
  const project = useProject(projectRef);
  const environment = useEnvironment(session?.environmentId ?? null);
  if (session?.promotedTo) return <ThreadThumbnailBody threadRef={session.promotedTo} />;
  const scratch =
    project && isScratchProject(project, environment?.serverConfig?.scratchWorkspaceRoot);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-end pt-1.5 [container:draft-hero/size] sm:pt-2">
      <div className="mx-auto flex min-h-0 w-full max-w-(--chat-content-max-width) flex-1 flex-col items-center justify-center gap-2 overflow-hidden px-4 py-4 text-center [@container_draft-hero_(max-height:440px)]:hidden">
        <span className="text-2xl font-normal tracking-tight sm:text-3xl">
          {scratch ? gt`What should we work on?` : gt`What should we build?`}
        </span>
        <span dir="auto" className="max-w-full truncate text-muted-foreground">
          {scratch ? gt`No project` : (project?.title ?? gt`Choose a project`)}
        </span>
      </div>
      <ComposerThumbnail prompt={prompt} branch={session?.branch ?? null} />
    </div>
  );
});

/**
 * A thread: the messages it last painted (ChatView remembers the recent
 * threads') above its composer. A thread's shell has its title and times
 * but no message text, so a thread not painted since load, or one that has
 * moved on since, shows its header and composer only.
 */
const ThreadThumbnailBody = memo(function ThreadThumbnailBody({
  threadRef,
}: {
  threadRef: ScopedThreadRef;
}) {
  const shell = useThreadShell(threadRef);
  const prompt = useComposerDraftStore((store) => store.getComposerDraft(threadRef)?.prompt ?? "");
  // Read on each render: a shell update (a new turn) shows what ChatView remembers since.
  const messages = rememberedMessages(threadRef, shell?.latestUserMessageAt ?? null);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="chat-composer-lane flex min-h-0 flex-1 flex-col justify-end overflow-hidden pb-4">
        <div className="mx-auto flex w-full max-w-(--chat-content-max-width) flex-col">
          {messages.map((message) => (
            <ThumbnailMessage key={message.id} role={message.role} text={message.text} />
          ))}
        </div>
      </div>
      <ComposerThumbnail prompt={prompt} branch={shell?.branch ?? null} />
    </div>
  );
});

/**
 * The last messages ChatView painted for the thread, if it remembers them
 * and no message has been sent since (`latestUserMessageAt`, from its shell).
 */
function rememberedMessages(
  threadRef: ScopedThreadRef,
  latestUserMessageAt: string | null,
): { id: string; role: string; text: string }[] {
  const remembered =
    peekRememberedThreadTimeline<readonly TimelineEntry[]>(scopedThreadKey(threadRef)) ?? [];
  const recent: { id: string; role: string; text: string; createdAt: string }[] = [];
  for (let index = remembered.length - 1; index >= 0; index--) {
    const entry = remembered[index]!;
    if (entry.kind !== "message" || entry.message.role === "system") continue;
    recent.unshift(entry.message);
    if (recent.length === THUMBNAIL_MESSAGES) break;
  }
  const last = recent.at(-1);
  if (
    last &&
    latestUserMessageAt !== null &&
    Date.parse(latestUserMessageAt) > Date.parse(last.createdAt)
  ) {
    return [];
  }
  return recent;
}

/** A message row as the timeline draws it, through the thumbnail's markdown. */
function ThumbnailMessage({ role, text }: { role: string; text: string }) {
  const body = (
    <div className="chat-markdown w-full min-w-0 text-body leading-relaxed text-foreground [overflow-wrap:anywhere]">
      {markdownBlocks(messageTail(text), role === "user")}
    </div>
  );
  if (role === "user") {
    return (
      <div className="flex w-full flex-col items-end pb-3">
        <div className="relative max-w-[80%] rounded-pane surface-bubble px-3.5 py-2.5 text-foreground">
          {body}
        </div>
      </div>
    );
  }
  return <div className="min-w-0 px-1 py-0.5 pb-4">{body}</div>;
}

/** A long message's last paragraphs, reopening the code block it cuts into. */
function messageTail(text: string): string {
  if (text.length <= THUMBNAIL_MESSAGE_CHARS) return text;
  const paragraph = text.indexOf("\n\n", text.length - THUMBNAIL_MESSAGE_CHARS);
  const cut = paragraph === -1 ? text.length - THUMBNAIL_MESSAGE_CHARS : paragraph + 2;
  const fences = text.slice(0, cut).match(/^```/gm)?.length ?? 0;
  return (fences % 2 === 1 ? "```\n" : "") + text.slice(cut);
}

/**
 * Markdown's paragraphs, lists, code blocks and inline marks as the elements
 * .chat-markdown styles, so a thumbnail reads like the timeline; images go,
 * links keep their text. A user's line breaks stay, as in their bubble.
 */
function markdownBlocks(text: string, lineBreaks: boolean): ReactNode[] {
  const blocks: ReactNode[] = [];
  text.split(/^```[^\n]*$\n?/m).forEach((part, index) => {
    if (index % 2 === 1) {
      blocks.push(
        <pre key={blocks.length}>
          <code>{part.replace(/\n$/, "")}</code>
        </pre>,
      );
      return;
    }
    for (const block of part.split(/\n\s*\n/)) {
      const lines = block.split("\n").filter((line) => line.trim() !== "");
      if (lines.length === 0) continue;
      const bullets = lines.every((line) => /^\s*[-*+] /.test(line));
      const numbers = lines.every((line) => /^\s*\d+[.)] /.test(line));
      if (bullets || numbers) {
        let item = 0;
        const items = lines.map((line) => (
          <li key={item++}>{inlineMarkdown(line.replace(/^\s*(?:[-*+]|\d+[.)]) /, ""))}</li>
        ));
        blocks.push(
          bullets ? <ul key={blocks.length}>{items}</ul> : <ol key={blocks.length}>{items}</ol>,
        );
      } else if (/^#{1,6} /.test(lines[0]!)) {
        blocks.push(
          <p key={blocks.length}>
            <strong>{inlineMarkdown(lines.join(" ").replace(/^#{1,6} /, ""))}</strong>
          </p>,
        );
      } else {
        blocks.push(
          <p key={blocks.length} className={lineBreaks ? "whitespace-pre-line" : undefined}>
            {inlineMarkdown(lines.join(lineBreaks ? "\n" : " "))}
          </p>,
        );
      }
    }
  });
  return blocks;
}

const INLINE_MARKDOWN = /!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\([^)]*\)|\*\*([^*]+)\*\*|`([^`]+)`/g;

function inlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_MARKDOWN)) {
    nodes.push(text.slice(last, match.index));
    last = match.index + match[0].length;
    const [, link, bold, code] = match;
    if (link !== undefined) nodes.push(<a key={last}>{link}</a>);
    else if (bold !== undefined) nodes.push(<strong key={last}>{bold}</strong>);
    else if (code !== undefined) nodes.push(<code key={last}>{code}</code>);
  }
  nodes.push(text.slice(last));
  return nodes;
}

/** The composer tray at rest: the prompt or its placeholder, the send pill and the branch. */
function ComposerThumbnail({ prompt, branch }: { prompt: string; branch: string | null }) {
  const messages = useMessages();
  return (
    <div className="chat-composer-lane w-full pt-1.5 pb-4 sm:pt-2">
      <div className="relative z-10 mx-auto w-full max-w-(--chat-content-max-width)">
        <ComposerSurface.Shell contextRow>
          <ComposerSurface.Host>
            <div data-chat-composer-main-surface="true" className={composerMainSurfaceClassName()}>
              <div className="relative flex min-w-0 items-center gap-1.5 py-2 ps-3.5 pe-2">
                <div
                  className={cn(
                    "min-w-0 flex-1 truncate text-prompt leading-8",
                    prompt ? "text-foreground" : "text-placeholder",
                  )}
                >
                  {prompt || messages(DEFAULT_COMPOSER_PLACEHOLDER)}
                </div>
                <span className="flex size-8 shrink-0 items-center justify-center">
                  <ThumbnailIcon name="paperclip" className="size-[15px] text-composer-icon" />
                </span>
                <span className="flex size-8 shrink-0 items-center justify-center">
                  <ThumbnailIcon name="mic" className="size-4 text-composer-icon" />
                </span>
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full",
                    prompt
                      ? "bg-message-action text-message-action-foreground"
                      : "bg-foreground/12 text-muted-foreground",
                  )}
                >
                  <ThumbnailIcon name="arrow-up" className="size-3.5" />
                </span>
              </div>
            </div>
          </ComposerSurface.Host>
          <ComposerSurface.ContextStrip>
            <span className="flex min-w-0 items-center gap-1.5 px-1.5">
              <ThumbnailIcon name="git-branch" className="size-3 shrink-0" />
              {branch ? <span className="min-w-0 truncate">{branch}</span> : null}
            </span>
          </ComposerSurface.ContextStrip>
        </ComposerSurface.Shell>
      </div>
    </div>
  );
}
