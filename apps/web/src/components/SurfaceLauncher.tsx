import {
  Bot,
  ChevronDown,
  FileDiff,
  Files,
  Globe2,
  MessagesSquare,
  Smartphone,
  TerminalSquare,
} from "lucide-react";
import { msg, useGT, useMessages } from "gt-react";
import {
  type ComponentType,
  type KeyboardEventHandler,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { observeResize } from "~/lib/observeResize";
import { openLayerMatches } from "~/lib/openLayers";
import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";
import { isElementOfAnyWindow, useOwnerWindow } from "~/lib/ownerWindow";
import { registerCommands } from "~/shortcuts/dispatcher";

/** What a launcher can open for a thread. */
export type LauncherSurfaceKind =
  | "browser"
  | "terminal"
  | "files"
  | "diff"
  | "pull-request"
  | "pull-requests"
  | "device"
  | "subagents"
  | "side-chat";

const LAUNCHER_SHORTCUT_BLOCKING_LAYERS = [
  '[data-slot="dialog-popup"]',
  '[data-slot="alert-dialog-popup"]',
  '[data-slot="command-dialog-popup"]',
  '[data-slot="menu-popup"]',
  '[data-slot="select-popup"]',
  '[data-slot="popover-popup"]',
  '[data-slot="combobox-popup"]',
  '[data-slot="autocomplete-popup"]',
]
  .map((selector) => `${selector}:is([data-open],[data-ending-style])`)
  .concat('[data-context-menu="true"]')
  .join(",");

/** The surfaces a launcher offers, in its order, with their shortcut keys. */
export const SURFACE_LAUNCHER_ENTRIES: ReadonlyArray<{
  readonly kind: LauncherSurfaceKind;
  readonly label: string;
  readonly icon: ComponentType<{ className?: string }>;
  readonly shortcut: string;
}> = [
  {
    kind: "browser",
    label: msg("Browser"),
    icon: Globe2,
    shortcut: "B",
  },
  {
    kind: "terminal",
    label: msg("Terminal"),
    icon: TerminalSquare,
    shortcut: "T",
  },
  {
    kind: "files",
    label: msg("Files"),
    icon: Files,
    shortcut: "F",
  },
  {
    kind: "diff",
    label: msg("Diff"),
    icon: FileDiff,
    shortcut: "D",
  },
  {
    kind: "pull-request",
    label: msg("Pull request"),
    icon: PullRequestGlyph.pullRequest,
    shortcut: "P",
  },
  {
    kind: "pull-requests",
    label: msg("Linked items"),
    icon: PullRequestGlyph.link,
    shortcut: "L",
  },
  {
    kind: "side-chat",
    label: msg("Side chat"),
    icon: MessagesSquare,
    shortcut: "S",
  },
  {
    kind: "device",
    label: msg("Device"),
    icon: Smartphone,
    shortcut: "M",
  },
  {
    kind: "subagents",
    label: msg("Subagents"),
    icon: Bot,
    shortcut: "A",
  },
];

export interface SurfaceLauncherAction {
  readonly kind: LauncherSurfaceKind;
  readonly shortcut: string;
  readonly available: boolean;
  readonly onClick: () => void;
}

type SurfaceShortcutEvent = Pick<
  KeyboardEvent,
  "altKey" | "ctrlKey" | "defaultPrevented" | "isComposing" | "key" | "metaKey"
> &
  Partial<Pick<KeyboardEvent, "code" | "getModifierState">>;

function surfaceShortcutActionForKey<const Action extends { available: boolean; shortcut: string }>(
  actions: readonly Action[],
  event: SurfaceShortcutEvent,
): Action | null {
  if (event.defaultPrevented || event.isComposing) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const key = surfaceShortcutKey(event);
  return (
    actions.find((action) => action.available && action.shortcut.toLowerCase() === key) ?? null
  );
}

/**
 * The `:not` clause lets `closest` see past non-editable islands
 * (`contenteditable="false"`) to an editable host around them, matching
 * ComposerPendingUserInputPanel's typing guard.
 */
function surfaceShortcutTargetsTypingContext(
  target: { closest(selectors: string): unknown } | null,
): boolean {
  return (
    target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !=
    null
  );
}

/**
 * Arrows move focus between the launcher's rows; Enter is the focused row's
 * own. Focus may sit on the pane around the launcher (the layout focuses
 * the pane), so this runs from the window rather than the launcher.
 */
function launcherHasFocus(launcher: HTMLElement | null): boolean {
  const active = launcher?.ownerDocument.activeElement;
  return !!launcher && !!active && (launcher.contains(active) || active.contains(launcher));
}

function launcherRows(launcher: HTMLElement): HTMLElement[] {
  return Array.from(
    launcher.querySelectorAll<HTMLElement>(
      '[role="listitem"] > button:not(:disabled), [role="listitem"] a[href]',
    ),
  );
}

function verticalLauncherNeighbor(
  rows: readonly HTMLElement[],
  index: number,
  forward: boolean,
): HTMLElement | undefined {
  const rectOf = (row: HTMLElement) => (row.parentElement ?? row).getBoundingClientRect();
  const from = rectOf(rows[index]!);
  const column = rows.flatMap((row, candidate) => {
    if (candidate === index) return [];
    const rect = rectOf(row);
    return rect.left < from.right && rect.right > from.left ? [{ row, top: rect.top }] : [];
  });
  const ahead = column.filter(({ top }) => (forward ? top > from.top : top < from.top));
  const pool = ahead.length > 0 ? ahead : column;
  const target = (forward ? Math.min : Math.max)(...pool.map(({ top }) => top));
  return pool.find(({ top }) => top === target)?.row;
}

function moveLauncherFocus(launcher: HTMLElement | null, event: KeyboardEvent): boolean {
  if (!launcher || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
    return false;
  }
  const vertical = event.key === "ArrowDown" || event.key === "ArrowUp";
  const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
  if (!vertical && event.key !== "ArrowRight" && event.key !== "ArrowLeft") return false;
  if (!launcherHasFocus(launcher)) return false;
  const active = launcher.ownerDocument.activeElement;
  const rows = launcherRows(launcher);
  if (rows.length === 0) return false;
  const index = rows.findIndex((row) => row === active);
  if (index !== -1 && vertical) {
    (verticalLauncherNeighbor(rows, index, forward) ?? rows[index])?.focus();
    return true;
  }
  const next =
    index === -1
      ? forward
        ? 0
        : rows.length - 1
      : (index + (forward ? 1 : -1) + rows.length) % rows.length;
  rows[next]?.focus();
  return true;
}

/** Capture shortcuts for the focused launcher pane, preserving typing contexts and handled events;
 * row focus alone is too fragile. */
export function useSurfaceLauncherKeys(input: {
  readonly launcherRef: RefObject<HTMLElement | null>;
  readonly activeRef: RefObject<boolean>;
  readonly actions: readonly SurfaceLauncherAction[];
  readonly onClose: (() => void) | undefined;
}): void {
  const { launcherRef, activeRef } = input;
  const view = useOwnerWindow();
  const handler = useEffectEvent((event: KeyboardEvent) => {
    if (!activeRef.current) return;
    if (openLayerMatches(LAUNCHER_SHORTCUT_BLOCKING_LAYERS, view.document)) return;
    if (moveLauncherFocus(launcherRef.current, event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape" && input.onClose && launcherHasFocus(launcherRef.current)) {
      event.preventDefault();
      event.stopPropagation();
      input.onClose();
      return;
    }
    const action = surfaceShortcutActionForKey(input.actions, event);
    if (!action) return;
    const target = event.composedPath()[0] ?? event.target;
    if (isElementOfAnyWindow(target) && surfaceShortcutTargetsTypingContext(target)) return;
    event.preventDefault();
    event.stopPropagation();
    action.onClick();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Register the launcher capture scope for its mounted lifetime.
  useEffect(
    () =>
      registerCommands(
        {},
        {
          capture: true,
          view,
          onKeyDown: (event) => {
            handler(event);
            return event.defaultPrevented;
          },
        },
      ),
    [view],
  );
}

function BrowserProfileChooser(props: {
  readonly browserProfiles: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly onAddBrowserInProfile: (profileId: string) => void;
}) {
  const gt = useGT();
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={gt`Open browser in a profile`}
            size="icon-micro"
            variant="ghost-muted"
          />
        }
      >
        <ChevronDown />
      </MenuTrigger>
      <MenuPopup align="end" side="bottom" sideOffset={6} className="max-w-56">
        {props.browserProfiles.map((profile) => (
          <MenuItem key={profile.id} onClick={() => props.onAddBrowserInProfile(profile.id)}>
            <span className="min-w-0 truncate">{profile.name}</span>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The first button is the row's keyboard target. Keep the pin and
 * profile menu beside it so activating them cannot open the row. */
export function LauncherRow(props: {
  readonly icon: ReactNode;
  readonly label: ReactNode;
  readonly detail?: ReactNode;
  readonly shortcut?: string | null;
  readonly action?: ReactNode;
  readonly selected?: boolean;
  readonly onSelect: () => void;
  readonly onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}) {
  return (
    <div
      role="listitem"
      data-selected={props.selected ? "" : undefined}
      onKeyDown={props.onKeyDown}
      className="group/row relative flex h-8.5 shrink-0 items-center rounded-item hover:bg-accent data-selected:bg-accent has-[>button:focus-visible]:ring-2 has-[>button:focus-visible]:ring-inset has-[>button:focus-visible]:ring-ring"
    >
      <button
        type="button"
        aria-current={props.selected ? "true" : undefined}
        onClick={props.onSelect}
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-item px-2.5 text-left outline-none"
      >
        {props.icon}
        <span className="min-w-0 shrink truncate font-medium text-label text-foreground">
          {props.label}
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-dim-foreground text-meta">
          {props.detail}
          {props.shortcut ? <Kbd>{props.shortcut}</Kbd> : null}
        </span>
      </button>
      {props.action ? (
        <span className="flex shrink-0 pe-2 opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
          {props.action}
        </span>
      ) : null}
    </div>
  );
}

export type LauncherPullRequestRow = (
  | { readonly kind: "one"; readonly number: number }
  | { readonly kind: "several"; readonly count: number }
) & { readonly onClick: () => void };

function overflows(element: Element | null): boolean {
  return element !== null && element.scrollWidth > element.clientWidth + 0.5;
}

function PullRequestCell(props: { readonly row: LauncherPullRequestRow }) {
  const gt = useGT();
  const one = props.row.kind === "one";
  const detail = props.row.kind === "one" ? `#${props.row.number}` : String(props.row.count);
  const labelRef = useRef<HTMLSpanElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fits the label to the grid's measured width and refits it through a ResizeObserver
  useLayoutEffect(() => {
    const label = labelRef.current;
    const grid = label?.closest("[data-surface-grid]");
    if (!label || !grid) return;
    const fit = () => {
      label.removeAttribute("data-short");
      label.toggleAttribute("data-short", overflows(grid) || overflows(label.parentElement));
    };
    fit();
    const cell = label.closest('[role="listitem"]');
    return observeResize(cell ? [grid, cell] : grid, fit);
  }, []);
  return (
    <LauncherRow
      icon={<PullRequestGlyph.pullRequest className="size-4 shrink-0 text-muted-foreground" />}
      label={
        <span ref={labelRef} className="group/pr-label">
          <span className="group-data-short/pr-label:hidden">
            {one ? gt`Pull request` : gt`Pull requests`}
          </span>
          <span className="hidden group-data-short/pr-label:inline">
            {one
              ? gt({ context: "short for pull request" })`PR`
              : gt({ context: "short for pull requests" })`PRs`}
          </span>
        </span>
      }
      detail={detail}
      shortcut="P"
      onSelect={props.row.onClick}
    />
  );
}

export function SurfaceLauncherGrid(props: {
  readonly actions: readonly SurfaceLauncherAction[];
  readonly pullRequest: LauncherPullRequestRow | null;
  readonly browserProfiles: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly onAddBrowserInProfile: (profileId: string) => void;
}) {
  const messages = useMessages();
  return (
    <div className="@container">
      <div
        data-surface-grid=""
        className="grid grid-cols-[repeat(2,minmax(max-content,1fr))] gap-x-7 gap-y-0.5 @max-[26.75rem]:grid-cols-[minmax(0,1fr)]"
      >
        {SURFACE_LAUNCHER_ENTRIES.map((entry) => {
          if (entry.kind === "pull-request") {
            return props.pullRequest ? (
              <PullRequestCell key={entry.kind} row={props.pullRequest} />
            ) : null;
          }
          if (entry.kind === "pull-requests") return null;
          const action = props.actions.find((candidate) => candidate.kind === entry.kind);
          if (!action?.available) return null;
          const Icon = entry.icon;
          return (
            <LauncherRow
              key={entry.kind}
              icon={<Icon className="size-4 shrink-0 text-muted-foreground" />}
              label={messages(entry.label)}
              shortcut={entry.shortcut}
              action={
                entry.kind === "browser" && props.browserProfiles.length > 1 ? (
                  <BrowserProfileChooser
                    browserProfiles={props.browserProfiles}
                    onAddBrowserInProfile={props.onAddBrowserInProfile}
                  />
                ) : null
              }
              onSelect={action.onClick}
            />
          );
        })}
      </div>
    </div>
  );
}

/** Where the keyboard lands in a launcher: its selected row, else its first, else itself. */
export function launcherFocusTarget(launcher: HTMLElement): HTMLElement {
  return (
    launcher.querySelector<HTMLButtonElement>(
      '[role="listitem"][data-selected] > button:not(:disabled)',
    ) ??
    launcherRows(launcher)[0] ??
    launcher
  );
}

/**
 * The launcher's element, focused on mount when its pane has focus. In the
 * layout strip a plain focus() scrolls the strip, so it never scrolls.
 * Put the keyboard on the selected row, or the first, so
 * Enter picks it.
 */
export function useLauncherElement(
  activeRef: RefObject<boolean>,
): [RefObject<HTMLDivElement | null>, (node: HTMLDivElement | null) => void] {
  const launcherRef = useRef<HTMLDivElement | null>(null);
  // Stable identity so React only runs this callback ref on mount/unmount;
  // an inline arrow would re-attach and re-focus on every render.
  const [attach] = useState(() => (node: HTMLDivElement | null) => {
    launcherRef.current = node;
    if (!node || !activeRef.current) return;
    const active = node.ownerDocument.activeElement;
    // Focus held outside the strip (the palette, the sidebar's search) stays.
    if (active && active !== node.ownerDocument.body && !active.closest("[data-layout-strip]"))
      return;
    launcherFocusTarget(node).focus({ preventScroll: true });
  });
  return [launcherRef, attach];
}
