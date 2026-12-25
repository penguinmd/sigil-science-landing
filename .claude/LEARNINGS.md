# Learnings

Present-tense rules, each with its reason.

## Publishing
- `git fetch` before starting. Files are sometimes edited on GitHub's website, so a local `main` can be older than the live site.
- GitHub Pages builds from `main` at the root (custom domain in `CNAME`). A merge is live within minutes, and visitors can hold old files for about ten minutes.
- Pages publishes everything whose name does not start with `_` or `.`. Notes, tests and agent files belong in `_tests/` or `.claude/`, or they become public pages.

## Drawing
- Setting a canvas width or height wipes it. Layout therefore runs only at the start of a frame that goes on to draw (`stale` in `stage.js`). A resize anywhere else shows as a black flash.
- Canvas text does not load a web font by itself. `document.fonts.load()` has to ask for the exact face, and the letters have to be drawn again when it arrives.
- GLSL integers in a fragment shader need an explicit precision, or some mobile drivers refuse the program.
- `painter.marks(capacity, segments)`: the second number is how many quads bend along each mark. Use 1 for a tick and about 260 for an arc that crosses the window. Too few gives visible corners, and too many everywhere costs frame time.
- After `webglcontextrestored` every program and buffer is gone. The painter rebuilds them in place. Reloading the page instead can loop.
- A canvas that was ever given a WebGL context cannot give a 2D one. The flat painter replaces the element.
- Everything in a frame is drawn after everything has been set. Two layers that share one `marks` buffer both show whatever was set last, so give each its own.
- The lamp lights the ground under the words too. It stays near its dial and its reach shrinks with the window (`view.glow`), or white text falls below 4.5:1. The contrast test rests the mouse on the text for that reason.
- The lamp drifts a little by itself. If that counts as movement (`alive`), an idle page draws at full speed and drains a battery.
- A stylesheet from another server holds up every script after it. The font link loads as `media="print"` and switches itself on, and the canvas faces are asked for again when it does.

## Layout
- Test phones at the height the browser leaves, not the height of the device: about 402x714 for a current iPhone, 375x553 for a small one, 360x640 for a small Android phone, and 740x290 for one on its side.
- Scale the seal, wheel and board from the space their text leaves (`layout()` reads it back from the page). Fixed proportions put headings on top of dials on short screens.
- Browser zoom gives a laptop a small window. 960x600 is a normal size to support.
- The root font size changes with the window (`site.css`). Sizes drawn on a canvas are multiplied by `view.em`, or the lettering stays small on a large monitor.
- Text hidden to save room at one size needs another place at that size. Product statements and the "invented" notes move to `.make` on the founder page.
- Safari on an iPhone colors its lower bar from the background of `body`, and its upper bar from the background of the element fixed to the top edge (`.edge`). It has to be a real element, because a `::before` counts as its parent and then scrolled text shows behind the clock. Enough of it has to show: 4px is too little and 12px works. Without a color there, Safari keeps the last one it saw. It ignores `theme-color`, which other browsers and older versions do use.

## Input
- Moving a button in the document drops its focus. `syncNodes()` keeps the board in reading order, so it puts the focus back.
- A lifted finger also fires `pointerleave`. Hide hover labels only when `pointerType` is `mouse`.
- Focus events do not fire in a background tab. Test focus with real key presses in a page that has focus.
- Enter, Space and assistive technology all press a button as a `click`. Handle that, not the keys. It has `detail` 0 or an empty `pointerType`; a screen reader in Firefox sends `detail` 1, so check both. A real mouse or finger always names its pointer type.
- Phones freeze a background tab, and `performance.now()` can stop with it. Measure "how long ago" with `Date.now()`.

## The scheduler
- The search needs a cost per late patient as well as per late minute. Without it, a re-plan trims overtime by making more people wait.
- A re-plan can still trade a late patient or two for less overtime. When it does, the board has to say so.
- Starting a new move has to cancel the one in flight, even for a patient who is already in the right place.
- An upset must be visible on the board. Overruns are only suggested for cases of an hour or more, and the label adds the time when two cases share a procedure.

## Checking in a browser
- Embedded browser panes return blank or shifted captures when the emulated screen is larger than the pane. Confirm with a hit test, or use headless WebKit.
- Playwright's screenshot waits for `document.fonts.ready`, which never comes while a stylesheet is pending. Test a slow font server without one.
- Playwright does not drive the installed Firefox. Start it with `--headless --remote-debugging-port` and a throwaway profile, and speak WebDriver BiDi to it. Open the page with `browsingContext.create` (type `window`): in a window that is not active, a focused button ignores Enter and Space.
- The iPhone simulator runs the real Safari and needs no window: `xcrun simctl openurl` opens a page and `xcrun simctl io <device> screenshot` takes the picture. Safari holds on to a stylesheet, so add a new query to its address after a change.
- A simulator without its window takes no touches: `safaridriver` opens a session on it, but every tap goes nowhere. Try a finger on a real phone, or with the Simulator app open.
- To press a button the way a screen reader does, start Firefox with `--marionette` and `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`, and call `doAction(0)` on the button's entry in its accessibility service.
