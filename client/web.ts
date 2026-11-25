import { Platform } from "react-native";
import { defaults, edgePeekWidths, getPreferences, setPreferences, subscribePreferences } from "./preferences";
import { installElasticScroll } from "./elastic-scroll";
import { installEdgePeek } from "./edge-peek";
import {
  BOTTOM_SCROLL_EPSILON_PX,
  isFollowingScrollBottom,
  resolveChatHydrationQuietUntil,
  resolveFollowOutputScroll,
  resolveStreamingAssistantGaps,
  resolveUserMessageEntranceDelayMs,
  shouldAllowFollowOutputRise,
  shouldAnimateFooterRise,
  shouldExpandWorkedFooterLayout,
  shouldQueueWorkedFooterEntrance,
  workedFooterEntranceMotion,
} from "./footer-motion";
import { leaseMotion } from "./motion-runtime";
import { OUTLINE_PREVIEW_TEST_ID, OUTLINE_RAIL_TEST_ID, outlineRailDuration, outlineRailKeyframes, outlineRailProgress } from "./outline-rail-motion";
import { cascadeDelays } from "./sidebar-cascade";
import { isChangeTreeRowTestId, treeMotionOwners, treeRowTranslation, treeRowsAfterAnchor } from "./tree-motion";
import {
  TOOL_LABEL_UPDATE_DURATION_MS,
  TOOL_LABEL_UPDATE_FRAMES,
  TOOL_SHIMMER_DURATION_MS,
  TOOL_SHIMMER_PEAK_WIDTH_PX,
  TOOL_SHIMMER_TRACK_END_PX,
  TOOL_SHIMMER_TRACK_START_PX,
  findEnteringToolGroupItems,
  isRectOccluded,
  resolveToolDetailRevealBoxes,
  shouldKeepToolShimmerActive,
  toolDetailHeightTransition,
  toolDetailShimmerStyle,
  toolDetailTextTransition,
  toolLabelUpdateTransition,
  type ToolDetailShimmerState,
  type ToolLabelState,
} from "./tool-detail-motion";
import { messageEntranceMotion, shouldQueueMessageEntrance } from "./message-entry-motion";
import {
  chatDisclosureMotion,
  resolveChatBubbleExpandedState,
  shouldAnimateChatDisclosure,
} from "./chat-disclosure-motion";

/* Desktop/Web adapter for Paseo 0.11.2. Host DOM is not a public plugin API.
 * Keep selectors here; native clients never touch these globals. No host events
 * are cancelled, no React internals are accessed, and no agent content is sent.
 */
interface Rect { left: number; top: number; width: number; height: number; right: number; bottom: number }
interface Style {
  getPropertyValue(key: string): string;
  getPropertyPriority(key: string): string;
  setProperty(key: string, value: string, priority?: string): void;
  removeProperty(key: string): void;
}
interface Animation {
  cancel(): void; finished: Promise<unknown>;
  currentTime?: number | null;
  /** CSS animations only. */
  animationName?: string;
  effect?: { target?: Element | null; getKeyframes?(): Record<string, unknown>[]; getComputedTiming?(): { progress?: number | null } } | null;
}
interface TextNode { nodeType: number; textContent: string | null; parentElement?: Element | null }
interface TreeWalker { nextNode(): TextNode | null }
interface TextRange {
  setStart(node: TextNode, offset: number): void;
  setEnd(node: TextNode, offset: number): void;
  getClientRects(): ArrayLike<Rect>;
}
interface Element {
  nodeType: number; parentElement: Element | null; previousElementSibling: Element | null; nextElementSibling: Element | null; children: ArrayLike<Element>;
  style: Style; isConnected: boolean; textContent: string | null;
  complete?: boolean;
  scrollTop: number; scrollLeft: number; scrollHeight: number; clientWidth: number; clientHeight: number;
  clientLeft: number; clientTop: number;
  closest(selector: string): Element | null;
  matches(selector: string): boolean;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): ArrayLike<Element>;
  addEventListener(type: string, callback: Listener): void;
  removeEventListener(type: string, callback: Listener): void;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getBoundingClientRect(): Rect;
  cloneNode(deep: boolean): Element;
  appendChild(child: Element): void;
  insertBefore(child: Element, next: Element | null): void;
  remove(): void;
  contains?(other: Element | null): boolean;
  animate(frames: Record<string, string | number>[], options: { duration: number; easing: string; fill?: string; delay?: number }): Animation;
  getAnimations?(): Animation[];
}
interface Event { target: Element | null; animationName?: string; key?: string; keyCode?: number; isComposing?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; repeat?: boolean; button?: number; buttons?: number; clientX?: number; clientY?: number }
type Listener = (event: Event) => void;
interface Media { matches: boolean; addEventListener(type: string, callback: () => void): void; removeEventListener(type: string, callback: () => void): void }
declare const document: {
  body: Element; head: Element;
  hidden: boolean; activeElement: Element | null;
  hasFocus(): boolean;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): ArrayLike<Element>;
  createElement(tag: string): Element;
  createRange(): TextRange;
  createTreeWalker(root: Element, whatToShow: number): TreeWalker;
  addEventListener(type: string, callback: Listener, capture?: boolean): void;
  removeEventListener(type: string, callback: Listener, capture?: boolean): void;
};
declare const window: {
  innerWidth: number; innerHeight: number;
  CSS?: { supports(property: string, value: string): boolean };
  getComputedStyle(element: Element): Style;
  matchMedia(query: string): Media;
  requestAnimationFrame(callback: (timestamp: number) => void): number;
  cancelAnimationFrame(id: number): void;
  setTimeout(callback: () => void, ms: number): number;
  clearTimeout(id: number): void;
  localStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  addEventListener(type: string, callback: Listener, capture?: boolean): void;
  removeEventListener(type: string, callback: Listener, capture?: boolean): void;
  Event?: new (type: string) => Event;
  dispatchEvent?(event: Event): boolean;
};
interface Mutation { type: string; target: Element; attributeName: string | null; addedNodes: ArrayLike<Element>; removedNodes: ArrayLike<Element> }
declare const MutationObserver: new (callback: (records: Mutation[]) => void) => { observe(target: Element, options: { subtree: boolean; childList: boolean; characterData: boolean; attributes: boolean; attributeFilter: string[] }): void; disconnect(): void };

const TOOL = '[data-testid="tool-call-badge"], [data-testid="tool-call-group"]';
const TOOL_GROUP_ITEM = '[data-testid="tool-call-badge"], [data-testid="timeline-plan-card"], [data-testid="speak-message"]';
const USER_MESSAGE = '[data-testid="user-message"]';
const FILE_TREE = '[data-testid="file-explorer-tree-scroll"]';
const FILE_ROW = '[data-testid^="file-explorer-row-"]:not([data-testid$="-name"])';
const CHANGE_TREE = '[data-testid="changes-file-tree"]';
const CHANGE_ROW = '[data-testid^="diff-folder-"]:not([data-testid$="-toggle"]):not([data-testid$="-name"]):not([data-testid$="-stat"]), [data-testid^="diff-tree-file-"]:not([data-testid$="-name"])';
const PROJECT = '[data-testid^="sidebar-project-row-"]';
const STATUS = '[data-testid^="sidebar-status-group-"]:not([data-testid^="sidebar-status-group-rows-"]):not([data-testid^="sidebar-status-group-show-more-"])';
const WORKSPACE_ROW = '[data-testid^="sidebar-workspace-row-"]';
const WORKSPACE_SCROLL = '[data-testid="sidebar-project-workspace-list-scroll"], [data-testid="sidebar-status-list-scroll"]';
const WORKSPACE_SECTION = '[data-testid^="sidebar-workspace-list-"], [data-testid="sidebar-pinned-list"], [data-testid^="sidebar-status-group-rows-"]';
const WORKSPACE_ANCHOR = WORKSPACE_ROW + ', ' + PROJECT + ', ' + STATUS + ', [data-testid="sidebar-pinned-section-header"], [data-testid*="sidebar-"][data-testid*="show-more"]';
const LABEL_CHIP = '[data-testid^="workspace-label-chip-"]';
// Every other meta-row item (branch, project, checks, service, host, PR) is a
// single instance per row, so unlike labels it gets a fixed logical key: the
// row shouldn't replay an exit/entrance just because a check's state changed
// its testid, or a PR's host changed its badge id.
const META_ITEM = LABEL_CHIP + ', [data-testid="sidebar-workspace-branch"], [data-testid="sidebar-workspace-project"], '
  + '[data-testid^="sidebar-workspace-checks-"], [data-testid="workspace-service"], [data-testid="workspace-service-unhealthy"], '
  + '[data-testid^="host-badge-"], [role="link"]';
function metaItemKey(el: Element): string {
  const testid = el.getAttribute('data-testid') ?? '';
  if (testid.startsWith('workspace-label-chip-')) return testid;
  if (testid.startsWith('host-badge-')) return 'host';
  if (testid.startsWith('sidebar-workspace-checks-')) return 'checks';
  if (testid === 'workspace-service' || testid === 'workspace-service-unhealthy') return 'service';
  if (testid === 'sidebar-workspace-branch') return 'branch';
  if (testid === 'sidebar-workspace-project') return 'project';
  return 'pr';
}
const TITLE_EXCLUDED = '[role="button"],[role="menuitem"],svg,[data-native-polish-reveal],[data-native-polish-ghost]';
const WORKSPACE_TITLE = '[data-testid^="sidebar-workspace-title-"]';
const WORKSPACE_TITLE_INPUT = '[data-testid^="sidebar-workspace-rename-input-"]';
const TITLE_REVEAL_HORIZON_MS = 150;
const PREF_KEY = 'paseo-native-polish:preferences:v1';
const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
// A slight overshoot (about 1px on the entrance offset) keeps cascading
// sidebar items lively without reading as a bounce.
const CASCADE_EASING = 'cubic-bezier(0.34, 1.32, 0.64, 1)';
// Sidebar items that enter one by one when a sidebar opens. RN web Text
// renders as div[dir="auto"], which covers section titles; only the outermost
// match animates, so a row's own buttons and labels travel with it.
const CASCADE_ITEM = '[data-testid^="sidebar-workspace-row-"], [data-testid^="sidebar-project-row-"], [data-testid="sidebar-pinned-section-header"], '
  + FILE_ROW + ', ' + CHANGE_ROW + ', '
  + 'button, a, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="treeitem"], [dir="auto"]';
const all = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector));
const rect = (el: Element) => el.getBoundingClientRect();
const visible = (el: Element) => {
  const r = rect(el);
  return el.isConnected && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < window.innerHeight;
};
const elementOf = (el: Element | null) => el?.nodeType === 1 ? el : el?.parentElement ?? null;
function hasAncestor(el: Element, ancestors: Iterable<Element>): boolean {
  const owners = new Set(ancestors);
  for (let parent = el.parentElement; parent; parent = parent.parentElement) if (owners.has(parent)) return true;
  return false;
}

function nearestPaintedBackground(element: Element): string {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const background = window.getComputedStyle(current).getPropertyValue('background-color');
    const transparent = background === 'transparent' || /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/i.test(background);
    if (background && !transparent) return background;
  }
  return 'transparent';
}

function textSliceRange(owner: Element, start: number, end?: number): { range: TextRange; anchor: Element } | null {
  const walker = document.createTreeWalker(owner, 4);
  const nodes: TextNode[] = [];
  let total = 0;
  let startNode: TextNode | null = null;
  let startOffset = 0;
  let endNode: TextNode | null = null;
  let endOffset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('[data-native-polish-ghost], [data-native-polish-reveal]')) continue;
    const length = node.textContent?.length ?? 0;
    nodes.push(node);
    if (!startNode && start <= total + length) {
      startNode = node;
      startOffset = Math.max(0, start - total);
    }
    if (end !== undefined && !endNode && end <= total + length) {
      endNode = node;
      endOffset = Math.max(0, end - total);
    }
    total += length;
  }
  const finalNode = nodes[nodes.length - 1];
  if (!startNode || !finalNode || start >= total) return null;
  if (!endNode) {
    endNode = finalNode;
    endOffset = finalNode.textContent?.length ?? 0;
  }
  if (startNode === endNode && endOffset <= startOffset) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return { range, anchor: startNode.parentElement ?? owner };
}

interface Snapshot { element: Element; box: Rect; copy: Element; parent: Element | null; grandparent: Element | null; next: Element | null }
interface DisclosureDetail extends Snapshot { left: number; top: number; scrolls: [number, number, number][] }
interface Disclosure {
  element: Element;
  height: number;
  children: Element[];
  details: DisclosureDetail[];
  css?: string;
  toggle?: Element | null;
  expanded?: boolean | null;
  isBubble?: boolean;
  preview?: Element | null;
  previewHeight?: number;
  toggleMarginTop?: number;
  chat?: Element | null;
  scrollTop?: number;
}
interface RowSnapshot extends Snapshot { key: string }
interface Tree { element: Element; rows: RowSnapshot[]; anchorKey: string | null }
interface PaneBox { element: Element; box: Rect }
// Scroll offsets of a panel's lists, in document order: a clone keeps none.
// Unistyles' stylesheet text is kept too, see restoreUnistyles.
interface PanelSnapshot extends Snapshot { scrolls: [number, number][]; css: string }
interface Capture { panels: Map<string, PanelSnapshot>; panes: Map<string, PaneBox>; paneAction: boolean; paneMotion: boolean; disclosure: Disclosure | null; tree: Tree | null }
const PANE = '[data-testid^="workspace-pane-"]';
const PANE_ACTION = '[data-testid="workspace-maximize-pane"], [data-testid="workspace-restore-pane"]';
const TAB = '[data-testid^="workspace-tab-"][role="button"][aria-selected]';
const TAB_ROW = '[data-testid="workspace-tabs-scroll"]';
// Tooltips are transient hover affordances. Giving their text an entrance and
// a cloned exit makes it flash both when the pointer arrives and when it goes.
const FLOATING = '[data-menu-surface="true"], [role="dialog"]';
const MODAL_OCCLUDER =
  '[role="dialog"], [aria-modal="true"], [data-menu-surface="true"], ' +
  '[data-testid="tool-call-group-sheet"], [data-testid="composer-fullscreen"], ' +
  '[data-testid="composer-autocomplete-popover"]';
const OVERLAY_OCCLUDER =
  MODAL_OCCLUDER +
  ', [role="tooltip"], [data-testid="scroll-to-bottom-button"], ' +
  '[data-testid="composer-diff-stat-pill"], [data-testid="composer-import-agent-pill"], ' +
  '[data-testid="composer-parent-agent-pill"]';
const CHAT = '[data-testid="agent-chat-scroll"]';
const HISTORY_ROW = '[data-history-row-id]';
const CHAT_IMAGE_CONTENT = '[data-testid="native-polish-streaming-assistant"], [data-testid="assistant-message"], [data-testid="user-message"], [data-testid="tool-call-badge"]';
const OUTLINE_RAIL = `[data-testid="${OUTLINE_RAIL_TEST_ID}"]`;
const OUTLINE_PREVIEW = `[data-testid="${OUTLINE_PREVIEW_TEST_ID}"]`;
const CHAT_TIMELINE = '[data-testid="agent-chat-timeline"]';
const CHAT_CONTENT = '[data-testid="agent-chat-content"]';
const EDITING = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-testid="file-source-editor"],.cm-editor,.monaco-editor,[data-testid="terminal-surface"],.xterm';
const SHORTCUT_EDITOR = '[data-testid="file-source-editor"],.cm-editor,.monaco-editor,[data-testid="terminal-surface"],.xterm';
// Some RN web Pressables omit a role. Keep the known interactive tree/sidebar
// rows and pane actions eligible without capturing arbitrary content clicks.
const ACTION = 'button,a,[role="button"],[role="link"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="option"],[role="tab"],[role="treeitem"],[role="separator"],[data-testid="left-sidebar-resize-handle"],[data-testid^="sidebar-project-filter-"],[tabindex="0"][aria-label],'
  + PANE_ACTION + ',' + WORKSPACE_ANCHOR + ',' + FILE_ROW + ',' + CHANGE_ROW;
const live = (selector: string) => all(document.body, selector).filter(el => !el.closest('[data-native-polish-ghost]') && visible(el));
function firstBoxChild(el: Element): Element | null {
  const child = Array.from(el.children)[0];
  if (!child) return null;
  return window.getComputedStyle(child).getPropertyValue('display') === 'contents' ? firstBoxChild(child) : child;
}
function panelContent(el: Element): Element | null {
  return Array.from(el.children).find(child => {
    const style = window.getComputedStyle(child);
    return style.getPropertyValue('display') !== 'contents' && style.getPropertyValue('position') !== 'absolute';
  }) ?? Array.from(el.children)[0] ?? null;
}
function tabSlot(tab: Element, scroll: Element): Element {
  let slot = tab;
  while (slot.parentElement && slot.parentElement !== scroll) {
    const parent = slot.parentElement;
    if (window.getComputedStyle(parent).getPropertyValue('flex-direction') === 'row' && parent.querySelectorAll(TAB).length > 1) break;
    // The scroll content is also a row when it only has one tab.
    if (parent.parentElement === scroll) break;
    slot = parent;
  }
  return slot;
}
const chevron = (svg: Element) => Array.from(svg.querySelectorAll('path')).some(path => /^m9\s*18\s*6-6-6-6$/i.test(path.getAttribute('d') ?? ''));
function workspaceTitleNode(row: Element): Element | null {
  if (row.querySelector(WORKSPACE_TITLE_INPUT)) return null;
  const title = row.querySelector(WORKSPACE_TITLE);
  if (title) return title;
  // Older Paseo builds render the title as the first untagged text leaf,
  // before the metadata and outside tagged badges and controls.
  const tagged = (el: Element) => {
    for (let at: Element | null = el; at && at !== row; at = at.parentElement) if (at.getAttribute('data-testid') || at.matches(TITLE_EXCLUDED)) return true;
    return false;
  };
  for (const el of all(row, '*')) if (!el.children.length && el.textContent?.trim() && !tagged(el)) return el;
  return null;
}
function computeRevealStep(backlog: number, elapsedMs: number): number {
  if (backlog <= 0) return 0;
  const elapsed = Math.min(Math.max(elapsedMs, 0), 250);
  if (elapsed <= 0) return 0;
  if (elapsed >= TITLE_REVEAL_HORIZON_MS) return backlog;
  return Math.min(backlog, Math.max(1, Math.ceil((backlog * elapsed) / TITLE_REVEAL_HORIZON_MS)));
}
function paneBoxes(): Map<string, PaneBox> {
  return new Map(all(document.body, PANE).filter(visible).map(element => [element.getAttribute('data-testid')!, { element, box: rect(element) }]));
}
function layoutParent(element: Element): Element | null {
  let parent = element.parentElement;
  while (parent && window.getComputedStyle(parent).getPropertyValue('display') === 'contents') parent = parent.parentElement;
  return parent;
}
function panelOwner(element: Element): Element | null {
  if (element.getAttribute('data-testid') !== 'workspace-explorer-sidebar') return element;
  // Paseo 0.13+ wraps the explorer dock inside MobilePanelOverlay's gesture host;
  // on desktop (presentation="dock") that outer flex item owns the dock width and
  // display:none state. On mobile (presentation="overlay") it is position:absolute
  // and already animated by Reanimated.
  const host = element.closest('[id^="file-explorer-gesture-host-"]');
  if (host) return window.getComputedStyle(host).getPropertyValue('position') === 'absolute' ? null : host;
  // Explorer content -> RetainedPanel (flex:1) -> fixed-width dock. Unistyles
  // puts the dock's width in a class, so an inline-style search cannot find it.
  const retained = layoutParent(element);
  return retained ? layoutParent(retained) ?? retained : element;
}

function panels(entries?: ReadonlyMap<Element, PanelSnapshot>): Map<string, Element> {
  const result = new Map<string, Element>();
  const resize = document.body.querySelector('[data-testid="left-sidebar-resize-handle"]');
  const leftList = resize ? null : document.body.querySelector(WORKSPACE_SCROLL);
  // Newer hosts hide the outer gesture host, so an exit copy inside the
  // inner width owner would be hidden with it. Overlay hosts own native motion.
  const leftHost = (resize ?? leftList)?.closest('[id^="agent-list-gesture-host-"]');
  if (leftHost) {
    if (window.getComputedStyle(leftHost).getPropertyValue('position') !== 'absolute') result.set('left', leftHost);
  } else if (resize?.parentElement) {
    // GestureDetector adds a display:contents wrapper. On touch there is also
    // an absolutely positioned handle layer. The border's parent owns width.
    // This structure remains stable when display:none makes every rect zero.
    let border = layoutParent(resize);
    if (border && window.getComputedStyle(border).getPropertyValue('position') === 'absolute') border = layoutParent(border);
    const owner = border ? layoutParent(border) : null;
    if (owner) result.set('left', owner);
  }
  // Compact headers do not mount the desktop resize handle; only discover the
  // fallback within the sidebar's own list ancestry, never arbitrary app divs.
  if (!result.has('left') && !leftHost) {
    const list = leftList ?? document.body.querySelector(WORKSPACE_SCROLL);
    let cursor = list;
    while (cursor?.parentElement) {
      const r = rect(cursor);
      if (r.height > 240 && r.width > 120 && r.width < 450 && cursor.querySelector('[data-testid="sidebar-pinned-section"]')) result.set('left', cursor);
      if (rect(cursor.parentElement).width > 500) break;
      cursor = cursor.parentElement;
    }
  }
  for (const [name, selector] of [
    ['explorer', '[data-testid="workspace-explorer-sidebar"]'],
    ['explorer-dock', '[data-testid="native-explorer-sidebar-dock"]'],
    ['settings', '[data-testid="settings-sidebar"]'],
    ['changes-rail', '[data-testid="changes-tree-rail-tree"]'],
  ]) {
    const candidates = all(document.body, selector);
    // An entering width owner can measure zero during its first frame. Keep
    // discovering it until the host actually hides or removes it.
    const el = candidates.find(visible) ?? candidates.find(candidate => {
      const owner = panelOwner(candidate);
      return owner !== null && entries?.has(owner);
    });
    const owner = el ? panelOwner(el) : null;
    if (owner) result.set(name, owner);
  }
  // Only the outer width owner animates. A nested Changes rail must travel
  // with its Explorer/sidebar instead of running a second width animation.
  const owners = Array.from(result.values());
  const seen = new Set<Element>();
  for (const [key, el] of result) {
    if (seen.has(el) || hasAncestor(el, owners)) result.delete(key);
    else seen.add(el);
  }
  return result;
}

function snapshot(el: Element): Snapshot {
  let slot = el;
  while (slot.parentElement && window.getComputedStyle(slot.parentElement).getPropertyValue('display') === 'contents') slot = slot.parentElement;
  return { element: el, box: rect(el), copy: el.cloneNode(true), parent: slot.parentElement, grandparent: slot.parentElement?.parentElement ?? null, next: slot.nextElementSibling };
}
const PANEL_SCROLL = WORKSPACE_SCROLL + ', ' + FILE_TREE + ', ' + CHANGE_TREE;
const UNISTYLES_SHEET = 'style#unistyles-web';
const UNISTYLES_CLASS = /\bunistyles_[a-z0-9]+\b/g;
function panelSnapshot(el: Element): PanelSnapshot {
  return {
    ...snapshot(el),
    scrolls: all(el, PANEL_SCROLL).map(list => [list.scrollTop, list.scrollLeft]),
    css: document.querySelector(UNISTYLES_SHEET)?.textContent ?? '',
  };
}
// Unistyles (web) writes every style into one <style> as content-hashed
// classes, and deletes a class's rule in a microtask once no mounted element
// uses it. A close commit unmounts rows (the sidebar's 36px traffic-light row
// among them) before our frame copies the panel, so the copy would lay out
// without them. Re-add, from the pre-close sheet, the rules for classes the
// copy uses that no live element does. A content hash never changes meaning,
// so a duplicate of a rule Unistyles re-adds later is identical.
function restoreUnistyles(copy: Element, css: string): Element | null {
  if (!css) return null;
  const missing = new Set<string>();
  for (const el of [copy, ...all(copy, '[class*="unistyles_"]')]) {
    for (const name of (el.getAttribute('class') ?? '').match(UNISTYLES_CLASS) ?? []) {
      if (!missing.has(name) && !document.querySelector('.' + name)) missing.add(name);
    }
  }
  if (!missing.size) return null;
  // The sheet is generated flat: `.cls{...}` rules, optionally inside one
  // level of `@media ...{ }`. Property values never contain braces.
  let text = '', media = '', inMedia = '';
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}|(@[^{}]+)\{|\}/g)) {
    if (match[3] !== undefined) { media = match[3]; inMedia = ''; continue; }
    if (match[1] === undefined) { if (media && inMedia) text += `${media}{${inMedia}}`; media = ''; continue; }
    const names = match[1].match(UNISTYLES_CLASS);
    if (!names?.some(name => missing.has(name))) continue;
    if (media) inMedia += match[0]; else text += match[0];
  }
  if (!text) return null;
  const style = document.createElement('style');
  style.setAttribute('data-native-polish-style', 'exit');
  style.textContent = text;
  document.head.appendChild(style);
  return style;
}
function bubbleToggleFor(el: Element): Element | null {
  const ariaToggle = el.querySelector(
    '[role="button"][aria-expanded]',
  );
  if (ariaToggle) return ariaToggle;
  const children = Array.from(el.children);
  if (children.length < 2) return null;
  const last = children[children.length - 1];
  return last?.matches('button, [role="button"]') ? last : null;
}
function bubbleExpandedState(toggle: Element | null, preview: Element | null): boolean | null {
  return resolveChatBubbleExpandedState({
    ariaExpanded: toggle?.getAttribute('aria-expanded'),
    previewMaxHeight: preview ? window.getComputedStyle(preview).getPropertyValue('max-height') : null,
    previewChildCount: preview ? preview.children.length : null,
  });
}
function disclosureChildren(el: Element): Element[] {
  return Array.from(el.children).filter(child => !el.matches(TOOL) || child.getAttribute('data-native-polish-ghost') === null);
}
function disclosureFor(target: Element): Element | null {
  const tool = target.closest(TOOL);
  if (tool) {
    // Only the header toggles disclosure. Detail links, selection, file-open
    // buttons and nested tools keep their own existing behavior.
    const header = Array.from(tool.children)[0];
    const button = target.closest('button, [role="button"]');
    // Newer hosts wrap the disclosure and file-open buttons in one header.
    if (header && button && (button === header ||
      (hasAncestor(button, [header]) && (button === firstBoxChild(header) || button.getAttribute('aria-expanded') !== null)))) return tool;
  }
  const project = target.closest(PROJECT);
  if (project && target.closest('[role="button"]') === project) return project.closest('[role="group"]');
  const status = target.closest(STATUS);
  if (status) return status.parentElement?.parentElement ?? null;
  if (target.closest('[data-testid^="sidebar-project-filter-"], [data-testid^="sidebar-host-filter-"], [data-testid^="sidebar-label-filter-"], [data-testid^="sidebar-grouping-"]')) return null;
  const expanded = target.closest('[role="button"][aria-expanded]');
  if (expanded?.closest('[data-testid^="sidebar-"]')) return expanded.parentElement;
  if (expanded?.closest(USER_MESSAGE)) return expanded.parentElement;
  const button = target.closest('button, [role="button"]');
  const bubble = button?.parentElement;
  if (button && bubble && button.closest(USER_MESSAGE) && bubbleToggleFor(bubble) === button) {
    return bubble;
  }
  return null;
}
function captureDisclosure(el: Element | null): Disclosure | null {
  if (!el || !visible(el)) return null;
  const children = disclosureChildren(el);
  const isBubble = Boolean(el.closest(USER_MESSAGE));
  const toggle = isBubble ? bubbleToggleFor(el) : el.querySelector('[role="button"][aria-expanded]');
  const preview = isBubble ? (children.find(child => child !== toggle) ?? null) : null;
  const ariaExpanded = toggle?.getAttribute('aria-expanded');
  const expanded = isBubble
    ? bubbleExpandedState(toggle, preview)
    : (ariaExpanded === 'true' ? true : ariaExpanded === 'false' ? false : null);
  const previewHeight = preview ? rect(preview).height : undefined;
  const toggleMarginTop = isBubble && toggle
    ? Number.parseFloat(window.getComputedStyle(toggle).getPropertyValue('margin-top')) || 0
    : undefined;
  const chat = isBubble ? el.closest(CHAT) : null;
  const bounds = rect(el);
  const originLeft = bounds.left + el.clientLeft - el.scrollLeft;
  const originTop = bounds.top + el.clientTop - el.scrollTop;
  return {
    element: el,
    height: bounds.height,
    children,
    details: isBubble ? [] : children.slice(1).filter(visible).map(detail => {
      const shot = snapshot(detail);
      return {
        ...shot,
        left: shot.box.left - originLeft,
        top: shot.box.top - originTop,
        scrolls: [detail, ...all(detail, '*').slice(0, 500)]
          .filter(node => !node.closest('iframe, video, audio, input, textarea'))
          .flatMap((node, index) =>
            node.scrollTop || node.scrollLeft ? [[index, node.scrollTop, node.scrollLeft] as [number, number, number]] : [],
          ),
      };
    }),
    css: el.matches(TOOL) ? document.querySelector(UNISTYLES_SHEET)?.textContent ?? '' : undefined,
    toggle,
    expanded,
    isBubble,
    preview,
    previewHeight,
    toggleMarginTop,
    chat,
    scrollTop: chat ? chat.scrollTop : undefined,
  };
}
function closestChangeRow(target: Element): Element | null {
  for (let cursor: Element | null = target; cursor; cursor = cursor.parentElement) {
    if (cursor.matches(CHANGE_ROW) && isChangeTreeRowTestId(cursor.getAttribute('data-testid'))) return cursor;
  }
  return null;
}
function captureTree(target: Element): Tree | null {
  const tree = target.closest(FILE_TREE + ', ' + CHANGE_TREE);
  if (!tree) return null;
  const diffTree = tree.matches(CHANGE_TREE);
  const anchor = diffTree ? closestChangeRow(target) : target.closest(FILE_ROW);
  let anchorKey: string | null = null;
  const rows = diffTree ? all(tree, CHANGE_ROW).filter(row => isChangeTreeRowTestId(row.getAttribute('data-testid'))) : all(tree, FILE_ROW);
  // Rows are keyed by hierarchy and name, because the host's numeric test IDs
  // shift on every expand/collapse. Indentation distinguishes nested duplicates.
  const stack: { depth: number; name: string }[] = [];
  const snapshots: RowSnapshot[] = [];
  for (const row of rows) {
    if (!visible(row)) continue;
    const depth = parseFloat(window.getComputedStyle(row).getPropertyValue('padding-left')) || 0;
    const name = row.querySelector('[data-testid$="-name"]')?.textContent ?? row.textContent ?? '';
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const key = JSON.stringify([...stack.map(item => item.name), name]);
    stack.push({ depth, name });
    if (anchor && (row === anchor || hasAncestor(anchor, [row]))) anchorKey = key;
    // Match the bounded tree animation budget; do not deep-copy an arbitrary
    // number of visible rows on the input path.
    if (snapshots.length < 120) snapshots.push({ ...snapshot(row), key });
  }
  return { element: tree, rows: snapshots, anchorKey };
}

// Keep in step with package.json. leaseMotion uses it to pick which bundle owns the window.
const VERSION = '0.5.2';

export function installMotion(): () => void {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof window === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
  return leaseMotion(VERSION, installWebMotion);
}

