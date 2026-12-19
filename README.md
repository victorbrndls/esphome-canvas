# ESPHome Canvas

Turn an ESP32 touch screen into a dedicated Home Assistant wall panel. Design room layouts in your browser, connect real Home Assistant entities, and export ready-to-flash ESPHome LVGL firmware configuration.

ESPHome Canvas runs in the browser with no backend server and no Home Assistant add-on or screen-manager container. It shares pixel geometry, Inter and Material Design Icons (`v7.4.47`) font tokens, and Dark or Light palettes between the browser preview and the generated `panel.yaml` for 1:1 display parity.

![Start Screen with live 480×480 Living Room simulator](docs/screenshots/start-screen.png)

![Studio Editor with Home Assistant entity catalog, 480×480 canvas, and tile inspector](docs/screenshots/studio-editor.png)

## Tile Catalog & Panel Capabilities

ESPHome Canvas maps 14 Home Assistant domains across 10 LVGL tile types (`1×1`, `2×1`, and `2×2` spans) on customizable grids from `1 × 1` up to `12 × 12`.

| Tile Type | Home Assistant Domains | Touch Behavior & Panel Layout |
| --- | --- | --- |
| `toggle` | `light`, `switch`, `input_boolean`, `automation` | Tap to switch on or off and sync state from Home Assistant. |
| `dimmer` | `light` (dimmable) | `1×1` tiles toggle on tap and open a brightness, Kelvin, and RGB modal on a 400 ms hold. `2×1` and `2×2` tiles add an inline brightness slider. |
| `cover` | `cover` | Open, Stop, and Close buttons with a 0–100% position slider when supported. Garage doors and gates support hold-to-confirm or 4-digit PIN protection. |
| `climate` | `climate` | Displays current and target temperature. `1×1` tiles open a thermostat modal; `2×1` and `2×2` tiles add inline setpoint steppers, HVAC mode buttons, and a `2×2` arc dial. |
| `fan` | `fan` | Power toggle with speed percentage, oscillation, and preset mode controls. |
| `lock` | `lock` | Shows locked/unlocked state with hold-to-confirm or 4-digit PIN confirmation before toggling. |
| `media` | `media_player` | `1×1` tiles toggle play/pause; `2×1` tiles add previous, play/pause, and next controls; `2×2` tiles add mute and an inline volume slider. |
| `sensor` | `sensor`, `binary_sensor` | Large value and unit readout, optional bar or arc gauges, warning and critical thresholds, active alert highlights, and relative or clock timestamps. |
| `action` | `scene`, `script`, `button` | Single-tap trigger with on-screen press confirmation. |
| `page_nav` | Built-in widget | Navigates to a target, next, or previous page alongside horizontal swipe gestures and top-header page controls (up to 8 pages). |

### Editor & Firmware Features

- **Edit and Simulate modes:** Drag tiles onto the grid, inspect properties, view live generated YAML, and test dimmer modals, sliders, thermostat controls, PIN prompts, and offline states in Simulate mode.
- **Configurable top header:** Optional slim status bar supporting up to 4 items (`clock`, `date`, `wifi` signal, `sleep` button, and live `entity` readouts) plus customizable title and API status display.
- **Compile-time themes & screen sleep:** Preview Dark and Light modes live, select the compile-time panel theme per project, and configure idle backlight sleep with tap-to-wake.
- **Security & networking:** Generates API Noise encryption keys (`inline` or `!secret`), optional OTA plaintext upload support, Wi-Fi power-save and fast-connect toggles, and DHCP or static IPv4 configuration.
- **Browser-local persistence:** Projects save in `localStorage` with JSON export and import. Home Assistant URLs and access tokens stay in browser storage and are stripped from project JSON, `panel.yaml`, and ZIP exports.

## Supported Hardware

| Board | Model | Resolution | Display & Touch | Status |
| --- | --- | --- | --- | --- |
| Guition 4.0" Square | `ESP32-4848S040C_I` | `480 × 480` (`1:1`) | Square RGB IPS (`ST7701S` · `GT911`) | **Ready** |
| WT32-SC01 Plus | `ESP32-S3 3.5"` | `480 × 320` (`3:2`) | Landscape TFT (`ST7796` · `FT6336`) | Planned |
| Waveshare 5.0" Touch | `ESP32-S3-Touch-LCD-5` | `800 × 480` (`5:3`) | Wide RGB IPS (`GT911`) | Planned |

