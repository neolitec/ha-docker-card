# Changelog

## 3.10.0 - 2026-12-16

### Features
- Maintenant source: a RESTful sensor that keeps Maintenant's `GET /api/v1/containers` JSON in its attributes
  (`json_attributes: [total, groups]`) is a Docker environment, its groups the stacks and its containers the
  containers (state, health, image), with optional sensors for the image updates (`GET /api/v1/updates`), the
  host's CPU, cores and memory (`GET /api/v1/resources/summary`) and each container's CPU and memory
  (`GET /api/v1/resources/top`). Read-only: Maintenant only observes, so no start, stop, restart or install buttons.
- Maintenant: stacks counter, a stack's update badge (one of its containers has an update), the memory gauge's
  24 h curve from an optional memory sensor, and since when each container is in its state.
- A container state that carries its date (`since` attribute) shows it ("Running · 3 days ago"), worded by
  `Intl.RelativeTimeFormat` in the card's language.

## 3.9.11 - 2026-12-12

### Fixes
- **The cards no longer stay in English on the first opening of the app**: only English ships in the bundle, every other language is fetched when a card first needs it, and the cards are redrawn once it is in. That redraw only reached the cards attached to the page, while Home Assistant builds a view's cards before attaching them (one by one in the masonry view, a cached view keeps them detached): a card drawn in English meanwhile kept English until the page was reloaded. Every card and visual editor configured so far is now redrawn, attached or not; the visual editor sets its labels and lists again once the translations are in; the language picked in Home Assistant's profile is fetched at start-up even when the page does not show it yet; and a language file that fails to load (a cold start, a network hiccup) is fetched again a few times, with a growing delay.
- **Confirmation buttons follow the ha-* charter**: Cancel and the confirm button (restart, start / stop, install) are an outline on a see-through face, radius 18 px, the same size as before; the confirm button shows by its accent outline and text.

## 3.9.10 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a quarter of a pixel kept the old placement, the title cut beside the label.

## 3.9.9 - 2026-12-08

### Fixes
- The illustrated header keeps its whale on cards 320 to 359 px wide (a phone in portrait), drawn smaller; it was hidden below 360 px, leaving the sky and the quay strip alone. Only cards narrower than 320 px drop it.

## 3.9.8 - 2026-11-30