function installWebMotion(): () => void {
  document.body.setAttribute("data-native-polish", VERSION);

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREF_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      const next = { ...defaults };
      for (const key of ['enabled', 'sidebars', 'trees', 'timeline', 'panes', 'tabs', 'overlays', 'controls', 'states', 'messages', 'elasticScroll', 'edgePeek'] as const) if (typeof saved[key] === 'boolean') next[key] = saved[key];
      if (saved.pace === 'quick') next.pace = 'quick';
      if (saved.edgePeekSensitivity === 'low' || saved.edgePeekSensitivity === 'high') next.edgePeekSensitivity = saved.edgePeekSensitivity;
      setPreferences(next);
    }
  } catch { /* A blocked storage area should not disable motion. */ }
  console.info('[Native Polish] loaded', JSON.stringify({ version: VERSION, preferences: getPreferences(), reduceMotion: reduceMotion.matches }));
  let disposed = false;
  let pending: Capture | null = null;
  let frame = 0;
  let deadline = 0;
  let layoutPolling = 0;
  let passiveFrame = 0;
  let panelBaselineFrame = 0;
  let panelBaseline = new Map<string, PanelSnapshot>();
  let quietUntil = 0;
  let workspaceQuietUntil = 0;
  let pointerOrigin: { x: number; y: number } | null = null;
  let suspended = document.hidden || !document.hasFocus();
  let composing = false;
  const panelExits = new Set<Element>();
  const panelEntries = new Map<Element, PanelSnapshot>();
  // Retained panel -> its shrinking exit copy.
  const panelCopies = new Map<Element, Element>();
  const active = new Map<Element, () => void>();
  const ghosts = new Set<Element>();
  let edgePeek: ReturnType<typeof installEdgePeek> | null = null;
  const motionReady = () => !disposed && !suspended && !edgePeek?.isTransitioning() && getPreferences().enabled && !reduceMotion.matches;
  // Layout captures stay off while an edge preview is open; its scrolling is
  // still ordinary list input, so elastic rebound uses motionReady alone.
  const canAnimate = () => motionReady() && document.body.getAttribute('data-native-polish-peek') === null;
  const duration = () => getPreferences().pace === 'quick' ? 150 : 220;

  const stopAll = (preservePanels = false) => {
    const owners = preservePanels ? [...panelEntries.keys(), ...panelExits] : [];
    for (const [el, stop] of Array.from(active)) if (!owners.includes(el) && !hasAncestor(el, owners)) stop();
    for (const ghost of ghosts) if (!owners.includes(ghost)) { ghost.remove(); ghosts.delete(ghost); }
  };
  const stopPanel = (owner: Element) => {
    for (const [el, stop] of Array.from(active)) if (el === owner || hasAncestor(el, [owner])) stop();
  };
  const panelVisible = (el: Element) => {
    if (!panelEntries.has(el)) return visible(el);
    if (!el.isConnected) return false;
    for (let ancestor: Element | null = el; ancestor; ancestor = ancestor.parentElement) {
      if (window.getComputedStyle(ancestor).getPropertyValue('display') === 'none') return false;
    }
    return true;
  };
  function animate(el: Element, frames: Record<string, string | number>[], cleanup?: (cancelled?: boolean) => void, delay = 0, milliseconds = duration(), easing = EASING) {
    active.get(el)?.();
    if (!canAnimate()) { cleanup?.(false); return; }
    return play(active, el, frames, cleanup, delay, milliseconds, easing);
  }
  function play(registry: Map<Element, () => void>, el: Element, frames: Record<string, string | number>[], cleanup: ((cancelled?: boolean) => void) | undefined, delay: number, milliseconds: number, easing: string): Animation | undefined {
    if (typeof el.animate !== 'function') { cleanup?.(false); return undefined; }
    let animation: Animation;
    try { animation = el.animate(frames, { duration: milliseconds, easing, fill: 'both', delay }); }
    catch { cleanup?.(false); return undefined; }
    let finished = false;
    const finish = (cancelled: boolean) => {
      if (finished) return;
      finished = true;
      animation.cancel();
      if (registry.get(el) === stop) registry.delete(el);
      cleanup?.(cancelled);
    };
    const stop = () => finish(true);
    registry.set(el, stop);
    void animation.finished.then(() => finish(false), () => finish(true));
    return animation;
  }
  function temporaryStyles(el: Element, values: Record<string, string>, priority = ''): () => void {
    // A shorthand can read as empty even when the host set one longhand.
    const keys = Object.keys(values).flatMap(key => key === 'overflow' ? ['overflow-x', 'overflow-y'] : [key]);
    const previous = keys.map(key => [key, el.style.getPropertyValue(key), el.style.getPropertyPriority(key)]);
    for (const [key, value] of Object.entries(values)) el.style.setProperty(key, value, priority);
    // Compare against what the browser stored, not what was written: it
    // normalizes values (`0` reads back as `0px`, `0 0` as `0px 0px`).
    const written = new Map(keys.map(key => [key, el.style.getPropertyValue(key)]));
    return () => {
      for (const [key, value, prevPriority] of previous) {
        // Restore only values still owned by us; React may have updated a style.
        if (el.style.getPropertyValue(key) !== written.get(key) || el.style.getPropertyPriority(key) !== priority) continue;
        if (value) el.style.setProperty(key, value, prevPriority);
        else el.style.removeProperty(key);
      }
    };
  }
  function exitCopy(before: Snapshot): Element {
    return inertCopy(before.copy);
  }
  function inertCopy(copy: Element): Element {
    copy.setAttribute('data-native-polish-ghost', '');
    copy.setAttribute('aria-hidden', 'true');
    copy.setAttribute('inert', '');
    for (const el of [copy, ...all(copy, '[data-testid], [id], [autofocus], [data-menu-surface], [data-history-row-id], [data-message-id]')]) {
      el.removeAttribute('data-testid'); el.removeAttribute('id'); el.removeAttribute('autofocus');
      el.removeAttribute('data-menu-surface'); el.removeAttribute('data-history-row-id'); el.removeAttribute('data-message-id');
    }
    for (const el of all(copy, 'iframe, video, audio, input, textarea')) el.remove();
    return copy;
  }
  function collectVisibleOccluders(selector: string): Map<Element, Rect> {
    const boxes = new Map<Element, Rect>();
    const add = (el: Element) => {
      if (boxes.has(el) || el.closest('[data-native-polish-ghost]')) return;
      const box = rect(el);
      if (el.isConnected && box.width > 1 && box.height > 1 && box.bottom > 0 && box.top < window.innerHeight) {
        boxes.set(el, box);
      }
    };
    for (const el of all(document.body, selector)) add(el);
    for (const closeBtn of all(document.body, '[data-testid="tool-call-sheet-close"], [data-testid="tool-call-group-sheet-close"]')) {
      if (!visible(closeBtn)) continue;
      add(closeBtn.parentElement?.parentElement ?? closeBtn.parentElement ?? closeBtn);
    }
    return boxes;
  }
  function occluderRectsFor(target: Element, occluders: ReadonlyMap<Element, Rect>, includeDescendants: boolean): Rect[] {
    const boxes: Rect[] = [];
    for (const [el, box] of occluders) {
      if (el === target || (el.contains?.(target) ?? hasAncestor(target, [el]))) continue;
      // Labels ignore their own child surfaces. Text reveals also clip against
      // overlays within their owner, such as tooltips over freshly added text.
      if (!includeDescendants && (target.contains?.(el) ?? hasAncestor(el, [target]))) continue;
      boxes.push(box);
    }
    return boxes;
  }
  function ghost(before: Snapshot, horizontal = 0, milliseconds = duration()) {
    const copy = exitCopy(before);
    const style = window.getComputedStyle(before.element);
    const r = before.box;
    const values: Record<string, string> = {
      position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      margin: '0', 'box-sizing': 'border-box', overflow: 'hidden', 'pointer-events': 'none', 'z-index': '0',
      color: style.getPropertyValue('color'), 'font-family': style.getPropertyValue('font-family'),
    };
    for (const [key, value] of Object.entries(values)) copy.style.setProperty(key, value, 'important');
    const overlayRoot = document.body.querySelector('#overlay-root');
    if (overlayRoot?.parentElement === document.body) document.body.insertBefore(copy, overlayRoot);
    else document.body.appendChild(copy);
    ghosts.add(copy);
    animate(copy, [{ opacity: 1, transform: 'translate(0,0)', clipPath: 'inset(0 0 0 0)' }, { opacity: 0, transform: `translate(${horizontal}px,-3px)`, clipPath: horizontal ? 'inset(0 0 0 0)' : 'inset(0 0 100% 0)' }], () => { copy.remove(); ghosts.delete(copy); }, 0, milliseconds);
  }
  let diffFrame = 0;
  let diffTail = false;
  // DiffSurface debounces ResizeObserver updates by 120ms unless a window
  // pointer cycle flushes its latest measured width on the next animation
  // frame. Sync each sidebar animation frame so the diff canvas widens/narrows
  // with the drawer instead of snapping after it finishes closing.
  const syncDiffViewport = () => {
    if (!window.dispatchEvent || !window.Event || !document.body.querySelector('[data-testid="git-diff-canvas-root"]')) return;
    try {
      window.dispatchEvent(new window.Event('pointerdown'));
      window.dispatchEvent(new window.Event('pointercancel'));
    } catch { /* synthetic window events are optional in non-browser test harnesses */ }
  };
  const tickDiff = () => {
    diffFrame = 0;
    syncDiffViewport();
    if (panelEntries.size || panelExits.size) {
      diffTail = true;
      diffFrame = window.requestAnimationFrame(tickDiff);
    } else if (diffTail) {
      diffTail = false;
      diffFrame = window.requestAnimationFrame(tickDiff);
    }
  };
  const startDiffSync = () => {
    diffTail = true;
    if (diffFrame) return;
    syncDiffViewport();
    diffFrame = window.requestAnimationFrame(tickDiff);
  };
  // The Explorer is a pane that can host any panel, including terminals and
  // chats. Only its tab rail and Files/Changes trees cascade; other panel
  // content appears with the drawer. Fail closed if the dock is not found.
  function cascadeRoots(el: Element, key: string): Element[] {
    if (key === 'left') return [el];
    const dock = el.matches('[data-testid="workspace-explorer-sidebar"]') ? el : el.querySelector('[data-testid="workspace-explorer-sidebar"]');
    const rail = dock?.querySelector(TAB_ROW) ? Array.from(dock.children).find(child => child.querySelector(TAB_ROW)) : null;
    return [...(rail ? [rail] : []), ...all(el, FILE_TREE + ', ' + CHANGE_TREE)];
  }
  // Measured before the width animation starts, while every item still has its
  // committed position. Bounded to the visible part of the sidebar. An edge
  // preview passes its own registry: captures and stopAll() stay off while
  // the preview owns the sidebar, so it cancels these items itself.
  function cascadePanel(el: Element, key: string, registry = active) {
    const panel = rect(el);
    const top = Math.max(panel.top, 0), bottom = Math.min(panel.bottom, window.innerHeight);
    const candidates = cascadeRoots(el, key).flatMap(root => all(root, CASCADE_ITEM)).filter(item => {
      if (item.closest('[data-native-polish-ghost]') || active.has(item) || registry.has(item)) return false;
      const r = rect(item);
      return r.width > 1 && r.height > 1 && r.height < 96 && r.bottom > top && r.top < bottom && r.right > panel.left && r.left < panel.right;
    });
    const owners = new Set(candidates);
    const items = candidates.filter(item => {
      for (let parent = item.parentElement; parent && parent !== el; parent = parent.parentElement) if (owners.has(parent)) return false;
      return true;
    }).slice(0, 60);
    if (!items.length) return;
    const quick = getPreferences().pace === 'quick';
    const edge = key === 'left' ? 'left' : 'right';
    const delays = cascadeDelays(items.map(rect), quick ? { lead: 20, step: 14, spread: 150 } : { lead: 40, step: 20, spread: 220 }, edge);
    let remaining = items.length;
    // Workspace baselines taken mid-entrance keep their previous snapshot;
    // rebase once every item has settled at its real position.
    const settled = () => { if (--remaining === 0 && !disposed) scheduleAmbient(edge === 'left' ? ['workspaces'] : ['tabs', 'files']); };
    // Items slide in from the sidebar's opening edge. The independent
    // translate property composes with host and virtualizer transforms.
    const from = edge === 'left' ? '-12px 0' : '12px 0';
    const frames = [{ opacity: 0, translate: from }, { opacity: 1, translate: '0 0' }];
    items.forEach((item, index) => registry === active
      ? animate(item, frames, settled, delays[index], quick ? 220 : 300, CASCADE_EASING)
      : play(registry, item, frames, settled, delays[index], quick ? 220 : 300, CASCADE_EASING));
  }
  function revealPanel(before: PanelSnapshot, key: string, fromWidth = 0) {
    const el = before.element;
    const width = before.box.width;
    if (width < 2) return;
    if (key === 'left' || key === 'explorer' || key === 'explorer-dock') cascadePanel(el, key);
    const content = Array.from(el.children).find(child => rect(child).width > width / 2) ?? panelContent(el);
    const restoreContent = content ? temporaryStyles(content, { 'min-width': `${width}px` }) : () => {};
    const restore = temporaryStyles(el, { overflow: 'hidden', 'min-width': '0', 'box-sizing': 'border-box', 'flex-shrink': '0' });
    panelEntries.set(el, before);
    startDiffSync();
    animate(el, [{ width: `${fromWidth}px`, opacity: 0.4 }, { width: `${width}px`, opacity: 1 }], () => { restoreContent(); restore(); panelEntries.delete(el); });
  }
  function hidePanel(before: PanelSnapshot, key: string, fromWidth = before.box.width) {
    const el = before.element;
    if (el.isConnected && key !== 'left') {
      // The Explorer dock is retained with display:none and keeps its layout
      // when it closes. Animate the real element for the duration of the exit:
      // a copy would lose canvas pixels (diff, terminal) and clone webviews.
      panelExits.add(el);
      // Paseo 0.17 hides the dock with a Unistyles class, so the override must
      // be !important, and restored with that same priority or it stays open.
      const restoreDisplay = temporaryStyles(el, { display: 'flex' }, 'important');
      const restoreLayout = temporaryStyles(el, { overflow: 'hidden', 'min-width': '0', 'box-sizing': 'border-box', 'pointer-events': 'none', 'flex-shrink': '0' });
      const restore = () => { restoreLayout(); restoreDisplay(); };
      const content = panelContent(el);
      const restoreContent = content ? temporaryStyles(content, { 'min-width': `${before.box.width}px` }) : () => {};
      startDiffSync();
      animate(el, [{ width: `${fromWidth}px`, opacity: 1 }, { width: '0px', opacity: 0.3 }], () => { restoreContent(); restore(); panelExits.delete(el); });
      return;
    }
    // An unmounted Explorer (older Paseo, or the Changes rail) leaves only its
    // slot. The retained left sidebar re-renders before Paseo hides it: once it
    // no longer owns the top-left window corner, its traffic-light row is gone
    // and every row sits higher. Either way, shrink an inert copy of the
    // pre-close layout in the original flex slot so adjacent panes still expand
    // progressively.
    let slot: Element | null = null;
    if (el.isConnected) {
      slot = el;
      while (slot.parentElement && slot.parentElement !== before.parent) slot = slot.parentElement;
      if (slot.parentElement !== before.parent) slot = null;
    }
    if (el.isConnected && !slot) return;
    const lists = all(before.copy, PANEL_SCROLL);
    const copy = exitCopy(before);
    const values: Record<string, string> = { display: 'flex', position: 'relative', width: `${before.box.width}px`, height: `${before.box.height}px`, 'min-width': '0', 'flex-shrink': '0', 'box-sizing': 'border-box', overflow: 'hidden', 'pointer-events': 'none' };
    // An !important width would override the Web Animations width frames.
    for (const [property, value] of Object.entries(values)) copy.style.setProperty(property, value, property === 'width' ? '' : 'important');
    panelContent(copy)?.style.setProperty('min-width', `${before.box.width}px`);
    // Before insertion: the copy itself must not count as a live user of a class.
    const rules = restoreUnistyles(copy, before.css);
    let cleanupHost = () => {};
    if (slot && before.parent) before.parent.insertBefore(copy, slot);
    else if (before.parent?.isConnected) before.parent.insertBefore(copy, before.next?.parentElement === before.parent ? before.next : null);
    else if (before.grandparent?.isConnected) {
      // ChangesSurface unmounts the TreeRail row wrapper when its tree rail
      // closes, leaving the diff container as the live parent. Hold the rail
      // slot inside that container so the diff widens smoothly as it closes.
      const host = before.grandparent;
      const sibling = firstBoxChild(host);
      const restoreHost = temporaryStyles(host, { 'flex-direction': 'row' });
      const restoreSibling = sibling ? temporaryStyles(sibling, { 'min-width': '0' }) : () => {};
      host.insertBefore(copy, key === 'left' ? host.children[0] ?? null : null);
      cleanupHost = () => { restoreSibling(); restoreHost(); };
    } else {
      rules?.remove();
      ghost(before, key === 'left' ? -before.box.width : before.box.width);
      return;
    }
    lists.forEach((list, index) => {
      const [top, left] = before.scrolls[index] ?? [0, 0];
      list.scrollTop = top; list.scrollLeft = left;
    });
    ghosts.add(copy);
    panelExits.add(copy);
    // The retained element stays hidden by the host. Track it so ambient
    // list/pane motion stays out of the exit, and a reopen can drop the copy.
    if (slot) { panelExits.add(el); panelCopies.set(el, copy); }
    startDiffSync();
    animate(copy, [{ width: `${fromWidth}px`, opacity: 1 }, { width: '0px', opacity: 0.3 }], () => {
      copy.remove(); ghosts.delete(copy); panelExits.delete(copy); rules?.remove(); cleanupHost();
      if (panelCopies.get(el) === copy) { panelCopies.delete(el); panelExits.delete(el); }
    });
  }
  function animatePanes(before: Map<string, PaneBox>, after: Map<string, PaneBox>) {
    let changed = false;
    for (const [key, next] of after) {
      if (active.has(next.element)) continue;
      const old = before.get(key);
      if (!old) {
        // Retained split children can become visible before Reanimated commits
        // their flex sizes. Keep waiting for the existing pane's geometry too.
        animate(next.element, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }]);
        continue;
      }
      const dx = old.box.left - next.box.left;
      const dy = old.box.top - next.box.top;
      const sx = old.box.width / next.box.width;
      const sy = old.box.height / next.box.height;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002) continue;
      changed = true;
      const restore = temporaryStyles(next.element, { 'transform-origin': '0 0', overflow: 'hidden' });
      animate(next.element, [{ transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transform: 'translate(0,0) scale(1,1)' }], restore);
    }
    return changed;
  }
  function animateDisclosure(before: Disclosure) {
    const el = before.element;
    if (!visible(el)) return;
    const disclosureChat = before.chat ?? el.closest(CHAT);
    if (disclosureChat) {
      const chatState = chats.get(disclosureChat);
      if (
        disclosureChat.getAttribute('data-native-polish-hydrating') === 'true' ||
        !chatState ||
        Date.now() < chatState.hydrationQuietUntil
      ) {
        return;
      }
    }
    const children = disclosureChildren(el);
    const toggle = before.toggle?.isConnected && hasAncestor(before.toggle, [el])
      ? before.toggle
      : (before.isBubble ? bubbleToggleFor(el) : el.querySelector('[role="button"][aria-expanded]'));
    const preview = before.isBubble
      ? (before.preview?.isConnected && hasAncestor(before.preview, [el])
        ? before.preview
        : (toggle ? children.find(child => child !== toggle) ?? null : null))
      : null;
    const ariaExpanded = toggle?.getAttribute('aria-expanded');
    const currentExpanded = before.isBubble
      ? bubbleExpandedState(toggle, preview)
      : (ariaExpanded === 'true' ? true : ariaExpanded === 'false' ? false : null);
    const toggleFlipped = before.expanded !== null && before.expanded !== undefined && currentExpanded !== null && currentExpanded !== undefined && before.expanded !== currentExpanded;
    const childrenChanged = children.length !== before.children.length || children.some((child, index) => child !== before.children[index]);
    // Streamed text, syntax highlighting and hover updates must not trigger a
    // new expand animation. Only a change in direct detail children or toggle state does.
    if (!childrenChanged && !toggleFlipped) return;
    const height = rect(el).height;
    if (Math.abs(height - before.height) < 2) return;
    active.get(el)?.();

    if (before.isBubble) {
      if (preview && before.previewHeight !== undefined) {
        const previewHeight = rect(preview).height;
        if (shouldAnimateChatDisclosure({
          isBubble: true,
          beforeExpanded: before.expanded,
          currentExpanded,
          beforeHeight: before.previewHeight,
          currentHeight: previewHeight,
        })) {
          active.get(preview)?.();
          if (toggle) active.get(toggle)?.();
          const expanding = previewHeight > before.previewHeight;
          const currentToggleMarginTop = toggle
            ? Number.parseFloat(window.getComputedStyle(toggle).getPropertyValue('margin-top')) || 0
            : undefined;
          const motion = chatDisclosureMotion({
            expanding,
            beforeHeight: before.previewHeight,
            currentHeight: previewHeight,
            beforeBubbleHeight: before.height,
            currentBubbleHeight: height,
            beforeToggleMarginTop: before.toggleMarginTop,
            currentToggleMarginTop,
          });
          const finishChatHeight = beginChatHeightAnimation(before.chat ?? el.closest(CHAT), el);
          const restoreBubble = motion.bubbleKeyframes ? temporaryStyles(el, motion.bubbleStyles) : null;
          const restorePreview = temporaryStyles(preview, motion.styles, motion.priority);
          if (motion.bubbleKeyframes) {
            animate(el, motion.bubbleKeyframes, (cancelled) => {
              restoreBubble?.();
              active.get(preview)?.();
              if (toggle) active.get(toggle)?.();
              finishChatHeight(cancelled);
            });
          } else {
            const stopBubble = () => {
              active.get(preview)?.();
              if (toggle) active.get(toggle)?.();
              finishChatHeight(true);
            };
            active.set(el, stopBubble);
          }
          animate(preview, motion.keyframes, (cancelled) => {
            if (!motion.bubbleKeyframes) active.delete(el);
            restorePreview();
            finishChatHeight(cancelled);
          });
          if (toggle && motion.toggleKeyframes) {
            animate(toggle, motion.toggleKeyframes);
          }
          // If the host MutationObserver jumped scrollTop in the same microtask
          // before the bubble height animation constrained the layout, restore
          // the pre-commit scrollTop so the host ResizeObserver / follow loop
          // eases scrollTop smoothly with the bubble's height curve.
          if (expanding && before.chat && before.scrollTop !== undefined && before.chat.scrollTop > before.scrollTop) {
            before.chat.scrollTop = before.scrollTop;
          }
        }
      }
      return;
    }

    const finishChatHeight = beginChatHeightAnimation(before.chat ?? el.closest(CHAT), el);
    const closingTool = el.matches(TOOL) && height < before.height;
    const copies: Element[] = [];
    const sheets: Element[] = [];
    const restorePosition = closingTool && window.getComputedStyle(el).getPropertyValue('position') === 'static'
      ? temporaryStyles(el, { position: 'relative' })
      : () => {};
    if (closingTool) {
      for (const detail of before.details) {
        if (detail.element.isConnected) continue;
        const copy = exitCopy(detail);
        const sheet = restoreUnistyles(copy, before.css ?? '');
        if (sheet) sheets.push(sheet);
        for (const [key, value] of Object.entries({
          position: 'absolute', left: `${detail.left}px`, top: `${detail.top}px`,
          width: `${detail.box.width}px`, height: `${detail.box.height}px`, margin: '0',
          'box-sizing': 'border-box', 'pointer-events': 'none',
        })) copy.style.setProperty(key, value, 'important');
        el.appendChild(copy);
        const nodes = [copy, ...all(copy, '*').slice(0, 500)];
        for (const [index, top, left] of detail.scrolls) {
          if (nodes[index]) { nodes[index].scrollTop = top; nodes[index].scrollLeft = left; }
        }
        ghosts.add(copy);
        copies.push(copy);
      }
    }
    const restore = temporaryStyles(el, { overflow: 'hidden', 'box-sizing': 'border-box', 'min-height': '0' });
    animate(el, [{ height: `${before.height}px` }, { height: `${height}px` }], (cancelled) => {
      for (const copy of copies) { copy.remove(); ghosts.delete(copy); }
      for (const sheet of sheets) sheet.remove();
      restorePosition();
      restore();
      finishChatHeight(cancelled);
    });
    if (height > before.height) {
      for (const detail of children.slice(1)) {
        if (before.children.includes(detail)) continue;
        animate(detail, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'translateY(0)' }]);
      }
    } else if (!closingTool) for (const detail of before.details) if (!detail.element.isConnected) ghost(detail);
  }
  function animateTree(before: Tree, after: Tree | null) {
    if (!after || after.element !== before.element) return;
    const oldRows = new Map(before.rows.map(row => [row.key, row]));
    const nextKeys = new Set(after.rows.map(row => row.key));
    if (before.rows.length === after.rows.length && before.rows.every((row, index) => row.key === after.rows[index].key)) return;
    // A folder disclosure can affect the virtualizer's measurements for every
    // row, including those above the clicked folder. Only rows after that
    // folder have a real disclosure-driven position change.
    const anchorKey = before.anchorKey ?? after.anchorKey;
    const beforeAnchor = before.rows.find(row => row.key === anchorKey) ?? null;
    const afterAnchor = after.rows.find(row => row.key === anchorKey) ?? null;
    const previousRows = treeRowsAfterAnchor(before.rows, beforeAnchor);
    const nextRows = treeRowsAfterAnchor(after.rows, afterAnchor);
    // A moved folder carries all of its descendants. Giving those descendants
    // the same FLIP translation applies the delta twice, then makes them snap
    // back when their independent animation ends.
    const translations = new Map(treeMotionOwners(nextRows.map(row => {
      const old = oldRows.get(row.key);
      return { row, translation: old ? treeRowTranslation(old.box.top - row.box.top) : null };
    }), (ancestor, descendant) => hasAncestor(descendant.element, [ancestor.element]))
      .map(({ row, translation }) => [row.element, translation!]));
    // Bound work for very large trees; the viewport's rows still move together.
    for (const row of previousRows.slice(0, 80)) if (!nextKeys.has(row.key)) ghost(row);
    let entered = 0;
    for (const row of nextRows.slice(0, 100)) {
      const old = oldRows.get(row.key);
      if (!old) {
        // Diff rows can already have a host transform for virtualized layout.
        // Animating `transform` would replace that position and scatter rows
        // during a folder collapse/expand. The independent translate property
        // composes with the host transform instead.
        animate(row.element, [{ opacity: 0, translate: '0 -5px' }, { opacity: 1, translate: '0 0' }], undefined, Math.min(entered++ * 8, 48));
      } else {
        const translation = translations.get(row.element);
        if (translation) animate(row.element, [{ translate: translation }, { translate: '0 0' }]);
      }
    }
  }

  // Persistent observation adds motion to async updates (new tabs/messages and
  // status changes) without relying on a click being in progress. Tool text is
  // compared only in memory to detect appended content; it never leaves the client.
  interface TabState { chip: Element; shot: Snapshot; left: number }
  let tabRows = new Map<Element, Map<string, TabState>>();
  interface WorkspaceAnchor { shot: Snapshot; top: number; left: number; project: string | null }
  interface WorkspaceList {
    bounds: Rect; keys: Set<string>; anchorKeys: Set<string>; sections: Map<string, string | null>; projectKeys: Set<string>;
    projects: Map<string, Snapshot>; anchors: Map<string, WorkspaceAnchor>; expanded: Map<string, string | null>;
  }
  let workspaceLists = new Map<Element, WorkspaceList>();
  // Keep the workspace row as well as the label's DOM snapshot. React can
  // remove the final meta-container along with the label, leaving the label's
  // parent disconnected by the time this observer gets to animate it. The row
  // is still mounted and is the thing whose shrinking height must be owned.
  interface WorkspaceMetaState { shot: Snapshot; row: Element; rowHeight: number; top: number; left: number }
  let workspaceMeta = new Map<string, Map<string, WorkspaceMetaState>>();
  let workspaceTitleBaseline = new Map<string, string>();
  interface TitleCover { overlay: Element; restoreNode: () => void }
  interface TitleReveal { key: string; target: string; revealed: number; cover: TitleCover; stop: () => void }
  const titleReveals = new Map<Element, TitleReveal>();
  // A row whose reveal owns it is looked up here instead of re-deriving its
  // title node from the DOM, whose text is transiently empty/partial mid-reveal
  // and would otherwise be misidentified as a different row element entirely.
  const titleRevealKeys = new Map<string, Element>();
  let titleFrame = 0;
  let titleLastTime = 0;
  interface FloatingSnapshot extends Snapshot { opacity: number; hostExit: boolean }
  let floating = new Map<Element, FloatingSnapshot>();
  let paneBaseline = paneBoxes();
  let paneTransition: Map<string, PaneBox> | null = null;
  let paneTransitionUntil = 0;
  let fileIcons = new Map<Element, string>();
  let toolIcons = new Map<Element, string>();
  let toolShimmers = new Map<Element, ToolDetailShimmerState>();
  let toolLabels = new Map<Element, ToolLabelState>();
  let toolGroupItems = new Map<Element, Set<Element>>();
  const seenToolSummaries = new WeakMap<Element, { contextKey: string; rows: Set<string> }>();
  let agentStates = new Map<Element, string>();
  const tabSettling = new WeakMap<Element, number>();
  interface ChatState {
    contextKey: string;
    rowIds: Set<string>;
    rowTops: Map<string, number>;
    seen: Set<string>;
    seenUserMessages: Set<string>;
    seenCompactions: Set<string>;
    seenWorkedFooters: Set<string>;
    pending: Set<string>;
    running: boolean;
    completedFooterPendingUntil: number;
    scrollTop: number;
    compensatedScrollTop: number;
    pendingBottomUntil: number;
    userScrolledUp: boolean;
    maxScrollTop: number;
    scrollHeight: number;
    clientHeight: number;
    clientWidth: number;
    footer: Element | null;
    footerTop: number | null;
    stream: StreamRowState | null;
    handoff: (StreamRowState & { expires: number }) | null;
    handoffQuietUntil: number;
    hydrationQuietUntil: number;
    reflowQuietUntil: number;
    textSignature: string;
    lastUserEntranceAt: number;
    userEntranceRows: Map<string, { row: Element; text: string }>;
  }
  interface StreamRowState { id: string; index: number; text: string }
  interface ContentRise { start(distance: number): void; prepare(distance: number): void; cancel(): void; getOffset(row?: Element): number }
  interface ChatHeightAnimationToken { element: Element }
  interface ComposerPillState {
    kind: 'queued' | 'attachment' | 'track';
    element: Element;
    box: Rect;
    text: string;
  }
  interface QueuedPillExit {
    chat: Element;
    contextKey: string;
    box: Rect;
    text: string;
    at: number;
  }
  const chats = new WeakMap<Element, ChatState>();
  const userEntranceAnimations = new WeakMap<Element, {
    animation: Animation;
    delayMs: number;
    durationMs: number;
    offsetY?: number;
  }>();
  const chatQuestions = new WeakMap<Element, { contextKey: string; present: boolean; resolutionUntil: number; answerUntil: number; submitUntil: number; localAnswerRowId: string | null }>();
  let visibleChats = new Set<Element>();
  let composerPills = new Map<Element, {
    contextKey: string;
    chat: Element | null;
    pills: Map<string | Element, ComposerPillState>;
  }>();
  const recentQueuedPillExits: QueuedPillExit[] = [];
  const hydrationTimers = new Map<Element, number>();
  const seenWorkedFooterNodes = new WeakSet<Element>();
  const chatDisclosureQuietUntil = new WeakMap<Element, number>();
  const chatHeightAnimations = new WeakMap<Element, Set<ChatHeightAnimationToken>>();
  const timelineRises = new WeakMap<Element, ContentRise>();
  const footerRises = new WeakMap<Element, ContentRise>();
  const toolDetailRises = new WeakMap<Element, ContentRise>();
  const contentRises = new Set<ContentRise>();
  const chatImageSeen = new WeakMap<Element, { contextKey: string; rows: Map<string, Set<number>> }>();
  const chatImageRecentRows = new WeakMap<Element, Map<string, number>>();
  const imagePlaceholders = new Map<Element, () => void>();
  interface ToolDetailTextState {
    text: string;
    owner: Element;
    box: Element;
    committedHeight: number;
    contentHeight: number;
  }
  interface ToolDetailReveal {
    owner: Element;
    clipBoxes: Element[];
    startOffset: number;
    endOffset: number;
    backdropFrames: Record<string, string | number>[];
    durationMs: number;
    root: Element;
    blurLayer: Element;
    tintLayer: Element;
    blurCovers: Element[];
    tintCovers: Element[];
    restoreHost: () => void;
  }
  let toolDetailText = new Map<Element, ToolDetailTextState>();
  const toolDetailHeightTweens = new WeakMap<Element, {
    scrollBox: Element | null;
    measureNaturalHeight: () => number;
  }>();
  const toolDetailReveals = new Set<ToolDetailReveal>();
  const revealHostPositions = new WeakMap<Element, { count: number; restore: () => void }>();
  let revealFrame = 0;
  const decorations = new Map<Element, () => void>();
  type Region = 'controls' | 'workspaces' | 'tabs' | 'floating' | 'panes' | 'agents' | 'files' | 'tools' | 'messages' | 'elastic';
  const regions: Region[] = ['controls', 'workspaces', 'tabs', 'floating', 'panes', 'agents', 'files', 'tools', 'messages', 'elastic'];
  const dirty = new Set<Region>();
  let scrollDeadline = 0;
  const elastic = installElasticScroll({
    enabled: () => motionReady() && getPreferences().elasticScroll,
    quick: () => getPreferences().pace === 'quick',
    onRest: () => { quietUntil = Math.max(quietUntil, Date.now() + 350); scheduleAmbient(['workspaces', 'tabs', 'messages']); },
  });
  const stylesheet = document.createElement('style');
  stylesheet.setAttribute('data-native-polish-style', '');
  stylesheet.textContent = `
    body[data-native-polish-controls="true"] :is([role="button"],button,[role="menuitem"],[aria-selected]) {
      transition-property: background-color,color,border-color,outline-color,box-shadow;
      transition-duration: 110ms;
      transition-timing-function: cubic-bezier(0.22,1,0.36,1);
    }
    body[data-native-polish-controls="true"] [data-native-polish-pressable] {
      transition-property: background-color,color,border-color,outline-color,box-shadow,scale;
      transition-duration: 110ms;
    }
    body[data-native-polish-controls="true"] [data-native-polish-pressable]:active:not([aria-disabled="true"]):not(:disabled) { scale: .97; }
    body[data-native-polish-tabs="true"] ${TAB} {
      transition-property: background-color,color,border-color;
      transition-duration: 150ms;
      transition-timing-function: cubic-bezier(0.22,1,0.36,1);
    }
    body[data-native-polish-trees="true"] [data-native-polish-chevron] {
      transition: transform 160ms cubic-bezier(0.22,1,0.36,1);
    }
    body[data-native-polish-states="true"] :is(${TAB},[data-testid^="sidebar-workspace-"]) :is(svg,path,circle) {
      transition: color 150ms,stroke 150ms,fill 150ms;
    }
    [data-window-content="true"], ${CHAT} {
      position: relative;
      z-index: 0;
      isolation: isolate;
    }
    body[data-native-polish-motion="true"] ${CHAT_TIMELINE} {
      will-change: transform;
    }
    @keyframes paseo-toolcall-shimmer {
      0% { background-position: var(--paseo-shimmer-start, -200px) 0; }
      100% { background-position: var(--paseo-shimmer-end, 200px) 0; }
    }
    body[data-native-polish-timeline="true"] [data-native-polish-tool-label] {
      width: auto !important;
      overflow: visible !important;
    }
    body[data-native-polish-timeline="true"] [data-native-polish-shimmer-parent] {
      position: relative !important;
      overflow: hidden !important;
      isolation: isolate;
      z-index: 0;
    }
    body[data-native-polish-timeline="true"] :is(${TOOL}) [style*="--paseo-shimmer"] {
      opacity: 0 !important;
    }
    [data-native-polish-shimmer-overlay] {
      display: none;
    }
    body[data-native-polish-timeline="true"] [data-native-polish-shimmer-overlay] {
      position: absolute;
      inset: 0;
      z-index: 1;
      display: flex;
      flex-direction: row;
      align-items: center;
      overflow: hidden;
      pointer-events: none;
    }
    body[data-native-polish-timeline="true"] [data-native-polish-shimmer-text] {
      color: transparent !important;
      -webkit-text-fill-color: transparent !important;
      background-image: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.45) 24%, #ffffff 40%, #ffffff 60%, rgba(255, 255, 255, 0.45) 76%, rgba(255, 255, 255, 0) 100%) !important;
      background-size: ${TOOL_SHIMMER_PEAK_WIDTH_PX}px 100% !important;
      background-repeat: no-repeat !important;
      background-clip: text !important;
      -webkit-background-clip: text !important;
      white-space: nowrap !important;
      animation-name: paseo-toolcall-shimmer !important;
      animation-duration: ${TOOL_SHIMMER_DURATION_MS}ms !important;
      animation-timing-function: linear !important;
      animation-iteration-count: infinite !important;
      animation-delay: var(--native-polish-shimmer-delay, 0ms) !important;
      --paseo-shimmer-start: var(--native-polish-shimmer-start, ${TOOL_SHIMMER_TRACK_START_PX}px) !important;
      --paseo-shimmer-end: var(--native-polish-shimmer-end, ${TOOL_SHIMMER_TRACK_END_PX}px) !important;
    }
    body[data-native-polish-timeline="true"] [data-native-polish-shimmer-text="primary"] {
      flex-shrink: 0;
    }
    body[data-native-polish-timeline="true"] [data-native-polish-shimmer-text="secondary"] {
      flex-shrink: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* A transformed assistant is temporarily a plugin stream item, so core
       assigns the default 16px inter-item gap. Offset only that difference;
       when core resumes rendering, both the plugin node and correction leave
       together and the text keeps the same screen position. */
    [data-testid="native-polish-streaming-assistant"][data-native-polish-gap-above="user"] { margin-top: -16px; }
    [data-testid="native-polish-streaming-assistant"][data-native-polish-gap-above="tool"] { margin-top: -12px; }
    [data-testid="native-polish-streaming-assistant"][data-native-polish-gap-below="default"] { padding-bottom: 12px; }
    ${CHAT}[data-native-polish-hydrating="true"],
    ${CHAT}[data-native-polish-hydrating="true"] * {
      transition: none !important;
    }
  `;
  document.head.appendChild(stylesheet);
  function clearLegacyPrecondense() {
    for (const node of all(document.body, '[data-native-polish-precondense-fade="true"][data-native-polish-ghost], [data-native-polish-precondense-toggle="true"][data-native-polish-ghost]')) node.remove();
    for (const preview of all(document.body, '[data-native-polish-precondense-preview="true"]')) preview.removeAttribute('data-native-polish-precondense-preview');
  }
  clearLegacyPrecondense();
  function updateMotionFlags() {
    const preferences = getPreferences();
    for (const key of ['controls', 'tabs', 'trees', 'states', 'timeline'] as const) document.body.setAttribute(`data-native-polish-${key}`, String(canAnimate() && preferences[key]));
    document.body.setAttribute('data-native-polish-motion', String(canAnimate()));
  }
  function decorate(el: Element, attribute: string) {
    if (el.getAttribute(attribute) !== null) return;
    el.setAttribute(attribute, '');
    decorations.set(el, () => el.removeAttribute(attribute));
  }
  function decorateControls() {
    for (const button of live('[role="button"],button').slice(0, 250)) {
      const r = rect(button);
      if (r.width <= 100 && r.height <= 56 && !button.matches(TAB) && !button.closest(FILE_TREE + ', ' + CHANGE_TREE + ', ' + TOOL) && !button.matches('[role="separator"]')) decorate(button, 'data-native-polish-pressable');
    }
    for (const row of live(FILE_ROW + ', ' + CHANGE_ROW).slice(0, 180)) {
      const svg = row.querySelector('svg');
      if (!svg || !chevron(svg)) continue;
      const owner = layoutParent(svg);
      if (owner && rect(owner).width <= 24) decorate(owner, 'data-native-polish-chevron');
    }
    for (const [el, cleanup] of decorations) if (!el.isConnected) { cleanup(); decorations.delete(el); }
  }
  function collapseTab(before: Snapshot) {
    if (!before.parent?.isConnected) { ghost(before); return; }
    const copy = exitCopy(before);
    const r = before.box;
    for (const [property, value] of Object.entries({ width: `${r.width}px`, 'max-width': `${r.width}px`, 'min-width': '0', height: `${r.height}px`, overflow: 'hidden', 'flex-shrink': '0', 'pointer-events': 'none' })) copy.style.setProperty(property, value);
    before.parent.insertBefore(copy, before.next?.parentElement === before.parent ? before.next : null);
    ghosts.add(copy);
    animate(copy, [{ width: `${r.width}px`, opacity: 1 }, { width: '0px', opacity: 0 }], () => { copy.remove(); ghosts.delete(copy); }, 0, Math.round(duration() * .75));
  }
  // The host eases its own row to the content's new, smaller measured height
  // with overflow clipped to that target. Our own in-flow exit/entrance still
  // needs the old, larger extent for its own duration, or the host's already-
  // shrinking clip silently hides it. Relax any clipping ancestor up to the
  // row for that window, then let it settle back once our clone is gone.
  function releaseRowClip(from: Element, row: Element): () => void {
    const restores: (() => void)[] = [];
    for (let at: Element | null = from; at && at !== row; at = at.parentElement) {
      if (at.getAttribute('data-native-polish-shimmer-parent') !== null || at.getAttribute('data-native-polish-shimmer-overlay') !== null) continue;
      const style = window.getComputedStyle(at);
      const clipped = /^(hidden|clip)$/.test(style.getPropertyValue('overflow-y') || style.getPropertyValue('overflow'));
      if (clipped || at.style.getPropertyValue('height')) restores.push(temporaryStyles(at, { overflow: 'visible', height: 'auto', 'max-height': 'none' }));
    }
    return () => { for (const restore of restores) restore(); };
  }
  // The host has already committed the smaller workspace row by the time the
  // observer runs. Never re-expand that row: its flex/grid alignment would
  // reflow the title, unread dot, and timestamp while its height animates.
  // Instead, retain the removed chips as fixed ghosts and collapse equivalent
  // trailing space after the committed row. Following workspaces ease upward,
  // while every surviving part of this row stays in its final layout.
  function collapseMetaItems(items: WorkspaceMetaState[]) {
    if (!items.length) return;
    // A final label commonly takes its now-empty parent with it. Its saved
    // workspace row gives us a height owner even though every label parent is
    // gone, so the next workspace does not jump upward before the ghost fades.
    const row = items.find(item => item.row.isConnected)?.row
      ?? items.find(item => item.shot.parent?.isConnected)?.shot.parent?.closest(WORKSPACE_ROW)
      ?? null;
    if (!row) { for (const item of items) ghost(item.shot); return; }
    const afterHeight = rect(row).height;
    const beforeHeight = Math.max(...items.map(item => item.rowHeight));
    const milliseconds = Math.round(duration() * .75);
    for (const item of items) ghost(item.shot, 0, milliseconds);
    const shrink = beforeHeight - afterHeight;
    if (shrink <= 1) return;
    const baseMargin = parseFloat(window.getComputedStyle(row).getPropertyValue('margin-bottom')) || 0;
    const expandedMargin = baseMargin + shrink;
    // The added margin restores the following row to its pre-removal position
    // without changing this row's own child layout. Animate it back to the
    // host baseline to produce the same smooth vertical collapse.
    const restoreRow = temporaryStyles(row, { 'margin-bottom': `${expandedMargin}px` });
    animate(row, [{ marginBottom: `${expandedMargin}px` }, { marginBottom: `${baseMargin}px` }], restoreRow, 0, milliseconds);
  }
  function updateWorkspaceRows(allow: boolean) {
    const nextLists = new Map<Element, WorkspaceList>();
    for (const scroll of live(WORKSPACE_SCROLL)) {
      const old = workspaceLists.get(scroll);
      const bounds = rect(scroll);
      // Membership includes offscreen rows, so scrolling cannot look like a
      // workspace creation/archive. Only visible content is copied/measured.
      const rows = all(scroll, WORKSPACE_ROW).filter(el => !el.closest('[data-native-polish-ghost]'));
      const keys = new Set(rows.map(el => el.getAttribute('data-testid')!));
      const sections = new Map(rows.map(el => [el.getAttribute('data-testid')!, el.closest(WORKSPACE_SECTION)?.getAttribute('data-testid') ?? null]));
      const headers = all(scroll, PROJECT).filter(el => !el.closest('[data-native-polish-ghost]'));
      const projectKeys = new Set(headers.map(el => el.getAttribute('data-testid')!));
      const elements = all(scroll, WORKSPACE_ANCHOR).filter(el => !el.closest('[data-native-polish-ghost]'));
      const anchorKeys = new Set(elements.map(el => el.getAttribute('data-testid')!));
      const expanded = new Map(all(scroll, '[aria-expanded][data-testid]').filter(el => !el.closest('[data-native-polish-ghost]')).map(el => [el.getAttribute('data-testid')!, el.getAttribute('aria-expanded')]));
      const toggled = old && Array.from(expanded).some(([key, value]) => old.expanded.has(key) && old.expanded.get(key) !== value);
      const sameOrder = (a: Set<string>, b: Set<string>) => {
        const previous = Array.from(b);
        return a.size === b.size && Array.from(a).every((key, index) => key === previous[index]);
      };
      const changed = old && (!sameOrder(anchorKeys, old.anchorKeys)
        || Array.from(sections).some(([key, section]) => old.sections.has(key) && old.sections.get(key) !== section));
      const allowed = allow && getPreferences().sidebars && old && !toggled && Date.now() >= Math.max(quietUntil, workspaceQuietUntil)
        && !panelEntries.size && !panelExits.size && !hasAncestor(scroll, active.keys())
        && pending?.disclosure?.element.closest(WORKSPACE_SCROLL) !== scroll;
      // A second real list commit may interrupt a transition. Start from its
      // current visual position, then measure the clean destination layout.
      // Animation-generated mutations alone never restart row movement.
      if (allowed && changed) {
        for (const [key, before] of old.projects) if (active.has(before.element)) {
          if (before.element.isConnected) {
            const matrix = /^matrix(?:3d)?\(([^)]+)\)$/.exec(window.getComputedStyle(before.element).getPropertyValue('transform'));
            const values = matrix?.[1].split(',').map(Number);
            if (values && (values.length === 6 || values.length === 16)) {
              const dx = values[values.length === 16 ? 12 : 4];
              const dy = values[values.length === 16 ? 13 : 5];
              if (Number.isFinite(dx) && Number.isFinite(dy)) {
                for (const item of old.anchors.values()) if (item.project === key) { item.top += dy; item.left += dx; }
              }
            }
          }
          active.get(before.element)?.();
        }
        for (const item of old.anchors.values()) if (active.has(item.shot.element)) {
          if (item.shot.element.isConnected) {
            // The host has already moved the layout slot. Read just our
            // animated translation against the previous committed position.
            const matrix = /^matrix(?:3d)?\(([^)]+)\)$/.exec(window.getComputedStyle(item.shot.element).getPropertyValue('transform'));
            const values = matrix?.[1].split(',').map(Number);
            if (values && (values.length === 6 || values.length === 16)) {
              const dx = values[values.length === 16 ? 12 : 4];
              const dy = values[values.length === 16 ? 13 : 5];
              if (Number.isFinite(dx) && Number.isFinite(dy)) { item.top += dy; item.left += dx; }
            }
          }
          active.get(item.shot.element)?.();
        }
      }
      const projects = new Map<string, Snapshot>();
      for (const header of headers) {
        const key = header.getAttribute('data-testid')!;
        const group = header.closest('[role="group"]');
        if (!group || projects.size >= 30 || !visible(group)) continue;
        const box = rect(group);
        // Large/partially clipped groups use their visible row/header owners.
        // Never copy an entire offscreen workspace list for a project exit.
        if (box.top < bounds.top || box.bottom > bounds.bottom) continue;
        const previous = old?.projects.get(key);
        projects.set(key, active.has(group) && previous ? previous : snapshot(group));
      }
      const anchors = new Map<string, WorkspaceAnchor>();
      for (const el of elements) {
        const box = rect(el);
        if (!visible(el) || box.bottom <= bounds.top || box.top >= bounds.bottom || anchors.size >= 120) continue;
        const key = el.getAttribute('data-testid')!;
        const previous = old?.anchors.get(key);
        const moving = active.has(el) || hasAncestor(el, active.keys());
        const group = el.closest('[role="group"]');
        const project = group?.querySelector(PROJECT)?.getAttribute('data-testid') ?? null;
        anchors.set(key, moving && previous ? previous : {
          shot: snapshot(el), top: box.top - bounds.top + scroll.scrollTop,
          left: box.left - bounds.left + scroll.scrollLeft, project,
        });
      }
      nextLists.set(scroll, { bounds, keys, anchorKeys, sections, projectKeys, projects, anchors, expanded });
      // Section expansion and sidebar width already have animation owners.
      // Rebase their rows without adding another entrance/exit underneath.
      if (!allowed || !changed) continue;
      const removed = Array.from(old.keys).filter(key => !keys.has(key));
      const added = Array.from(keys).filter(key => !old.keys.has(key));
      const oldBySection = new Map<string, string[]>();
      for (const key of old.keys) {
        const section = old.sections.get(key);
        if (!section) continue;
        const list = oldBySection.get(section) ?? [];
        list.push(key);
        oldBySection.set(section, list);
      }
      const nextBySection = new Map<string, string[]>();
      for (const key of keys) {
        const section = sections.get(key);
        if (!section) continue;
        const list = nextBySection.get(section) ?? [];
        list.push(key);
        nextBySection.set(section, list);
      }
      const liftedRows = new Map<string, { top: number; left: number; section: string }>();
      const liftedSections = new Set<string>();
      const overflowDisplaced = new Set<string>();
      for (const [section, nextList] of nextBySection) {
        const topKey = nextList[0];
        const topItem = topKey ? anchors.get(topKey) : undefined;
        if (!topKey || !topItem) continue;
        const oldList = oldBySection.get(section) ?? [];
        if (old.keys.has(topKey)) {
          const oldSection = old.sections.get(topKey);
          const oldIndex = oldList.indexOf(topKey);
          const sameSectionResort = oldSection === section && oldIndex > 0
            && oldList.slice(0, oldIndex).some(k => nextList.includes(k));
          const crossStatusResort = Boolean(
            oldSection?.startsWith('sidebar-status-group-rows-')
            && section.startsWith('sidebar-status-group-rows-')
            && oldSection !== section,
          );
          if (!sameSectionResort && !crossStatusResort) continue;
          const fallbackKey = [...oldList].reverse().find(k => old.anchors.has(k));
          const origin = old.anchors.get(topKey) ?? (fallbackKey ? old.anchors.get(fallbackKey) : undefined);
          if (!origin || origin.top - topItem.top <= 1) continue;
          liftedRows.set(topKey, { top: origin.top, left: origin.left, section });
          liftedSections.add(section);
        } else if (oldList.length > 0 && nextList.length === oldList.length && nextList.includes(oldList[0])
          && sameOrder(projectKeys, old.projectKeys)
          && nextList.slice(1).every((k, i) => k === oldList[i])) {
          const displacedKey = [...oldList].reverse().find(k => !keys.has(k));
          const origin = displacedKey ? old.anchors.get(displacedKey) : undefined;
          if (!displacedKey || !origin || origin.top - topItem.top <= 1) continue;
          liftedRows.set(topKey, { top: origin.top, left: origin.left, section });
          liftedSections.add(section);
          overflowDisplaced.add(displacedKey);
        }
      }
      const shiftX = bounds.left - old.bounds.left;
      const shiftY = bounds.top - old.bounds.top;
      const shiftSnapshot = (shot: Snapshot): Snapshot => (shiftX || shiftY) ? {
        ...shot,
        box: {
          left: shot.box.left + shiftX,
          right: shot.box.right + shiftX,
          top: shot.box.top + shiftY,
          bottom: shot.box.bottom + shiftY,
          width: shot.box.width,
          height: shot.box.height,
        },
      } : shot;
      const exitingProjects = new Set<string>();
      for (const [key, before] of old.projects) if (!projectKeys.has(key)) {
        // A project can disappear from the unpinned list while its workspace
        // moves to Pinned. Keep that workspace under the row's motion owner.
        const migrated = all(before.copy, WORKSPACE_ROW).some(el => keys.has(el.getAttribute('data-testid')!));
        const shifted = shiftSnapshot(before);
        if (!migrated && shifted.box.top >= bounds.top && shifted.box.bottom <= bounds.bottom) {
          ghost(shifted, -6); exitingProjects.add(key);
        }
      }
      for (const [key, after] of projects) if (!old.projectKeys.has(key)) {
        const migrated = all(after.element, WORKSPACE_ROW).some(el => old.keys.has(el.getAttribute('data-testid')!));
        if (!migrated && !active.has(after.element) && !hasAncestor(after.element, active.keys())) {
          animate(after.element, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'translateY(0)' }]);
        }
      }
      for (const [key, item] of old.anchors) {
        if (anchorKeys.has(key) || overflowDisplaced.has(key) || (item.project && exitingProjects.has(item.project))) continue;
        // Only actual removals, including headers, exit. Offscreen movement
        // does not count as removal from the mounted sidebar list.
        if (!removed.includes(key) && !item.shot.element.matches(PROJECT + ', ' + STATUS + ', [data-testid="sidebar-pinned-section-header"], [data-testid*="sidebar-"][data-testid*="show-more"]')) continue;
        if (item.shot.element.isConnected && scroll === item.shot.element.closest(WORKSPACE_SCROLL)) continue;
        const before = item.shot ? shiftSnapshot(item.shot) : null;
        // A partially clipped row should never escape the sidebar viewport.
        if (before && before.box.top >= bounds.top && before.box.bottom <= bounds.bottom) ghost(before, -6);
      }
      let sr = 0, sg = 0, sb = 0, rem = 1;
      for (let at: Element | null = scroll; at && rem > 1e-4; at = at.parentElement) {
        const bg = window.getComputedStyle(at).getPropertyValue('background-color');
        const parts = /^rgba?\(([^)]+)\)$/i.exec(bg.trim())?.[1].match(/\d*\.?\d+%?/g);
        if (!parts || parts.length < 3) continue;
        const chan = (raw: string, scale: number) => raw.endsWith('%') ? (parseFloat(raw) / 100) * scale : parseFloat(raw);
        const r = chan(parts[0], 255), g = chan(parts[1], 255), b = chan(parts[2], 255);
        const a = parts[3] !== undefined ? Math.max(0, Math.min(1, chan(parts[3], 1))) : 1;
        if (!Number.isFinite(a) || a <= 0) continue;
        sr += r * a * rem; sg += g * a * rem; sb += b * a * rem;
        rem *= 1 - a;
      }
      sr = Math.round(sr + 20 * rem); sg = Math.round(sg + 23 * rem); sb = Math.round(sb + 22 * rem);
      const dark = (sr * 299 + sg * 587 + sb * 114) / 1000 < 128;
      const [dr, dg, db] = dark ? [Math.min(255, sr + 19), Math.min(255, sg + 19), Math.min(255, sb + 19)] : [sr, sg, sb];
      const [br, bg, bb] = dark ? [Math.min(255, sr + 17), Math.min(255, sg + 20), Math.min(255, sb + 20)] : [Math.max(0, sr - 16), Math.max(0, sg - 16), Math.max(0, sb - 14)];
      const liftDuration = Math.round(duration() * 1.6);
      for (const [key, item] of anchors) {
        const el = item.shot.element;
        if (active.has(el) || hasAncestor(el, active.keys()) || el.style.getPropertyValue('transform')) continue;
        const lifted = liftedRows.get(key);
        if (lifted) {
          const dy = lifted.top - item.top;
          const dx = lifted.left - item.left;
          const rowBg = window.getComputedStyle(el).getPropertyValue('background-color');
          const hasRowBg = Boolean(rowBg && !/^(transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/i.test(rowBg));
          const startBg = hasRowBg ? rowBg : `rgba(${dr}, ${dg}, ${db}, 0)`;
          const dragBg = `rgb(${dr}, ${dg}, ${db})`;
          const blur = dark ? 8 : 16;
          const alpha = dark ? 0.2 : 0.04;
          const restShadow = `0 0 0 1px rgba(${br}, ${bg}, ${bb}, 0), 0 4px ${blur}px rgba(0, 0, 0, 0)`;
          const liftShadow = `0 0 0 1px rgba(${br}, ${bg}, ${bb}, 1), 0 4px ${blur}px rgba(0, 0, 0, ${alpha})`;
          const cleanups: (() => void)[] = [temporaryStyles(el, { position: 'relative', 'z-index': '3' })];
          for (let at = el.parentElement; at && at !== scroll; at = at.parentElement) {
            if (window.getComputedStyle(at).getPropertyValue('display') === 'contents') continue;
            cleanups.push(temporaryStyles(at, { position: 'relative', 'z-index': '1000' }));
          }
          animate(
            el,
            [
              { transform: `translate(${dx}px,${dy}px) scale(1)`, opacity: 1, backgroundColor: startBg, boxShadow: restShadow, offset: 0 },
              { transform: `translate(${dx}px,${dy}px) scale(1.02)`, opacity: 0.9, backgroundColor: dragBg, boxShadow: liftShadow, offset: 0.18 },
              { transform: 'translate(0px,0px) scale(1.02)', opacity: 0.9, backgroundColor: dragBg, boxShadow: liftShadow, offset: 0.82 },
              { transform: 'translate(0px,0px) scale(1)', opacity: 1, backgroundColor: startBg, boxShadow: restShadow, offset: 1 },
            ],
            () => { for (const fn of cleanups) fn(); },
            0,
            liftDuration,
          );
        } else if (added.includes(key) || !old.anchorKeys.has(key)) {
          animate(el, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'translateY(0)' }]);
        } else {
          const previous = old.anchors.get(key);
          if (!previous) continue;
          const dy = previous.top - item.top;
          const dx = previous.left - item.left;
          if (Math.abs(dy) > 1 || Math.abs(dx) > 1) {
            const section = sections.get(key);
            const displacedByLift = Boolean(section && liftedSections.has(section) && dy < -1);
            animate(
              el,
              [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }],
              undefined,
              displacedByLift ? Math.round(liftDuration * 0.14) : 0,
              displacedByLift ? Math.round(liftDuration * 0.72) : duration(),
            );
          }
        }
      }
    }
    workspaceLists = nextLists;
  }
  // Covers labels plus every other meta-row item (branch, project, checks,
  // service, host badge, PR) with the same add/remove treatment. Rows are
  // scanned per scroll container, not per-row visibility (unlike live()): a
  // row scrolled just out of view must still be tracked, or the next time it
  // scrolls back in looks like a fresh mount and its baseline is lost.
  function updateWorkspaceMeta(allow: boolean) {
    const nextLists = new Map<string, Map<string, WorkspaceMetaState>>();
    for (const scroll of live(WORKSPACE_SCROLL)) {
      for (const row of all(scroll, WORKSPACE_ROW).filter(el => !el.closest('[data-native-polish-ghost]'))) {
        const key = row.getAttribute('data-testid');
        if (!key) continue;
        const old = workspaceMeta.get(key);
        const rowHeight = rect(row).height;
        const items = all(row, META_ITEM).filter(el => !el.closest('[data-native-polish-ghost]')).slice(0, 40);
        const entries = items.map(item => ({ item, id: metaItemKey(item) }));
        const present = new Set(entries.map(entry => entry.id));
        const motionAllowed = allow && getPreferences().sidebars && !!old && Date.now() >= quietUntil;
        const removed = old ? Array.from(old.keys()).filter(id => !present.has(id)) : [];
        const current = new Map<string, WorkspaceMetaState>();
        for (const { item, id } of entries) {
          const previous = old?.get(id);
          // If a second new label is still entering when its sibling is
          // removed, first settle it at Paseo's new layout. Its fresh box is
          // then a reliable FLIP destination instead of an in-flight width 0.
          if (motionAllowed && removed.length && active.has(item)) active.get(item)?.();
          const box = rect(item);
          current.set(id, active.has(item) && previous ? previous : { shot: snapshot(item), row, rowHeight, top: box.top, left: box.left });
        }
        nextLists.set(key, current);
        // A row discovered for the first time has no baseline: its items are
        // already mounted, not just added, so they must not fade in.
        if (!motionAllowed || !old) continue;
        const added = Array.from(current.keys()).filter(id => !old.has(id));
        let entered = 0;
        for (const id of added) {
          const state = current.get(id)!;
          const el = state.shot.element;
          if (active.has(el)) continue;
          const width = state.shot.box.width, height = state.shot.box.height;
          if (width < 2 || height < 2) continue;
          // Growing the item's own box (not just its opacity) slides it into
          // flow, naturally reflowing same-line siblings into place the same
          // way removal does — a separate reposition transform on those
          // siblings would fight this real layout change instead of helping it.
          // It stays invisible until the box is nearly full size (showing text
          // while the box is still small and widening reads as letters typing
          // in), but that fade-in only needs a short tail — the grow gets
          // nearly the whole duration so the sibling's reflow reads as a slide.
          const restore = temporaryStyles(el, { overflow: 'hidden', 'max-width': `${width}px`, 'max-height': `${height}px`, 'flex-shrink': '0' });
          const releaseClip = releaseRowClip(el, el.closest(WORKSPACE_SCROLL) ?? row);
          animate(el, [
            { width: '0px', height: '0px', opacity: 0, transform: 'translateY(-4px)' },
            { width: `${width}px`, height: `${height}px`, opacity: 0, transform: 'translateY(0)', offset: 0.85 },
            { width: `${width}px`, height: `${height}px`, opacity: 1, transform: 'translateY(0)' },
          ], () => { restore(); releaseClip(); }, Math.min(entered++ * 40, 160));
        }
        collapseMetaItems(removed.map(id => old.get(id)!));
        // The fixed removal ghost intentionally does not perturb the live
        // meta flow. Animate only surviving items from their old coordinates
        // to the host's final slot, so two labels entering followed by one
        // removal remains fluid without reflowing the workspace title.
        if (removed.length) for (const [id, state] of current) {
          if (added.includes(id)) continue;
          const previous = old.get(id);
          if (!previous) continue;
          const dx = previous.left - state.left;
          const dy = previous.top - state.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) animate(state.shot.element, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }]);
        }
        // Labels share a max-width budget: removing or adding one can also
        // change how much a surviving chip's own text gets truncated to. The
        // host already computed that width correctly for the new count by the
        // time we see it here, so its width snaps; only its position eases.
      }
    }
    workspaceMeta = nextLists;
  }
  // Paseo owns the actual workspace-name node. During a rename we hide only
  // that leaf (retaining its layout and the host row's real background), then
  // temporarily draw the old/new title above it.
  function paintTitleCover(overlay: Element, node: Element, host: Element) {
    const r = rect(node);
    const hostRect = host === document.body ? { left: 0, top: 0 } : rect(host);
    const style = window.getComputedStyle(node);
    const values: Record<string, string> = {
      position: host === document.body ? 'fixed' : 'absolute',
      left: `${r.left - hostRect.left}px`, top: `${r.top - hostRect.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      display: 'block', margin: '0', padding: '0', 'box-sizing': 'border-box', overflow: 'hidden', 'pointer-events': 'none', 'z-index': '1',
      'background-color': 'transparent', color: style.getPropertyValue('color'),
      'font-family': style.getPropertyValue('font-family'), 'font-size': style.getPropertyValue('font-size'),
      'font-style': style.getPropertyValue('font-style'), 'font-weight': style.getPropertyValue('font-weight'),
      'font-variant': style.getPropertyValue('font-variant'), 'font-stretch': style.getPropertyValue('font-stretch'),
      'line-height': style.getPropertyValue('line-height'), 'letter-spacing': style.getPropertyValue('letter-spacing'),
      'word-spacing': style.getPropertyValue('word-spacing'), 'text-transform': style.getPropertyValue('text-transform'),
      'text-indent': style.getPropertyValue('text-indent'), 'text-align': style.getPropertyValue('text-align'),
      'white-space': style.getPropertyValue('white-space'), direction: style.getPropertyValue('direction'),
    };
    for (const [property, value] of Object.entries(values)) overlay.style.setProperty(property, value, 'important');
  }
  function titleRevealCover(node: Element): TitleCover {
    const host = node.closest(WORKSPACE_ROW) ?? node.parentElement ?? document.body;
    const restoreHost =
      host !== document.body && window.getComputedStyle(host).getPropertyValue('position') === 'static'
        ? temporaryStyles(host, { position: 'relative' })
        : () => {};
    const overlay = document.createElement('div');
    overlay.setAttribute('data-native-polish-reveal', '');
    overlay.setAttribute('aria-hidden', 'true');
    paintTitleCover(overlay, node, host);
    const restoreHidden = temporaryStyles(node, { visibility: 'hidden' });
    host.appendChild(overlay);
    return {
      overlay,
      restoreNode: () => {
        restoreHidden();
        restoreHost();
      },
    };
  }
  function removeTitleCovers() {
    for (const state of Array.from(titleReveals.values())) state.stop();
  }
  function tickTitleReveals() {
    titleFrame = 0;
    const now = Date.now();
    const elapsed = titleLastTime ? now - titleLastTime : 16;
    titleLastTime = now;
    for (const [, state] of Array.from(titleReveals)) {
      // React may replace the leaf text span immediately after its mutation.
      // The overlay is intentionally independent of that host node: removing
      // it just because its original anchor was reconciled would expose the
      // final host title before a single reveal frame can be painted.
      if (!state.cover.overlay.isConnected) { state.stop(); continue; }
      const chars = Array.from(state.target);
      const step = computeRevealStep(chars.length - state.revealed, elapsed);
      if (step > 0) {
        state.revealed = Math.min(chars.length, state.revealed + step);
        state.cover.overlay.textContent = chars.slice(0, state.revealed).join('');
      }
      if (state.revealed >= chars.length) state.stop();
    }
    if (titleReveals.size) titleFrame = window.requestAnimationFrame(tickTitleReveals);
    else titleLastTime = 0;
  }
  function startTitleReveal(key: string, node: Element, target: string, cover: TitleCover) {
    active.get(node)?.();
    const stop = () => {
      titleReveals.delete(node);
      if (titleRevealKeys.get(key) === node) titleRevealKeys.delete(key);
      if (active.get(node) === stop) active.delete(node);
      cover.restoreNode();
      cover.overlay.remove();
    };
    active.set(node, stop);
    titleReveals.set(node, { key, target, revealed: 0, cover, stop });
    titleRevealKeys.set(key, node);
    if (!titleFrame) { titleLastTime = 0; titleFrame = window.requestAnimationFrame(tickTitleReveals); }
  }
  // Called straight from the mutation observer, not the deferred/batched
  // ambient pass: that pass runs on the next animation frame, by which point
  // the browser has already painted the host's committed rename for at least
  // one frame. Installing the cover here, in the same microtask as the host
  // mutation, keeps the final name from flashing before our reveal starts.
  function syncTitleReveal(row: Element) {
    const key = row.getAttribute('data-testid');
    if (!key) return;
    if (row.querySelector(WORKSPACE_TITLE_INPUT)) {
      // The editor temporarily owns the title slot. Drop the baseline before
      // the title returns so closing the editor never triggers a reveal.
      const activeNode = titleRevealKeys.get(key);
      if (activeNode) titleReveals.get(activeNode)?.stop();
      workspaceTitleBaseline.delete(key);
      return;
    }
    if (!canAnimate() || !getPreferences().sidebars || Date.now() < quietUntil || titleRevealKeys.has(key)) return;
    const node = workspaceTitleNode(row);
    if (!node || !visible(node)) return;
    const text = node.textContent ?? '';
    const previous = workspaceTitleBaseline.get(key);
    if (previous === undefined || previous === text) return;
    const cover = titleRevealCover(node);
    startTitleReveal(key, node, text, cover);
  }
  // A React rename can replace the old leaf span outright. In that case the
  // mutation target has already detached, so looking only at target.closest()
  // misses the rename and leaves the next animation-frame scan to replay it
  // after it was visible. The added node is still connected under its row.
  function syncTitleRevealFromMutation(record: Mutation, target: Element | null) {
    const candidates: Element[] = target ? [target] : [];
    if (record.type === 'childList') for (const node of Array.from(record.addedNodes)) {
      const element = elementOf(node);
      if (element) candidates.push(element);
    }
    for (const candidate of candidates) {
      const row = candidate.closest(WORKSPACE_ROW) ?? candidate.querySelector(WORKSPACE_ROW);
      if (row?.closest(WORKSPACE_SCROLL)) { syncTitleReveal(row); return; }
    }
  }
  // Scoped per scroll container, not per-row visibility (unlike live()): a
  // row scrolled just out of view must still be tracked, or the next time it
  // scrolls back in looks like a fresh mount and its baseline is lost.
  function updateWorkspaceTitles(allow: boolean) {
    const nextBaseline = new Map<string, string>();
    for (const scroll of live(WORKSPACE_SCROLL)) {
      for (const row of all(scroll, WORKSPACE_ROW).filter(el => !el.closest('[data-native-polish-ghost]'))) {
        const key = row.getAttribute('data-testid');
        if (!key) continue;
        const node = workspaceTitleNode(row);
        if (!node) continue;
        // A row whose title is already revealing must not be re-scanned: its
        // source leaf can be replaced while the temporary overlay finishes.
        const activeNode = titleRevealKeys.get(key);
        const activeReveal = activeNode ? titleReveals.get(activeNode) : undefined;
        if (activeReveal) {
          nextBaseline.set(key, activeReveal.target);
          continue;
        }
        const text = node.textContent ?? '';
        nextBaseline.set(key, text);
        const previous = workspaceTitleBaseline.get(key);
        // A renamed title is a replacement, not growth of the same string: always
        // retype from the first character rather than diffing against the old one.
        if (previous === undefined || previous === text || !allow || !getPreferences().sidebars || Date.now() < quietUntil) continue;
        startTitleReveal(key, node, text, titleRevealCover(node));
      }
    }
    workspaceTitleBaseline = nextBaseline;
  }
  function updateTabs(allow: boolean) {
    const nextRows = new Map<Element, Map<string, TabState>>();
    for (const scroll of live(TAB_ROW)) {
      const old = tabRows.get(scroll);
      const next = new Map<string, TabState>();
      const scrollLeft = rect(scroll).left;
      for (const chip of all(scroll, TAB).filter(visible).slice(0, 80)) {
        const key = chip.getAttribute('data-testid')!;
        const slot = tabSlot(chip, scroll);
        const previous = old?.get(key);
        // Reuse an in-flight snapshot: animation rects are not layout changes.
        const shot = active.has(slot) && previous ? previous.shot : snapshot(slot);
        const left = active.has(slot) && previous ? previous.left : shot.box.left - scrollLeft + scroll.scrollLeft;
        next.set(key, { chip, shot, left });
      }
      nextRows.set(scroll, next);
      if (!allow || !getPreferences().tabs || !old || Date.now() < quietUntil || hasAncestor(scroll, active.keys())) continue;
      const removed = Array.from(old).filter(([key]) => !next.has(key));
      const added = Array.from(next).filter(([key]) => !old.has(key));
      if (removed.length || added.length) tabSettling.set(scroll, Date.now() + duration() + 50);
      for (const [, item] of removed) collapseTab(item.shot);
      for (const [, item] of added) {
        const el = item.shot.element;
        const width = item.shot.box.width;
        if (width < 2 || active.has(el)) continue;
        const restore = temporaryStyles(el, { overflow: 'hidden', 'min-width': '0', 'max-width': `${width}px`, 'flex-shrink': '0' });
        animate(el, [{ width: '0px', opacity: 0 }, { width: `${width}px`, opacity: 1 }], restore);
      }
      // Only a changed key order is a reorder. Sidebar/pane movement and tab
      // rail scrolling must not animate the same children a second time.
      const oldOrder = Array.from(old.keys());
      const reordered = Array.from(next.keys()).some((key, index) => key !== oldOrder[index]);
      if (reordered && !removed.length && !added.length && Date.now() >= (tabSettling.get(scroll) ?? 0)) for (const [key, item] of next) {
        const previous = old.get(key);
        if (!previous || active.has(item.shot.element) || item.shot.element.style.getPropertyValue('transform')) continue;
        const dx = previous.left - item.left;
        if (Math.abs(dx) > 1 && Math.abs(previous.shot.box.width - item.shot.box.width) < 1 && Date.now() >= quietUntil) animate(item.shot.element, [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }]);
      }
    }
    tabRows = nextRows;
  }
  function floatingExit(before: Snapshot) {
    const copy = exitCopy(before);
    const r = before.box;
    for (const [property, value] of Object.entries({ position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', 'box-sizing': 'border-box', 'pointer-events': 'none', 'z-index': '9999', animation: 'none', transition: 'none', transform: 'none' })) copy.style.setProperty(property, value, 'important');
    document.body.appendChild(copy);
    ghosts.add(copy);
    animate(copy, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .98 }], () => { copy.remove(); ghosts.delete(copy); }, 0, Math.round(duration() * .65));
  }
  // Paseo animates some overlays on the surface or its portal wrappers. A
  // keyframe animation is an entrance; a fade transition also runs on close,
  // so neither gets a second entrance and transitions get no copy. A host
  // keyframe exit (React Native web Modal fades out with one) is caught when
  // it starts, see onAnimationStart.
  function hostMotion(el: Element): { entrance: boolean; exit: boolean } {
    let entrance = false, exit = false;
    for (let at: Element | null = el, depth = 0; at && at !== document.body && depth < 4; at = at.parentElement, depth++) {
      const style = window.getComputedStyle(at);
      if (style.getPropertyValue('animation-name').split(',').some(name => name.trim() && name.trim() !== 'none')) entrance = true;
      const properties = style.getPropertyValue('transition-property').split(',');
      const durations = style.getPropertyValue('transition-duration').split(',');
      if (properties.some((property, index) => /^(all|opacity|transform|translate)$/.test(property.trim()) && parseFloat(durations[index % durations.length]) > 0)) entrance = exit = true;
    }
    return { entrance, exit };
  }
  // A CSS animation on `el` that ends (nearly) transparent: the host's own exit.
  function fadesOut(el: Element, name: string | undefined): boolean {
    for (const animation of el.getAnimations?.() ?? []) {
      if (!name || animation.animationName !== name) continue;
      const frames = animation.effect?.getKeyframes?.() ?? [];
      const opacity = Number(frames[frames.length - 1]?.opacity);
      if (Number.isFinite(opacity) && opacity <= .1) return true;
    }
    return false;
  }
  // The host fades a tracked overlay (or its portal wrapper) out with a
  // keyframe animation, e.g. React Native web Modal with animationType
  // "fade". It is removed when that ends; an exit copy would fade it again.
  const onAnimationStart: Listener = event => {
    const target = elementOf(event.target);
    if (!target || !floating.size || target.closest('[data-native-polish-ghost]') || !fadesOut(target, event.animationName)) return;
    for (const [el, before] of floating) if (el === target || hasAncestor(el, [target])) before.hostExit = true;
  };
  function updateFloating(allow: boolean) {
    const next = new Map<Element, FloatingSnapshot>();
    for (const el of live(FLOATING).filter(el => { const r = rect(el); return r.right > 0 && r.left < window.innerWidth; }).slice(0, 12)) {
      // Nested menu pages/dialog children must not get two entrances.
      if (el.parentElement?.closest(FLOATING)) continue;
      const previous = floating.get(el);
      const host = previous ? null : hostMotion(el);
      const opacity = parseFloat(window.getComputedStyle(el).getPropertyValue('opacity'));
      next.set(el, active.has(el) && previous ? previous : { ...snapshot(el), opacity: Number.isFinite(opacity) ? opacity : 1, hostExit: previous?.hostExit ?? host?.exit ?? false });
      if (!allow || !getPreferences().overlays || previous || host?.entrance) continue;
      if (!el.getAnimations?.().length) animate(el, [{ opacity: 0, scale: .98 }, { opacity: 1, scale: 1 }], undefined, 0, Math.min(duration(), 180));
    }
    if (allow && getPreferences().overlays) for (const [el, before] of floating) if (!next.has(el) && before.opacity > .1 && !before.hostExit) floatingExit(before);
    floating = next;
  }
  function updatePaneLayout(allow: boolean) {
    // Keep the committed baseline out of our own transformed frames. Once
    // motion ends, the observer rebases from the clean host layout.
    if (panelEntries.size || panelExits.size || Array.from(active.keys()).some(el => el.matches(PANE))) {
      paneTransition = null;
      return;
    }
    const next = paneBoxes();
    const shared = Array.from(next.keys()).some(key => paneBaseline.has(key));
    const membershipChanged = next.size !== paneBaseline.size || Array.from(next.keys()).some(key => !paneBaseline.has(key));
    // Maximize/restore belongs to the explicit capture for the whole gesture,
    // including after its animation has been consumed. Hidden-pane membership
    // changes must not enqueue the same transition in the ambient observer.
    if (!allow || !getPreferences().panes || pending?.paneAction) paneTransition = null;
    else {
      if (shared && membershipChanged) { paneTransition = paneBaseline; paneTransitionUntil = Date.now() + 700; }
      if (paneTransition && (Date.now() > paneTransitionUntil || animatePanes(paneTransition, next))) paneTransition = null;
    }
    paneBaseline = next;
  }
  function iconSignature(slot: Element): string {
    return all(slot, 'svg,path,circle,polyline,line,rect').slice(0, 16).map(el => ['d', 'points', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'stroke', 'fill'].map(key => el.getAttribute(key) ?? '').join(':')).join('|') || 'loading';
  }
  function updateAgentStates(allow: boolean) {
    const nextAgents = new Map<Element, string>();
    for (const agent of live('[data-status-bucket]').slice(0, 100)) {
      const state = agent.getAttribute('data-status-bucket')!;
      nextAgents.set(agent, state);
      const icon = firstBoxChild(agent);
      if (allow && getPreferences().states && agentStates.has(agent) && agentStates.get(agent) !== state && icon && !active.has(icon)) animate(icon, [{ opacity: .25, scale: .9 }, { opacity: 1, scale: 1 }], undefined, 0, 150);
    }
    agentStates = nextAgents;
  }
  function updateIcons(
    slots: Element[],
    old: Map<Element, string>,
    allow: boolean,
    canAnimateSlot?: (slot: Element) => boolean,
  ) {
    const next = new Map<Element, string>();
    for (const slot of slots) {
      const signature = iconSignature(slot);
      next.set(slot, signature);
      if (
        allow &&
        (!canAnimateSlot || canAnimateSlot(slot)) &&
        getPreferences().states &&
        old.has(slot) &&
        old.get(slot) !== signature &&
        !active.has(slot)
      ) {
        animate(slot, [{ opacity: .2, scale: .9 }, { opacity: 1, scale: 1 }], undefined, 0, 150);
      }
    }
    return next;
  }
  function updateFileStates(allow: boolean) {
    const slots: Element[] = [];
    for (const row of live(FILE_ROW + ', ' + CHANGE_ROW).slice(0, 150)) {
      const info = firstBoxChild(row);
      const slot = info ? firstBoxChild(info) : null;
      if (slot && rect(slot).width <= 32) slots.push(slot);
    }
    fileIcons = updateIcons(slots, fileIcons, allow);
  }
  function deepestTextElement(el: Element): Element {
    let current = el;
    while (current.children.length > 0) {
      const next = Array.from(current.children).find((child) => (child.textContent ?? '').length > 0);
      if (!next) break;
      current = next;
    }
    return current;
  }
  function syncShimmerTypography(target: Element, source: Element | null, marginSource?: Element | null) {
    if (!source) return;
    const computed = window.getComputedStyle(deepestTextElement(source));
    for (const prop of ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'] as const) {
      const val = computed.getPropertyValue(prop);
      if (val && target.style.getPropertyValue(prop) !== val) target.style.setProperty(prop, val);
    }
    if (marginSource) {
      const marginLeft = window.getComputedStyle(marginSource).getPropertyValue('margin-left');
      if (marginLeft && target.style.getPropertyValue('margin-left') !== marginLeft) {
        target.style.setProperty('margin-left', marginLeft);
      }
    }
  }
  function applyShimmerVars(
    shimmer: Element,
    offsetX: number,
    now: number,
    nextShimmers: Map<Element, ToolDetailShimmerState>,
    trackEndPx: number,
  ) {
    const previous = toolShimmers.get(shimmer);
    const next = toolDetailShimmerStyle({ offsetX, now, previous, trackEndPx });
    nextShimmers.set(shimmer, next);
    if (!previous || previous.delayMs !== next.delayMs) {
      shimmer.style.setProperty('--native-polish-shimmer-delay', `${next.delayMs}ms`);
    }
    if (!previous || previous.startPx !== next.startPx) {
      shimmer.style.setProperty('--native-polish-shimmer-start', `${next.startPx}px`);
    }
    if (!previous || previous.endPx !== next.endPx) {
      shimmer.style.setProperty('--native-polish-shimmer-end', `${next.endPx}px`);
    }
  }
  function updateToolStates(allow: boolean) {
    const nextShimmers = new Map<Element, ToolDetailShimmerState>();
    const nextLabels = new Map<Element, ToolLabelState>();
    const nextGroupItems = new Map<Element, Set<Element>>();
    const chatTailState = new Map<Element, { isTurnRunning: boolean; lastRow: Element | null; lastStreamItem: Element | null }>();
    const getChatTailState = (chat: Element) => {
      let state = chatTailState.get(chat);
      if (!state) {
        const rows = all(chat, HISTORY_ROW);
        const streamItems = all(chat, '[data-testid="stream-item"]');
        state = {
          isTurnRunning: Boolean(chat.querySelector('[data-testid="turn-working-indicator"]')),
          lastRow: rows.length > 0 ? rows[rows.length - 1] : null,
          lastStreamItem: streamItems.length > 0 ? streamItems[streamItems.length - 1] : null,
        };
        chatTailState.set(chat, state);
      }
      return state;
    };
    const slots: Element[] = [];
    const hydratingSlots = new Set<Element>();
    const now = Date.now();
    let modalOccluders: Map<Element, Rect> | undefined;
    for (const tool of live(TOOL).slice(-80)) {
      const header = firstBoxChild(tool);
      if (!header) continue;
      const row = firstBoxChild(header);
      const labelRow = row ? Array.from(row.children)[1] : null;
      const labelChildren = labelRow ? Array.from(labelRow.children) : [];
      const primary = labelChildren.find((child) => !child.matches('[data-native-polish-shimmer-overlay]')) ?? null;
      if (primary) decorate(primary, 'data-native-polish-tool-label');
      const toolChat = tool.closest(CHAT);
      const toolChatState = toolChat ? chats.get(toolChat) : undefined;
      const toolChatHydrating = Boolean(
        toolChat &&
          (toolChat.getAttribute('data-native-polish-hydrating') === 'true' ||
            !toolChatState ||
            now < toolChatState.hydrationQuietUntil),
      );
      if (labelRow) {
        const secondary = labelChildren.find((child) =>
          child !== primary
          && !child.matches('[role="button"],button,[data-testid="tool-call-summary-placeholder"],[data-native-polish-shimmer-overlay]')
          && window.getComputedStyle(child).getPropertyValue('position') !== 'absolute'
        ) ?? null;
        const isTopLevelTool = !tool.parentElement?.closest(TOOL);
        const isToolGroup = tool.matches('[data-testid="tool-call-group"]');
        const toolRow = tool.closest(HISTORY_ROW);
        const labelKey = (isTopLevelTool ? toolRow : null) ?? labelRow;
        const current: ToolLabelState = {
          primary: primary?.textContent ?? '',
          secondary: secondary?.textContent ?? '',
        };
        nextLabels.set(labelKey, current);
        const tail = toolChat ? getChatTailState(toolChat) : null;
        const toolStreamItem = tool.closest('[data-testid="stream-item"]');
        const isLastTimelineItem = Boolean(
          tail
          && toolRow
          && tail.lastRow === toolRow
          && (!toolStreamItem || tail.lastStreamItem === toolStreamItem)
        );
        let summaryEntering = false;
        const summaryRowId = toolRow?.getAttribute('data-history-row-id');
        if (toolChat && toolChatState && isTopLevelTool && isToolGroup && summaryRowId && current.primary) {
          let seen = seenToolSummaries.get(toolChat);
          if (!seen || seen.contextKey !== toolChatState.contextKey) {
            seen = { contextKey: toolChatState.contextKey, rows: new Set() };
            seenToolSummaries.set(toolChat, seen);
          }
          const isNewSummary = !seen.rows.has(summaryRowId);
          seen.rows.add(summaryRowId);
          while (seen.rows.size > 5000) seen.rows.delete(seen.rows.values().next().value!);
          summaryEntering = Boolean(
            isNewSummary && allow && !toolChatHydrating && getPreferences().timeline &&
            tail?.isTurnRunning && isLastTimelineItem && Date.now() >= quietUntil &&
            toolRow && !active.has(toolRow),
          );
          if (summaryEntering) animate(tool, TOOL_LABEL_UPDATE_FRAMES, undefined, 0, TOOL_LABEL_UPDATE_DURATION_MS);
        }
        const hasHostShimmer = all(header, '[style*="--paseo-shimmer"]').length > 0;
        const hasPlaceholder = Boolean(header.querySelector('[data-testid="tool-call-summary-placeholder"]'));
        const shouldShimmer =
          canAnimate()
          && !toolChatHydrating
          && getPreferences().timeline
          && Boolean(current.primary)
          && shouldKeepToolShimmerActive({
            hasHostShimmer,
            hasPlaceholder,
            isToolGroup,
            isTopLevelTool,
            isTurnRunning: Boolean(tail?.isTurnRunning),
            isLastTimelineItem,
          })
          && !isRectOccluded(
            rect(labelRow),
            occluderRectsFor(labelRow, modalOccluders ??= collectVisibleOccluders(MODAL_OCCLUDER), false),
          );
        let overlay = labelRow.querySelector('[data-native-polish-shimmer-overlay]');
        let primaryShimmer: Element | null = null;
        let secondaryShimmer: Element | null = null;
        if (shouldShimmer) {
          decorate(labelRow, 'data-native-polish-shimmer-parent');
          if (!overlay) {
            overlay = document.createElement('div');
            overlay.setAttribute('data-native-polish-shimmer-overlay', 'true');
            overlay.setAttribute('aria-hidden', 'true');
            const pSpan = document.createElement('span');
            pSpan.setAttribute('data-native-polish-shimmer-text', 'primary');
            const sSpan = document.createElement('span');
            sSpan.setAttribute('data-native-polish-shimmer-text', 'secondary');
            overlay.appendChild(pSpan);
            overlay.appendChild(sSpan);
            labelRow.appendChild(overlay);
            const createdOverlay = overlay;
            decorations.set(createdOverlay, () => createdOverlay.remove());
          }
          primaryShimmer = overlay.children[0] ?? null;
          secondaryShimmer = overlay.children[1] ?? null;
          const openFileBtn = labelRow.querySelector('[data-testid="tool-call-open-file"]');
          const padRightPx = openFileBtn ? Math.round(rect(openFileBtn).width + 4) : 0;
          const padRight = `${padRightPx}px`;
          if (overlay.style.getPropertyValue('padding-right') !== padRight) {
            overlay.style.setProperty('padding-right', padRight);
          }
          const trackEndPx = Math.max(0, Math.round(rect(labelRow).width - padRightPx));
          if (primaryShimmer) {
            syncShimmerTypography(primaryShimmer, primary);
            if (primaryShimmer.textContent !== current.primary) primaryShimmer.textContent = current.primary;
            applyShimmerVars(primaryShimmer, 0, now, nextShimmers, trackEndPx);
          }
          if (secondaryShimmer) {
            syncShimmerTypography(secondaryShimmer, secondary ?? primary, secondary);
            if (secondaryShimmer.textContent !== current.secondary) secondaryShimmer.textContent = current.secondary;
            const offsetX =
              secondary && current.secondary
                ? Math.max(0, rect(secondary).left - rect(labelRow).left)
                : 0;
            applyShimmerVars(secondaryShimmer, offsetX, now, nextShimmers, trackEndPx);
          }
        } else if (overlay) {
          for (const child of Array.from(overlay.children)) active.get(child)?.();
          active.get(overlay)?.();
          overlay.remove();
          decorations.delete(overlay);
          labelRow.removeAttribute('data-native-polish-shimmer-parent');
          decorations.delete(labelRow);
        }
        if (allow && !summaryEntering && !toolChatHydrating && getPreferences().timeline) {
          const transition = toolLabelUpdateTransition(toolLabels.get(labelKey), current);
          if (transition?.animatePrimary && primary) {
            animate(primary, transition.frames, undefined, 0, transition.durationMs);
            if (primaryShimmer) animate(primaryShimmer, transition.shimmerFrames, undefined, 0, transition.durationMs);
          }
          if (transition?.animateSecondary && secondary) {
            animate(secondary, transition.frames, undefined, 0, transition.durationMs);
            if (secondaryShimmer) animate(secondaryShimmer, transition.shimmerFrames, undefined, 0, transition.durationMs);
          }
        }
        if (isToolGroup) {
          const toggle = header.matches('[aria-expanded]') ? header : header.querySelector('[aria-expanded]');
          const isExpanded = toggle ? toggle.getAttribute('aria-expanded') === 'true' : tool.children.length > 1;
          const groupItems = isExpanded
            ? all(tool, TOOL_GROUP_ITEM).filter((item) => item.parentElement?.closest(TOOL) === tool && visible(item))
            : [];
          if (groupItems.length > 0) {
            const groupKey = toolRow ?? tool;
            const previousItems = toolGroupItems.get(groupKey);
            nextGroupItems.set(groupKey, new Set(groupItems));
            if (allow && !toolChatHydrating && getPreferences().timeline) {
              for (const entering of findEnteringToolGroupItems(previousItems, groupItems)) {
                animate(entering, TOOL_LABEL_UPDATE_FRAMES, undefined, 0, TOOL_LABEL_UPDATE_DURATION_MS);
              }
            }
          }
        }
      }
      const slot = row ? firstBoxChild(row) : null;
      if (slot && !Array.from(slot.querySelectorAll('svg')).some(chevron)) {
        slots.push(slot);
        if (toolChatHydrating) hydratingSlots.add(slot);
      }
    }
    toolIcons = updateIcons(slots, toolIcons, allow, (slot) => !hydratingSlots.has(slot));
    toolShimmers = nextShimmers;
    toolLabels = nextLabels;
    toolGroupItems = nextGroupItems;
  }
  function createContentRise(element: Element, clipOverflow = false): ContentRise {
    const directContent = clipOverflow && Boolean(element.parentElement?.matches(CHAT));
    const directOffset = '--native-polish-direct-timeline-y';
    const directOwners = new Map<Element, () => void>();
    let writtenDirectOffset = '';
    let offset = 0;
    let animationFrame = 0;
    let lastFrameTime: number | null = null;
    let restoreParentClip: (() => void) | null = null;
    let previousTransform: { value: string; priority: string } | undefined;
    let writtenTransform: string | undefined;
    const syncDirectOwners = () => {
      if (!window.CSS?.supports('overflow', 'clip') || !window.CSS.supports('translate', '0 1px')) return false;
      if (!writtenDirectOffset && element.style.getPropertyValue(directOffset)) return false;
      // Some hosts mount rows directly in the scroll content. Moving that
      // wrapper extends scrollHeight, so clip it and move only row owners.
      for (const [owner, restore] of directOwners) {
        if (owner.parentElement === element) continue;
        restore();
        directOwners.delete(owner);
      }
      const children = element.children;
      for (let i = children.length - 1; i >= Math.max(0, children.length - 48); i--) {
        const child = children[i];
        if (directOwners.has(child) || child.closest('[data-native-polish-ghost]')) continue;
        if (!child.matches(HISTORY_ROW) && !child.querySelector(`:scope > ${HISTORY_ROW}[data-index]`)) continue;
        const translate = window.getComputedStyle(child).getPropertyValue('translate');
        if (translate && translate !== 'none') continue;
        directOwners.set(child, temporaryStyles(child, { translate: `0 var(${directOffset}, 0px)` }));
      }
      return directOwners.size > 0;
    };
    const applyDirectOffset = (next: number) => {
      if (next !== 0) {
        restoreParentClip ??= temporaryStyles(element, { 'overflow-y': 'clip' });
        writtenDirectOffset = `${next}px`;
        element.style.setProperty(directOffset, writtenDirectOffset);
        return;
      }
      for (const restore of directOwners.values()) restore();
      directOwners.clear();
      if (writtenDirectOffset && element.style.getPropertyValue(directOffset) === writtenDirectOffset &&
          element.style.getPropertyPriority(directOffset) === '') element.style.removeProperty(directOffset);
      writtenDirectOffset = '';
      restoreParentClip?.();
      restoreParentClip = null;
    };
    const applyTransformOffset = (next: number) => {
      const value = element.style.getPropertyValue('transform');
      const priority = element.style.getPropertyPriority('transform');
      const ownsTransform = value === writtenTransform && priority === '';
      if (next === 0) {
        if (ownsTransform && previousTransform) {
          if (previousTransform.value) element.style.setProperty('transform', previousTransform.value, previousTransform.priority);
          else element.style.removeProperty('transform');
        }
        previousTransform = undefined;
        writtenTransform = undefined;
        restoreParentClip?.();
        restoreParentClip = null;
      } else {
        // Both tagged timelines and Paseo's untagged row parent can extend
        // the chat's scrollHeight when translated past the end of the content.
        if (clipOverflow && !restoreParentClip && element.parentElement) {
          const parent = element.parentElement;
          const parentStyle = window.getComputedStyle(parent);
          const overflowY = (parentStyle.getPropertyValue('overflow-y') || parentStyle.getPropertyValue('overflow')).trim();
          if (!/^(hidden|clip|auto|scroll)$/.test(overflowY)) {
            restoreParentClip = temporaryStyles(parent, { 'overflow-y': 'clip' });
          }
        }
        if (!ownsTransform) previousTransform = { value, priority };
        element.style.setProperty('transform', `translateY(${next}px)`);
        writtenTransform = element.style.getPropertyValue('transform');
      }
    };
    const applyOffset = (next: number) => {
      offset = next;
      if (directContent) applyDirectOffset(next);
      else applyTransformOffset(next);
      if (!element.isConnected) return;
      if (toolDetailReveals.size > 0) {
        for (const reveal of Array.from(toolDetailReveals)) {
          if (!syncToolDetailReveal(reveal)) active.get(reveal.tintLayer)?.();
        }
      }
    };
    const step = (timestamp: number) => {
      if (!element.isConnected) {
        animationFrame = 0;
        lastFrameTime = null;
        applyOffset(0);
        contentRises.delete(rise);
        return;
      }
      const delta = lastFrameTime === null ? 0 : timestamp - lastFrameTime;
      lastFrameTime = timestamp;
      const next = offset * Math.exp(-delta / 110);
      if (Math.abs(next) < .5) {
        animationFrame = 0;
        lastFrameTime = null;
        applyOffset(0);
        contentRises.delete(rise);
        return;
      }
      applyOffset(next);
      animationFrame = window.requestAnimationFrame(step);
    };
    const rise: ContentRise = {
      start(distance) {
        // Retarget the running decay instead of restarting a fixed-duration
        // easing for every line. This is the reference stream's chunked feel.
        if (!element.isConnected || !canAnimate() || !getPreferences().messages) return;
        if (directContent && (Math.abs(distance) > .5 || offset !== 0) && !syncDirectOwners()) { rise.cancel(); return; }
        if (Math.abs(distance) <= .5) return;
        contentRises.add(rise);
        applyOffset(offset + distance);
        if (!animationFrame) animationFrame = window.requestAnimationFrame(step);
      },
      prepare(distance) {
        if (!element.isConnected || !canAnimate() || !getPreferences().messages) return;
        if (directContent && (Math.abs(distance) > .5 || offset !== 0) && !syncDirectOwners()) { rise.cancel(); return; }
        if (Math.abs(distance) <= .5) return;
        // The host follow-output frame is already queued when the mutation is
        // observed. Hold the inverse intact through that frame when starting
        // from rest, or accumulate onto the already-running decay without
        // resetting lastFrameTime so back-to-back stream chunks never freeze.
        contentRises.add(rise);
        applyOffset(offset + distance);
        if (!animationFrame) {
          lastFrameTime = null;
          animationFrame = window.requestAnimationFrame(step);
        }
      },
      cancel() {
        if (animationFrame) window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
        lastFrameTime = null;
        applyOffset(0);
        contentRises.delete(rise);
      },
      getOffset(row) {
        if (directContent && row && !directOwners.has(row) && !(row.parentElement && directOwners.has(row.parentElement))) return 0;
        return offset;
      },
    };
    return rise;
  }
  function riseFor(cache: WeakMap<Element, ContentRise>, element: Element | null): ContentRise | null {
    if (!element) return null;
    const existing = cache.get(element);
    if (existing) return existing;
    const created = createContentRise(element, cache === timelineRises);
    cache.set(element, created);
    return created;
  }
  function timelineFor(chat: Element, rows: Element[]): Element | null {
    const tagged = chat.querySelector(CHAT_TIMELINE);
    if (tagged) return tagged;
    const content = firstBoxChild(chat);
    // A virtualized history block and mounted tail rows can share the scroll
    // content. The first history row alone would select only that block.
    if (content?.parentElement === chat && content.querySelector(`:scope > ${HISTORY_ROW}`)) return content;
    return rows[0]?.parentElement ?? null;
  }
  function footerFor(chat: Element): Element | null {
    const timeline = chat.querySelector(CHAT_TIMELINE);
    const content =
      chat.querySelector(CHAT_CONTENT)
      ?? timeline?.parentElement
      ?? firstBoxChild(chat);
    const indicator = chat.querySelector('[data-testid="turn-working-indicator"]');
    const tagged =
      all(chat, '[data-testid="turn-footer-entry-motion"]').find(
        (el) => !el.closest(HISTORY_ROW),
      ) ?? null;
    let candidate: Element | null = indicator ?? tagged;
    if (!candidate && content) {
      const children = Array.from(content.children);
      const timelineIndex = children.findIndex(
        (child) =>
          child === timeline ||
          Boolean(timeline && hasAncestor(timeline, [child])) ||
          child.matches(HISTORY_ROW) ||
          Boolean(child.querySelector(HISTORY_ROW)),
      );
      if (timelineIndex >= 0) {
        candidate =
          children.slice(timelineIndex + 1).find(
            (child) =>
              !child.matches('[data-testid="older-history-slot"]') &&
              child.getAttribute('data-native-polish-ghost') === null &&
              !child.matches(HISTORY_ROW) &&
              !child.querySelector(HISTORY_ROW),
          ) ?? null;
      }
    }
    if (!candidate) return null;
    // Current core keeps live auxiliary rows in a dedicated sibling after the
    // clipped timeline. Older 0.11 hosts put the indicator directly in the
    // content node, where its parent also owns the timeline.
    const parent = candidate.parentElement;
    return parent &&
      content &&
      parent.parentElement === content &&
      !parent.querySelector(CHAT_TIMELINE) &&
      !parent.querySelector(HISTORY_ROW)
      ? parent
      : candidate;
  }
  function smallestTextElement(root: Element, prefix: string): Element | null {
    const matches = [root, ...all(root, '*')].filter((element) =>
      (element.textContent?.trim() ?? '').startsWith(prefix),
    );
    return matches.find((element) => !Array.from(element.children).some((child) =>
      (child.textContent?.trim() ?? '').startsWith(prefix),
    )) ?? null;
  }
  function beginChatHeightAnimation(chat: Element | null, element: Element, durationMs = duration()): (cancelled?: boolean) => void {
    if (!chat) return () => {};
    let set = chatHeightAnimations.get(chat);
    if (!set) {
      set = new Set();
      chatHeightAnimations.set(chat, set);
    }
    const token: ChatHeightAnimationToken = { element };
    set.add(token);
    chatDisclosureQuietUntil.set(
      chat,
      Math.max(chatDisclosureQuietUntil.get(chat) ?? 0, Date.now() + durationMs + 60),
    );
    let done = false;
    return (cancelled = false) => {
      if (done) return;
      done = true;
      set?.delete(token);
      if (cancelled) return;
      const state = chats.get(chat);
      if ((!set || set.size === 0) && chat.isConnected) {
        chatDisclosureQuietUntil.delete(chat);
        if (state) {
          const footer = footerFor(chat);
          const footerRise = footer ? riseFor(footerRises, footer) : null;
          const nextMaxScrollTop = Math.max(0, chat.scrollHeight - chat.clientHeight);
          const preservePendingBottom =
            Date.now() < state.pendingBottomUntil && state.compensatedScrollTop > chat.scrollTop + 0.5;
          state.scrollTop = chat.scrollTop;
          state.compensatedScrollTop = preservePendingBottom
            ? Math.max(state.compensatedScrollTop, nextMaxScrollTop)
            : chat.scrollTop;
          state.maxScrollTop = nextMaxScrollTop;
          state.scrollHeight = chat.scrollHeight;
          state.clientHeight = chat.clientHeight;
          state.footer = footer;
          state.footerTop = footer ? rect(footer).top - (footerRise?.getOffset() ?? 0) : null;
        }
      }
    };
  }
  function findToolDetailScrollBox(owner: Element): Element | null {
    const ownerTool = owner.closest(TOOL);
    for (const candidate of [owner, ...all(owner, '*')]) {
      if (ownerTool && candidate.closest(TOOL) !== ownerTool) continue;
      const style = window.getComputedStyle(candidate);
      const overflowY = (style.getPropertyValue('overflow-y') || style.getPropertyValue('overflow')).trim();
      const maxHeight = parseFloat(style.getPropertyValue('max-height'));
      if (/^(auto|scroll)$/.test(overflowY)) return candidate;
      if (Number.isFinite(maxHeight) && maxHeight > 0 && /^(hidden|clip)$/.test(overflowY)) return candidate;
    }
    return null;
  }
  function measureToolDetailLayout(owner: Element, text: string, previous: ToolDetailTextState | undefined): {
    scrollBox: Element | null;
    scrollContent: Element | null;
    box: Element;
    naturalHeight: number;
    inFlightHeight: number | null;
    contentHeight: number;
    maxHeight: number;
  } {
    const previousBox = previous?.owner === owner ? previous.box : null;
    const previousTween = previousBox && (previousBox === owner || owner.contains?.(previousBox))
      ? toolDetailHeightTweens.get(previousBox)
      : undefined;
    // An active clip can hide the host's scroll box from overflow detection.
    const scrollBox = previousTween ? previousTween.scrollBox : findToolDetailScrollBox(owner);
    const scrollContent = scrollBox ? firstBoxChild(scrollBox) : null;
    const box = scrollBox ?? owner;
    const currentBoxHeight = rect(box).height;
    const tween = toolDetailHeightTweens.get(box);
    const inFlightHeight = tween ? currentBoxHeight : null;
    const style = window.getComputedStyle(box);
    const maxHeight = parseFloat(style.getPropertyValue('max-height'));
    const hasMaxHeight = Number.isFinite(maxHeight) && maxHeight > 0;
    const contentHeight = scrollContent ? rect(scrollContent).height : null;
    let naturalHeight = currentBoxHeight;
    if (scrollBox && contentHeight !== null && tween) {
      const extras =
        (parseFloat(style.getPropertyValue('border-top-width')) || 0) +
        (parseFloat(style.getPropertyValue('border-bottom-width')) || 0) +
        (parseFloat(style.getPropertyValue('padding-top')) || 0) +
        (parseFloat(style.getPropertyValue('padding-bottom')) || 0);
      const unclipped = contentHeight + extras;
      naturalHeight = hasMaxHeight ? Math.min(maxHeight, unclipped) : unclipped;
    } else if (tween) {
      naturalHeight = previous?.box === box && previous.text === text
        ? previous.committedHeight
        : tween.measureNaturalHeight();
    }
    return {
      scrollBox,
      scrollContent,
      box,
      naturalHeight,
      inFlightHeight,
      contentHeight: contentHeight ?? naturalHeight,
      maxHeight: hasMaxHeight ? maxHeight : Infinity,
    };
  }
  function syncToolDetailReveal(reveal: ToolDetailReveal): boolean {
    if (!reveal.owner.isConnected || !reveal.root.isConnected) return false;
    const slice = textSliceRange(reveal.owner, reveal.startOffset, reveal.endOffset);
    if (!slice) return false;
    const clipBounds = reveal.clipBoxes.filter(el => el.isConnected).map(rect);
    const occludingRects = occluderRectsFor(reveal.owner, collectVisibleOccluders(OVERLAY_OCCLUDER), true);
    const rawBoxes = Array.from(slice.range.getClientRects()).filter(box => box.width > 0 && box.height > 0);
    const boxes = resolveToolDetailRevealBoxes({
      glyphBoxes: rawBoxes,
      ownerRect: rect(reveal.root),
      clipBounds,
      occludingRects,
      maxBoxes: 40,
    });
    const backgroundColor = nearestPaintedBackground(slice.anchor);
    while (reveal.blurCovers.length < boxes.length) {
      const blurCover = document.createElement('div');
      blurCover.style.setProperty('position', 'absolute', 'important');
      blurCover.style.setProperty('pointer-events', 'none', 'important');
      blurCover.style.setProperty('border-radius', '3px', 'important');
      reveal.blurLayer.appendChild(blurCover);
      reveal.blurCovers.push(blurCover);
      if (typeof blurCover.animate === 'function' && reveal.backdropFrames.length > 0) {
        try {
          blurCover.animate(reveal.backdropFrames, {
            duration: reveal.durationMs,
            easing: EASING,
            fill: 'both',
          });
        } catch { /* ignore unsupported backdrop-filter animation */ }
      }
    }
    while (reveal.blurCovers.length > boxes.length) reveal.blurCovers.pop()?.remove();
    while (reveal.tintCovers.length < boxes.length) {
      const tintCover = document.createElement('div');
      tintCover.style.setProperty('position', 'absolute', 'important');
      tintCover.style.setProperty('pointer-events', 'none', 'important');
      tintCover.style.setProperty('border-radius', '3px', 'important');
      reveal.tintLayer.appendChild(tintCover);
      reveal.tintCovers.push(tintCover);
    }
    while (reveal.tintCovers.length > boxes.length) reveal.tintCovers.pop()?.remove();
    boxes.forEach((box, index) => {
      const blurCover = reveal.blurCovers[index];
      const tintCover = reveal.tintCovers[index];
      for (const cover of [blurCover, tintCover]) {
        cover.style.setProperty('left', `${box.left}px`, 'important');
        cover.style.setProperty('top', `${box.top}px`, 'important');
        cover.style.setProperty('width', `${box.width}px`, 'important');
        cover.style.setProperty('height', `${box.height}px`, 'important');
      }
      tintCover.style.setProperty('background-color', backgroundColor, 'important');
    });
    return boxes.length > 0;
  }
  function tickToolDetailReveals() {
    revealFrame = 0;
    for (const reveal of Array.from(toolDetailReveals)) {
      if (!syncToolDetailReveal(reveal)) active.get(reveal.tintLayer)?.();
    }
    if (toolDetailReveals.size > 0 && canAnimate()) {
      revealFrame = window.requestAnimationFrame(tickToolDetailReveals);
    }
  }
  function retainRevealHostPosition(host: Element): () => void {
    let lease = revealHostPositions.get(host);
    if (!lease) {
      if (window.getComputedStyle(host).getPropertyValue('position') !== 'static') return () => {};
      lease = { count: 0, restore: temporaryStyles(host, { position: 'relative' }) };
      revealHostPositions.set(host, lease);
    }
    const retained = lease;
    retained.count++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      retained.count--;
      if (retained.count === 0) {
        revealHostPositions.delete(host);
        retained.restore();
      }
    };
  }
  function animateGrowingToolText(allow: boolean) {
    const { messages, timeline, pace } = getPreferences();
    for (const reveal of Array.from(toolDetailReveals)) {
      if (!syncToolDetailReveal(reveal)) active.get(reveal.tintLayer)?.();
    }

    const next = new Map<Element, ToolDetailTextState>();
    const targets: Array<{ detail: Element; owner: Element; isToolDetail: boolean; isStreaming: boolean }> = [];
    for (const tool of live(TOOL).slice(-80)) {
      if (tool.matches('[data-testid="tool-call-group"]')) continue;
      const header = firstBoxChild(tool);
      const isStreaming = Boolean(header && all(header, '[style*="--paseo-shimmer"],[data-native-polish-shimmer-overlay]').length > 0);
      for (const detail of Array.from(tool.children).slice(1)) {
        if (detail.matches(TOOL) || detail.querySelector(TOOL)) continue;
        targets.push({
          detail,
          owner: firstBoxChild(detail) ?? detail,
          isToolDetail: true,
          isStreaming,
        });
      }
    }
    for (const stream of live('[data-testid="native-polish-streaming-assistant"]')) {
      targets.push({ detail: stream, owner: stream, isToolDetail: false, isStreaming: true });
    }
    for (const { detail, owner, isToolDetail, isStreaming } of targets) {
      if (!visible(owner)) continue;
      const text = owner.textContent ?? '';
      const previous = toolDetailText.get(detail);
      if (previous && previous.owner !== owner) {
        for (const reveal of Array.from(toolDetailReveals)) {
          if (reveal.owner === previous.owner) active.get(reveal.tintLayer)?.();
        }
      }
      const layout = measureToolDetailLayout(owner, text, previous);
      const detailChat = detail.closest(CHAT);
      const detailChatState = detailChat ? chats.get(detailChat) : undefined;
      const detailChatHydrating = Boolean(
        detailChat &&
          (detailChat.getAttribute('data-native-polish-hydrating') === 'true' ||
            !detailChatState ||
            Date.now() < detailChatState.hydrationQuietUntil),
      );
      if (detailChatHydrating) {
        for (const reveal of Array.from(toolDetailReveals)) {
          if (
            reveal.owner === owner ||
            reveal.owner === previous?.owner ||
            hasAncestor(reveal.root, [detail])
          ) {
            active.get(reveal.tintLayer)?.();
          }
        }
        if (layout.scrollContent) riseFor(toolDetailRises, layout.scrollContent)?.cancel();
      }
      const canAnimateTextReveal = allow && !detailChatHydrating && (isToolDetail ? timeline : messages);
      const canAnimateDetail = canAnimateTextReveal && Date.now() >= quietUntil;
      const manualDisclosure = pending?.disclosure?.element === detail.closest(TOOL);

      let committedHeight = layout.naturalHeight;
      if (isToolDetail && previous && text !== previous.text && canAnimateDetail && !manualDisclosure) {
        const heightTransition = toolDetailHeightTransition({
          previousHeight: previous.committedHeight,
          currentHeight: layout.naturalHeight,
          inFlightHeight: previous.box === layout.box ? layout.inFlightHeight : null,
        });
        if (heightTransition) {
          // Finish the old owner before saving the new temporary styles, or
          // its cleanup can remove the replacement animation's clipping.
          active.get(layout.box)?.();
          const finishChatHeight = beginChatHeightAnimation(detailChat, layout.box);
          let restore = temporaryStyles(layout.box, heightTransition.styles);
          const animation = animate(layout.box, heightTransition.keyframes, (cancelled) => {
            toolDetailHeightTweens.delete(layout.box);
            restore();
            finishChatHeight(cancelled);
          }, 0, duration());
          const effect = animation?.effect;
          if (effect?.target === layout.box) {
            toolDetailHeightTweens.set(layout.box, {
              scrollBox: layout.scrollBox,
              measureNaturalHeight() {
                // Measure the host layout synchronously without losing the
                // running tween's position or restarting its easing.
                effect.target = null;
                restore();
                try {
                  return rect(layout.box).height;
                } finally {
                  restore = temporaryStyles(layout.box, heightTransition.styles);
                  effect.target = layout.box;
                }
              },
            });
          }
        } else if (layout.inFlightHeight !== null && previous.box === layout.box) {
          if (Math.abs(layout.naturalHeight - previous.committedHeight) < 2) {
            committedHeight = previous.committedHeight;
          } else {
            active.get(layout.box)?.();
          }
        }
        if (
          isStreaming &&
          layout.scrollBox &&
          layout.scrollContent &&
          layout.naturalHeight >= layout.maxHeight - 1 &&
          layout.contentHeight > previous.contentHeight + 1
        ) {
          const delta = layout.contentHeight - previous.contentHeight;
          const previousScrollBoxMax = Math.max(0, layout.scrollBox.scrollHeight - delta - layout.scrollBox.clientHeight);
          if (layout.scrollBox.scrollTop >= previousScrollBoxMax - BOTTOM_SCROLL_EPSILON_PX) {
            layout.scrollBox.scrollTop = Math.max(0, layout.scrollBox.scrollHeight - layout.scrollBox.clientHeight);
            riseFor(toolDetailRises, layout.scrollContent)?.start(delta);
          }
        }
      }

      next.set(detail, {
        text,
        owner,
        box: layout.box,
        committedHeight,
        contentHeight: layout.contentHeight,
      });

      if (!(isToolDetail ? canAnimateDetail : canAnimateTextReveal)) continue;
      const baselineText =
        previous !== undefined
          ? previous.text
          : isToolDetail && isStreaming && !manualDisclosure && text.length > 0 && text.length <= 48
            ? ''
            : undefined;
      const transition = toolDetailTextTransition(baselineText, text, pace);
      if (!transition) continue;

      // Cover only the appended glyph rectangles with a paired backdrop-blur
      // layer and background-coloured tint layer, then fade them together
      // at the selected pace. Keeping `root` and `blurLayer` at opacity 1 avoids creating a
      // CSS Backdrop Root while the host remains the sole text painter.
      if (!textSliceRange(owner, transition.enteringStart, transition.enteringEnd)) continue;
      const host = detail;
      const restoreHost = retainRevealHostPosition(host);
      const root = document.createElement('div');
      root.setAttribute('data-native-polish-ghost', '');
      root.setAttribute('aria-hidden', 'true');
      root.setAttribute('inert', '');
      root.style.setProperty('position', 'absolute', 'important');
      root.style.setProperty('inset', '0', 'important');
      root.style.setProperty('pointer-events', 'none', 'important');
      root.style.setProperty('z-index', '1', 'important');
      const blurLayer = document.createElement('div');
      blurLayer.style.setProperty('position', 'absolute', 'important');
      blurLayer.style.setProperty('inset', '0', 'important');
      blurLayer.style.setProperty('pointer-events', 'none', 'important');
      const tintLayer = document.createElement('div');
      tintLayer.style.setProperty('position', 'absolute', 'important');
      tintLayer.style.setProperty('inset', '0', 'important');
      tintLayer.style.setProperty('pointer-events', 'none', 'important');
      root.appendChild(blurLayer);
      root.appendChild(tintLayer);
      host.appendChild(root);
      const clipBoxes: Element[] = [];
      if (layout.scrollBox) clipBoxes.push(layout.scrollBox);
      if (detailChat && detailChat !== layout.scrollBox) clipBoxes.push(detailChat);
      const reveal: ToolDetailReveal = {
        owner,
        clipBoxes,
        startOffset: transition.enteringStart,
        endOffset: transition.enteringEnd,
        backdropFrames: transition.backdrop,
        durationMs: transition.durationMs,
        root,
        blurLayer,
        tintLayer,
        blurCovers: [],
        tintCovers: [],
        restoreHost,
      };
      toolDetailReveals.add(reveal);
      ghosts.add(root);
      if (!syncToolDetailReveal(reveal)) {
        root.remove(); ghosts.delete(root); toolDetailReveals.delete(reveal); reveal.restoreHost();
        continue;
      }
      if (!revealFrame) revealFrame = window.requestAnimationFrame(tickToolDetailReveals);
      animate(tintLayer, transition.cover, () => {
        root.remove(); ghosts.delete(root); toolDetailReveals.delete(reveal); reveal.restoreHost();
      }, 0, transition.durationMs);
    }
    for (const [detail, state] of toolDetailText) {
      if (!next.has(detail) && detail.isConnected) {
        const detailChat = detail.closest(CHAT);
        if (!detailChat || visibleChats.has(detailChat)) {
          next.set(detail, state);
        }
      }
    }
    toolDetailText = next;
  }
  function chatContextKey(chat: Element): string {
    const pane = chat.closest(PANE);
    const paneId = pane?.getAttribute('data-testid') ?? '';
    const scope = pane ?? document.body;
    const selectedTab = scope.querySelector(`${TAB}[aria-selected="true"]`)?.getAttribute('data-testid')
      ?? document.body.querySelector(`${TAB}[aria-selected="true"]`)?.getAttribute('data-testid')
      ?? '';
    const selectedWorkspace = document.body.querySelector(
      `${WORKSPACE_ROW}[aria-selected="true"], ${WORKSPACE_ROW}[data-selected="true"], ${WORKSPACE_ROW}[aria-current="true"]`,
    )?.getAttribute('data-testid') ?? '';
    return `${paneId}|${selectedWorkspace}|${selectedTab}`;
  }
  interface WorkedFooterTarget {
    keys: string[];
    row: Element;
    label: Element;
    chrome: Element[];
    hasFollowingContent: boolean;
    isTurnCompletionFooter: boolean;
  }
  function hasContentAfterWorkedFooter(chat: Element, footerRow: Element, historyRow: Element | null, rows: Element[]): boolean {
    for (let cursor: Element | null = footerRow; cursor && cursor !== chat && cursor !== historyRow; cursor = cursor.parentElement) {
      for (let sibling = cursor.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
        if (sibling.getAttribute('data-native-polish-ghost') !== null) continue;
        if (rect(sibling).height > 1) return true;
      }
    }
    if (historyRow) {
      const rowIndex = rows.indexOf(historyRow);
      if (rowIndex >= 0 && rowIndex < rows.length - 1) return true;
    }
    const indicator = chat.querySelector('[data-testid="turn-working-indicator"]');
    return Boolean(indicator && visible(indicator));
  }
  function findWorkedFooters(chat: Element, rows: Element[]): WorkedFooterTarget[] {
    const results: WorkedFooterTarget[] = [];
    const seenRows = new Set<Element>();
    const textCounts = new Map<string, number>();
    const leaves = all(chat, '*').filter((el) => {
      if (el.closest('[data-native-polish-ghost]') || el.getAttribute('aria-hidden') === 'true') return false;
      if (el.children.length > 0) return false;
      return /^Worked\b/.test(el.textContent?.trim() ?? '');
    });
    for (const leaf of leaves) {
      const historyRow = leaf.closest(HISTORY_ROW);
      const taggedFooter = leaf.closest('[data-testid="turn-footer-entry-motion"]');
      let footerRow: Element = taggedFooter ?? leaf;
      if (!taggedFooter) {
        const stopAt = historyRow ?? chat.querySelector(CHAT_CONTENT) ?? chat;
        while (
          footerRow.parentElement &&
          footerRow.parentElement !== stopAt &&
          !footerRow.parentElement.querySelector(
            '[data-testid="stream-item"], [data-testid="assistant-message"], [data-testid="tool-call-badge"], [data-testid="tool-call-group"], [data-testid="user-message"], [data-testid="turn-working-indicator"], ' +
              CHAT_TIMELINE,
          )
        ) {
          footerRow = footerRow.parentElement;
        }
      }
      if (seenRows.has(footerRow)) continue;
      seenRows.add(footerRow);
      let label: Element = leaf;
      while (
        label.parentElement &&
        label.parentElement !== footerRow &&
        Array.from(label.parentElement.children).every((child) => /^Worked\b/.test(child.textContent?.trim() ?? ''))
      ) {
        label = label.parentElement;
      }
      const group = label.parentElement;
      const chrome =
        group && group !== footerRow
          ? Array.from(group.children).filter((child) => child !== label)
          : [];
      const rowId = historyRow?.getAttribute('data-history-row-id') ?? '';
      const normalizedText = (label.textContent ?? leaf.textContent ?? '').replace(/\s+/g, ' ').trim();
      const textOccurrence = textCounts.get(normalizedText) ?? 0;
      textCounts.set(normalizedText, textOccurrence + 1);
      const keys = [`text:${normalizedText}#${textOccurrence}`, `aux:${normalizedText}`];
      if (rowId) keys.unshift(`row:${rowId}`);
      results.push({
        keys,
        row: footerRow,
        label,
        chrome,
        hasFollowingContent: hasContentAfterWorkedFooter(chat, footerRow, historyRow, rows),
        isTurnCompletionFooter: Boolean(
          taggedFooter || !historyRow || footerRow.querySelector('button, [role="button"]'),
        ),
      });
    }
    return results;
  }
  function userMessageSignature(row: Element, counts: Map<string, number>): string | null {
    const userMsg = row.querySelector(USER_MESSAGE);
    if (!userMsg) return null;
    const normalized = userRowText(row) ?? normalizedText(userMsg);
    const count = counts.get(normalized) ?? 0;
    counts.set(normalized, count + 1);
    return `user:${normalized}#${count}`;
  }
  function isChatHistorySyncing(chat: Element): boolean {
    const scope = chat.closest(PANE) ?? chat.parentElement ?? chat;
    return Boolean(
      all(scope, '[data-testid="agent-history-overlay"], [data-testid="load-older-history-spinner"]').some(
        visible,
      ),
    );
  }
  function chatTextSignature(chat: Element, rows: Element[]): string {
    const tailRows = rows.slice(-12);
    let sig = `${rows.length}:`;
    for (const row of tailRows) {
      const id = row.getAttribute('data-history-row-id') ?? '';
      const len = (row.textContent ?? '').length;
      sig += `${id}=${len};`;
    }
    for (const stream of all(chat, '[data-testid="native-polish-streaming-assistant"]')) {
      sig += `s=${(stream.textContent ?? '').length};`;
    }
    return sig;
  }
  function cancelChatMotion(chat: Element, rows: Element[], purgeToolText: boolean, preserveLocalAnswer = false) {
    const timeline = timelineFor(chat, rows);
    const footer = footerFor(chat);
    if (timeline) riseFor(timelineRises, timeline)?.cancel();
    if (footer) riseFor(footerRises, footer)?.cancel();
    chatDisclosureQuietUntil.delete(chat);
    chatHeightAnimations.delete(chat);
    const question = chatQuestions.get(chat);
    const localAnswer = preserveLocalAnswer && question && Date.now() < question.submitUntil
      ? rows.find(row => row.getAttribute('data-history-row-id') === question.localAnswerRowId) : null;
    for (const [el, stop] of Array.from(active.entries())) {
      if (localAnswer && (el === localAnswer || hasAncestor(el, [localAnswer]))) continue;
      if (el === chat || hasAncestor(el, [chat])) stop();
    }
    for (const reveal of Array.from(toolDetailReveals)) {
      if (hasAncestor(reveal.root, [chat]) || hasAncestor(reveal.owner, [chat])) {
        active.get(reveal.tintLayer)?.();
        reveal.root.remove();
        ghosts.delete(reveal.root);
        toolDetailReveals.delete(reveal);
        reveal.restoreHost();
      }
    }
    for (const ghostEl of Array.from(ghosts)) {
      if (hasAncestor(ghostEl, [chat])) {
        active.get(ghostEl)?.();
        ghostEl.remove();
        ghosts.delete(ghostEl);
      }
    }
    if (purgeToolText) {
      for (const detail of Array.from(toolDetailText.keys())) {
        if (detail === chat || hasAncestor(detail, [chat])) {
          toolDetailText.delete(detail);
        }
      }
    }
  }
  function syncChatHydrationAttribute(chat: Element, hydrationQuietUntil: number, now: number) {
    const existingTimer = hydrationTimers.get(chat);
    if (now < hydrationQuietUntil) {
      if (chat.getAttribute('data-native-polish-hydrating') !== 'true') {
        chat.setAttribute('data-native-polish-hydrating', 'true');
        decorations.set(chat, () => chat.removeAttribute('data-native-polish-hydrating'));
      }
      if (existingTimer) window.clearTimeout(existingTimer);
      const delay = Math.max(16, hydrationQuietUntil - now + 16);
      const timer = window.setTimeout(() => {
        hydrationTimers.delete(chat);
        if (disposed || suspended || !chat.isConnected) {
          chat.removeAttribute('data-native-polish-hydrating');
          return;
        }
        const state = chats.get(chat);
        const currentNow = Date.now();
        if (state && currentNow < state.hydrationQuietUntil) {
          syncChatHydrationAttribute(chat, state.hydrationQuietUntil, currentNow);
          return;
        }
        chat.removeAttribute('data-native-polish-hydrating');
        if (visible(chat)) {
          refreshAmbient(false, new Set<Region>(['tools', 'messages']));
        }
      }, delay);
      hydrationTimers.set(chat, timer);
    } else {
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        hydrationTimers.delete(chat);
      }
      if (chat.getAttribute('data-native-polish-hydrating') !== null) {
        chat.removeAttribute('data-native-polish-hydrating');
      }
    }
  }
  function clearImagePlaceholders() {
    for (const cleanup of Array.from(imagePlaceholders.values())) cleanup();
  }
  function showImagePlaceholder(image: Element, surface: Element) {
    if (imagePlaceholders.has(image)) return;
    let placeholder: Element | null = null;
    let restore = () => {};
    if (surface !== image) {
      const restorePosition = retainRevealHostPosition(surface);
      const box = rect(surface);
      const restoreSize = temporaryStyles(surface, {
        ...(box.width < 1 ? { 'min-width': '48px' } : {}),
        ...(box.height < 1 ? { 'min-height': '48px' } : {}),
      });
      restore = () => { restoreSize(); restorePosition(); };
      placeholder = document.createElement('div');
      placeholder.setAttribute('data-native-polish-image-placeholder', '');
      placeholder.setAttribute('data-native-polish-ghost', '');
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.setAttribute('inert', '');
      for (const [key, value] of Object.entries({
        position: 'absolute', inset: '0', 'pointer-events': 'none',
        'border-radius': 'inherit', 'background-color': 'var(--colors-surface2, rgba(127, 127, 127, .16))',
      })) placeholder.style.setProperty(key, value, 'important');
      surface.appendChild(placeholder);
    } else {
      const box = rect(image);
      restore = temporaryStyles(image, {
        'background-color': 'var(--colors-surface2, rgba(127, 127, 127, .16))',
        ...(box.width < 1 ? { 'min-width': '48px' } : {}),
        ...(box.height < 1 ? { 'min-height': '48px' } : {}),
      });
      image.setAttribute('data-native-polish-image-placeholder', '');
    }
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      image.removeEventListener('load', loaded);
      image.removeEventListener('error', failed);
      if (placeholder) active.get(placeholder)?.();
      placeholder?.remove();
      if (!placeholder) image.removeAttribute('data-native-polish-image-placeholder');
      restore();
      imagePlaceholders.delete(image);
    };
    const loaded: Listener = () => {
      if (placeholder && canAnimate() && getPreferences().messages) {
        animate(placeholder, [{ opacity: 1 }, { opacity: 0 }], cleanup, 0, 160);
      } else cleanup();
    };
    const failed: Listener = () => cleanup();
    imagePlaceholders.set(image, cleanup);
    image.addEventListener('load', loaded);
    image.addEventListener('error', failed);
    if (image.complete !== false) cleanup();
  }
  function syncChatImages(chatsToScan: Element[], allow: boolean) {
    const observed = new Set<Element>();
    const preferences = getPreferences();
    const now = Date.now();
    for (const chat of chatsToScan) {
      const state = chats.get(chat);
      if (!state) continue;
      let seen = chatImageSeen.get(chat);
      if (!seen || seen.contextKey !== state.contextKey) {
        if (seen) chatImageRecentRows.delete(chat);
        seen = { contextKey: state.contextKey, rows: new Map() };
        chatImageSeen.set(chat, seen);
      }
      const rows = all(chat, HISTORY_ROW);
      const lastRow = rows[rows.length - 1];
      const viewport = rect(chat);
      for (const row of rows.slice(-80)) {
        const rowId = row.getAttribute('data-history-row-id');
        let indices = rowId ? seen.rows.get(rowId) : undefined;
        if (rowId && !indices) { indices = new Set(); seen.rows.set(rowId, indices); }
        const images: Array<{ image: Element | null; surface: Element }> = [];
        for (const node of all(row, 'img, [role="progressbar"]').slice(0, 80)) {
          if (images.length >= 20) break;
          const content = node.closest(CHAT_IMAGE_CONTENT);
          if (!content || node.closest('[data-native-polish-ghost]')) continue;
          const parent = node.parentElement;
          if (!node.matches('img')) {
            // Paseo's waiting assistant image has no image node until its
            // source is acquired, but its centered spinner owns a 160px frame.
            if (!parent || !content.matches('[data-testid="assistant-message"], [data-testid="native-polish-streaming-assistant"]') ||
                parent.children.length !== 1 || parent.children[0] !== node || parent.textContent?.trim()) continue;
            const style = window.getComputedStyle(parent);
            if (!(parseFloat(style.getPropertyValue('min-height')) >= 159) || rect(parent).height < 150 ||
                style.getPropertyValue('align-items') !== 'center' || style.getPropertyValue('justify-content') !== 'center') continue;
            images.push({ image: null, surface: parent });
            continue;
          }
          const role = node.closest('[role="img"]');
          const painted = parent?.children[0];
          // React Native Web paints the image as a sibling background and
          // keeps the actual img transparent for accessibility and loading.
          const nativeWebSurface = Boolean(parent && painted && parent.children[1] === node &&
            painted.matches('div') && window.getComputedStyle(node).getPropertyValue('opacity') === '0' &&
            window.getComputedStyle(painted).getPropertyValue('background-image').startsWith('url('));
          const surface = role && role !== node && hasAncestor(role, [row]) ? role
            : nativeWebSurface && parent ? parent
            : parent && parent !== content && parent.children.length === 1 && !(parent.textContent?.trim()) ? parent
              : node;
          images.push({ image: node, surface });
        }
        images.forEach(({ image, surface }, index) => {
          if (image) observed.add(image);
          const isNew = Boolean(indices && !indices.has(index));
          indices?.add(index);
          if (image) {
            const pending = image.complete === false && Boolean(image.getAttribute('src') || image.getAttribute('srcset'));
            const hostLoading = Boolean(surface.querySelector('[role="progressbar"], [aria-busy="true"]'));
            if (pending && preferences.enabled && preferences.messages && !hostLoading) showImagePlaceholder(image, surface);
            else if ((!pending || !preferences.enabled || !preferences.messages || hostLoading) && imagePlaceholders.has(image)) imagePlaceholders.get(image)?.();
          }
          const box = rect(surface);
          const onScreen = box.width > 1 && box.height > 1 && box.bottom > viewport.top && box.top < viewport.bottom;
          const recentRow = rowId ? (chatImageRecentRows.get(chat)?.get(rowId) ?? 0) > now : false;
          if (isNew && allow && canAnimate() && preferences.messages && row === lastRow &&
              (state.running || recentRow) && !state.userScrolledUp && now >= quietUntil &&
              now >= state.hydrationQuietUntil && !active.has(row) && !active.has(surface) && onScreen) {
            animate(surface, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], undefined, 0, 220);
          }
        });
      }
      while (seen.rows.size > 1000) seen.rows.delete(seen.rows.keys().next().value!);
    }
    for (const [image, cleanup] of imagePlaceholders) if (!observed.has(image) || !image.isConnected) cleanup();
  }
  const chatPromptSeen = new WeakMap<Element, { contextKey: string; nodes: WeakSet<Element> }>();
  function syncChatPrompts(chatsToScan: Element[], allow: boolean) {
    const now = Date.now();
    for (const chat of chatsToScan) {
      const state = chats.get(chat);
      if (!state) continue;
      let seen = chatPromptSeen.get(chat);
      if (!seen || seen.contextKey !== state.contextKey) {
        seen = { contextKey: state.contextKey, nodes: new WeakSet() };
        chatPromptSeen.set(chat, seen);
      }
      const candidates = new Set<Element>();
      for (const marker of all(chat, '[data-testid="question-form-card"], [data-testid="permission-request-question"]').slice(-40)) {
        // Permission cards have no root test ID; the question and actions
        // share their container, or belong to a tagged plan card.
        const prompt = marker.matches('[data-testid="question-form-card"]') ? marker
          : marker.closest('[data-testid="permission-plan-card"]') ?? marker.parentElement;
        if (prompt && !prompt.closest('[data-native-polish-ghost]')) candidates.add(prompt);
      }
      const viewport = rect(chat);
      for (const prompt of candidates) {
        const isNew = !seen.nodes.has(prompt);
        seen.nodes.add(prompt);
        if (!isNew || !allow || !canAnimate() || !getPreferences().messages ||
            now < state.hydrationQuietUntil || now < quietUntil ||
            active.has(prompt) || hasAncestor(prompt, candidates) || hasAncestor(prompt, active.keys())) continue;
        const box = rect(prompt);
        if (visible(prompt) && box.bottom > viewport.top && box.top < viewport.bottom) {
          animate(prompt, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }]);
        }
      }
    }
  }
  function enterMessage(row: Element, chat: Element, isUserMessage: boolean, delayMs: number, followsQuestion: boolean, timelineRise: ContentRise | null, footerRise: ContentRise | null, options: { offsetY?: number; durationMs?: number; currentTime?: number } = {}) {
    const enter = () => {
      const motion = messageEntranceMotion(
        isUserMessage,
        options.offsetY !== undefined ? { offsetY: options.offsetY } : undefined,
      );
      const restore = motion.styles ? temporaryStyles(row, motion.styles) : undefined;
      const durationMs = options.durationMs ?? 320;
      const animation = animate(row, motion.keyframes, () => {
        restore?.();
        userEntranceAnimations.delete(row);
      }, delayMs, durationMs);
      if (animation && isUserMessage) {
        if (options.currentTime !== undefined) animation.currentTime = options.currentTime;
        userEntranceAnimations.set(row, { animation, delayMs, durationMs, offsetY: options.offsetY });
      }
    };
    const moving = () => Math.max(Math.abs(timelineRise?.getOffset() ?? 0), Math.abs(footerRise?.getOffset() ?? 0)) > 2;
    if (!followsQuestion || (!moving() && !chat.querySelector('[data-testid="question-form-card"]'))) {
      enter();
      return;
    }
    // Keep the answer out of the question's layout/scroll handoff, then
    // reveal it from its settled position instead of spending its fade there.
    active.get(row)?.();
    const restore = temporaryStyles(row, { opacity: '0' });
    const started = Date.now();
    let stableSince = started;
    let previousTop = rect(row).top;
    let previousScroll = chat.scrollTop;
    let frame = 0;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(frame);
      if (active.get(row) === stop) active.delete(row);
      restore();
    };
    const step = () => {
      if (!row.isConnected || !canAnimate() || !getPreferences().messages || Date.now() < quietUntil) {
        stop();
        return;
      }
      const now = Date.now();
      const top = rect(row).top;
      if (moving() || chat.querySelector('[data-testid="question-form-card"]') ||
          Math.abs(top - previousTop) > .5 || Math.abs(chat.scrollTop - previousScroll) > .5) stableSince = now;
      previousTop = top;
      previousScroll = chat.scrollTop;
      if (now - stableSince >= 80 || now - started >= 1000) {
        stop();
        enter();
      } else frame = window.requestAnimationFrame(step);
    };
    active.set(row, stop);
    frame = window.requestAnimationFrame(step);
  }
  const COMPOSER_INPUT = '[data-testid="message-input-root"]';
  function inComposerArea(target: Element | null): boolean {
    if (!target) return false;
    if (target.closest(COMPOSER_INPUT + ', [data-testid="composer-fullscreen"]')) return true;
    for (let cursor: Element | null = target; cursor && cursor !== document.body; cursor = cursor.parentElement) {
      if (cursor.matches(PANE) || cursor.matches(CHAT)) return false;
      if (cursor.querySelector(':scope > ' + COMPOSER_INPUT + ', :scope > * > ' + COMPOSER_INPUT)) return true;
    }
    return false;
  }
  const normalizedText = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  function queuedPillText(pill: Element): string | null {
    // Paseo's queue row has a text node wrapper followed by Edit and Send
    // buttons. Their accessible names are translated and have no test IDs.
    if (pill.children.length !== 2) return null;
    const [text, actions] = Array.from(pill.children);
    if (text.children.length || actions.children.length !== 2) return null;
    const buttons = Array.from(actions.children);
    if (!buttons.every(button => button.matches('button[aria-label], [role="button"][aria-label]'))) return null;
    return normalizedText(text);
  }
  function userRowText(row: Element): string | null {
    const message = row.querySelector(USER_MESSAGE);
    if (!message) return null;
    const markedText = message.querySelector('[data-message-text="true"]');
    if (markedText) return normalizedText(markedText);
    const trailing = message.querySelector('[data-testid="user-message-trailing-row"]');
    // The text is the final bubble child, after any attachment previews.
    const bubble = trailing?.parentElement?.children[0];
    const text = bubble?.children[bubble.children.length - 1];
    if (text && bubble !== trailing && !text.children.length) return normalizedText(text);
    return message.children.length === 0 ? normalizedText(message) : null;
  }
  function updateComposerPills(allow: boolean, activeChats: Element[]) {
    const now = Date.now();
    for (let i = recentQueuedPillExits.length - 1; i >= 0; i--) {
      const exit = recentQueuedPillExits[i];
      if (now - exit.at >= 1000 || !activeChats.includes(exit.chat) || exit.contextKey !== chatContextKey(exit.chat)) {
        recentQueuedPillExits.splice(i, 1);
      }
    }
    const nextMap: typeof composerPills = new Map();
    const inputRoots = live(COMPOSER_INPUT);
    for (const inputRoot of inputRoots) {
      const pane = inputRoot.closest(PANE);
      const matchingChats = activeChats.filter(chat => chat.closest(PANE) === pane);
      const chat = matchingChats.length === 1 ? matchingChats[0] : null;
      const contextKey = chat ? chatContextKey(chat) : chatContextKey(inputRoot);
      const previous = composerPills.get(inputRoot);
      const old = previous?.chat === chat && previous.contextKey === contextKey ? previous.pills : undefined;
      const current = new Map<string | Element, ComposerPillState>();
      const inputContainer = inputRoot.parentElement;
      const attachCounts = new Map<string, number>();
      if (inputContainer) {
        for (const trackPill of all(
          inputContainer,
          '[data-testid="composer-diff-stat-pill"], [data-testid="composer-import-agent-pill"], [data-testid="composer-parent-agent-pill"]',
        ).filter((el) => visible(el) && el.getAttribute('data-native-polish-ghost') === null)) {
          const testId = trackPill.getAttribute('data-testid') ?? '';
          if (!testId) continue;
          const key = `track:${testId}`;
          current.set(key, {
            kind: 'track',
            element: trackPill,
            box: rect(trackPill),
            text: (trackPill.textContent ?? '').replace(/\s+/g, ' ').trim(),
          });
        }
        // The queue track can sit beside the input root or beside its wrapper.
        for (const anchor of [inputRoot, inputContainer]) {
          if (anchor === pane || anchor.parentElement === document.body) continue;
          let track = anchor.previousElementSibling;
          for (let siblings = 0; track && siblings < 4; siblings++, track = track.previousElementSibling) {
            for (const pill of Array.from(track.children)) {
              const text = queuedPillText(pill);
              if (text === null || !visible(pill) || pill.closest('[data-native-polish-ghost]')) continue;
              current.set(pill, { kind: 'queued', element: pill, box: rect(pill), text });
            }
          }
        }
      }
      const tray = inputRoot.querySelector('[data-testid="composer-attachment-tray"]');
      if (tray && visible(tray)) {
        for (const pill of Array.from(tray.children).filter(
          (el) => visible(el) && el.getAttribute('data-native-polish-ghost') === null,
        )) {
          const imgSrc = pill.querySelector('img')?.getAttribute('src') ?? '';
          const label =
            pill.getAttribute('aria-label') ?? (pill.textContent ?? '').replace(/\s+/g, ' ').trim();
          const sig = `${imgSrc}|${label}`;
          const occ = attachCounts.get(sig) ?? 0;
          attachCounts.set(sig, occ + 1);
          const key = `attachment:${sig}#${occ}`;
          current.set(key, {
            kind: 'attachment',
            element: pill,
            box: rect(pill),
            text: label,
          });
        }
      }
      nextMap.set(inputRoot, { contextKey, chat, pills: current });
      if (!old) continue;
      for (const [key, prev] of old) {
        if (chat && prev.kind === 'queued' && !current.has(key) && !prev.element.isConnected &&
            prev.text && canAnimate() && getPreferences().messages && now >= quietUntil) {
          recentQueuedPillExits.push({ chat, contextKey, box: prev.box, text: prev.text, at: now });
        }
      }
      if (recentQueuedPillExits.length > 24) recentQueuedPillExits.splice(0, recentQueuedPillExits.length - 24);
      const motionAllowed =
        allow && (getPreferences().messages || getPreferences().controls) && now >= quietUntil;
      if (!motionAllowed) continue;
      for (const [key, state] of current) {
        if (!old.has(key)) {
          if (active.has(state.element)) continue;
          if (state.kind === 'queued') {
            const enterY = Math.max(12, Math.min(32, Math.round(state.box.height * 0.65)));
            animate(
              state.element,
              [
                { opacity: 0, transform: `translateY(${enterY}px) scale(0.985)` },
                { opacity: 1, transform: 'translateY(0) scale(1)' },
              ],
              undefined,
              0,
              260,
            );
          } else if (state.kind === 'attachment') {
            animate(
              state.element,
              [
                { opacity: 0, transform: 'translateY(10px) scale(0.96)' },
                { opacity: 1, transform: 'translateY(0) scale(1)' },
              ],
              undefined,
              0,
              240,
            );
          } else if (state.kind === 'track') {
            animate(
              state.element,
              [
                { opacity: 0, transform: 'translateY(8px)' },
                { opacity: 1, transform: 'translateY(0)' },
              ],
              undefined,
              0,
              220,
            );
          }
        } else {
          const prev = old.get(key)!;
          const dx = prev.box.left - state.box.left;
          const dy = prev.box.top - state.box.top;
          if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && !active.has(state.element)) {
            animate(
              state.element,
              [
                { translate: `${Math.round(dx)}px ${Math.round(dy)}px` },
                { translate: '0 0' },
              ],
              undefined,
              0,
              260,
            );
          }
        }
      }
    }
    composerPills = nextMap;
  }
  function updateMessages(allow: boolean) {
    const activeChats = live(CHAT);
    updateComposerPills(allow, activeChats);
    const previousVisibleChats = visibleChats;
    visibleChats = new Set(activeChats);
    for (const prevChat of previousVisibleChats) {
      if (!visibleChats.has(prevChat)) {
        cancelChatMotion(prevChat, all(prevChat, HISTORY_ROW), true);
      }
    }
    const chatHydrationUntil = new Map<Element, number>();
    const chatTextSignatures = new Map<Element, string>();
    const queuedRowEntrances = new Map<Element, QueuedPillExit>();
    const now = Date.now();
    for (const chat of activeChats) {
      const old = chats.get(chat);
      const wasVisibleLastPass = previousVisibleChats.has(chat);
      const rows = all(chat, HISTORY_ROW);
      const contextKey = chatContextKey(chat);
      const currentRowIds = new Set(rows.map((row) => row.getAttribute('data-history-row-id') ?? '').filter(Boolean));
      const textSignature = chatTextSignature(chat, rows);
      chatTextSignatures.set(chat, textSignature);
      const contextChanged = Boolean(old && old.contextKey !== contextKey);
      const conversationSwitched = Boolean(
        old && (
          contextChanged
          || (old.rowIds.size > 0 && currentRowIds.size === 0)
          || (
            old.rowIds.size > 0
            && currentRowIds.size > 0
            && !Array.from(currentRowIds).some((id) => old.rowIds.has(id))
            && !old.stream
            && !old.handoff
          )
        ),
      );
      const firstHistoryPopulation = Boolean(!old || (old.seen.size === 0 && rows.length > 0));
      const isFirstLiveUserTurn = Boolean(
        allow &&
          firstHistoryPopulation &&
          rows.length >= 1 &&
          rows.length <= 4 &&
          rows[0]?.querySelector(USER_MESSAGE) &&
          !rows.some((row) => Boolean(row.querySelector('[data-testid="assistant-message"]'))),
      );
      const running = Boolean(chat.querySelector('[data-testid="turn-working-indicator"]'));
      const liveTurn = running || Boolean(old?.running);
      const addedRowCount = old
        ? Array.from(currentRowIds).filter((id) => !old.rowIds.has(id)).length
        : currentRowIds.size;
      const removedRowCount = old
        ? Array.from(old.rowIds).filter((id) => !currentRowIds.has(id)).length
        : 0;
      const previousQuestion = chatQuestions.get(chat);
      const questionPresent = Boolean(chat.querySelector('[data-testid="question-form-card"]'));
      const submitUntil = previousQuestion?.contextKey === contextKey && !conversationSwitched && !contextChanged
        ? previousQuestion.submitUntil : 0;
      const localSubmission = now < submitUntil;
      const questionResolutionUntil = allow && old && wasVisibleLastPass && !conversationSwitched &&
        !contextChanged && (now >= old.hydrationQuietUntil || localSubmission) && previousQuestion?.contextKey === contextKey
        ? (previousQuestion.present && !questionPresent ? now + 2000 : previousQuestion.resolutionUntil)
        : 0;
      const answerUntil = allow && old && wasVisibleLastPass && !conversationSwitched &&
        !contextChanged && (now >= old.hydrationQuietUntil || localSubmission) && previousQuestion?.contextKey === contextKey
        ? (previousQuestion.present && !questionPresent ? now + 15000 : previousQuestion.answerUntil)
        : 0;
      let localAnswerRowId = previousQuestion?.contextKey === contextKey ? previousQuestion.localAnswerRowId : null;
      if (allow && wasVisibleLastPass && !contextChanged && !conversationSwitched && localSubmission &&
          !questionPresent && addedRowCount <= 3 && removedRowCount <= 1 && !isChatHistorySyncing(chat)) {
        localAnswerRowId = rows.find(row => !old?.seen.has(row.getAttribute('data-history-row-id') ?? '') && row.querySelector(USER_MESSAGE))
          ?.getAttribute('data-history-row-id') ?? localAnswerRowId;
      }
      chatQuestions.set(chat, {
        contextKey, present: questionPresent, resolutionUntil: questionResolutionUntil, answerUntil,
        submitUntil: allow && wasVisibleLastPass ? submitUntil : 0, localAnswerRowId,
      });
      // An answer can arrive beside its completed question/tool row, or in
      // the next commit. That small, known handoff is live output.
      const questionResolution = now < questionResolutionUntil && addedRowCount <= 3 && removedRowCount <= 1;
      const hasStreamDom = Boolean(chat.querySelector('[data-testid="native-polish-streaming-assistant"]'));
      const handoffActive = Boolean(!hasStreamDom && (old?.stream || (old?.handoff && old.handoff.expires > now)));
      const isHistorySyncing = isChatHistorySyncing(chat);
      let queuedHandoff = false;
      // An optimistic send can arrive with the previous turn's footer or
      // renderer swap. Only a matching user row at the tail proves a send.
      if (old && wasVisibleLastPass && !conversationSwitched && !isHistorySyncing &&
          now >= quietUntil && addedRowCount > 0 && addedRowCount <= 3 && removedRowCount <= 1 &&
          recentQueuedPillExits.some(exit => exit.chat === chat)) {
        const lastOldRow = rows.findLastIndex(row => old.rowIds.has(row.getAttribute('data-history-row-id') ?? ''));
        for (const row of rows.slice(lastOldRow + 1)) {
          const id = row.getAttribute('data-history-row-id') ?? '';
          if (!id || old.seen.has(id)) continue;
          const text = userRowText(row);
          const index = text ? recentQueuedPillExits.findIndex(exit => exit.chat === chat && exit.text === text) : -1;
          if (index < 0) continue;
          const [exit] = recentQueuedPillExits.splice(index, 1);
          if (allow && getPreferences().messages) {
            queuedRowEntrances.set(row, exit);
            queuedHandoff = true;
          }
        }
      }
      const hasNewUserMessageRow = rows.some((row) => {
        const id = row.getAttribute('data-history-row-id') ?? '';
        return Boolean(id && !old?.seen.has(id) && row.querySelector(USER_MESSAGE));
      });
      const userMessageReconciled = Boolean(
        old &&
          wasVisibleLastPass &&
          !conversationSwitched &&
          !contextChanged &&
          !isHistorySyncing &&
          addedRowCount === 1 &&
          removedRowCount === 1 &&
          hasNewUserMessageRow,
      );
      const prelimEnteringUserMessage = Boolean(
        (old || isFirstLiveUserTurn) &&
          (wasVisibleLastPass || isFirstLiveUserTurn) &&
          !conversationSwitched &&
          !contextChanged &&
          now >= (old?.hydrationQuietUntil ?? 0) &&
          !isHistorySyncing &&
          (addedRowCount === 1 || (questionResolution && addedRowCount > 0)) &&
          (removedRowCount <= 1 || questionResolution) &&
          hasNewUserMessageRow,
      );
      const suppressDisclosureMotion =
        now < (chatDisclosureQuietUntil.get(chat) ?? 0) ||
        Boolean(chatHeightAnimations.get(chat)?.size);
      const hasManualDisclosureCapture = Boolean(
        pending?.disclosure && (pending.disclosure.chat === chat || pending.disclosure.element.closest(CHAT) === chat),
      );
      const hydrationQuietUntil = resolveChatHydrationQuietUntil({
        now,
        previousQuietUntil: old?.hydrationQuietUntil ?? 0,
        hasPreviousChatState: Boolean(old),
        wasVisibleLastPass,
        contextChanged,
        conversationSwitched,
        firstHistoryPopulation,
        isFirstLiveUserTurn,
        isHistorySyncing,
        questionResolution,
        addedRowCount,
        removedRowCount,
        hasEnteringUserMessage: prelimEnteringUserMessage || queuedHandoff,
        userMessageReconciled,
        handoffSwapCommit: handoffActive,
        completedFooterPending: Boolean(old && !running && now < old.completedFooterPendingUntil),
        handoffTransition: handoffActive,
        suppressDisclosureMotion,
        hasManualDisclosureCapture,
        liveTurn,
        textChanged: Boolean(old && old.textSignature !== textSignature),
        scrollHeightDelta: old ? chat.scrollHeight - old.scrollHeight : 0,
        scrollTopDelta: old ? chat.scrollTop - old.scrollTop : 0,
      });
      chatHydrationUntil.set(chat, hydrationQuietUntil);
      syncChatHydrationAttribute(chat, hydrationQuietUntil, now);
      if ((conversationSwitched || !wasVisibleLastPass || isHistorySyncing) && old) {
        cancelChatMotion(chat, rows, conversationSwitched || !wasVisibleLastPass);
        const footer = footerFor(chat);
        old.contextKey = contextKey;
        old.rowIds = currentRowIds;
        old.rowTops = new Map();
        old.seen = new Set(currentRowIds);
        old.seenUserMessages = new Set();
        const switchedUserCounts = new Map<string, number>();
        for (const row of rows) {
          const sig = userMessageSignature(row, switchedUserCounts);
          if (sig) old.seenUserMessages.add(sig);
        }
        old.seenCompactions = new Set();
        for (const item of all(chat, '[data-testid="stream-item"]')) {
          if (!(item.textContent?.trim() ?? '').startsWith('Compacting')) continue;
          const itemRow = item.closest(HISTORY_ROW);
          const key = item.getAttribute('data-stream-item-id') ?? itemRow?.getAttribute('data-history-row-id') ?? '';
          if (key) old.seenCompactions.add(key);
        }
        old.seenWorkedFooters = new Set();
        for (const workedFooter of findWorkedFooters(chat, rows)) {
          seenWorkedFooterNodes.add(workedFooter.row);
          seenWorkedFooterNodes.add(workedFooter.label);
          for (const key of workedFooter.keys) old.seenWorkedFooters.add(key);
        }
        old.pending.clear();
        old.running = running;
        old.completedFooterPendingUntil = 0;
        old.scrollTop = chat.scrollTop;
        old.compensatedScrollTop = chat.scrollTop;
        old.maxScrollTop = Math.max(0, chat.scrollHeight - chat.clientHeight);
        old.scrollHeight = chat.scrollHeight;
        old.clientHeight = chat.clientHeight;
        old.clientWidth = chat.clientWidth;
        old.footer = footer;
        old.footerTop = footer ? rect(footer).top : null;
        old.stream = null;
        old.handoff = null;
        old.handoffQuietUntil = 0;
        old.hydrationQuietUntil = hydrationQuietUntil;
        old.reflowQuietUntil = 0;
        old.textSignature = textSignature;
        old.lastUserEntranceAt = 0;
        old.userEntranceRows.clear();
      } else if (old) {
        old.hydrationQuietUntil = hydrationQuietUntil;
        if (now < hydrationQuietUntil) {
          cancelChatMotion(chat, rows, false, true);
        }
      }
    }
    animateGrowingToolText(allow);
    for (const chat of activeChats) {
      const rows = all(chat, HISTORY_ROW);
      const isToolSequenceRow = (candidate: Element | null) =>
        Boolean(
          candidate?.querySelector(
            `${TOOL}, [data-testid="tool-call-summary-placeholder"], [data-testid="todo-list-card"]`,
          ),
        );
      const hasCompletedFooterRow = (candidate: Element | null) =>
        Boolean(candidate?.querySelector('[data-testid="turn-footer-entry-motion"]'));
      for (const stream of all(chat, '[data-testid="native-polish-streaming-assistant"]')) {
        const row = stream.closest(HISTORY_ROW);
        const rowIndex = row ? rows.indexOf(row) : -1;
        const above = rowIndex > 0 ? rows[rowIndex - 1] : null;
        const below = rowIndex >= 0 && rowIndex < rows.length - 1 ? rows[rowIndex + 1] : null;
        const { gapAbove, gapBelow } = resolveStreamingAssistantGaps({
          aboveIsUserMessage: Boolean(above?.querySelector(USER_MESSAGE)),
          aboveIsToolSequence: isToolSequenceRow(above),
          aboveHasCompletedFooter: hasCompletedFooterRow(above),
          belowExists: Boolean(below),
          belowIsToolSequence: isToolSequenceRow(below),
          currentHasCompletedFooter: hasCompletedFooterRow(row),
        });
        if (gapAbove) stream.setAttribute('data-native-polish-gap-above', gapAbove);
        else stream.removeAttribute('data-native-polish-gap-above');
        if (gapBelow) stream.setAttribute('data-native-polish-gap-below', gapBelow);
        else stream.removeAttribute('data-native-polish-gap-below');
      }
      const old = chats.get(chat);
      const contextKey = chatContextKey(chat);
      const running = Boolean(chat.querySelector('[data-testid="turn-working-indicator"]'));
      const seen = old?.seen ?? new Set<string>();
      const seenUserMessages = old?.seenUserMessages ?? new Set<string>();
      const seenCompactions = old?.seenCompactions ?? new Set<string>();
      const seenWorkedFooters = old?.seenWorkedFooters ?? new Set<string>();
      const candidates = allow ? old?.pending ?? new Set<string>() : new Set<string>();
      const currentIds = new Set(rows.map((row) => row.getAttribute('data-history-row-id') ?? '').filter(Boolean));
      const addedRowCount = old
        ? Array.from(currentIds).filter((id) => !old.rowIds.has(id)).length
        : currentIds.size;
      const removedRowCount = old
        ? Array.from(old.rowIds).filter((id) => !currentIds.has(id)).length
        : 0;
      const hadRemovedRowId = removedRowCount > 0;
      const hydrationQuietUntil = chatHydrationUntil.get(chat) ?? old?.hydrationQuietUntil ?? 0;
      const suppressHydrationMotion = Date.now() < hydrationQuietUntil;
      const userEntranceRows = old?.userEntranceRows ?? new Map<string, { row: Element; text: string }>();
      // A confirmed message can replace its optimistic row and change its
      // timestamp. Carry over progress only when the actual message matches.
      for (const [oldId, entry] of userEntranceRows) {
        if (entry.row.isConnected && entry.row.getAttribute('data-history-row-id') === oldId) continue;
        const matchingRows = rows.filter(row => {
          const id = row.getAttribute('data-history-row-id');
          if (!id || queuedRowEntrances.has(row)) return false;
          if (id === oldId) return true;
          return !currentIds.has(oldId) && removedRowCount === 1 && addedRowCount <= 3 &&
            !old?.rowIds.has(id) && !seen.has(id) && userRowText(row) === entry.text;
        });
        const row = matchingRows.length === 1 ? matchingRows[0] : null;
        const id = row?.getAttribute('data-history-row-id');
        const motion = userEntranceAnimations.get(entry.row);
        const currentTime = motion?.animation.currentTime;
        userEntranceRows.delete(oldId);
        if (entry.row !== row) active.get(entry.row)?.();
        if (!row || !id) continue;
        seen.add(id);
        candidates.delete(id);
        userEntranceRows.set(id, { ...entry, row });
        if (entry.row !== row && motion && typeof currentTime === 'number' &&
            currentTime < motion.delayMs + motion.durationMs &&
            allow && !suppressHydrationMotion && now >= quietUntil && getPreferences().messages && visible(row)) {
          enterMessage(row, chat, true, motion.delayMs, false, null, null, {
            offsetY: motion.offsetY, durationMs: motion.durationMs, currentTime,
          });
        }
      }
      const userSigCounts = new Map<string, number>();
      for (const row of rows) {
        const id = row.getAttribute('data-history-row-id') ?? '';
        const sig = userMessageSignature(row, userSigCounts);
        if (!sig) continue;
        if (
          id &&
          !seen.has(id) &&
          hadRemovedRowId &&
          !queuedRowEntrances.has(row) &&
          seenUserMessages.has(sig)
        ) {
          seen.add(id);
        }
        seenUserMessages.add(sig);
      }
      const firstHistoryPopulation = Boolean(!old || (old.seen.size === 0 && rows.length > 0));
      const isFirstLiveUserTurn = Boolean(
        allow &&
          firstHistoryPopulation &&
          rows.length >= 1 &&
          rows.length <= 4 &&
          rows[0]?.querySelector(USER_MESSAGE) &&
          !rows.some((row) => Boolean(row.querySelector('[data-testid="assistant-message"]'))),
      );
      const localQuestion = chatQuestions.get(chat);
      const localAnswerRowId = localQuestion && Date.now() < localQuestion.submitUntil ? localQuestion.localAnswerRowId : null;
      if (suppressHydrationMotion) for (const id of candidates) if (id !== localAnswerRowId) candidates.delete(id);
      const liveTurn = running || Boolean(old?.running);
      const hasEnteringUserMessage = Boolean(
        (old || isFirstLiveUserTurn) &&
          rows.some((row) => {
            const id = row.getAttribute('data-history-row-id') ?? '';
            return Boolean(id && !seen.has(id) && row.querySelector(USER_MESSAGE) && (!suppressHydrationMotion || id === localAnswerRowId));
          }),
      );
      const recentUserEntranceActive = Boolean(
        old && old.lastUserEntranceAt > 0 && now - old.lastUserEntranceAt < 400,
      );
      if (hasEnteringUserMessage || recentUserEntranceActive) {
        const heightAnimated = chatHeightAnimations.get(chat);
        if (heightAnimated?.size) {
          for (const token of Array.from(heightAnimated)) {
            if (!token.element.closest(TOOL)) {
              active.get(token.element)?.();
              heightAnimated.delete(token);
            }
          }
        }
      }
      const timeline = timelineFor(chat, rows);
      const footer = footerFor(chat);
      const currentScrollTop = chat.scrollTop;
      const currentScrollHeight = chat.scrollHeight;
      const currentClientHeight = chat.clientHeight;
      const maxScrollTop = Math.max(0, currentScrollHeight - currentClientHeight);
      const holdingPendingBottom = Boolean(
        old && Date.now() < old.pendingBottomUntil && Date.now() >= quietUntil,
      );
      const previousCompensatedScrollTop =
        old && holdingPendingBottom ? old.compensatedScrollTop : old?.scrollTop;
      const followState = isFollowingScrollBottom({
        currentScrollTop,
        maxScrollTop,
        previousScrollTop: old?.scrollTop,
        previousCompensatedScrollTop,
        previousMaxScrollTop: old?.maxScrollTop,
        userScrolledUp: hasEnteringUserMessage ? false : old?.userScrolledUp,
        holdingPendingBottom,
      });
      const userScrolledUp = suppressHydrationMotion
        ? (followState.atBottom ? false : Boolean(old?.userScrolledUp))
        : followState.userScrolledUp;
      const wasFollowing = Boolean(old && Date.now() >= quietUntil && followState.wasFollowing);
      const atBottom = followState.atBottom || hasEnteringUserMessage;
      const streamIndex = rows.findIndex((row) => Boolean(row.querySelector('[data-testid="native-polish-streaming-assistant"]')));
      const streamRow = streamIndex >= 0 ? rows[streamIndex] : null;
      const stream = streamRow ? {
        id: streamRow.getAttribute('data-history-row-id') ?? '',
        index: streamIndex,
        text: streamRow.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      } : null;
      let handoff = !stream && old?.stream
        ? { ...old.stream, expires: Date.now() + 2000 }
        : !stream && old?.handoff && old.handoff.expires > Date.now() ? old.handoff : null;
      const nativeAssistantRows = rows.filter((row) => Boolean(row.querySelector('[data-testid="assistant-message"]')));
      const pendingHandoff = handoff;
      // Core may retain or replace the history-row ID when the transformer
      // yields on completion. In either case this is the same message, not a
      // new row, so never replay the message entrance at the renderer swap.
      const handoffRow = pendingHandoff ? nativeAssistantRows.find((row) => row.getAttribute('data-history-row-id') === pendingHandoff.id)
        ?? (pendingHandoff.text ? nativeAssistantRows.find((row) => (row.textContent?.replace(/\s+/g, ' ').trim() ?? '') === pendingHandoff.text) : null)
        ?? (rows[pendingHandoff.index]?.querySelector('[data-testid="assistant-message"]') ? rows[pendingHandoff.index] : null)
        ?? nativeAssistantRows.filter((row) => !seen.has(row.getAttribute('data-history-row-id') ?? ''))
          .sort((left, right) => Math.abs(rows.indexOf(left) - pendingHandoff.index) - Math.abs(rows.indexOf(right) - pendingHandoff.index))[0]
        ?? null : null;
      const handoffSwapCommit = Boolean(!stream && (old?.stream || handoffRow));
      const handoffTransition = Boolean(!stream && (old?.stream || old?.handoff || handoffRow));
      let handoffQuietUntil = handoffSwapCommit ? Date.now() + 180 : old?.handoffQuietUntil ?? 0;
      if (handoffRow) handoff = null;
      const enteringCompactions = new Set<Element>();
      for (const item of all(chat, '[data-testid="stream-item"]')) {
        if (!(item.textContent?.trim() ?? '').startsWith('Compacting')) continue;
        const itemRow = item.closest(HISTORY_ROW);
        const key = item.getAttribute('data-stream-item-id')
          ?? itemRow?.getAttribute('data-history-row-id')
          ?? '';
        if (old && liveTurn && !suppressHydrationMotion && key && !seenCompactions.has(key)) enteringCompactions.add(item);
        if (key) seenCompactions.add(key);
      }
      const enteringWorkedFooters: WorkedFooterTarget[] = [];
      for (const workedFooter of findWorkedFooters(chat, rows)) {
        const alreadySeen =
          seenWorkedFooterNodes.has(workedFooter.row)
          || seenWorkedFooterNodes.has(workedFooter.label)
          || workedFooter.keys.some((key) => seenWorkedFooters.has(key));
        if (shouldQueueWorkedFooterEntrance({
          hasPreviousChatState: Boolean(old),
          liveTurn,
          completedFooterPending: Boolean(old && !running && Date.now() < old.completedFooterPendingUntil),
          suppressHydrationMotion,
          hasEnteringUserMessage: hasEnteringUserMessage || recentUserEntranceActive,
          isNew: !alreadySeen,
        })) {
          enteringWorkedFooters.push(workedFooter);
        }
        seenWorkedFooterNodes.add(workedFooter.row);
        seenWorkedFooterNodes.add(workedFooter.label);
        for (const key of workedFooter.keys) seenWorkedFooters.add(key);
      }
      let entered = 0;
      const pendingRowEntrances: Array<{ row: Element; isUserMessage: boolean }> = [];
      rows.forEach((row) => {
        const id = row.getAttribute('data-history-row-id')!;
        const isNew = !seen.has(id);
        const isUserMessage = Boolean(row.querySelector(USER_MESSAGE));
        const suppressRowHydrationMotion = suppressHydrationMotion && id !== localAnswerRowId;
        if (id && isNew && allow && (old || isFirstLiveUserTurn) && !suppressHydrationMotion && (running || isUserMessage)) {
          let recent = chatImageRecentRows.get(chat);
          if (!recent) { recent = new Map(); chatImageRecentRows.set(chat, recent); }
          recent.set(id, Date.now() + 10000);
          while (recent.size > 1000) recent.delete(recent.keys().next().value!);
        }
        seen.add(id);
        if (row === handoffRow) candidates.delete(id);
        else if (shouldQueueMessageEntrance({
          hasPreviousChatState: Boolean(old) || isFirstLiveUserTurn,
          wasRunning: Boolean(old?.running),
          running,
          isUserMessage,
          suppressHydrationMotion: suppressRowHydrationMotion,
          isNew,
          allow,
          atBottom,
          quiet: Date.now() < quietUntil,
        })) candidates.add(id);
        if (candidates.has(id) && visible(row)) {
          candidates.delete(id);
          const ownsTextFade = Boolean(row.querySelector('[data-testid="native-polish-streaming-assistant"]'));
          const ownsCompactionEntry = Array.from(enteringCompactions).some((item) => item.closest(HISTORY_ROW) === row);
          if (!suppressRowHydrationMotion && !ownsTextFade && !ownsCompactionEntry && allow && getPreferences().messages && atBottom && Date.now() >= quietUntil && entered++ < 12) {
            pendingRowEntrances.push({ row, isUserMessage });
          }
        }
      });
      if ((hasEnteringUserMessage || recentUserEntranceActive) && !handoffTransition) {
        handoffQuietUntil = 0;
        chatDisclosureQuietUntil.delete(chat);
      }
      const suppressHandoffMotion = Date.now() < handoffQuietUntil;
      if (allow && getPreferences().messages && atBottom && Date.now() >= quietUntil) {
        for (const item of enteringCompactions) {
          if (!visible(item) || active.has(item)) continue;
          const motion = messageEntranceMotion(false);
          animate(item, motion.keyframes, undefined, 0, 260);
        }
      }
      if (allow && (getPreferences().messages || getPreferences().states) && Date.now() >= quietUntil) {
        for (const workedFooter of enteringWorkedFooters) {
          if (!visible(workedFooter.row)) continue;
          const rowBox = rect(workedFooter.row);
          const rowStyle = window.getComputedStyle(workedFooter.row);
          const marginTop = parseFloat(rowStyle.getPropertyValue('margin-top')) || 0;
          const paddingBottom = parseFloat(rowStyle.getPropertyValue('padding-bottom')) || 0;
          const expandLayout = shouldExpandWorkedFooterLayout({
            hasFollowingContent: workedFooter.hasFollowingContent,
            isTurnCompletionFooter: workedFooter.isTurnCompletionFooter,
            suppressHandoffMotion,
          });
          const motion = workedFooterEntranceMotion({
            height: rowBox.height,
            marginTop,
            paddingBottom,
            expandLayout,
          });
          if (motion.rowStyles && motion.rowKeyframes && !active.has(workedFooter.row)) {
            const finishWorkedFooterHeight = beginChatHeightAnimation(chat, workedFooter.row, motion.durationMs);
            const restoreRow = temporaryStyles(workedFooter.row, motion.rowStyles);
            animate(workedFooter.row, motion.rowKeyframes, (cancelled) => {
              restoreRow();
              finishWorkedFooterHeight(cancelled);
            }, 0, motion.durationMs);
          }
          if (visible(workedFooter.label) && !active.has(workedFooter.label)) {
            animate(workedFooter.label, motion.textKeyframes, undefined, 0, motion.durationMs);
          }
          for (const chrome of workedFooter.chrome) {
            if (visible(chrome) && !active.has(chrome)) {
              animate(chrome, motion.chromeKeyframes, undefined, 0, motion.durationMs);
            }
          }
        }
      }
      const timelineRise = timeline ? riseFor(timelineRises, timeline) : null;
      const footerRise = footer ? riseFor(footerRises, footer) : null;
      const currentClientWidth = chat.clientWidth;
      const widthChanged = Boolean(old && Math.abs(currentClientWidth - old.clientWidth) > .5);
      // Sidebar/pane motion continuously changes the chat's available width.
      // The resulting line-wrap height is viewport reflow, not new output: core
      // bottom-anchors it without starting a content rise. Keep that boundary
      // alive through the trailing host scroll event.
      const reflowQuietUntil = widthChanged ? Date.now() + 120 : old?.reflowQuietUntil ?? 0;
      const suppressWidthReflowMotion = Date.now() < reflowQuietUntil;
      const suppressDisclosureMotion =
        Date.now() < (chatDisclosureQuietUntil.get(chat) ?? 0) ||
        Boolean(chatHeightAnimations.get(chat)?.size);
      const measuredFooterTop = footer && footerRise ? rect(footer).top - footerRise.getOffset() : null;
      const hasManualDisclosureCapture = Boolean(
        pending?.disclosure && (pending.disclosure.chat === chat || pending.disclosure.element.closest(CHAT) === chat),
      );
      const hasEnteringRow = pendingRowEntrances.length > 0 || enteringCompactions.size > 0;
      const canRiseWithFollowOutput = shouldAllowFollowOutputRise({
        hasPreviousChatState: Boolean(old),
        allow,
        atBottom,
        messagesEnabled: getPreferences().messages,
        quiet: Date.now() < quietUntil,
        suppressHandoffMotion,
        suppressHydrationMotion,
        suppressWidthReflowMotion,
        suppressDisclosureMotion,
        hasEnteringUserMessage,
        hasEnteringRow,
        holdingPendingBottom,
        hasActiveTimelineRise: (timelineRise?.getOffset() ?? 0) > 0.5,
        hasManualDisclosureCapture,
      });
      let compensatedScrollTop = currentScrollTop;
      let pendingBottomUntil = 0;
      let footerTop = measuredFooterTop;
      let timelineRiseDelta = 0;
      if (canRiseWithFollowOutput && old) {
        // A chat mutation is observable before Paseo's follow-output frame.
        // Pre-arm the inverse from the new scroll extent so the subsequent
        // scrollTop snap and transform land in one paint. Waiting for `scroll`
        // produces an upward flash followed by a downward correction.
        // Scroll events are intentionally not required to have committed the
        // previous snap yet; the compensated target is the authoritative
        // follow position across back-to-back stream chunks.
        const followScroll = resolveFollowOutputScroll({
          wasFollowing,
          currentScrollTop,
          maxScrollTop,
          previousScrollTop: old.scrollTop,
          previousCompensatedScrollTop: previousCompensatedScrollTop ?? old.scrollTop,
          previousMaxScrollTop: old.maxScrollTop,
          currentScrollHeight,
          previousScrollHeight: old.scrollHeight,
          currentClientHeight,
          previousClientHeight: old.clientHeight,
        });
        compensatedScrollTop = followScroll.compensatedScrollTop;
        if (followScroll.anticipatesBottom) {
          pendingBottomUntil = Date.now() + 120;
        }
        if (followScroll.viewportHeightChangedOnly) {
          if (currentClientHeight < old.clientHeight - 0.5 || (timelineRise?.getOffset() ?? 0) <= 0.5) {
            timelineRise?.cancel();
            footerRise?.cancel();
          }
          footerTop = footer ? rect(footer).top : null;
        } else {
          timelineRiseDelta = followScroll.scrollDistance;
          if (followScroll.anticipatesBottom) timelineRise?.prepare(followScroll.scrollDistance);
          else timelineRise?.start(followScroll.scrollDistance);
          // Once overflow grows, the anticipated scroll absorbs the footer's
          // layout movement. Before overflow, retain the ordinary footer rise.
          if (measuredFooterTop !== null) footerTop = measuredFooterTop - (compensatedScrollTop - currentScrollTop);
          if (
            old.maxScrollTop <= 0.5 &&
            old.footerTop !== null &&
            footerTop !== null &&
            old.footerTop - footerTop < -0.5 &&
            shouldAnimateFooterRise(old.footer, footer, hasEnteringUserMessage)
          ) {
            footerRise?.start(old.footerTop - footerTop);
          }
        }
      } else if (!allow || !atBottom || Date.now() < quietUntil || suppressHydrationMotion || suppressWidthReflowMotion) {
        const hadUncommittedAnticipation = Boolean(
          old &&
            old.compensatedScrollTop > old.scrollTop + 0.5 &&
            currentScrollTop < old.compensatedScrollTop - 0.5,
        );
        if (
          !allow ||
          !old ||
          old.contextKey !== contextKey ||
          !atBottom ||
          suppressHydrationMotion ||
          suppressWidthReflowMotion ||
          hadUncommittedAnticipation
        ) {
          timelineRise?.cancel();
          footerRise?.cancel();
        }
        if (suppressHydrationMotion || suppressWidthReflowMotion || !atBottom) {
          footerTop = footer ? rect(footer).top : null;
        }
      } else if (old && wasFollowing) {
        compensatedScrollTop = maxScrollTop;
        if (maxScrollTop > currentScrollTop + 0.5) {
          pendingBottomUntil = Math.max(
            Date.now() + 120,
            chatDisclosureQuietUntil.get(chat) ?? 0,
            handoffQuietUntil,
          );
        }
      }
      const footerMovedDownPx =
        old?.footerTop !== null && old?.footerTop !== undefined && footerTop !== null
          ? footerTop - old.footerTop
          : 0;
      const footerSlideDownPx =
        old && old.maxScrollTop <= 0.5 ? Math.max(0, footerMovedDownPx) : 0;
      let lastUserEntranceAt = old?.lastUserEntranceAt ?? 0;
      for (const { row, isUserMessage } of pendingRowEntrances) {
        const matchingQueuedExit = queuedRowEntrances.get(row);
        const fromQueuedPill = Boolean(matchingQueuedExit);
        const delayMs = resolveUserMessageEntranceDelayMs({
          isUserMessage,
          footerSlideDownPx,
          fromQueuedPill,
        });
        const question = chatQuestions.get(chat);
        const followsQuestion = Boolean(isUserMessage && question && Date.now() < question.answerUntil);
        if (followsQuestion && question) question.answerUntil = 0;
        let offsetY: number | undefined;
        if (matchingQueuedExit) {
          const rowBox = rect(row);
          // Follow-output may move the viewport before the first paint.
          const rawDeltaY = matchingQueuedExit.box.top - rowBox.top + compensatedScrollTop - currentScrollTop;
          offsetY = Math.max(
            20,
            Math.min(
              360,
              Math.round(rawDeltaY > 8 ? rawDeltaY : matchingQueuedExit.box.height + 16),
            ),
          );
        }
        if (isUserMessage) {
          lastUserEntranceAt = now;
          const id = row.getAttribute('data-history-row-id');
          const text = userRowText(row);
          if (id && text) userEntranceRows.set(id, { row, text });
        }
        enterMessage(row, chat, isUserMessage, delayMs, followsQuestion, timelineRise, footerRise, { offsetY });
      }
      const nextRowTops = new Map<string, number>();
      const pendingScrollAdjust = compensatedScrollTop - currentScrollTop;
      const enteringRowSet = new Set(pendingRowEntrances.map((item) => item.row));
      for (const row of rows) {
        const id = row.getAttribute('data-history-row-id') ?? '';
        // A translated or scaled row's visual bounds cannot be a baseline.
        // Seed a new resting position only after its own motion has ended.
        if (!id || active.has(row) || enteringRowSet.has(row) || !visible(row)) continue;
        const restingTop = rect(row).top - (timelineRise?.getOffset(row) ?? 0) - pendingScrollAdjust;
        nextRowTops.set(id, restingTop);
        if (
          allow &&
          old &&
          !suppressHydrationMotion &&
          !suppressWidthReflowMotion &&
          // Disclosure height animations move rows deliberately; a residual
          // translate would fight their exit copies and host scroll.
          !suppressDisclosureMotion &&
          !hasManualDisclosureCapture &&
          Date.now() >= quietUntil &&
          getPreferences().messages
        ) {
          const prevRestingTop = old.rowTops.get(id);
          if (prevRestingTop !== undefined) {
            const restingDy = prevRestingTop - restingTop;
            const residualDy = restingDy - timelineRiseDelta;
            if (Math.abs(residualDy) > 2 && Math.abs(residualDy) < 260) {
              animate(
                row,
                [
                  { translate: `0 ${Math.round(residualDy)}px`, composite: 'add' },
                  { translate: '0 0', composite: 'add' },
                ],
                undefined,
                0,
                260,
              );
            }
          }
        }
      }
      if (allow && getPreferences().states && old && old.running !== running && atBottom && !suppressHandoffMotion && !suppressHydrationMotion) {
        // A disappearing indicator has no incoming element to animate. Do not
        // fall through to the completed assistant row during renderer handoff.
        const indicator = chat.querySelector('[data-testid="turn-working-indicator"]');
        if (indicator && visible(indicator) && !active.has(indicator)) animate(indicator, [{ opacity: .4 }, { opacity: 1 }], undefined, 0, 150);
      }
      let completedFooterPendingUntil = running ? 0 : old?.completedFooterPendingUntil ?? 0;
      if (suppressHydrationMotion || enteringWorkedFooters.length > 0) completedFooterPendingUntil = 0;
      else if (old?.running && !running) completedFooterPendingUntil = Date.now() + 600;
      if (allow && (getPreferences().messages || getPreferences().states) && !running && atBottom && Date.now() < completedFooterPendingUntil) {
        const footerRow = chat.querySelector('[data-testid="turn-footer-entry-motion"]');
        const worked = footerRow ? smallestTextElement(footerRow, 'Worked') : null;
        if (worked && visible(worked) && !active.has(worked)) {
          const motion = workedFooterEntranceMotion({ height: 0, expandLayout: false });
          animate(worked, motion.textKeyframes, undefined, 0, motion.durationMs);
          completedFooterPendingUntil = 0;
        }
      }
      while (seen.size > 5000) seen.delete(seen.values().next().value!);
      while (seenUserMessages.size > 1000) seenUserMessages.delete(seenUserMessages.values().next().value!);
      while (seenCompactions.size > 500) seenCompactions.delete(seenCompactions.values().next().value!);
      while (seenWorkedFooters.size > 1000) seenWorkedFooters.delete(seenWorkedFooters.values().next().value!);
      while (userEntranceRows.size > 24) userEntranceRows.delete(userEntranceRows.keys().next().value!);
      for (const id of candidates) if (!atBottom || !currentIds.has(id)) candidates.delete(id);
      const textSignature = chatTextSignatures.get(chat) ?? chatTextSignature(chat, rows);
      chats.set(chat, { contextKey, rowIds: currentIds, rowTops: nextRowTops, seen, seenUserMessages, seenCompactions, seenWorkedFooters, pending: candidates, running, completedFooterPendingUntil, scrollTop: currentScrollTop, compensatedScrollTop, pendingBottomUntil, userScrolledUp, maxScrollTop, scrollHeight: currentScrollHeight, clientHeight: currentClientHeight, clientWidth: currentClientWidth, footer, footerTop, stream, handoff, handoffQuietUntil, hydrationQuietUntil, reflowQuietUntil, textSignature, lastUserEntranceAt, userEntranceRows });
    }
    syncChatImages(activeChats, allow);
    syncChatPrompts(activeChats, allow);
  }
  // ChatOutlineRail mounts `[data-testid="chat-outline-rail"]` inside its
  // `panelMeasure` overlay (`position: absolute; inset: 0`) when the chat has
  // at least two prompts and the container width is >= 918px. When the chat
  // narrows below 918px, `panelMeasure` stays mounted and visible to track
  // `onLayout` while the rail child unmounts. Slide the rail in from the left
  // on mount and slide an inert Unistyles-restored copy out to the left when
  // its `panelMeasure` parent remains visible on unmount. Keep its animation
  // registry separate from `stopAll()` so dragging a sidebar resize handle or
  // scrolling the chat never aborts an in-flight rail transition.
  interface OutlineRailState { copy: Element; css: string; parent: Element | null; startedAt: number; durationMs: number; span: number; animation?: Animation }
  interface OutlineRailExit { copy: Element; stop: () => void; startedAt: number; durationMs: number; span: number; animation?: Animation }
  const outlineRails = new Map<Element, OutlineRailState>();
  const outlineExits = new Map<Element, OutlineRailExit>();
  const outlineActive = new Map<Element, () => void>();
  const dirtyOutlineRails = new Set<Element>();
  let outlineFrame = 0;
  function flushDirtyOutlineRail(rail: Element) {
    if (dirtyOutlineRails.delete(rail)) {
      if (!rail.closest('[data-native-polish-ghost]')) {
        snapshotOutlineRail(rail);
      }
      if (dirtyOutlineRails.size === 0 && outlineFrame) {
        window.cancelAnimationFrame(outlineFrame);
        outlineFrame = 0;
      }
    }
  }
  function markOutlineRailDirty(rail: Element) {
    dirtyOutlineRails.add(rail);
    if (!outlineFrame) {
      outlineFrame = window.requestAnimationFrame(() => {
        outlineFrame = 0;
        for (const r of dirtyOutlineRails) {
          if (r.isConnected && !r.closest('[data-native-polish-ghost]')) {
            snapshotOutlineRail(r);
          }
        }
        dirtyOutlineRails.clear();
      });
    }
  }
  function stopOutlineRails() {
    if (outlineFrame) {
      window.cancelAnimationFrame(outlineFrame);
      outlineFrame = 0;
    }
    dirtyOutlineRails.clear();
    for (const stop of Array.from(outlineActive.values())) stop();
    outlineActive.clear();
    outlineExits.clear();
  }
  function snapshotOutlineRail(rail: Element, startedAt?: number, durationMs?: number, span?: number, animation?: Animation) {
    dirtyOutlineRails.delete(rail);
    const existing = outlineRails.get(rail);
    const copy = rail.cloneNode(true);
    for (const preview of all(copy, OUTLINE_PREVIEW)) preview.remove();
    const css = !rail.isConnected && existing?.css
      ? existing.css
      : document.querySelector(UNISTYLES_SHEET)?.textContent ?? existing?.css ?? '';
    outlineRails.set(rail, {
      copy,
      css,
      parent: rail.parentElement ?? existing?.parent ?? null,
      startedAt: startedAt ?? existing?.startedAt ?? 0,
      durationMs: durationMs ?? existing?.durationMs ?? 0,
      span: span ?? existing?.span ?? 1,
      animation: animation ?? existing?.animation,
    });
  }
  function seedOutlineRails() {
    for (const rail of Array.from(outlineRails.keys())) if (!rail.isConnected) outlineRails.delete(rail);
    for (const rail of all(document.body, OUTLINE_RAIL)) {
      if (rail.closest('[data-native-polish-ghost]')) continue;
      if (!outlineRails.has(rail)) snapshotOutlineRail(rail, 0, 0, 1);
    }
  }
  function refreshAmbient(allow = canAnimate(), selected: ReadonlySet<Region> = new Set(regions)) {
    if (disposed || suspended) return;
    if (selected.has('elastic')) elastic.refresh();
    allow = allow && !elastic.isActive();
    if (selected.has('controls')) decorateControls();
    if (selected.has('workspaces')) { updateWorkspaceRows(allow); updateWorkspaceMeta(allow); updateWorkspaceTitles(allow); }
    if (selected.has('tabs')) updateTabs(allow);
    if (selected.has('floating')) updateFloating(allow);
    if (selected.has('panes')) updatePaneLayout(allow);
    if (selected.has('agents')) updateAgentStates(allow);
    if (selected.has('files')) updateFileStates(allow);
    if (selected.has('messages')) { updateMessages(allow); seedOutlineRails(); }
    if (selected.has('tools')) updateToolStates(allow);
    if (selected.has('workspaces') || selected.has('tabs') || selected.has('panes')) schedulePanelBaseline();
  }
  function scheduleAmbient(selected: Region[] = regions) {
    if (disposed || suspended) return;
    for (const region of selected) dirty.add(region);
    if (passiveFrame) return;
    passiveFrame = window.requestAnimationFrame(() => {
      passiveFrame = 0;
      const selected = new Set(dirty); dirty.clear();
      // Virtualized membership can change during scrolling. The idle callback
      // rebases it once; those commits are not workspace creation/removal.
      if (scrollDeadline) selected.delete('workspaces');
      if (!disposed) refreshAmbient(canAnimate(), selected);
    });
  }
  updateMotionFlags();
  refreshAmbient(false);
  let treeTarget: Element | null = null;
  const visiblePanels = () => new Map(Array.from(panels(panelEntries)).filter(([, el]) => panelVisible(el) && !panelExits.has(el)).map(([key, el]) => [key, panelEntries.get(el) ?? panelSnapshot(el)]));
  // Native desktop menu accelerators can bypass DOM keyboard events entirely.
  // Keep a settled baseline for their real toggle commits, outside chat-local
  // updates. Pointer and modifier captures still provide the freshest layout.
  function schedulePanelBaseline() {
    if (disposed || suspended || panelBaselineFrame) return;
    panelBaselineFrame = window.requestAnimationFrame(() => {
      panelBaselineFrame = 0;
      if (canAnimate() && !pending && !panelEntries.size && !panelExits.size) panelBaseline = visiblePanels();
    });
  }
  const capture = (target: Element | null): Capture => ({
    panels: visiblePanels(),
    panes: paneBoxes(),
    paneAction: Boolean(target?.closest(PANE_ACTION)),
    paneMotion: Boolean(target?.closest(PANE_ACTION)),
    disclosure: target ? captureDisclosure(disclosureFor(target)) : null,
    tree: target ? captureTree(target) : null,
  });
  const flush = () => {
    frame = 0;
    if (!pending || !canAnimate()) return;
    const preferences = getPreferences();
    const currentPanels = panels(panelEntries);
    const currentPanes = paneBoxes();
    // Save the committed layout before our width animations change its rects.
    // Retain entry snapshots while their first frame temporarily has width 0.
    // A retained panel reopened mid-exit drops its shrinking copy first.
    const interruptedWidths = new Map<Element, number>();
    for (const el of currentPanels.values()) {
      const copy = panelCopies.get(el);
      if (copy && panelVisible(el)) {
        interruptedWidths.set(el, rect(copy).width);
        active.get(copy)?.();
      }
      if (panelEntries.has(el) && !panelVisible(el)) {
        // display:none zeros the rect, but the animation's computed width
        // still records where the interrupted entrance reached.
        interruptedWidths.set(el, parseFloat(window.getComputedStyle(el).getPropertyValue('width')) || 0);
        stopPanel(el);
      }
    }
    const nextPanels = new Map<string, PanelSnapshot>();
    for (const [key, el] of currentPanels) {
      if (panelExits.has(el)) continue;
      const old = pending.panels.get(key);
      if (panelEntries.has(el)) nextPanels.set(key, panelEntries.get(el)!);
      else if (visible(el)) nextPanels.set(key, old?.element === el ? old : panelSnapshot(el));
    }
    if (preferences.sidebars) {
      for (const [key, before] of pending.panels) {
        const after = currentPanels.get(key);
        if ((!after || !panelVisible(after)) && !panelExits.has(before.element)) hidePanel(before, key, interruptedWidths.get(before.element));
      }
      for (const [key, after] of currentPanels) if (visible(after) && !pending.panels.has(key)) {
        const next = nextPanels.get(key);
        if (next && !panelExits.has(after) && !panelEntries.has(after)) revealPanel(next, key, interruptedWidths.get(after));
      }
    }
    // FLIP runs once per maximize/restore commit. Reading transformed rects
    // again in our observer would otherwise restart the same animation.
    const paneChanged = pending.paneMotion && preferences.panes && animatePanes(pending.panes, currentPanes);
    const disclosure = pending.disclosure;
    const nextChildren = disclosure ? disclosureChildren(disclosure.element) : [];
    const nextToggle = disclosure
      ? (disclosure.isBubble ? bubbleToggleFor(disclosure.element) : disclosure.element.querySelector('[role="button"][aria-expanded]'))
      : null;
    const nextPreview = disclosure?.isBubble
      ? (disclosure.preview?.isConnected && hasAncestor(disclosure.preview, [disclosure.element])
        ? disclosure.preview
        : (nextToggle ? nextChildren.find(child => child !== nextToggle) ?? null : null))
      : null;
    const nextAria = nextToggle?.getAttribute('aria-expanded');
    const nextExpanded = disclosure?.isBubble
      ? bubbleExpandedState(nextToggle, nextPreview)
      : (nextAria === 'true' ? true : nextAria === 'false' ? false : null);
    const toggleFlipped = disclosure?.expanded !== undefined && disclosure.expanded !== null && nextExpanded !== null && nextExpanded !== disclosure.expanded;
    const disclosureChanged = Boolean(disclosure && (toggleFlipped || nextChildren.length !== disclosure.children.length || nextChildren.some((child, index) => child !== disclosure.children[index])));
    const inTimeline = Boolean(disclosure && (disclosure.element.matches(TOOL) || disclosure.element.closest(CHAT)));
    if (disclosure && ((inTimeline && preferences.timeline) || (!inTimeline && preferences.sidebars))) animateDisclosure(disclosure);
    // Capture the committed tree once, before applying its FLIP transforms.
    // Reuse it as the next baseline instead of cloning/measuring it again.
    const nextTree = pending.tree && treeTarget?.isConnected ? captureTree(treeTarget) : null;
    if (preferences.trees && pending.tree && nextTree) animateTree(pending.tree, nextTree);
    // Refresh after a commit so asynchronous directory loads can animate once
    // without replaying previous rows. Ignore animation-generated ghost nodes.
    pending = {
      panels: nextPanels,
      panes: pending.paneMotion ? currentPanes : pending.panes,
      paneAction: pending.paneAction,
      paneMotion: pending.paneMotion && !paneChanged,
      disclosure: disclosureChanged
        ? (disclosure?.isBubble ? null : captureDisclosure(disclosure!.element))
        : disclosure,
      tree: nextTree ?? pending.tree,
    };
    panelBaseline = nextPanels;
    if (layoutPolling > 0 && active.size === 0) { layoutPolling--; schedule(); }
    else layoutPolling = 0;
  };
  const schedule = () => { if (pending && canAnimate() && !frame) frame = window.requestAnimationFrame(flush); };
  // Holding Cmd/Ctrl swaps each workspace row's trailing diff stat or
  // timestamp for its shortcut number once the host's hold delay passes. The
  // host mounts an absolutely positioned, pointer-events:none overlay holding
  // only that number and hides the trailing content with opacity 0 in the same
  // commit; releasing the modifier reverses both at once. Roll the two past
  // each other like a changing counter: the outgoing value leaves upward on
  // press and the badge drops away on release.
  interface ShortcutBadge { copy: Element; css: string; trailing: Element | null; shown: number }
  const shortcutBadges = new Map<Element, ShortcutBadge>();
  const badgeDuration = () => Math.round(duration() * .7);
  function isShortcutBadge(node: Element): boolean {
    if (node.nodeType !== 1 || node.getAttribute('data-native-polish-ghost') !== null) return false;
    const badge = node.children.length === 1 ? node.children[0] : null;
    const label = badge?.children.length === 1 ? badge.children[0] : null;
    if (!label || label.children.length || !/^\d{1,2}$/.test(label.textContent?.trim() ?? '')) return false;
    const style = window.getComputedStyle(node);
    return style.getPropertyValue('position') === 'absolute' && style.getPropertyValue('pointer-events') === 'none';
  }
  // The trailing slot ends the title line at the row's right edge. Only a text
  // there that the same commit just hid counts; anything else fails closed.
  function hiddenTrailing(content: Element, badge: Element): Element | null {
    if (!content.closest(WORKSPACE_ROW)) return null;
    const box = rect(content);
    for (const text of all(content, '[dir="auto"]').slice(0, 16)) {
      const r = rect(text);
      if (r.right < box.right - 120 || r.top > box.top + 24) continue;
      let hidden: Element | null = null;
      for (let el: Element | null = text; el && el !== content; el = el.parentElement) {
        if (el === badge) { hidden = null; break; }
        if (window.getComputedStyle(el).getPropertyValue('opacity') === '0') hidden = el;
      }
      if (hidden) return hidden;
    }
    return null;
  }
  function showShortcutBadges(nodes: Element[]) {
    for (const badge of Array.from(shortcutBadges.keys())) if (!badge.isConnected) shortcutBadges.delete(badge);
    if (!canAnimate() || !getPreferences().sidebars) return;
    const milliseconds = badgeDuration();
    let css: string | null = null;
    for (const node of nodes) {
      const content = node.parentElement;
      const scroll = content?.closest(WORKSPACE_SCROLL);
      if (!content || !scroll) continue;
      const r = rect(node), view = rect(scroll);
      if (r.width < 2 || r.bottom <= view.top || r.top >= view.bottom) continue;
      // Unistyles drops the badge's rules once every badge unmounts, so keep
      // a copy of the sheet taken while they are mounted for the release copies.
      css ??= document.querySelector(UNISTYLES_SHEET)?.textContent ?? '';
      const trailing = hiddenTrailing(content, node);
      shortcutBadges.set(node, { copy: node.cloneNode(true), css, trailing, shown: Date.now() });
      animate(node, [{ opacity: 0, translate: '0 4px', scale: .9 }, { opacity: 1, translate: '0 0', scale: 1 }], undefined, 0, milliseconds);
      if (!trailing) continue;
      // A quick re-press can catch the value still rolling back in.
      const from = active.has(trailing) ? window.getComputedStyle(trailing).getPropertyValue('opacity') || '1' : '1';
      animate(trailing, [{ opacity: from, translate: '0 0' }, { opacity: 0, translate: '0 -4px' }], undefined, 0, milliseconds);
    }
  }
  function hideShortcutBadges(nodes: Element[], parent: Element) {
    const milliseconds = badgeDuration();
    const allow = canAnimate() && getPreferences().sidebars && parent.isConnected && visible(parent);
    const exits: { copy: Element; sheet: Element | null; from: number }[] = [];
    for (const node of nodes) {
      const state = shortcutBadges.get(node)!;
      shortcutBadges.delete(node);
      // The removed badge cannot be measured; estimate how far a still-running
      // entrance had faded in.
      const from = active.has(node) ? Math.min(1, (Date.now() - state.shown) / milliseconds) : 1;
      active.get(node)?.();
      if (!allow) continue;
      if (state.trailing?.isConnected) {
        const trailingFrom = active.has(state.trailing) ? window.getComputedStyle(state.trailing).getPropertyValue('opacity') || '0' : '0';
        animate(state.trailing, [{ opacity: trailingFrom, translate: '0 -4px' }, { opacity: 1, translate: '0 0' }], undefined, 0, milliseconds);
      }
      // Restore rules before inserting: a copy in the document already counts
      // as a live user of its classes.
      exits.push({ copy: inertCopy(state.copy), sheet: restoreUnistyles(state.copy, state.css), from });
    }
    for (const { copy, sheet, from } of exits) {
      if (from <= 0) { sheet?.remove(); continue; }
      parent.appendChild(copy);
      ghosts.add(copy);
      animate(copy, [{ opacity: from, translate: '0 0', scale: 1 }, { opacity: 0, translate: '0 4px', scale: .9 }], () => { copy.remove(); ghosts.delete(copy); sheet?.remove(); }, 0, milliseconds);
    }
  }
  // Badge-only commits are handled here and skip the workspace layout scan.
  function updateShortcutBadges(record: Mutation, target: Element): boolean {
    if (!target.closest(WORKSPACE_SCROLL)) return false;
    const added = Array.from(record.addedNodes).filter(isShortcutBadge);
    const removed = Array.from(record.removedNodes).filter(node => shortcutBadges.has(node));
    if (added.length) showShortcutBadges(added);
    if (removed.length) hideShortcutBadges(removed, target);
    return added.length + removed.length > 0 && added.length + removed.length === record.addedNodes.length + record.removedNodes.length;
  }
  function collectOutlineRails(nodes: ArrayLike<Element>): Element[] {
    const found: Element[] = [];
    for (const node of Array.from(nodes)) {
      if (node.nodeType !== 1 || node.getAttribute('data-native-polish-ghost') !== null) continue;
      if (node.matches(OUTLINE_RAIL)) found.push(node);
      else for (const rail of all(node, OUTLINE_RAIL)) if (!rail.closest('[data-native-polish-ghost]')) found.push(rail);
    }
    return found;
  }
  function showOutlineRails(nodes: Element[]) {
    for (const rail of Array.from(outlineRails.keys())) if (!rail.isConnected) outlineRails.delete(rail);
    for (const rail of nodes) {
      if (!rail.isConnected || outlineRails.has(rail)) {
        if (rail.isConnected) markOutlineRailDirty(rail);
        continue;
      }
      const parent = rail.parentElement;
      const exiting = parent ? outlineExits.get(parent) : undefined;
      const inFlightProgress = exiting?.animation?.effect?.getComputedTiming?.()?.progress ?? null;
      const span = exiting ? outlineRailProgress(Date.now() - exiting.startedAt, exiting.durationMs, exiting.span, inFlightProgress) : 1;
      exiting?.stop();
      const allow = canAnimate() && getPreferences().timeline && Boolean(parent && visible(parent) && !hasAncestor(parent, panelExits) && !hasAncestor(parent, panelEntries.keys()));
      if (!allow || !parent || span <= 0) {
        snapshotOutlineRail(rail, 0, 0, 1);
        continue;
      }
      const durationMs = outlineRailDuration(duration(), span);
      snapshotOutlineRail(rail, Date.now(), durationMs, span);
      const releaseClip = temporaryStyles(parent, { overflow: 'hidden' });
      outlineActive.get(rail)?.();
      const animation = play(outlineActive, rail, outlineRailKeyframes('enter', span), releaseClip, 0, durationMs, EASING);
      const state = outlineRails.get(rail);
      if (state) state.animation = animation;
    }
  }
  function hideOutlineRails(nodes: Element[], fallbackParent: Element) {
    for (const rail of nodes) {
      flushDirtyOutlineRail(rail);
      const state = outlineRails.get(rail);
      outlineRails.delete(rail);
      if (!state) continue;
      const wasEntering = outlineActive.has(rail);
      const inFlightProgress = wasEntering ? state.animation?.effect?.getComputedTiming?.()?.progress ?? null : null;
      const span = wasEntering ? outlineRailProgress(Date.now() - state.startedAt, state.durationMs, state.span, inFlightProgress) : 1;
      outlineActive.get(rail)?.();
      const parent = state.parent ?? fallbackParent;
      const allow = canAnimate() && getPreferences().timeline && Boolean(parent?.isConnected && visible(parent) && !hasAncestor(parent, panelExits));
      if (!allow || !parent || span <= 0) continue;
      outlineExits.get(parent)?.stop();
      const sheet = restoreUnistyles(state.copy, state.css);
      const copy = inertCopy(state.copy.cloneNode(true));
      copy.style.setProperty('pointer-events', 'none', 'important');
      const releaseClip = temporaryStyles(parent, { overflow: 'hidden' });
      parent.appendChild(copy);
      const durationMs = outlineRailDuration(duration(), span);
      const cleanup = () => {
        copy.remove();
        sheet?.remove();
        releaseClip();
        if (outlineExits.get(parent)?.copy === copy) outlineExits.delete(parent);
      };
      const animation = play(outlineActive, copy, outlineRailKeyframes('exit', span), cleanup, 0, durationMs, EASING);
      const stop = outlineActive.get(copy);
      if (stop) outlineExits.set(parent, { copy, stop, startedAt: Date.now(), durationMs, span, animation });
    }
  }
  function refreshOutlineRailFromMutation(target: Element, record?: Mutation): boolean {
    const rail = target.closest(OUTLINE_RAIL);
    if (!rail || !rail.isConnected || rail.closest('[data-native-polish-ghost]')) return false;
    if (target.closest(OUTLINE_PREVIEW)) return true;
    if (record && record.type === 'childList') {
      const nodes = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)];
      if (nodes.length && nodes.every(node => node.nodeType === 1 && node.matches(OUTLINE_PREVIEW))) return true;
    }
    markOutlineRailDirty(rail);
    return true;
  }
  function updateOutlineRails(record: Mutation, target: Element): boolean {
    const added = collectOutlineRails(record.addedNodes);
    const removedSet = new Set<Element>(collectOutlineRails(record.removedNodes));
    for (const rail of outlineRails.keys()) if (!rail.isConnected) removedSet.add(rail);
    const removed = Array.from(removedSet);
    if (added.length) showOutlineRails(added);
    if (removed.length) hideOutlineRails(removed, target);
    if (added.length + removed.length > 0) {
      const totalDirect = record.addedNodes.length + record.removedNodes.length;
      const directRails = Array.from(record.addedNodes).filter(n => n.nodeType === 1 && n.matches(OUTLINE_RAIL)).length
        + Array.from(record.removedNodes).filter(n => n.nodeType === 1 && n.matches(OUTLINE_RAIL)).length;
      return totalDirect > 0 && directRails === totalDirect;
    }
    return refreshOutlineRailFromMutation(target, record);
  }
  const scheduleDisclosureMicrotask = () => {
    if (!pending?.disclosure) return;
    void Promise.resolve().then(() => {
      if (pending?.disclosure && canAnimate()) {
        if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
        flush();
      }
    });
  };
  const observer = new MutationObserver(records => {
    if (suspended && !document.hidden && document.hasFocus()) resumeMotion();
    if (disposed || suspended) return;
    let shellChanged = false;
    let refreshChatNow = false;
    for (const record of records) {
      const target = elementOf(record.target);
      const structural = record.type === 'childList';
      const textual = record.type === 'characterData';
      if (structural || textual) syncTitleRevealFromMutation(record, target);
      if (!target || target.closest('[data-native-polish-ghost],[data-native-polish-peek-trigger],[data-native-polish-reveal],[data-native-polish-shimmer-overlay]')) continue;
      // Discover an editor's scroll surface when CodeMirror mounts into its
      // host. Token, selection and caret updates remain excluded from scans.
      if (target.closest(EDITING)) {
        if (structural && target.matches('[data-testid="file-source-editor"]')) scheduleAmbient(['elastic']);
        continue;
      }
      if (structural) {
        const nodes = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)];
        if (nodes.length && nodes.every(node => node.nodeType === 1 && (node.getAttribute('data-native-polish-ghost') !== null || node.getAttribute('data-native-polish-peek-trigger') !== null || node.getAttribute('data-native-polish-shimmer-overlay') !== null))) continue;
        if (updateShortcutBadges(record, target)) continue;
        if (updateOutlineRails(record, target)) continue;
      } else if (refreshOutlineRailFromMutation(target, record)) {
        continue;
      }
      // Offset/clip/translate writes belong solely to the elastic adapter.
      // Host spinner leaf styles likewise do not invalidate whole layouts.
      if (record.attributeName === 'style' && target.closest('[data-native-polish-elastic]')) continue;
      if (pending && !shellChanged && !target.closest(CHAT + ', ' + WORKSPACE_SCROLL + ', ' + FILE_TREE + ', ' + CHANGE_TREE + ', ' + TAB_ROW + ', ' + FLOATING)) shellChanged = true;
      if (record.attributeName === 'data-status-bucket') { scheduleAmbient(['agents']); continue; }
      // Reused dialog portal surfaces open by gaining role="dialog".
      if (record.attributeName === 'role') { scheduleAmbient(['floating', 'controls', 'tools']); continue; }
      if (!pending && canAnimate() && !document.activeElement?.closest(SHORTCUT_EDITOR) && record.attributeName === 'aria-expanded' && target.matches('[data-testid="menu-button"], [data-testid="workspace-explorer-toggle"]')) {
        pending = { panels: panelBaseline, panes: new Map(), paneAction: false, paneMotion: false, disclosure: null, tree: null };
        shellChanged = true;
        layoutPolling = 12;
        window.clearTimeout(deadline);
        deadline = window.setTimeout(clearCapture, 900);
      }
      if (structural || record.attributeName === 'aria-expanded' || target.matches(PANE) || target.querySelector(PANE)) schedule();
      const meaningful = structural || record.type === 'characterData' || ['aria-expanded', 'aria-selected', 'aria-busy', 'aria-hidden', 'src', 'srcset'].includes(record.attributeName ?? '');
      const chatVisibilityChanged =
        (record.attributeName === 'style' || record.attributeName === 'class' || record.attributeName === 'aria-hidden') &&
        Boolean(target.matches(CHAT) || target.querySelector(CHAT));
      if (
        target.closest(CHAT) ||
        ((structural || chatVisibilityChanged) && target.querySelector(CHAT)) ||
        chatVisibilityChanged ||
        (structural && (inComposerArea(target) || Boolean(target.querySelector(COMPOSER_INPUT))))
      ) {
        if (meaningful || textual || chatVisibilityChanged) {
          refreshChatNow = true;
        }
      } else if (target.closest(WORKSPACE_SCROLL)) {
        if (meaningful) {
          scheduleAmbient(['workspaces', 'agents', 'controls']);
        }
      } else if (target.closest(FILE_TREE + ', ' + CHANGE_TREE)) {
        if (meaningful) scheduleAmbient(['files', 'controls']);
      } else if (target.closest(TAB_ROW)) {
        if (meaningful || target.matches(TAB)) scheduleAmbient(['tabs', 'agents', 'controls', 'tools', 'messages']);
      } else if (target.closest(FLOATING)) {
        if (meaningful || target.matches(FLOATING)) scheduleAmbient(['floating', 'controls', 'tools']);
      } else if (structural || target.matches(PANE) || target.querySelector(PANE)) {
        // Shell commits may mount/remove any surface, including portal menus.
        scheduleAmbient();
      }
    }
    // A host commit can run after our rAF callback in the same frame. Waiting
    // for another rAF would paint the fully open dock before its first frame.
    // Only visibility changes consume the capture here; other layout work
    // stays batched, and our own animation/style mutations cannot replay it.
    if (shellChanged && pending && canAnimate() && getPreferences().sidebars) {
      const before = pending.panels;
      const current = panels(panelEntries);
      const entering = Array.from(current).some(([key, el]) => visible(el) && !before.has(key) && !panelEntries.has(el) && (!panelExits.has(el) || panelCopies.has(el)));
      const exiting = Array.from(before).some(([key, before]) => {
        const el = current.get(key);
        return (!el || !panelVisible(el)) && !panelExits.has(before.element);
      });
      if (entering || exiting) {
        window.cancelAnimationFrame(frame);
        flush();
      }
    }
    if (refreshChatNow) {
      if (pending?.disclosure && canAnimate()) {
        if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
        flush();
      }
      // Follow-output is scheduled from the same chat commit. Measure its
      // new extent once in this microtask so the inverse is ready before the
      // host's animation frame writes scrollTop.
      refreshAmbient(canAnimate(), new Set<Region>(['tools', 'messages']));
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'role', 'aria-hidden', 'aria-expanded', 'aria-selected', 'aria-busy', 'data-status-bucket', 'src', 'srcset'] });
  function clearCapture() {
    pending = null; treeTarget = null; pointerOrigin = null; layoutPolling = 0;
    window.clearTimeout(deadline); deadline = 0;
    window.cancelAnimationFrame(frame); frame = 0;
    schedulePanelBaseline();
  }
  function capturesInput(event: Event): boolean {
    if (!canAnimate() || composing || event.isComposing || event.keyCode === 229 || event.key === 'Process' || event.repeat || (event.button ?? 0) !== 0) return false;
    const target = elementOf(event.target);
    if (!target || target.closest('[data-native-polish-ghost]')) return false;
    const shortcut = Boolean(event.key && !event.altKey && (event.metaKey || event.ctrlKey)
      && ['b', 'e', '.', '`'].includes(event.key.toLowerCase()));
    if (event.key && !shortcut && !['Enter', ' '].includes(event.key)) return false;
    // Preserve global sidebar shortcuts in the composer, but never treat
    // editor/terminal shortcuts or ordinary text input as chrome activation.
    if (target.closest(EDITING) && (!shortcut || target.closest(SHORTCUT_EDITOR))) return false;
    if (!shortcut && inComposerArea(target)) return false;
    if (target.closest(CHAT) && !shortcut) return Boolean(disclosureFor(target));
    return shortcut || Boolean(target.closest(ACTION));
  }
  // Newer host shortcuts stopImmediatePropagation before our B/E listener.
  // Arm a panel-only capture on the modifier itself, so DOM commits can flush
  // it even when the actual shortcut never reaches us.
  const prime = (event: Event) => {
    if (event.key !== 'Meta' && event.key !== 'Control') return;
    const target = elementOf(event.target);
    if (event.repeat || composing || event.isComposing || !canAnimate() || !target || target.closest(SHORTCUT_EDITOR)) return;
    clearCapture();
    pending = { panels: visiblePanels(), panes: new Map(), paneAction: false, paneMotion: false, disclosure: null, tree: null };
  };
  const unprime: Listener = event => {
    if ((event.key !== 'Meta' && event.key !== 'Control') || !pending) return;
    // Keyup can precede the host's async layout commit. Keep the existing
    // bounded commit window, then release unused snapshots as usual.
    window.clearTimeout(deadline);
    deadline = window.setTimeout(clearCapture, 900);
  };
  function noteQuestionSubmission(event: Event) {
    if (!canAnimate() || composing || event.isComposing || event.keyCode === 229 || event.repeat || (event.button ?? 0) !== 0) return;
    if (event.key && event.key !== 'Enter' && event.key !== ' ') return;
    const target = elementOf(event.target);
    const card = target?.closest('[data-testid="question-form-card"]');
    if (!target || !card || (!target.closest('[data-testid="question-form-primary-action"]') &&
        !(event.key === 'Enter' && target.closest('input,textarea,[role="textbox"]')))) return;
    const chat = card.closest(CHAT);
    if (!chat) return;
    const contextKey = chatContextKey(chat);
    const previous = chatQuestions.get(chat);
    chatQuestions.set(chat, {
      contextKey, present: true, resolutionUntil: previous?.contextKey === contextKey ? previous.resolutionUntil : 0,
      answerUntil: 0, submitUntil: Date.now() + 15000, localAnswerRowId: null,
    });
  }
  const begin = (event: Event) => {
    noteQuestionSubmission(event);
    if (suspended && !document.hidden) resumeMotion(true);
    if (event.key === 'Meta' || event.key === 'Control') { prime(event); return; }
    if (!capturesInput(event)) {
      // Selecting text or placing a caret may interrupt motion, but does not
      // require full snapshots. Ordinary keystrokes leave host input alone.
      const target = elementOf(event.target);
      if (!event.key && !target?.closest(EDITING) && !inComposerArea(target)) { clearCapture(); if (active.size || ghosts.size) stopAll(); }
      return;
    }
    const target = elementOf(event.target);
    if (target?.closest('[data-native-polish-ghost]')) return;
    const disclosure = target ? disclosureFor(target) : null;
    const disclosureChat = disclosure?.closest(CHAT);
    if (disclosureChat) {
      // The nested region owns this vertical change. Browser scroll clamping
      // on collapse and host bottom-follow on expansion must rebase directly,
      // rather than being replayed as motion on the entire chat timeline.
      chatDisclosureQuietUntil.set(disclosureChat, Date.now() + duration() + 100);
    }
    if (target && (disclosure?.closest(WORKSPACE_SCROLL) || target.closest(
      '[data-testid*="sidebar-"][data-testid*="show-more"], [data-testid^="sidebar-host-filter-"], [data-testid^="sidebar-label-filter-"], [data-testid^="sidebar-grouping-"]'
    ))) workspaceQuietUntil = Date.now() + 900;
    // A toggle press precedes the host commit. Keep its drawer moving until
    // that commit can reverse it from its current width, including exit copies.
    const sidebarToggle = Boolean(target?.closest('[data-testid="menu-button"]'))
      || Boolean(event.key && (event.metaKey || event.ctrlKey) && ['b', '.'].includes(event.key.toLowerCase()));
    stopAll(sidebarToggle);
    window.cancelAnimationFrame(passiveFrame); passiveFrame = 0; dirty.clear();
    refreshAmbient(false);
    if (!event.key && event.clientX !== undefined && event.clientY !== undefined) pointerOrigin = { x: event.clientX, y: event.clientY };
    layoutPolling = 0;
    // Shortcuts have no pointerup/click commit; poll for the async commit.
    if (event.key && (event.metaKey || event.ctrlKey)) layoutPolling = 12;
    // Repeated shortcuts while the modifier stays down reuse the previous
    // commit's baseline; the host has already applied this one.
    const baseline = event.key && (event.metaKey || event.ctrlKey) ? pending?.panels ?? null : null;
    treeTarget = target;
    pending = capture(target);
    if (baseline) pending.panels = baseline;
    window.clearTimeout(deadline);
    deadline = window.setTimeout(clearCapture, 900);
    if (event.key) scheduleDisclosureMicrotask();
    schedule();
  };
  const onScroll: Listener = event => {
    if (disposed || suspended) return;
    const inChat = Boolean(elementOf(event.target)?.closest(CHAT));
    quietUntil = Date.now() + 350; pending = null; treeTarget = null;
    if (!inChat) {
      if (active.size || ghosts.size) stopAll();
    } else if (ghosts.size > toolDetailReveals.size) {
      const revealRoots = new Set(Array.from(toolDetailReveals, reveal => reveal.root));
      for (const ghostEl of Array.from(ghosts)) {
        if (!revealRoots.has(ghostEl)) {
          active.get(ghostEl)?.();
          ghostEl.remove();
          ghosts.delete(ghostEl);
        }
      }
    }
    window.clearTimeout(scrollDeadline);
    // Rebase once after a burst, never clone workspace/project snapshots on
    // every wheel event.
    scrollDeadline = window.setTimeout(() => {
      scrollDeadline = 0;
      if (!disposed) refreshAmbient(false, new Set<Region>(['workspaces', 'tabs', 'messages']));
    }, 160);
  };
  const onChatScroll: Listener = event => {
    const chat = elementOf(event.target);
    if (!chat?.matches(CHAT)) return;
    // Core applies follow-output scrollTop after its content commit. Observe
    // that movement directly and invert it in the same task. Deferring this
    // to another animation frame briefly paints the snapped scroll position,
    // then moves the text back, which reads as ghosting once streaming fades
    // and follow-output overlap.
    updateMessages(canAnimate());
    if (toolDetailReveals.size > 0) {
      for (const reveal of Array.from(toolDetailReveals)) {
        if (!syncToolDetailReveal(reveal)) active.get(reveal.tintLayer)?.();
      }
    }
  };
  const onPointerMove: Listener = event => {
    if (suspended && !document.hidden && document.hasFocus()) resumeMotion();
    if (!pointerOrigin || event.buttons !== 1) return;
    if (Math.abs((event.clientX ?? pointerOrigin.x) - pointerOrigin.x) + Math.abs((event.clientY ?? pointerOrigin.y) - pointerOrigin.y) < 6) return;
    quietUntil = Date.now() + 250;
    pending = null; treeTarget = null; stopAll();
  };
  const onReduce = () => { edgePeek?.refresh(); updateMotionFlags(); if (reduceMotion.matches) { pending = null; recentQueuedPillExits.length = 0; stopAll(); stopOutlineRails(); removeTitleCovers(); refreshAmbient(false); } };
  const unsubscribe = subscribePreferences(() => {
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(getPreferences())); } catch { /* optional persistence */ }
    edgePeek?.refresh();
    recentQueuedPillExits.length = 0;
    pending = null; stopAll(); stopOutlineRails(); removeTitleCovers(); updateMotionFlags(); refreshAmbient(false);
  });
  // RN Pressable / gesture handlers may commit on pointerup, before the DOM
  // click arrives. Measuring in click capture sees the final layout already.
  // Pointerdown establishes the old layout; click is only an AX fallback.
  const onCommit: Listener = (event) => {
    noteQuestionSubmission(event);
    if (suspended && !document.hidden) resumeMotion(true);
    pointerOrigin = null;
    if (!capturesInput(event)) return;
    if (Date.now() < quietUntil) { refreshAmbient(false); return; }
    if (!pending) begin(event);
    // Layout may change in a React commit after pointerup or click. Poll for a
    // short bounded interval as well as observing class/style/child changes.
    // This also covers CSS stylesheet updates, which are not DOM mutations.
    layoutPolling = 12;
    scheduleDisclosureMicrotask();
    schedule(); scheduleAmbient();
  };
  const onCompositionStart: Listener = () => { composing = true; clearCapture(); if (active.size || ghosts.size) stopAll(); };
  const onCompositionEnd: Listener = () => { composing = false; };
  function pauseMotion() {
    if (disposed) return;
    suspended = true; composing = false; clearCapture();
    window.clearTimeout(scrollDeadline); scrollDeadline = 0;
    window.cancelAnimationFrame(passiveFrame); passiveFrame = 0; dirty.clear();
    window.cancelAnimationFrame(panelBaselineFrame); panelBaselineFrame = 0; panelBaseline.clear();
    stopAll(); stopOutlineRails(); shortcutBadges.clear(); outlineRails.clear(); elastic.reset(); elastic.refresh(); updateMotionFlags();
    window.cancelAnimationFrame(diffFrame); diffFrame = 0; diffTail = false;
    window.cancelAnimationFrame(titleFrame); titleFrame = 0; titleLastTime = 0;
    window.cancelAnimationFrame(revealFrame); revealFrame = 0;
    clearImagePlaceholders();
    // Exit copies are unnecessary while no motion is presented. Release
    // their detached DOM and rebuild clean baselines on return.
    workspaceLists.clear(); tabRows.clear(); floating.clear(); paneBaseline.clear(); paneTransition = null;
    composerPills.clear(); recentQueuedPillExits.length = 0;
    for (const rise of contentRises) rise.cancel();
    for (const [chatEl, timer] of hydrationTimers) {
      window.clearTimeout(timer);
      chatEl.removeAttribute('data-native-polish-hydrating');
    }
    hydrationTimers.clear();
    fileIcons.clear(); toolIcons.clear(); toolShimmers.clear(); toolLabels.clear(); toolGroupItems.clear(); toolDetailText.clear(); toolDetailReveals.clear(); agentStates.clear();
    workspaceMeta.clear(); workspaceTitleBaseline.clear(); removeTitleCovers(); titleReveals.clear(); titleRevealKeys.clear();
  }
  function resumeMotion(force = false) {
    if (disposed || document.hidden || (!force && !document.hasFocus())) return;
    suspended = false; updateMotionFlags();
    // Rebase synchronously and once more after host focus handling so changes
    // received in background appear immediately and never replay stale motion.
    window.cancelAnimationFrame(passiveFrame); dirty.clear();
    refreshAmbient(false);
    passiveFrame = window.requestAnimationFrame(() => { passiveFrame = 0; dirty.clear(); refreshAmbient(false); });
  }
  const onVisibility: Listener = () => { if (document.hidden) pauseMotion(); else resumeMotion(); };
  let blurTimer = 0;
  const onWindowBlur: Listener = () => {
    window.clearTimeout(blurTimer);
    // Focus entering a sandboxed preview can blur the parent Window while
    // the document's focus chain still belongs to this app window.
    blurTimer = window.setTimeout(() => {
      blurTimer = 0;
      if (document.hidden || !document.hasFocus()) pauseMotion();
    }, 0);
  };
  const onWindowFocus: Listener = () => { window.clearTimeout(blurTimer); blurTimer = 0; resumeMotion(); };
  const onClick: Listener = onCommit;
  edgePeek = installEdgePeek({
    enabled: () => !disposed && getPreferences().enabled && getPreferences().edgePeek,
    motion: () => getPreferences().enabled && getPreferences().sidebars && !reduceMotion.matches,
    quick: () => getPreferences().pace === 'quick',
    // Preferences created by an older plugin copy on another host lack this key.
    width: () => edgePeekWidths[getPreferences().edgePeekSensitivity] ?? edgePeekWidths.normal,
    panels,
    reveal: side => {
      const items = new Map<Element, () => void>();
      const root = document.body.querySelector('[data-native-polish-peek-owner]');
      if (root && !disposed && !suspended) cascadePanel(root, side === 'left' ? 'left' : 'explorer', items);
      return items.size ? () => { for (const stop of Array.from(items.values())) stop(); } : null;
    },
    onTransition: () => {
      clearCapture(); stopAll(); stopOutlineRails();
      updateMotionFlags();
      // Rebase pane/list geometry; the preview owns only its horizontal slide.
      refreshAmbient(false);
      scheduleAmbient();
    },
  });
  document.addEventListener('pointerdown', begin, true);
  document.addEventListener('pointerup', onCommit, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('click', onClick, true);
  // Observe modifier keys on window; newer host handlers consume B/E before
  // later window listeners. The observer flushes the armed panel capture.
  window.addEventListener('keydown', begin, true);
  window.addEventListener('keyup', unprime, true);
  document.addEventListener('wheel', onScroll, true);
  document.addEventListener('scroll', onChatScroll, true);
  document.addEventListener('compositionstart', onCompositionStart, true);
  document.addEventListener('compositionend', onCompositionEnd, true);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('animationstart', onAnimationStart, true);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('focus', onWindowFocus);
  reduceMotion.addEventListener('change', onReduce);
  return () => {
    disposed = true;
    edgePeek?.dispose();
    elastic.dispose();
    document.body.removeAttribute("data-native-polish");
    for (const key of ['controls', 'tabs', 'trees', 'states', 'timeline', 'motion']) document.body.removeAttribute(`data-native-polish-${key}`);
    stylesheet.remove();
    clearImagePlaceholders();
    for (const cleanup of decorations.values()) cleanup();
    decorations.clear();
    clearLegacyPrecondense();
    observer.disconnect(); unsubscribe();
    document.removeEventListener('pointerdown', begin, true);
    document.removeEventListener('pointerup', onCommit, true);
    document.removeEventListener('pointermove', onPointerMove, true);
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', begin, true);
    window.removeEventListener('keyup', unprime, true);
    document.removeEventListener('wheel', onScroll, true);
    document.removeEventListener('scroll', onChatScroll, true);
    document.removeEventListener('compositionstart', onCompositionStart, true);
    document.removeEventListener('compositionend', onCompositionEnd, true);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('animationstart', onAnimationStart, true);
    window.clearTimeout(blurTimer);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('focus', onWindowFocus);
    reduceMotion.removeEventListener('change', onReduce);
    window.clearTimeout(deadline); window.cancelAnimationFrame(frame); window.cancelAnimationFrame(passiveFrame);
    window.cancelAnimationFrame(panelBaselineFrame); panelBaselineFrame = 0; panelBaseline.clear();
    window.cancelAnimationFrame(diffFrame); diffFrame = 0; diffTail = false;
    window.cancelAnimationFrame(titleFrame); titleFrame = 0;
    window.cancelAnimationFrame(revealFrame); revealFrame = 0;
    window.clearTimeout(scrollDeadline); dirty.clear();
    for (const rise of contentRises) rise.cancel();
    contentRises.clear();
    for (const [chatEl, timer] of hydrationTimers) {
      window.clearTimeout(timer);
      chatEl.removeAttribute('data-native-polish-hydrating');
    }
    hydrationTimers.clear();
    visibleChats.clear();
    composerPills.clear();
    recentQueuedPillExits.length = 0;
    workspaceLists.clear(); tabRows.clear(); floating.clear(); paneBaseline.clear(); fileIcons.clear(); toolIcons.clear(); toolShimmers.clear(); toolLabels.clear(); toolGroupItems.clear(); toolDetailText.clear(); toolDetailReveals.clear(); agentStates.clear();
    workspaceMeta.clear(); workspaceTitleBaseline.clear(); removeTitleCovers(); titleReveals.clear(); titleRevealKeys.clear(); shortcutBadges.clear(); outlineRails.clear();
    pending = null; treeTarget = null; stopAll(); stopOutlineRails();
  };
}
