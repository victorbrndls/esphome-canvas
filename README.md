# Home Assistant Touch Panel Builder

A browser-based editor for designing ESP32 touch panels that control Home Assistant. Connect to Home Assistant, drag real entities onto a canvas, and export the layout as ESPHome firmware configuration. The target is a panel that feels like a finished appliance, with the visual care of Tessera and a workflow that runs without a dedicated screen-manager container.

## Design direction

Tessera sets the bar for the panel itself. Its tiles are easy to recognize from across a room, and a light, a thermostat, and a sensor each get a layout suited to the way people use them. Build an original set of LVGL components with that same attention to typography, spacing, and touch behavior. ESPboards LVGL Designer is the reference for the browser canvas and YAML preview.

- Use a restrained palette, rounded matte surfaces, a consistent icon family, and a clear hierarchy between labels, values, and controls. Reserve accent colors for active states or meaningful values.
- Design Light and Dark themes together, compile both into the firmware, preview both live in the editor, and switch them at runtime on the panel via a draggable **Theme toggle** tile. Give active, inactive, pressed, and unavailable states distinct treatments that work without relying on color alone.
- Give each tile a primary action or value. A compact (`1×1`) dimmable light toggles on tap and opens a dimmer modal on long press, while a wide or large (`2×1`, `2×2`) tile includes an inline brightness slider. A blind gives open, stop, and close targets with position where supported. A sensor gives its reading and unit most of the space.
- Use a flexible snap-to-grid canvas with deliberate tile sizes (`1×1` compact, `2×1` wide, `2×2` large) and an optional slim top header. Each board preset prefills a recommended grid (such as `4 × 4` on 480 × 480), while letting the user freely customize the number of columns and rows.
- Bundle **Inter** and **Material Design Icons (MDI)** fonts and share exact tile dimensions, fonts, glyph mappings, colors, and spacing between the browser preview and the LVGL output for 1:1 parity. Check both themes on the physical display at its intended viewing distance.

## Architecture & board presets

