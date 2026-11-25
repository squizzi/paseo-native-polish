# Native Polish for Paseo

[中文说明](README.zh-CN.md)

Motion for Paseo's existing interface. Sidebars, panes, tabs and disclosures transition smoothly while keeping Paseo's views and controls. Both sidebars animate when toggled by button or keyboard shortcut.

## Features

| Area | Behavior |
| --- | --- |
| Sidebars | Animate left sidebar and Explorer expansion/collapse, including adjacent pane resizing. The settings sidebar enters once when its screen opens. Transitions start before the opening layout paints to avoid a full-width flash. Rapid left-sidebar toggles reverse from the current width, and closing remains visible when Paseo hides its retained container. Opening a sidebar cascades its visible items in, top to bottom and outward from its opening edge: left to right for the left sidebar, right to left for the Explorer’s tabs and Files/Changes trees. Workspace rows fade in on creation and out on archive; neighboring rows move into place. Holding Cmd/Ctrl rolls each row's diff stat or timestamp up into its shortcut number, and releasing rolls it back. |
| Edge preview | Hover at a hidden desktop sidebar’s window edge for a temporary, interactive overlay. Leaving restores the closed state without resizing the canvas. |
| Panes | Animate split, close, maximize and restore. |
| Tabs | Animate opening, closing and reordering; transition selection colors. |
| Explorer and timeline | Animate tree expansion/collapse, folder arrows, tool call disclosures in both direct and wrapped headers, newly arriving tool summaries and their 320 ms upward text transitions, thinking details and the chat prompt outline rail sliding in from the left and sliding out when the chat narrows. |
| Overlays and controls | Short menu/dialog transitions, button press feedback and hover changes. Tooltips keep Paseo's own motion and hover lifecycle. |
| Agent activity | Reveal coalesced streamed Markdown arrivals with core's opacity fade, plus core-style snap-to-line growth. New chat images ease in; pending images show a skeleton unless Paseo already supplies a spinner. Reveal tool labels and summaries at their natural text width as details arrive. Ease approval prompts and AskQuestion cards into view; submitted answers enter like regular messages after the question-removal layout motion settles, including answers submitted while a reopened conversation is still restoring history. Transition status changes and ease new messages into view once. Ease composer pills — queued messages, attachments and track pills (diff stat, imported agent, parent agent) — in as they are added and when they shift. Sent messages rise from their queue pill, including when the previous turn's completion arrives with them. |
| Scrolling | Damped edge rebound for agent conversations, workspace lists, Files, Changes, Markdown previews and editable/read-only file Source views. Follow-output stays within the chat's scroll bounds while messages enter. Normal scrolling and inertia stay with Paseo. |

Workspace rows also move smoothly when pinned, unpinned or moved between status groups. When a workspace name changes outside the inline rename editor, the new sidebar title reveals letter by letter. Inline edits show the saved name immediately. Project creation/removal animates the group and surrounding list, and projects added or removed through sidebar filters animate the same way. These transitions use the sidebar motion setting.

**Edge preview** has its own switch and is enabled by default. Move a mouse within 7 px of the left or right window edge, below the titlebar, and pause for 180 ms. **Edge peek sensitivity** sets that edge zone to 4 px (Low), 7 px (Normal) or 14 px (High). The hidden sidebar slides over the canvas and cascades its items in like a regular open. Leaving allows 260 ms to return before it closes; Escape dismisses it until the mouse leaves the edge. Open menus and focused inputs keep the preview available while you interact. Clicking the normal sidebar toggle or using its shortcut can open the regular layout dock. Already-open sidebars and compact/touch layouts retain their behavior.

This runs in the client for local and remote workspaces. Transparent gutters as wide as the edge zone reserve the activation edges while the corresponding sidebar is hidden, including above sandboxed HTML previews. The preview contents and sandbox are untouched; controls within those outer gutters receive hover through the plugin instead of the underlying page. Moving back into the HTML content starts the usual close delay.

The preview temporarily opens the real host sidebar, places it outside flex layout before the opening commit, and closes it again on exit. Sidebar visibility is transiently updated in Paseo during the preview; no copied controls or private React state are used.

Each motion category can be switched off. Choose **Gentle** (220 ms) or **Quick** (150 ms). System **Reduce Motion** disables added animations; shorter feedback uses its own timings.