The Guition `ESP32-4848S040C_I` preset exports a standalone ESP-IDF configuration (`esp32-s3-devkitc-1`, 16 MB flash) wired for the ST7701S RGB panel, GT911 capacitive touch controller, and backlight auto-dimming, treating the board as a dedicated wall panel (onboard relays unused).

## Quick Start

### 1. Run the editor locally

Requires **Node.js 20.19+** (or **22.12+**).

```sh
git clone https://github.com/victorbrndls/esphome-canvas.git
cd esphome-canvas
npm install
npm run dev
```

Open the local URL printed by Vite in your browser.

### 2. Load Home Assistant entities (optional)

You can connect real entities at any time or design offline using the built-in mock catalog and manual entity IDs:

- **Live WebSocket (`/api/websocket`):** Enter your Home Assistant URL and a long-lived access token (`Profile -> Security -> Long-lived access tokens`). Because WebSocket authenticates after upgrade, it needs no `cors_allowed_origins` config or Home Assistant restart, discovers rooms, and streams live state updates into Simulate mode. *(If the editor is served over HTTPS, browsers require an `https://` / `wss://` Home Assistant URL.)*
- **Entity Snapshot:** Copy the built-in Jinja template into Home Assistant **Developer Tools -> Template** (or run `curl /api/states`) and paste or upload the JSON output. Works without HTTPS or CORS configuration.
- **HACS integration:** Planned.

### 3. Export & flash with ESPHome

1. Click **Export ZIP** in the editor top bar to download `<project>-firmware.zip` containing `panel.yaml` and `secrets.yaml.example` (or **Export YAML** for `panel.yaml` alone).
2. Copy `secrets.yaml.example` to `secrets.yaml` in the same folder and fill in your 2.4 GHz `wifi_ssid` and `wifi_password` (plus your `!secret` API key or `panel_pin` if enabled).
3. Validate and flash with the ESPHome CLI (`2024.11+` recommended; ESPHome fetches `Inter` from Google Fonts and `materialdesignicons-webfont.ttf` `v7.4.47` during compilation):

```sh
esphome config panel.yaml
esphome run panel.yaml
```

Use a USB cable (or compile with `esphome compile panel.yaml` and flash via ESPHome Web) for the first install, then use Wi-Fi OTA for subsequent updates.

### 4. Pair in Home Assistant

When Home Assistant discovers the flashed panel via the ESPHome integration, accept the device and enable **Allow the device to perform Home Assistant actions** so touch tiles can call Home Assistant services.

## Development

```sh
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit and component tests
npm run build    # Type-check and build production bundle into dist/
npm run preview  # Preview the production build locally
```

### Project Layout

```text
src/
  components/        Start screen, modals, HA connection picker, and studio editor
  data/              Board presets, MDI glyph table, mock catalog, showcase rooms
  hooks/             Home Assistant catalog state and live panel simulator
  services/          Home Assistant WebSocket and REST snapshot client
  storage/           localStorage persistence and credential isolation
  tokens/            Shared LVGL geometry, theme palettes, and font tokens
  types/             Versioned project schema and validation
  utils/             Grid layout math, tile mapping, ZIP archive, and YAML generator
```

## Acknowledgments & References

- [Tessera](https://github.com/MaxGramser/homeassistant_espscreen) ([site](https://tessera-maxgramser.on-forge.com/)) for setting the visual bar for Home Assistant wall-panel tiles and room-ready touch controls.
- [ESPboards LVGL Designer](https://github.com/ESPBoards/esphome-lvgl-ui-builder) ([live tool](https://lvgl.espboards.dev/)) for inspiring the browser canvas, inspector workflow, and ESPHome YAML output.
- [ESPHome LVGL Component](https://esphome.io/components/lvgl/) and [ESPHome CLI](https://esphome.io/guides/cli/) for widget definitions, compilation, and USB/OTA flashing.
- [Home Assistant WebSocket API](https://developers.home-assistant.io/docs/api/websocket/) and [REST API](https://developers.home-assistant.io/docs/api/rest/) for entity discovery and state streaming.

## License

Released under the [MIT License](LICENSE).