### Fixes
- Dockhand integration 2.0+: the containers gauge shows the running containers again (it showed `?/N`), and the header, the updates tile and the mini card's updates footer follow the unhealthy containers and pending updates again. They are read from the integration's own sensors (Running, Unhealthy containers, Pending updates), the memory used / total from its Memory used / Memory total sensors; the attributes of earlier versions are still read. A count whose sensor is unknown, unavailable or disabled shows a dash, not 0 (#92).
- The header turns grey, no longer green, when the number of running containers is unknown.
- The containers gauge opens the Running containers sensor (Dockhand 2.0+).
- Data sizes in PB, EB, PiB… and in bits (bit, kbit, Mbit, Gbit) are read, like every unit of Home Assistant.

## 3.9.7 - 2026-11-27

### Fixes
- Idle states use the theme's secondary text colour (`--secondary-text-color`), like every ha-* card.

## 3.9.6 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/` (entry `src/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 3.9.5 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 3.9.4 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 3.9.3 - 2026-11-21

### Fixes
- Portainer: the CPU gauge no longer stays at "—" when the endpoint's **Total CPU** sensor is disabled (its default). It then shows the containers' CPU usage added up, as Docker counts it (100 % = one core), labelled *Containers* and without the warning colours; enabling **Total CPU** still gives the usage of the whole host (#83).

## 3.9.2 - 2026-11-20

### Fixes
- The status pill is placed from the card's first frame: it was measured before Home Assistant's `<ha-card>` had laid out its content (0 px wide), so for a frame it showed on the wrong line (under the title, or beside it when it belongs under it), sometimes changing the card's height, before jumping to its place. It is now fitted once the card is drawn.
- The 24 h CPU and memory curves keep their place while the statistics load: the full card has its final height from the first render instead of growing by 28 px when they arrive, which moved the page under it.
- A 24 h history answer that arrives after the card left the page no longer redraws it off the page; it is kept and shown when the card comes back.

### Maintenance
- Lint workflow: the Biome job now checks that the pre-commit hook's npm package and the `biome.json` schema carry the hook's Biome version, as in the other cards.
- The editor's language list comes from one `LANGUAGES` table, as in the other cards.
- The commitlint config is an ES module (the package is `"type": "module"`): the local `commit-msg` hook no longer crashes.

## 3.9.1 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 3.9.0 - 2026-11-17

### Features
- Animated illustrated header on the full and mini cards (90 px): the Docker whale carries its containers on the sea, over a quay strip. The containers show the host's state — all coloured with the whale spouting when every container runs, grey ones for stopped containers, a blinking red one when a container is unhealthy, the whale grey and asleep when the host is offline. Day and night pictures (`illustration_theme`: `auto` is night when `sun.sun` is below the horizon or Home Assistant's theme is dark; `day`; `night`), honouring "reduce motion"; `illustration: false` keeps the classic header. Both options are in the visual editors and translated in every language.
- The header icon now always takes the colour of the host's overall state: green when every container runs, orange when some are stopped, red when one is unhealthy or the host is offline, grey when unknown.
- On the banner the **status chip sits right after the title**, in the icon's status colour, only when the whole title and its whole label fit there, otherwise on its own line under the subtitle (then kept to one line), and only its dot when even that does not fit in the banner (measured on the rendered card, so that it fits in every language); the mini card's expand/collapse button is a 24 px frosted round button in the banner's top-right corner.
- The classic header (`illustration: false`) puts its status chip in the same place, right after the title (under the subtitle when the whole title and label do not fit side by side), instead of at the far right; on both headers the chip keeps its label down to 201 px, only its dot at 200 px or less.
- Night picture with the dark theme even while the sun is up

### Fixes
- The 24 h sparklines no longer run under the text: on the full card they sit in their own 24 px band under each ring and its label ("12 cores", memory used/total), on a container row in a thin band under its details, and on the mini card behind the bar only, clear of the label and the value.

## 3.8.2 - 2026-11-14

### Fixes
- The mini card's visual editor now offers the full card's options its detail button uses (`show_system`, `show_counts`, `show_stacks`, `show_containers`, `show_controls`, `only_problems`, `expand_stacks`, `expand_containers`), and `show_title` / `show_subtitle`, which the mini card's header reads: they could only be set in YAML.

## 3.8.1 - 2026-11-13

### Fixes
- Folding back on a tap elsewhere now works on iOS (Safari and the companion app): a tap on something that is not clickable sent no click to the page, so the unfolded sections, the restart confirmation and the detailed view of the mini card stayed open. The press and the release are caught instead; a slider dragged out of the card and a scroll do not fold anything.
- Leaving the card (another dashboard view, a conditional card hidden) brings it back in its default state: sections folded as configured, confirmation closed, mini card compact.
- Clicks lost under an update: Home Assistant updates the card several times a second, and an update between the press and the release could replace the element pressed or give it another row's content (a container appearing or going away above it), so that the click did nothing or acted on the wrong row. The card is no longer rewritten while a press is in progress; the pending update is drawn right after the click.

## 3.8.0 - 2026-11-12

### Features
- `show_title` and `show_subtitle` options (also in the visual editor) hide the header's title and its subtitle, separately, for a card placed under a section heading of its own (asked in juju35/ha-vehicle-card#72).

## 3.7.2 - 2026-11-09

### Improvements
- The 24 h curves have a scale in their tooltip: the CPU and memory gauges, the mini card's rows and each container's row give the curve's lowest and highest values (*CPU · 24 h 2% – 34%*). A tap still opens the entity.

## 3.7.1 - 2026-11-09

### Maintenance
- No code change: released again to check the installation from the Marketplace.

## 3.7.0 - 2026-11-09

### Features
- **Container curves**: while the containers list is open, each container's CPU over the last 24 hours is drawn behind its row, from the same statistics query as the host's CPU and memory curves (its CPU sensor's 5-minute means; `show_history: false` turns them off with the others). The curve takes the lower half of the row, in the theme's primary color.

### Maintenance
- Styles: removed leftover rules of the former host tiles (`.htile`), whose dangling first line broke the rule after it.

## 3.6.1 - 2026-11-09

### Fixes
- Translations: the cards are defined once the page's language file has arrived (at most 1.5 s; Home Assistant builds a card when its element gets defined), so the first render is already translated instead of English then redrawn; until a language file is in, a missing text reads the English one wherever the card has no fallback of its own.

## 3.6.0 - 2026-11-09

### Performance
- **Translations load on demand**: the bundle keeps English only (153 KB → 98 KB) and each other language is its own `docker-card.i18n.<lang>.js` file next to it, fetched the first time a card needs it. Home Assistant loads every dashboard resource on every dashboard, so each page used to download and parse all 22 languages to use one. Until a language file has arrived (a few milliseconds), texts fall back to English, and the cards redraw once it is there.

### Maintenance
- Build: `scripts/i18n-split.mjs` splits the built bundle and rebuilds every table from the split files to check them (the build fails on any difference); `src/` keeps every language as before.
- Release: every file of `dist/` is attached. Manual installation copies the translation files too.

## 3.5.0 - 2026-11-08

### Changes
- Display aligned with the other cards (system-monitor, internet-box, switch): the memory gauge and row are labelled **RAM**, sizes use binary units (`GiB`, `MiB`), the host CPU shows a whole percentage like the RAM.
- Full card: the 24 h CPU and RAM curves are drawn behind their gauges on a 0-100 % scale, as on system-monitor-card; the separate "Last 24 h" section and its peak values are gone.
- Mini card: the curves use the same opacity as the other cards.
- Options renamed: `show_stats` → `show_system`, `memory_warning` / `memory_critical` → `ram_warning` / `ram_critical`; the old names are still read.

## 3.4.0 - 2026-11-08

### Features
- CPU and memory alert thresholds are configurable (`cpu_warning`, `cpu_critical`, `memory_warning`, `memory_critical`, defaults 70/90 and 80/95 %), in both cards and their visual editors.

### Fixes
- Numbers keep Home Assistant's regional format when it matches the card's language (for example `de-CH` or `fr-CA`).

## 3.3.0 - 2026-11-07

### Features
- Mini card: the 24 h CPU and memory curves are drawn behind the CPU and memory rows (`show_history`, also in its visual editor).

### Fixes
- Portainer: no more 24 h curves of the core count and total memory, drawn as if they were usage.
- Mini card: the header icon keeps its 40 px on a narrow card too.
- Mini card: its height follows its content in a Sections view (`rows: auto`), compact or showing the full card.
- Numbers (CPU percentages, memory sizes) use the card's language decimal separator, such as `4,2%` in French.

### Performance
- Monitor Docker instances and containers are discovered again only when an entity appears or disappears, not on every state change.

## 3.2.0 - 2026-11-07

### Features
- Containers with an image update available get an update button: it asks for confirmation at the top of the card, then installs the update (`update.install`).
- Containers list: a search field filters it by name, and a menu sorts it by name, CPU or memory.
- 24 h CPU and memory curves: points sit on a real time axis and missing data shows as a gap instead of being joined.

## 3.1.0 - 2026-11-07

### Features
- Full card: CPU and memory over the last 24 hours, with their peak, under the gauges (recorder 5-minute statistics, refreshed every 5 minutes). `show_history: false` turns it off (also in the visual editor).

## 3.0.3 - 2026-11-04

### Documentation
- README: images and links use absolute URLs, so the screenshots, icons, badges and links display in HACS (relative paths broke there).
- README: screenshots get a display size, so cards no longer show oversized in HACS and on GitHub.

## 3.0.2 - 2026-11-04

### Added
- Added Romanian, Danish, Swedish, Bulgarian, Russian, Ukrainian, Hungarian, Slovak, Czech, Slovenian, Latvian and Greek translations: `ro`, `da`, `sv`, `bg`, `ru`, `uk`, `hu`, `sk`, `cs`, `sl`, `lv` and `el`, all selectable in the editor and picked automatically from the Home Assistant language. Counted nouns use each language's plural forms (1 стек, 2 стека, 5 стеков; 20 de containere; 21 konteiners…).

## 3.0.1 - 2026-11-02

### Fixed
- Mini cards: the header icon keeps its full size (40 px, 24 px icon) in the compact view, like the full card.

## 3.0.0 - 2026-11-02

### Added
- Portainer support: the endpoints of the [Portainer integration](https://www.home-assistant.io/integrations/portainer/) (Home Assistant 2025.10+) show up next to the Dockhand environments and Monitor Docker instances (labelled "(Portainer)" in the editor). Online chip, Docker version, OS and architecture; CPU and memory gauges from the containers' usage added up against the host's total CPU and memory; running containers, images and pending image updates; stacks with status, container count and start / stop; containers with state, health, image, image update, start / stop and restart. Found through the registries, like Dockhand.

### Changed
- "No environment found" message: it now names the three supported integrations.

## 2.0.0 - 2026-11-02

### Changed
- The cards are now generic Docker cards: repository renamed `ha-docker-card` (ex `ha-dockhand-card`), cards `custom:docker-card` / `custom:docker-mini-card` ("Docker Card" / "Docker Mini Card" in the card picker), file `docker-card.js`. The old `custom:dockhand-card` / `custom:dockhand-mini-card` types keep working.
- The `dockhand_url` option is renamed `url`; `dockhand_url` is still read, and the visual editor saves it as `url`.
- The editor and messages no longer say "Dockhand environment" but "Environment".
- HACS: redownload the card after updating; a manual install must point its resource to `/local/docker-card.js`.

### Added
- Monitor Docker support: the instances of the [Monitor Docker](https://github.com/ualex73/monitor_docker) integration show up next to the Dockhand environments (`environment: monitor_docker.<prefix>`, labelled "(Monitor Docker)" in the editor). Both cards show the CPU, memory and running containers of the host, its Docker version, OS and architecture, the images counter and, in the full card, the containers list with status, health, image, start / stop and restart. Its entities have no unique id: they are found by their entity id. Separate sensors and the `allinone` sensor are both supported.
- Full card: the containers list is shown by default for a Monitor Docker instance, which has no stacks (`show_containers: false` hides it).

## 1.11.7 - 2026-11-02

### Changed
- Cards: the header shows the round Docker icon of the project's showcase page instead of the Dockhand logo, tinted with the status color like the chip next to it (green online, red offline, grey unavailable). Clicking it still opens Dockhand.
- Cards: the `show_logo` option is removed: the icon is always shown. An existing `show_logo` line is ignored.

## 1.11.6 - 2026-11-01

### Fixed
- Counted nouns are singular for 1 in every language ("1 update", "1 stack", "1 image", "1 core" instead of "1 updates"…), and Serbian (Cyrillic and Latin) uses its three forms: 1 стек, 2 стека, 5 стекова, 21 стек (same for images, updates, cores and containers). European Portuguese keeps 0 in the plural.
- The cards stay readable at their smallest Sections width (6 columns, about 160 px): the mini card bars and values no longer disappear or get cut, its labels give way to the row icons, the full card gauges shrink to fit, and the header title always keeps a few characters while the status chip falls back to its coloured dot.
- The header status chip lines up with the title line when there is a subtitle.
- An unavailable or unknown "online" sensor now shows "Unavailable" / "Unknown" in grey instead of a red "Offline".
- The restart button of an unavailable stack or container is disabled.
- Screen readers announce the question of the confirmation popup ("Restart auth?").
- The header status chip shows its whole label ("Online", "Unavailable"…) at usual card widths (245 px and up) instead of being cut to "Onl…" while the title had room to spare.
- Using the mini card detail button from the keyboard no longer scrolls the dashboard to the card.
- In a container without a set width (an inline-block or `auto` grid column of layout-card / button-card), the cards no longer collapse to a few pixels: they take a natural width of 300 px, and still shrink to their column in a `1fr` grid (layout-card, grid card) or a flex row, without overflowing it.

## 1.11.5 - 2026-11-01

### Added
- Added Italian, Dutch, European Portuguese and Polish translations: `it`, `nl`, `pt` and `pl`, all selectable in the editor and picked automatically from the Home Assistant language (`pt-BR` falls back to European Portuguese).

### Fixed
- A long Git sync error tag no longer hides the stack name on a narrow card: the tag shrinks with an ellipsis (it helps German too).
- Polish counted nouns use the right plural form (1 rdzeń, 2 rdzenie, 5 rdzeni; same for containers, stacks, images and updates).

## 1.11.4 - 2026-11-01

### Added
- Added Serbian (Cyrillic and Latin) translations: `sr` and `sr-Latn`, both selectable in the editor; `sr-Latn` is picked automatically when Home Assistant is set to Serbian (Latin).

## 1.11.3

### Fixes
- With "reduce motion" enabled in the system or browser, the bars, gauge rings and section chevrons no longer animate; they jump straight to their new value.

### Maintenance
- Screenshots: the mock environment counters now match the stacks and containers listed (7 stacks, 11 containers), so tiles and sections show the same totals.
- CI: a single Biome version (2.6.3) in pre-commit, `biome.json` and Lint; the Lint job reads it from `.pre-commit-config.yaml`.

## 1.11.2

### Fixes
- The header no longer shows "Docker unavailable" (untranslated) when the Docker version sensor is unavailable; it is hidden like the platform and connection type.

## 1.11.1

### Fixes
- German: inline counts keep their capitalised nouns ("3 Container", "5 Stacks · 12 Images · 2 Updates").
- Mini card: a long metric label (German "Arbeitsspeicher", now "Speicher") no longer spills over its bar; it is cut with an ellipsis instead.
- Pending updates show "—" instead of 0 when the containers sensor is unavailable or unknown, like the other counters.
- A stack whose container count is unavailable no longer reads "unavailable containers".
- The start / stop button is disabled for an unavailable or unknown switch instead of sending `switch.turn_on`.
- "Unavailable" and "Unknown" states are translated.
- Confirmation popup: the OK button follows the smoked-glass style of the other buttons, Tab stays inside the popup and the focus returns to the button that opened it.
- Spanish: "Sin incidencias" for an empty filtered list, shorter "Actualiz." tile label so it is no longer truncated.

### Maintenance
- CI: the apt retry loop now fails after 3 attempts, the unguarded duplicate `install-deps` step is gone from Validate, and Screenshots also runs on `package-lock.json` and `images/` changes.
- CI: after pushing refreshed screenshots onto a PR, the Screenshots workflow dispatches Lint, Validate and HACS again on that branch (a `GITHUB_TOKEN` push starts no `pull_request` run); Lint can now be started manually.

## 1.11.0

### Changes
- German and Spanish translations for both cards and the visual editor (`language: de` / `language: es`, also picked automatically from the Home Assistant language); the editor's language list offers Deutsch and Español.

### Maintenance
- New I18N parity test checking that every language has exactly the keys and placeholders of English.

## 1.10.0

### Changes
- Restart and stop now ask for confirmation in a popup inside the card (Cancel / OK, Escape or a click outside to cancel) instead of the browser's `window.confirm()`, which blocks the page and is silently skipped in some webviews. A double click no longer sends the action twice.
- Empty filtered lists (`only_problems`) show a translated "Nothing to report" label instead of a bare ✓.

### Fixes
- Memory gauge label keeps the unit of the used value when it differs from the total's: 980 MB used of 62.5 GB now reads "980 MB / 62.5 GB" instead of "980 / 62.5 GB".
- The card size follows `only_problems` and counts only the rows actually listed.
- Visual editor: the form is no longer re-rendered on every unrelated Home Assistant state change while editing.
- Mini card: changing the configuration resets the zoom, so the editor preview starts from the compact view.
- Entity and key attributes are escaped everywhere they are interpolated.

### Maintenance
- Release gated on the unit tests; unused ruff tooling dropped.
- New Screenshots workflow regenerating `screenshots/` on pull requests; Playwright Chromium cached in Validate, Playwright lockfile bumped to 1.64.1 so Chromium installs again on current runners.
- One GIF per animation (sections folding, gauge transitions, mini card zoom) in a new README *Animations* section; PNG screenshots regenerated, dark capture caption fixed.

## 1.9.0

### Fixes
- All three card buttons (the `.ctrl` restart and start/stop buttons and the `.zoom` detail button) now carry `type="button"`, instead of relying on the default `type="submit"`. This has no effect today, but prevents an accidental form submission if the card is ever embedded in a `<form>` context.

### Maintenance
- Test assertions for the zoom button markup updated.

## 1.8.0
### Changes
- The Dockhand logo in the header fits a 40 × 40 px box on the full card and a 32 × 32 px box on the mini card (was 40 px and 36 px high), like the header icon of the other cards.
- Detail button at the top right of the mini card (after the status pill): it shows the full card with the same options (gauges, counters, stacks, containers), and a second click brings the compact view back. A click anywhere outside the card also folds it back; clicks on the card or in a dialog opened from it (more-info) do not. Zoomed in, the logo is the full card's 40 px. New `zoom` option (on by default, in the visual editor): `zoom: false` removes the button.
- Header geometry: the body starts 8 px below the header on both cards (was 4 px on the full card); on the mini card the logo is top-aligned, 12 px from the card's top edge like the other cards of the family.

### Maintenance
- Tests for the detail button; light and dark screenshots of the zoomed-in mini card.

## 1.7.1

### Fixes
- Keyboard focus stays on the stack or container you were on when the list reorders (for example after stopping it): pressing Enter on restart, start/stop or update now always acts on that one, never on its neighbour.

### Maintenance
- Browser tests (Chromium) for focus and in-place updates, run in CI.

## 1.7.0

### Changes
- `dockhand_url` is only used for the logo link when it starts with `http://` or `https://`; any other value falls back to the detected Dockhand URL.
- Count tiles and the mini card footer show "—" instead of the raw `unknown` / `unavailable` state.
- The card only re-renders when something it shows changes, and updates the page in place: keyboard focus, hover and text selection survive updates, and the bars, rings and chevrons animate again.
- Values coming from the Dockhand API (CPU count, running containers, pending updates) are escaped before display.
- Keyboard access: clickable items can be reached with Tab and opened with Enter or Space, with a visible focus outline; fold titles announce whether they are open.
- Restart / start / stop failures are logged instead of raising unhandled errors; the error message gives the right minimum Home Assistant version (2024.8); the card size follows the sections shown.

### Maintenance
- CI hardened: actions pinned by commit SHA, read-only token permissions, Dependabot for action updates, duplication report annotated on pull requests.
- Unit tests (`npm test`, run in CI).

## 1.6.1

### Maintenance
- Tooling only, no functional change: Biome linting, pre-commit and a Lint CI (duplication checks). Card source modernized (optional chaining, template literals), identical behavior.

## 1.6.0

### Changes
- More compact layout with the same information, like the other ha-* cards: 12 px card padding, 36 px header icon, 16 px name and 12 px subtitle, 11 px pills, tighter tiles and sections.
- Dockhand logo 48 → 40 px, gauges 84 → 60 px, lower count tiles, container rows 7 → 5 px.
- The mini card picks up the smaller pills and subtitle.

## 1.5.1

### Changes
- The status pill is back on the right of the header: moving it under the title in the previous version is undone.

## 1.5.0

### Changes
- The Online / Offline pill sits under the title, as in the other ha-* cards, instead of on the right of the header.
- HACS now asks for Home Assistant 2024.8 or later, the version that brought the sections view the card supports; the README says so under **Prerequisites**.

### Maintenance
- CHANGELOG headings use the same plain English set as the other ha-* repositories.

## 1.4.0

### Changes
- The warning color falls back to Home Assistant's default `#ffa600` (was `#ffa000`), like the other ha-* cards.

### Development
- The built card is no longer committed in `dist/`: CI builds it on every push, and the release workflow builds it and attaches it to the release, which is where HACS downloads it from.
- Releases are published when `version` in `package.json` has no tag yet: bump the version, add its CHANGELOG section and push, like the other ha-* repositories (the manual Release workflow run is no longer needed).
- Issue templates, and stale, release notes and merged-branch cleanup workflows, shared with the other repositories.

## 1.3.0

### What's new
- A click anywhere else on the page folds the stacks and containers lists back to their defaults (`expand_stacks`, `expand_containers`), as in ha-carburants-france.

## 1.2.0

### What's new
- Stacks and containers lists are now collapsed by default: click the section title to unfold them. New `expand_stacks` and `expand_containers` options (also in the visual editor) keep them expanded.

## 1.1.0

### What's new
- Clicking the Dockhand logo opens the Dockhand web UI in a new tab. The address is detected from the integration and can be set with the new `dockhand_url` option (also in the visual editor). Falls back to [dockhand.pro](https://dockhand.pro).

## 1.0.0

First release of the Dockhand cards for Home Assistant, built for the [Dockhand integration](https://github.com/raetha/ha-dockhand).

| Dockhand Card | Dockhand Mini Card |
|---|---|
| ![dockhand-card](https://raw.githubusercontent.com/juju35/ha-dockhand-card/main/screenshots/card.png) | ![dockhand-mini-card](https://raw.githubusercontent.com/juju35/ha-dockhand-card/main/screenshots/mini-card.png) |

### What's new
- **Dockhand Card** (`custom:dockhand-card`): CPU, memory and running containers gauges, stacks / images / volumes / networks / updates counters, stacks list and optional containers list with start / stop and restart buttons.
- **Dockhand Mini Card** (`custom:dockhand-mini-card`): compact overview with CPU, memory, containers, stacks, images and pending updates.
- **Automatic discovery** through the entity and device registries: no entity to pick, several environments supported, works with entity ids in any language.
- **Visual editor** for both cards: environment, title, sections to display and language.
- "Only items needing attention" mode for stopped, unhealthy, out of sync or outdated stacks and containers.
- Click any value to open its history (more-info dialog).
- Light and dark mode, English and French.
- Single file with no external dependency.

### Installation
[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=juju35&repository=ha-dockhand-card&category=plugin)

Open the link above (or add `https://github.com/juju35/ha-dockhand-card` as a **Dashboard** custom repository in HACS), click **Download**, then reload your browser. Manual install: copy `dockhand-card.js` from the assets below to `/config/www/` and add `/local/dockhand-card.js` as a JavaScript Module resource.

### Quick start
```yaml
type: custom:dockhand-card
```

```yaml
type: custom:dockhand-mini-card
```

All options are described in the [README](https://github.com/juju35/ha-dockhand-card#configuration).