- **Tech stack.** 100% browser-only TypeScript app (React + Vite) with no backend — runs purely client-side and can be opened locally or hosted as a static web app. Organized into modular layers for the versioned JSON project schema, design tokens, board preset registry, and client-side ESPHome YAML + ZIP generator.
- **Multi-board registry & onboarding flow.** Project setup follows a 3-step flow inspired by ESPboards LVGL Designer:
  1. **Create Project:** Enter a project name and pick from a visual board/size selector showing resolution, aspect ratio, screen diagonal, and display type. Canvas geometry, tile layout, and LVGL export derive from the active preset rather than hardcoding dimensions so future boards plug cleanly into the registry. In V1, only **Guition ESP32-4848S040C_I** (`480 × 480`, 4.0" Square RGB) is selectable, with future boards/sizes shown as coming soon.
  2. **Project Settings:** Configure grid columns and rows (prefilled from the board preset, e.g., `4 × 4`, and freely customizable to any count), toggle the optional slim top header, and select the initial Light/Dark mode.
  3. **Home Assistant Connection (optional / skippable):** Enter `HA_URL` and `HA_TOKEN` (stored only in browser storage) to load live entities, or skip this step to design with the built-in generic mock catalog and manual entity IDs.
- **Guition V1 hardware scope.** Configured for the ST7701S RGB display and GT911 touch controller on ESP-IDF. Treated as a pure Home Assistant touch panel in V1 (onboard relays ignored), with backlight auto-dim / sleep on idle and tap-to-wake.

## Editor workflow

1. **Create a project:** enter a project name and choose a board in the visual selector (starting with the 4-inch, `480 × 480` Guition `ESP32-4848S040C_I`).
2. **Configure project settings:** adjust the prefilled grid columns/rows, toggle the optional slim top header, and pick the initial Light/Dark mode (the schema includes `pages[]` from day one while the V1 UI focuses on polishing one page).
3. **Optionally connect Home Assistant:** enter your Home Assistant URL and long-lived access token to load your real entity catalog — or skip this step and use the built-in generic mock catalog (or enter entity IDs manually).
4. **Design & preview on the canvas:** drag Home Assistant entities or built-in panel controls (such as the Theme toggle) from the searchable sidebar onto the snap-to-grid canvas. Choose a compatible tile automatically, customize its label, icon, size, and available controls, preview at actual aspect ratio with simulated interactions (Light/Dark theme switching, dimmer overlays, and unavailable states), and inspect the live YAML preview.
5. **Save & export from the browser:** projects are saved automatically in browser storage (with JSON export/import for backup or sharing), and export downloads `panel.yaml` or a self-contained ZIP bundle (`panel.yaml`, `secrets.yaml.example`, and bundled `fonts/`) generated entirely client-side. Keep Wi-Fi and the ESPHome API key in a separate local `secrets.yaml`.
6. **Compile & flash:** compile and flash over USB for the first install, then use OTA for subsequent changes once OTA is configured.

### First components

| Component | On the panel | Home Assistant binding |
| --- | --- | --- |
| Toggle (`light`, `switch`, `input_boolean`) | Icon, label, and on/off state | Toggle the entity and reflect state changes from HA |
| Dimmable light (`light`) | Compact (`1×1`) tile toggles on tap and opens a dimmer modal on long press; wide/large (`2×1`, `2×2`) tile includes an inline brightness slider | Read brightness and call `light.turn_on` with the new level |
| Blind or curtain (`cover`) | Open, stop, and close targets, plus 0–100% position indicator/control where supported | Adapt controls from HA `supported_features`, send `cover` actions, and reflect reported position |
| Sensor (`sensor`) | Large value with a secondary unit and label | Display the entity state and use a distinct unavailable state |
| Action (`scene`, `script`) | Single action with press feedback | Call `scene.turn_on` or `script.turn_on` |
| Theme toggle (panel control) | Draggable tile from a built-in Panel Controls sidebar section | Switch Light and Dark themes on the panel at runtime (local to the device, no HA entity needed) |

The first real layout can be a churrasqueira page with a light tile, a dimmer, blind controls, and a scene. Use it to tune component sizes and touch behavior before adding more widget types or boards.

## Home Assistant connection

Connecting to Home Assistant is optional in V1 — it is offered as the final, skippable step of project setup and can also be configured or cleared later in settings. When enabled, V1 uses a Home Assistant **long-lived access token** created from the Home Assistant profile under **Security → Long-lived access tokens**, along with your `HA_URL`.

Because the editor runs 100% in the browser with no backend, the browser stores `HA_URL` and `HA_TOKEN` only in browser storage (`localStorage`) and requests `${HA_URL%/}/api/states` directly with the Bearer token. Home Assistant's `configuration.yaml` must allow the editor's origin under `http: cors_allowed_origins:` (and match HTTPS/HTTP if the editor is hosted over HTTPS).

You can also test your URL and token from a shell with the same request:

```sh
curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer ${HA_TOKEN}" \
  "${HA_URL%/}/api/states"
```

Normalize each state into the fields the editor uses. Keep `entity_id`, domain, display name, icon, current state, and relevant attributes such as unit, `supported_color_modes`, or `supported_features`. Use capability data to offer compatible controls. A refresh action can reload the catalog when entities change, and a built-in generic mock catalog (sample lights, dimmers, blinds, sensors, and scenes) plus manual entity ID entry let the editor run and be tested offline without entering Home Assistant credentials.

Store entity IDs and layout settings in the project. Never include `HA_TOKEN` (or `HA_URL`) in exported project JSON, `panel.yaml`, ZIP bundles, logs, or firmware. The browser editor uses the REST API only for discovery and preview data. The flashed panel uses the built-in ESPHome integration for runtime state and actions. Enable **Allow the device to perform Home Assistant actions** when adding the panel to HA so the touch controls can call actions.

## Export and flashing

Generate YAML from a versioned JSON project. Each project holds `schemaVersion`, `boardId`, resolved display and grid config (including custom columns/rows, top header setting, and initial Light/Dark mode), theme, `pages[]`, tile positions, and entity bindings. Combine three pieces during export.

- **Board preset.** Exact display driver, touchscreen controller, pin mapping, rotation, memory settings, and idle backlight auto-dim / tap-to-wake behavior for the selected hardware (pure HA panel in V1 with onboard relays ignored).
- **LVGL layout.** Page grids, component styles for both Light and Dark themes (compiled in for runtime switching), bundled Inter and MDI fonts, icons, labels, and interaction handlers generated from the tile definitions.
- **HA bindings.** ESPHome subscriptions feed entity state into the widgets. Touch handlers send `homeassistant.action` calls and the widgets reflect the state reported by HA, including changes made elsewhere.

The browser editor provides a live YAML preview and generates/downloads `panel.yaml` or a self-contained ZIP bundle (`panel.yaml`, `secrets.yaml.example`, and bundled `fonts/`) directly client-side. Use the ESPHome CLI for the first build path. The board needs its local Wi-Fi, API, and OTA configuration before compiling.

```sh
esphome config panel.yaml
esphome run panel.yaml
```

For USB flashing from the browser, compile with `esphome compile panel.yaml` and load the factory binary into ESPHome Web. An integrated **Build & Flash** button can come later using an on-demand local compiler and Web Serial. After installation, the panel connects directly to Home Assistant and the editor can close.

## First milestone

Build one Guition preset and one polished page. The milestone is complete when the editor imports real HA entities, exports a project that compiles, and the physical panel can toggle a light, operate a blind, switch between Light and Dark themes at runtime, and reflect changes made from HA with the editor closed. Check the result on the actual 480 × 480 display in both Light and Dark themes.

## References

- [Tessera](https://tessera-maxgramser.on-forge.com/) for the visual direction, the quality of its touch components, and how different entity types get their own controls.
- [ESPboards LVGL Designer](https://lvgl.espboards.dev/?utm_source=chatgpt.com) for the browser canvas, widget inspector, and ESPHome YAML export workflow.
- [Home Assistant REST API](https://developers.home-assistant.io/docs/api/rest/) for token authentication and entity discovery.
- [ESPHome LVGL cookbook](https://esphome.io/cookbook/lvgl/) and [ESPHome CLI](https://esphome.io/guides/cli/) for widget bindings, compilation, and USB or OTA installation.