**Elastic scrolling** has its own switch. Supported macOS/iOS browsers use their platform rebound. The Electron/other-browser fallback follows vertical wheel/trackpad and single-finger touch input directly, with viewport-dependent resistance and a fast return after release. A fling gets one edge collision and ignores residual momentum fluctuations. A quiet gap, direction change, spaced wheel impulse or sustained renewed pressure allows another pull at the same edge, starting from its visible offset. Horizontal scrolling, pinch zoom and nested code/detail scrollers retain their behavior. Quick speeds up only the fallback return. Native mobile clients keep their existing scrolling.

File scrolling covers rendered Markdown and editable/read-only Source views for all text file types. CodeMirror moves its complete viewport so text, line numbers and selection layers stay together; clicking, typing or starting IME composition immediately restores it. HTML preview content is inside a sandboxed iframe and is not yet covered. Images retain their existing zoom/pan gestures, rather than document-scroll rebound.

The desktop fallback is an approximation: Paseo's Electron window does not currently enable `scrollBounce`, and a client plugin cannot change that main-process option. Exact macOS rebound requires host support.

Streaming assistant rows render with Paseo's host `Markdown` component while live and reveal each coalesced text arrival by fading inert background covers over the newly appended glyph ranges, keeping Paseo as the sole Markdown paint owner. New assistant and Thinking text fades in over 400 ms on Gentle or 200 ms on Quick. Inline paths ending in a backslash appear as soon as their closing backticks arrive. Literal brackets and intervals stay readable while incomplete link destinations and file references wait for the rest of their syntax. New messages controls assistant text motion, and Tool calls and thinking controls tool text motion. Paseo renders the live assistant row when Enable motion or New messages is off. Tool details resize from their current height as new text arrives and keep Thinking text clipped during the transition. Closing a tool group keeps the outgoing details aligned with the group as the chat scrolls. Long user messages remain readable until Paseo provides its own expansion control. Completed rows return to Paseo's default timeline item; the adapter suppresses a second message entrance at that handoff. Streaming updates are coalesced by surface; sending a message keeps follow-output scrolling within the chat’s content, and scrolling upward stops follow-output motion. Wheel bursts rebase list snapshots after input settles. Text editing, selection and IME composition bypass global motion captures. Editor/terminal rendering does not trigger app layout scans. Motion and scans pause when the window loses focus or becomes hidden; returning rebases the current UI without replaying background changes. Tree commits reuse one bounded layout capture.

## Install

Requires **Paseo 0.13.0** or later, with plugins enabled on the target daemon. The DOM adapter was developed against 0.11.2 and supports the retained left sidebar dock in 0.16.0-beta.2.

```sh
paseo plugin add git:JasprW/paseo-native-polish
```

Open **Settings → Plugins → Native Polish**, or use **Native Polish: motion settings** in the Command Center.

```sh
paseo plugin update paseo-native-polish
paseo plugin disable paseo-native-polish
paseo plugin enable paseo-native-polish
```

## Compatibility and data

The motion adapter runs in desktop and browser clients. iOS and Android retain their existing native transitions. It observes Paseo's internal DOM structure, which is not a stable public API; new Paseo minor versions require a compatibility review.

The plugin has no daemon backend and makes no external requests. Exit animations can briefly copy visible DOM content locally. Copies are inert, hidden from accessibility and removed after the transition. Streaming text and loaded history do not replay message entrances. Scrolling and dragging interrupt animations.

Settings are stored in the current client's local storage. Disable or unload the plugin to remove its observers, styles, listeners and animation copies.

## Development

Use Node.js 22.6.0 or later. Paseo compiles the TypeScript entries; no separate build is needed.

```sh
git clone https://github.com/JasprW/paseo-native-polish.git
cd paseo-native-polish
npm ci --ignore-scripts
npm run typecheck
paseo plugin install "$PWD"
# After editing:
paseo plugin reload paseo-native-polish
```

```text
index.client.tsx       Client registration and lifecycle
client/settings.tsx   Settings UI using Paseo components
client/preferences.ts Reactive preferences
client/streaming-markdown.tsx Live streaming assistant item using Paseo's Markdown component
client/web.ts         Web-only DOM and animation adapter
client/elastic-scroll.ts Web scroll boundary spring and cleanup
client/edge-peek.ts    Temporary desktop edge preview and restoration
paseo-plugin.json     Plugin identity and compatibility
OVERVIEW.md           Paseo plugin listing description
docs/architecture.md  Implementation notes
```

GitHub Actions runs the TypeScript check. It does not validate visual behavior in Paseo. See [CONTRIBUTING](CONTRIBUTING.md), [CHANGELOG](CHANGELOG.md) and the [architecture notes](docs/architecture.md).

## License

[Apache-2.0](LICENSE). This is an independent plugin for [Paseo](https://paseo.sh).
