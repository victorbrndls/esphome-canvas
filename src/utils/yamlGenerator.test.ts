import { describe, expect, it } from 'vitest';
import { createNewProject } from '../types/project';
import { generatePanelYaml } from './yamlGenerator';

function extractDeclaredIds(yaml: string): string[] {
  const ids: string[] = [];
  const lines = yaml.split('\n');
  const declarationParents = new Set([
    'obj',
    'label',
    'button',
    'slider',
    'arc',
    'bar',
    'platform',
  ]);
  const actionReferenceParents = new Set([
    'lvgl.style.update',
    'lvgl.widget.update',
    'lvgl.label.update',
    'lvgl.slider.update',
    'lvgl.arc.update',
    'lvgl.bar.update',
    'lvgl.page.show',
    'light.turn_off',
    'light.turn_on',
  ]);

  let currentBlockKey = '';
  let currentBlockIndent = -1;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const indent = line.match(/^( *)/)?.[1].length ?? 0;

    // List item declaring id directly: "- id: foo"
    const listDeclMatch = line.match(/^\s*-\s+id:\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*$/);
    if (listDeclMatch) {
      ids.push(listDeclMatch[1]);
      continue;
    }

    // Track enclosing mapping/list header ("- obj:", "- platform:", "lvgl.style.update:", etc.)
    const headerMatch = line.match(/^\s*(?:-\s+)?([a-zA-Z0-9_.]+):(?:\s+.*)?$/);
    if (headerMatch && headerMatch[1] !== 'id') {
      if (trimmed.startsWith('- ') || indent <= currentBlockIndent || currentBlockIndent === -1) {
        currentBlockKey = headerMatch[1];
        currentBlockIndent = indent;
      } else if (actionReferenceParents.has(headerMatch[1]) || declarationParents.has(headerMatch[1])) {
        currentBlockKey = headerMatch[1];
        currentBlockIndent = indent;
      }
      continue;
    }

    // Property "id: foo" directly inside a widget/platform declaration (and not an action block)
    const propIdMatch = line.match(/^\s+id:\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*$/);
    if (propIdMatch && !actionReferenceParents.has(currentBlockKey) && declarationParents.has(currentBlockKey)) {
      ids.push(propIdMatch[1]);
    }
  }
  return ids;
}

function assertValidYamlStructure(yaml: string): void {
  const lines = yaml.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    expect(line, `Line ${i + 1} should not contain tab indentation`).not.toMatch(/^\t/);
    const leadingSpaces = line.match(/^( *)/)?.[1].length ?? 0;
    expect(leadingSpaces % 2, `Line ${i + 1} indentation should be even: "${line}"`).toBe(0);
  }

  expect(yaml).not.toContain('display_preview:');
  expect(yaml).not.toContain('TODO');

  const ids = extractDeclaredIds(yaml);
  const uniqueIds = new Set(ids);
  expect(ids.length).toBe(uniqueIds.size);

  // lvgl.slider.update does not accept min_value / max_value in ESPHome LVGL
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)-\s+lvgl\.slider\.update:/);
    if (!match) continue;
    const baseIndent = match[1].length;
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j];
      if (!next.trim()) continue;
      const indent = next.match(/^( *)/)?.[1].length ?? 0;
      if (indent <= baseIndent) break;
      expect(next).not.toMatch(/^\s*(?:min_value|max_value):/);
    }
  }

  // FLEX containers with flex_align_cross: CENTER must also center tracks in LVGL 8
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)type:\s+FLEX\s*$/);
    if (!match) continue;
    const keyIndent = match[1].length;
    const blockLines: string[] = [];
    for (let j = i; j < lines.length; j += 1) {
      const next = lines[j];
      if (!next.trim()) continue;
      const indent = next.match(/^( *)/)?.[1].length ?? 0;
      if (indent < keyIndent) break;
      if (indent === keyIndent) {
        blockLines.push(next.trim());
      }
    }
    if (blockLines.includes('flex_align_cross: CENTER')) {
      expect(blockLines).toContain('flex_align_track: CENTER');
    }
  }
}

describe('generatePanelYaml compilable ESPHome + LVGL output', () => {
  it('emits Guition hardware preset, shared design tokens, Inter/MDI fonts, and 1x1 dimmer modal', () => {
    const project = createNewProject({
      name: 'Churrasqueira',
      deviceName: 'churrasqueira-panel',
      cols: 4,
      rows: 4,
      showHeader: true,
      theme: 'dark',
      sleepTimeoutSeconds: 120,
    });

    project.pages[0].tiles = [
      {
        id: 'tile-toggle',
        type: 'toggle',
        entityId: 'light.ceiling',
        label: 'Ceiling',
        icon: 'mdi:ceiling-light',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 'tile-compact-dimmer',
        type: 'dimmer',
        entityId: 'light.spot',
        label: 'Spot',
        icon: 'mdi:lightbulb',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 'tile-wide-dimmer',
        type: 'dimmer',
        entityId: 'light.strip',
        label: 'LED Strip',
        icon: 'mdi:led-strip-variant',
        col: 2,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
      },
      {
        id: 'tile-cover',
        type: 'cover',
        entityId: 'cover.pergola',
        label: 'Pergola',
        icon: 'mdi:blinds',
        col: 0,
        row: 1,
        colSpan: 2,
        rowSpan: 1,
        options: { supportsPosition: true },
      },
      {
        id: 'tile-sensor',
        type: 'sensor',
        entityId: 'sensor.temp',
        label: 'Temp Café',
        icon: 'mdi:thermometer',
        col: 2,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: { unit: '°C' },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    // Guition ESP32-4848S040C_I hardware preset
    expect(yaml).toContain('board: esp32-s3-devkitc-1');
    expect(yaml).toContain('variant: esp32s3');
    expect(yaml).toContain('type: esp-idf');
    expect(yaml).toContain('CONFIG_SPIRAM_FETCH_INSTRUCTIONS: "y"');
    expect(yaml).toContain('CONFIG_SPIRAM_RODATA: "y"');
    expect(yaml).toContain('psram:');
    expect(yaml).toContain('mode: octal');
    expect(yaml).toContain('speed: 80MHz');
    expect(yaml).toContain('platform: st7701s');
    expect(yaml).toContain('width: 480');
    expect(yaml).toContain('height: 480');
    expect(yaml).toContain('cs_pin: GPIO39');
    expect(yaml).toContain('de_pin: GPIO18');
    expect(yaml).toContain('hsync_pin: GPIO16');
    expect(yaml).toContain('vsync_pin: GPIO17');
    expect(yaml).toContain('pclk_pin: GPIO21');
    expect(yaml).toContain('red: [GPIO11, GPIO12, GPIO13, GPIO14, GPIO0]');
    expect(yaml).toContain('green: [GPIO8, GPIO20, GPIO3, GPIO46, GPIO9, GPIO10]');
    expect(yaml).toContain('blue: [GPIO4, GPIO5, GPIO6, GPIO7, GPIO15]');
    expect(yaml).toContain('platform: gt911');
    expect(yaml).toContain('sda: GPIO19');
    expect(yaml).toContain('scl:\n      number: GPIO45\n      ignore_strapping_warning: true');
    expect(yaml).toContain('frequency: 100kHz');
    expect(yaml).not.toContain('frequency: 400kHz');
    expect(yaml).toContain('update_interval: 16ms');
    expect(yaml).toContain('calibration:\n      x_min: 0\n      x_max: 480\n      y_min: 0\n      y_max: 480');
    expect(yaml).toContain('transform:\n      swap_xy: false\n      mirror_x: false\n      mirror_y: false');
    expect(yaml).toContain('ESP_LOGI("touch", "x=%d y=%d (raw=%d, %d)", touch.x, touch.y, touch.x_raw, touch.y_raw);');
    expect(yaml).toContain('pin: GPIO38');
    expect(yaml).toContain('id: display_backlight');

    // !secret Wi-Fi, power_save_mode: none, inline Noise API encryption & modern OTA encryption
    expect(yaml).toContain('ssid: !secret wifi_ssid');
    expect(yaml).toContain('password: !secret wifi_password');
    expect(yaml).toContain('power_save_mode: none');
    expect(yaml).not.toContain('fast_connect:');
    expect(yaml).not.toContain('manual_ip:');
    expect(yaml).toContain(`api:\n  encryption:\n    key: "${project.apiEncryptionKey}"`);
    expect(yaml).toContain('ota:\n  - platform: esphome\n    encryption:\n    on_begin:');
    expect(yaml).not.toContain('encryption: {}');
    expect(yaml).not.toContain('api_encryption_key');
    expect(yaml).not.toContain('ota_password');
    expect(yaml).not.toContain('allow_plaintext_upload');

    // Idle sleep + tap-to-wake
    expect(yaml).toContain('timeout: 120s');
    expect(yaml).toContain('lvgl.pause:');
    expect(yaml).toContain('lvgl.is_paused:');
    expect(yaml).toContain('lvgl.resume:');

    // Exact shared pixel geometry (pad_row/pad_column nested inside layout)
    expect(yaml).toContain('height: 36');
    expect(yaml).toContain('pad_all: 12');
    expect(yaml).toContain(
      '            layout:\n              type: GRID\n              pad_row: 8\n              pad_column: 8\n              grid_columns: [108, 108, 108, 108]\n              grid_rows: [99, 99, 99, 99]'
    );
    expect(yaml).toContain('224x99px');
    expect(yaml).toContain('radius: 16');

    // Compile-time Dark LVGL styles, modal backdrop, sliders & header using 0xRRGGBB tokens
    expect(yaml).toContain('id: style_tile');
    expect(yaml).toContain('bg_color: 0x101216');
    expect(yaml).toContain('bg_color: 0x1A1C21');
    expect(yaml).toContain('id: style_tile_active');
    expect(yaml).toContain('bg_color: 0x25231C');
    expect(yaml).toContain('bg_color: 0x06070A');
    expect(yaml).toContain('bg_opa: 68%');
    expect(yaml).toContain('bg_color: 0xF59E0B');
    expect(yaml).toContain('bg_color: 0x0EA5E9');
    expect(yaml).toContain('bg_color: 0x10B981');
    expect(yaml).not.toContain('0xFFFBEB');
    expect(yaml).not.toContain('script:');
    expect(yaml).not.toContain('apply_dark_theme');
    expect(yaml).not.toContain('apply_light_theme');
    expect(yaml).not.toContain('toggle_panel_theme');
    expect(yaml).not.toContain('panel_dark_mode');
    expect(yaml).not.toContain('on_boot:');
    expect(yaml).not.toContain('lvgl.style.update:');

    // Inter font definitions (with GF_Latin_Kernel + extra non-ASCII glyphs) & subsetted MDI glyphs
    expect(yaml).toContain('file: "gfonts://Inter@600"');
    expect(yaml).toContain('id: font_inter_10_semi');
    expect(yaml).toContain('id: font_inter_20_bold');
    expect(yaml).toContain('id: font_inter_24_bold');
    expect(yaml).toContain('- GF_Latin_Kernel');
    expect(yaml).toContain('- "°"');
    expect(yaml).toContain('- "é"');
    expect(yaml).toContain('id: font_mdi_17');
    expect(yaml).toContain('glyphsets: []');
    expect(yaml).toContain('"\\U000F0769" # mdi:ceiling-light');
    expect(yaml).toContain('"\\U000F0335" # mdi:lightbulb');
    expect(yaml).not.toContain('mdi:weather-night');
    expect(yaml).toContain('"\\U000F0156" # mdi:close');
    expect(yaml).toContain('"\\U000F05D6" # mdi:alert-circle-outline');

    // 1x1 Dimmer modal overlay + long_press_time
    expect(yaml).toContain('id: dimmer_modal_backdrop');
    expect(yaml).toContain('id: dimmer_modal_overlay');
    expect(yaml).toContain('long_press_time: 400ms');
    expect(yaml).toContain('lvgl.widget.show: dimmer_modal_backdrop');

    // LVGL slider drag ergonomics & 0% OFF badge handling
    expect(yaml).toContain('ext_click_area: 14');
    expect(yaml).toContain('ext_click_area: 12');
    expect(yaml).toContain('ext_click_area: 6');
    expect(yaml).toContain('adv_hittest: false');
    expect(yaml).toContain(
      'int pct = (int) roundf(x); return pct > 0 ? (std::to_string(pct) + "%") : std::string("OFF");'
    );

    // Credential stripping invariant
    expect(yaml).not.toContain('HA_TOKEN');
    expect(yaml).not.toContain('HA_URL');
    expect(yaml).not.toContain('Bearer ');
  });

  it('omits idle sleep, top header, and HA time when disabled and supports compile-time light theme & custom grids', () => {
    const project = createNewProject({
      name: 'Hallway',
      deviceName: 'hallway-panel',
      cols: 3,
      rows: 5,
      showHeader: false,
      theme: 'light',
      sleepTimeoutSeconds: 0,
    });

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    expect(yaml).not.toContain('on_idle:');
    expect(yaml).not.toContain('lvgl.pause:');
    expect(yaml).not.toContain('lvgl.is_paused:');
    expect(yaml).not.toContain('id: ha_time');
    expect(yaml).not.toContain('id: header_status_dot');
    expect(yaml).toContain('bg_color: 0xF3F4F6');
    expect(yaml).toContain('bg_color: 0xFFFFFF');
    expect(yaml).toContain('bg_color: 0xFFFBEB');
    expect(yaml).toContain('bg_color: 0x0F1115');
    expect(yaml).toContain('bg_opa: 45%');
    expect(yaml).toContain('bg_color: 0xD97706');
    expect(yaml).not.toContain('panel_dark_mode');
    expect(yaml).not.toContain('script:');
    expect(yaml).not.toContain('lvgl.style.update:');
    expect(yaml).toContain('height: 480');
    expect(yaml).toContain('grid_columns: [147, 147, 146]');
    expect(yaml).toContain('grid_rows: [85, 85, 85, 85, 84]');
    expect(yaml).toContain('widgets: []');
    expect(yaml).not.toContain('text_sensor:');
  });

  it('emits two-way Home Assistant bindings, unavailable handling, and deduplicates shared entities', () => {
    const project = createNewProject({
      name: 'Actions & Bindings',
      deviceName: 'actions-panel',
      cols: 4,
      rows: 4,
    });

    project.pages[0].tiles = [
      {
        id: 't-toggle-a',
        type: 'toggle',
        entityId: 'light.porch',
        label: 'Porch A',
        icon: 'mdi:lightbulb',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-toggle-b',
        type: 'toggle',
        entityId: 'light.porch',
        label: 'Porch B',
        icon: 'mdi:lightbulb-outline',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-dimmer',
        type: 'dimmer',
        entityId: 'light.kitchen',
        label: 'Kitchen',
        icon: 'mdi:brightness-6',
        col: 2,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
      },
      {
        id: 't-cover-pos',
        type: 'cover',
        entityId: 'cover.shades',
        label: 'Shades',
        icon: 'mdi:blinds',
        col: 0,
        row: 1,
        colSpan: 2,
        rowSpan: 1,
        options: { supportsPosition: true },
      },
      {
        id: 't-cover-stateless',
        type: 'cover',
        entityId: 'cover.garage',
        label: 'Garage',
        icon: 'mdi:garage-variant',
        col: 2,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: { supportsPosition: false },
      },
      {
        id: 't-scene',
        type: 'action',
        entityId: 'scene.movie_night',
        label: 'Movie',
        icon: 'mdi:palette-outline',
        col: 3,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-script',
        type: 'action',
        entityId: 'script.goodnight',
        label: 'Goodnight',
        icon: 'mdi:script-text-outline',
        col: 0,
        row: 2,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-unbound',
        type: 'toggle',
        label: 'Unbound Tile',
        icon: 'mdi:toggle-switch-outline',
        col: 1,
        row: 2,
        colSpan: 1,
        rowSpan: 1,
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    // Deduplicated entity subscription for light.porch (appears once as a text_sensor entity_id)
    const porchSensorMatches = yaml.match(/entity_id: "light\.porch"\n\s+internal: true/g) ?? [];
    expect(porchSensorMatches).toHaveLength(1);
    expect(yaml).toContain('id: tile_t_toggle_a');
    expect(yaml).toContain('id: tile_t_toggle_b');

    // Home Assistant actions
    expect(yaml).toContain('action: homeassistant.toggle');
    expect(yaml).toContain('action: light.turn_on');
    expect(yaml).toContain("brightness_pct: !lambda 'return std::to_string((int) roundf(x));'");
    expect(yaml).toContain('action: cover.open_cover');
    expect(yaml).toContain('action: cover.stop_cover');
    expect(yaml).toContain('action: cover.close_cover');
    expect(yaml).toContain('action: cover.set_cover_position');
    expect(yaml).toContain("position: !lambda 'return std::to_string((int) roundf(x));'");
    expect(yaml).toContain('action: scene.turn_on');
    expect(yaml).toContain('action: script.turn_on');

    // Two-way attribute sensors & unavailable handling
    expect(yaml).toContain('attribute: brightness');
    expect(yaml).toContain('attribute: current_position');
    expect(yaml).toContain('std::isfinite(x)');
    expect(yaml).toContain('x == "unavailable" || x == "unknown"');
    expect(yaml).toContain('std::string("Unavailable")');
    expect(yaml).toContain('std::string("N/A")');

    // Unbound tile does not emit an empty entity_id subscription
    expect(yaml).not.toContain('entity_id: ""');
  });

  it('emits binary_sensor labels, button.press, automation.trigger, and sensor formatting lambdas', () => {
    const project = createNewProject({
      name: 'Z2M Panel',
      deviceName: 'z2m-panel',
      cols: 4,
      rows: 4,
    });

    project.pages[0].tiles = [
      {
        id: 't-door',
        type: 'sensor',
        entityId: 'binary_sensor.front_door_contact',
        label: 'Front Door',
        icon: 'mdi:door-open',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { deviceClass: 'door' },
      },
      {
        id: 't-button',
        type: 'action',
        entityId: 'button.zigbee2mqtt_bridge_restart',
        label: 'Restart Z2M',
        icon: 'mdi:restart',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-auto',
        type: 'action',
        entityId: 'automation.led_victor_s_office',
        label: 'Office Auto',
        icon: 'mdi:robot-outline',
        col: 2,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't-cost',
        type: 'sensor',
        entityId: 'sensor.0xa4c138994cf0f7dd_energy_cost',
        label: 'Plug B Cost',
        icon: 'mdi:cash',
        col: 3,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { unit: 'BRL', deviceClass: 'monetary' },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    // Binary sensor labels & active icon pill
    expect(yaml).toContain('text: "BINARY"');
    expect(yaml).toContain('std::string("Open")');
    expect(yaml).toContain('std::string("Closed")');
    expect(yaml).toContain('checked: !lambda \'return x == "on";\'');

    // Button press + stateless unknown NOT disabled
    expect(yaml).toContain('action: button.press');
    expect(yaml).toContain('disabled: !lambda \'return x == "unavailable";\'');

    // Automation trigger
    expect(yaml).toContain('action: automation.trigger');
    expect(yaml).toContain('std::string("Automation")');

    // Sensor float & timestamp formatting lambda
    expect(yaml).toContain('strtod(x.c_str(), &end)');
    expect(yaml).toContain('x.substr(11, 5)');
  });

  it('compiles configurable slot options and relative/clock ha_time timestamp tracking across all 5 tile types', () => {
    const project = createNewProject({
      name: 'Timestamp Slots',
      deviceName: 'ts-panel',
      cols: 4,
      rows: 4,
      showHeader: false,
      theme: 'dark',
    });

    project.pages[0].tiles = [
      {
        id: 'ts-toggle',
        type: 'toggle',
        entityId: 'light.porch',
        label: 'Porch',
        icon: 'mdi:lightbulb',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'none',
          subtitleContent: 'last_changed',
          timestampFormat: 'relative',
        },
      },
      {
        id: 'ts-dimmer',
        type: 'dimmer',
        entityId: 'light.kitchen',
        label: 'Kitchen',
        icon: 'mdi:brightness-6',
        col: 1,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
        options: {
          badgeContent: 'last_updated',
          subtitleContent: 'state',
          timestampFormat: 'clock',
        },
      },
      {
        id: 'ts-cover',
        type: 'cover',
        entityId: 'cover.blinds',
        label: 'Blinds',
        icon: 'mdi:blinds',
        col: 3,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          supportsPosition: true,
          badgeContent: 'state',
          subtitleContent: 'last_reported',
          timestampFormat: 'relative',
        },
      },
      {
        id: 'ts-sensor',
        type: 'sensor',
        entityId: 'sensor.temp',
        label: 'Temp',
        icon: 'mdi:thermometer',
        col: 0,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: {
          unit: '°C',
          primaryContent: 'last_changed',
          badgeContent: 'state',
          timestampFormat: 'clock',
        },
      },
      {
        id: 'ts-action',
        type: 'action',
        entityId: 'button.restart_bridge',
        label: 'Restart',
        icon: 'mdi:restart',
        col: 1,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'last_changed',
          subtitleContent: 'none',
          timestampFormat: 'relative',
        },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    // ha_time is emitted even when showHeader is false, without header_clock_label
    expect(yaml).toContain('id: ha_time');
    expect(yaml).not.toContain('id: header_clock_label');
    expect(yaml).toContain('on_time_sync:');
    expect(yaml).toContain('on_time:');

    // Timestamp tracking globals and formatters
    expect(yaml).toContain('type: uint32_t');
    expect(yaml).toContain('Just now');
    expect(yaml).toContain('esphome::ESPTime::from_epoch_local((time_t) ts).strftime("%H:%M")');
    expect(yaml).toContain('lvgl.widget.show: badge_box_ts_toggle');
    expect(yaml).toContain('lvgl.widget.hide: badge_box_ts_toggle');
    expect(yaml).not.toContain('text: "SENSOR"');
  });

  it('supports one-time allow_plaintext_upload migration, !secret key mode, and unencrypted mode', () => {
    const migrationProject = createNewProject({
      name: 'Office',
      deviceName: 'office-victor',
      otaAllowPlaintextUpload: true,
    });
    const migrationYaml = generatePanelYaml(migrationProject);
    assertValidYamlStructure(migrationYaml);
    expect(migrationYaml).toContain(
      `api:\n  encryption:\n    key: "${migrationProject.apiEncryptionKey}"`
    );
    expect(migrationYaml).toContain(
      'ota:\n  - platform: esphome\n    encryption:\n    allow_plaintext_upload: true\n    on_begin:'
    );

    const secretProject = createNewProject({
      name: 'Hallway',
      deviceName: 'hallway-panel',
      apiEncryptionMode: 'secret',
      apiEncryptionSecretName: 'my_panel_noise_key',
    });
    const secretYaml = generatePanelYaml(secretProject);
    assertValidYamlStructure(secretYaml);
    expect(secretYaml).toContain('api:\n  encryption:\n    key: !secret my_panel_noise_key');
    expect(secretYaml).toContain('ota:\n  - platform: esphome\n    encryption:\n    on_begin:');
    expect(secretYaml).not.toContain('allow_plaintext_upload');

    for (const showHeader of [true, false]) {
      const unencryptedProject = createNewProject({
        name: 'Lab Bench',
        deviceName: 'lab-bench',
        showHeader,
        apiEncryptionMode: 'none',
      });
      const unencryptedYaml = generatePanelYaml(unencryptedProject);
      assertValidYamlStructure(unencryptedYaml);
      expect(unencryptedYaml).toContain('api:\n');
      expect(unencryptedYaml).not.toContain('encryption:');
      expect(unencryptedYaml).toContain('ota:\n  - platform: esphome\n    on_begin:');
      expect(unencryptedYaml).not.toContain('allow_plaintext_upload');
    }
  });

  it('emits power_save_mode, optional fast_connect, and manual_ip only when static IPv4 config is complete', () => {
    const staticProject = createNewProject({
      name: 'Hallway',
      deviceName: 'hallway-panel',
      wifiPowerSaveMode: 'light',
      wifiFastConnect: true,
      wifiIpMode: 'static',
      wifiManualIp: {
        staticIp: '192.168.1.50',
        gateway: '192.168.1.1',
        subnet: '255.255.255.0',
        dns1: '1.1.1.1',
      },
    });
    const staticYaml = generatePanelYaml(staticProject);
    assertValidYamlStructure(staticYaml);
    expect(staticYaml).toContain(
      [
        'wifi:',
        '  ssid: !secret wifi_ssid',
        '  password: !secret wifi_password',
        '  power_save_mode: light',
        '  fast_connect: true',
        '  manual_ip:',
        '    static_ip: 192.168.1.50',
        '    gateway: 192.168.1.1',
        '    subnet: 255.255.255.0',
        '    dns1: 1.1.1.1',
      ].join('\n')
    );

    const staticNoDnsProject = createNewProject({
      name: 'Kitchen',
      deviceName: 'kitchen-panel',
      wifiIpMode: 'static',
      wifiManualIp: {
        staticIp: '10.0.0.42',
        gateway: '10.0.0.1',
        subnet: '255.255.255.0',
      },
    });
    const staticNoDnsYaml = generatePanelYaml(staticNoDnsProject);
    assertValidYamlStructure(staticNoDnsYaml);
    expect(staticNoDnsYaml).toContain(
      [
        'wifi:',
        '  ssid: !secret wifi_ssid',
        '  password: !secret wifi_password',
        '  power_save_mode: none',
        '  manual_ip:',
        '    static_ip: 10.0.0.42',
        '    gateway: 10.0.0.1',
        '    subnet: 255.255.255.0',
      ].join('\n')
    );
    expect(staticNoDnsYaml).not.toContain('dns1:');

    const incompleteStaticProject = createNewProject({
      name: 'Bedroom',
      deviceName: 'bedroom-panel',
      wifiIpMode: 'static',
      wifiManualIp: {
        staticIp: '192.168.1.60',
        gateway: '',
        subnet: '255.255.255.0',
      },
    });
    const incompleteYaml = generatePanelYaml(incompleteStaticProject);
    assertValidYamlStructure(incompleteYaml);
    expect(incompleteYaml).toContain('power_save_mode: none');
    expect(incompleteYaml).not.toContain('manual_ip:');
  });

  it('emits FLEX header with pinned entity chips, deduplicated shared entities, single merged sensor block, Wi-Fi, 12h/date, and sleep tap-to-wake', () => {
    const project = createNewProject({
      name: 'Living Room',
      deviceName: 'living-room-panel',
      sleepTimeoutSeconds: 0,
      header: {
        titleMode: 'custom',
        customTitle: 'Lounge',
        apiStatusMode: 'warn_offline',
        items: [
          {
            id: 'hdr-fan',
            type: 'entity',
            entityId: 'switch.patio_fan',
            icon: 'mdi:fan',
            display: 'icon_value',
            tapAction: 'toggle',
          },
          {
            id: 'hdr-scene',
            type: 'entity',
            entityId: 'scene.movie_night',
            icon: 'mdi:television',
            display: 'icon',
            tapAction: 'trigger',
          },
          {
            id: 'hdr-wifi',
            type: 'wifi',
            display: 'percent',
            visibility: 'weak',
          },
          {
            id: 'hdr-sleep',
            type: 'sleep',
            icon: 'mdi:power-sleep',
          },
        ],
      },
    });

    project.pages[0].tiles = [
      {
        id: 'tile-fan',
        type: 'toggle',
        entityId: 'switch.patio_fan',
        label: 'Patio Fan',
        icon: 'mdi:fan',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 'tile-lamp',
        type: 'dimmer',
        entityId: 'light.living_room_lamp',
        label: 'Floor Lamp',
        icon: 'mdi:floor-lamp',
        col: 1,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);

    // FLEX header row + custom title + warn_offline API indicator
    expect(yaml).toContain('type: FLEX');
    expect(yaml).toContain('flex_flow: ROW');
    expect(yaml).toContain('flex_align_cross: CENTER\n              flex_align_track: CENTER');
    expect(yaml).toContain('text: "Lounge"');
    expect(yaml).toContain('pad_top: 0\n      pad_bottom: 0');
    expect(yaml).toContain('id: style_subpill');
    expect(yaml).toMatch(/id: style_subpill[\s\S]*?outline_width: 0\n      shadow_width: 0/);
    expect(yaml).toContain('pad_all: 0');
    expect(yaml).toMatch(/id: header_wifi_box[\s\S]*?pad_all: 0/);
    expect(yaml).toMatch(/id: header_wifi_box[\s\S]*?flex_align_track: CENTER/);
    expect(yaml).toContain('on_client_connected:\n    - lvgl.widget.hide: header_api_warn');
    expect(yaml).toContain('on_client_disconnected:\n    - lvgl.widget.show: header_api_warn');
    expect(yaml).not.toContain('id: header_status_dot');

    // Interactive toggle + trigger header chips
    expect(yaml).toContain('action: homeassistant.toggle');
    expect(yaml).toContain('action: scene.turn_on');

    // switch.patio_fan appears in both header and grid, but subscribes only once in text_sensor
    const fanSubMatches = yaml.match(/id: ha_state_switch_patio_fan\b/g) ?? [];
    expect(fanSubMatches).toHaveLength(1);
    expect(yaml).toContain('id: hdr_chip_hdr_fan');
    expect(yaml).toContain('id: tile_tile_fan');

    // Single merged sensor: block containing both wifi_signal and dimmer brightness attribute
    const sensorHeaderMatches = yaml.match(/^sensor:$/gm) ?? [];
    expect(sensorHeaderMatches).toHaveLength(1);
    expect(yaml).toContain('platform: wifi_signal');
    expect(yaml).toContain('id: panel_wifi_signal');
    expect(yaml).toContain('attribute: brightness');
    expect(yaml).toContain('on_connect:\n    - component.update: panel_wifi_signal');
    expect(yaml).toContain('lvgl.widget.show: header_wifi_box');
    expect(yaml).toContain('lvgl.widget.hide: header_wifi_box');

    // Sleep button enables touch tap-to-wake even when sleepTimeoutSeconds is 0, and ha_time is omitted when no time/timestamp items exist
    expect(yaml).toContain('- light.turn_off: display_backlight');
    expect(yaml).toContain('- lvgl.pause:');
    expect(yaml).toContain('on_release:\n      - if:\n          condition:\n            lvgl.is_paused:');
    expect(yaml).not.toContain('id: ha_time');

    // Verify 12h clock + date strftime and wifi_signal with zero HA entities
    const timeProject = createNewProject({
      name: 'Clock Panel',
      deviceName: 'clock-panel',
      header: {
        apiStatusMode: 'none',
        items: [
          { id: 'hdr-wifi', type: 'wifi', display: 'dbm' },
          { id: 'hdr-date', type: 'date', format: 'numeric', showIcon: true },
          { id: 'hdr-clock', type: 'clock', format: '12h' },
        ],
      },
    });
    const timeYaml = generatePanelYaml(timeProject);
    assertValidYamlStructure(timeYaml);
    expect(timeYaml).toContain('id: ha_time');
    expect(timeYaml).toContain('now.strftime("%I:%M %p")');
    expect(timeYaml).toContain('now.strftime("%d/%m")');
    expect(timeYaml).toContain('platform: wifi_signal');
    expect(timeYaml).not.toContain('on_client_connected:');
    expect(timeYaml).not.toContain('text_sensor:');
  });

  it('emits multi-page navigation, swipe gestures, and synced headers', () => {
    const project = createNewProject({
      name: 'Villa',
      deviceName: 'villa-panel',
    });
    project.pages = [
      {
        id: 'p1',
        name: 'Living',
        tiles: [
          {
            id: 't-nav-p2',
            type: 'page_nav',
            label: 'Climate Page',
            icon: 'mdi:view-grid-outline',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { pageNavDirection: 'target', targetPageId: 'p2' },
          },
        ],
      },
      {
        id: 'p2',
        name: 'Climate',
        tiles: [
          {
            id: 't-nav-next',
            type: 'page_nav',
            label: 'Next',
            icon: 'mdi:arrow-right',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { pageNavDirection: 'next' },
          },
        ],
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);
    expect(yaml).toContain('page_wrap: true');
    expect(yaml).toContain('on_swipe_left:');
    expect(yaml).toContain('on_swipe_right:');
    expect(yaml).toContain('lvgl.page.next:');
    expect(yaml).toContain('lvgl.page.previous:');
    expect(yaml).toContain('lvgl.page.show:');
  });

  it('emits climate 1x1 modal, 2x1 steppers, 2x2 arc, and single merged sensor block', () => {
    const project = createNewProject({
      name: 'Thermostat Test',
      deviceName: 'thermostat-test',
    });
    project.pages[0].tiles = [
      {
        id: 't-clim-1',
        type: 'climate',
        entityId: 'climate.living_room_thermostat',
        label: 'Living Room',
        icon: 'mdi:thermostat',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { minTemp: 16, maxTemp: 28, tempStep: 0.5, unit: '°C' },
      },
      {
        id: 't-clim-2',
        type: 'climate',
        entityId: 'climate.living_room_thermostat',
        label: 'Desk HVAC',
        icon: 'mdi:thermostat',
        col: 1,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
        options: { minTemp: 16, maxTemp: 28, tempStep: 0.5, unit: '°C' },
      },
      {
        id: 't-clim-3',
        type: 'climate',
        entityId: 'climate.bedroom_thermostat',
        label: 'Master',
        icon: 'mdi:thermostat',
        col: 0,
        row: 1,
        colSpan: 2,
        rowSpan: 2,
        options: { minTemp: 16, maxTemp: 30, tempStep: 0.5, unit: '°C' },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);
    expect(yaml.match(/^sensor:$/gm) ?? []).toHaveLength(1);
    expect(yaml).toContain('id: climate_modal_backdrop');
    expect(yaml).toContain('- arc:');
    expect(yaml).toContain('action: climate.set_temperature');
    expect(yaml).toContain('action: climate.set_hvac_mode');
    expect(yaml).toContain('attribute: current_temperature');
    expect(yaml).toContain('attribute: temperature');
  });

  it('emits Kelvin color_temp_kelvin data and RGB data_template on extended dimmers', () => {
    const project = createNewProject({
      name: 'RGB Studio',
      deviceName: 'rgb-studio',
    });
    project.pages[0].tiles = [
      {
        id: 't-rgb',
        type: 'dimmer',
        entityId: 'light.studio_rgb_strip',
        label: 'Studio Strip',
        icon: 'mdi:led-strip-variant',
        col: 0,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
        options: { supportsColorTemp: true, supportsRgb: true, minKelvin: 2200, maxKelvin: 6500 },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);
    expect(yaml).toContain('id: dimmer_modal_ct_group');
    expect(yaml).toContain('id: dimmer_modal_rgb_group');
    expect(yaml).toContain('color_temp_kelvin:');
    expect(yaml).toContain('data_template:');
    expect(yaml).toContain('rgb_color: "{{ [255, 166, 87] }}"');
    expect(yaml).toContain('attribute: color_temp_kelvin');
    expect(yaml).toContain('lv_slider_set_range(id(dimmer_modal_ct_slider), 2200, 6500);');
  });

  it('emits fan, lock hold/pin safety with substitutions, media, and sensor gauges/thresholds', () => {
    const project = createNewProject({
      name: 'Full House',
      deviceName: 'full-house',
    });
    project.pages[0].tiles = [
      {
        id: 't-fan',
        type: 'fan',
        entityId: 'fan.bedroom_ceiling_fan',
        label: 'Ceiling Fan',
        icon: 'mdi:fan',
        col: 0,
        row: 0,
        colSpan: 2,
        rowSpan: 2,
        options: { supportsSpeed: true, supportsOscillate: true, presetModes: ['auto', 'sleep'] },
      },
      {
        id: 't-lock',
        type: 'lock',
        entityId: 'lock.front_door_deadbolt',
        label: 'Front Door',
        icon: 'mdi:lock',
        col: 2,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { safetyMode: 'pin' },
      },
      {
        id: 't-garage',
        type: 'cover',
        entityId: 'cover.double_garage_door',
        label: 'Garage',
        icon: 'mdi:garage-variant',
        col: 3,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { supportsPosition: false, safetyMode: 'hold' },
      },
      {
        id: 't-media',
        type: 'media',
        entityId: 'media_player.living_room_speaker',
        label: 'Speaker',
        icon: 'mdi:speaker',
        col: 0,
        row: 2,
        colSpan: 2,
        rowSpan: 2,
      },
      {
        id: 't-co2',
        type: 'sensor',
        entityId: 'sensor.office_co2',
        label: 'CO2',
        icon: 'mdi:molecule-co2',
        col: 2,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: {
          unit: 'ppm',
          gaugeType: 'bar',
          gaugeMin: 400,
          gaugeMax: 2000,
          thresholdDirection: 'above',
          warnThreshold: 800,
          critThreshold: 1000,
        },
      },
      {
        id: 't-bat',
        type: 'sensor',
        entityId: 'sensor.front_door_battery',
        label: 'Battery',
        icon: 'mdi:battery',
        col: 3,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: {
          unit: '%',
          gaugeType: 'arc',
          gaugeMin: 0,
          gaugeMax: 100,
        },
      },
      {
        id: 't-door',
        type: 'sensor',
        entityId: 'binary_sensor.front_door_contact',
        label: 'Entry',
        icon: 'mdi:door-open',
        col: 2,
        row: 2,
        colSpan: 1,
        rowSpan: 1,
        options: { deviceClass: 'door', highlightActiveAlert: true },
      },
    ];

    const yaml = generatePanelYaml(project);
    assertValidYamlStructure(yaml);
    expect(yaml).toContain('substitutions:\n  panel_pin: !secret panel_pin');
    expect(yaml).toContain('id: pin_modal_backdrop');
    expect(yaml).toContain('lambda: \'return id(pin_entry_buffer) == "${panel_pin}";\'');
    expect(yaml).toContain('action: fan.set_percentage');
    expect(yaml).toContain('action: fan.oscillate');
    expect(yaml).toContain('action: fan.set_preset_mode');
    expect(yaml).toContain('action: lock.unlock');
    expect(yaml).toContain('action: media_player.volume_set');
    expect(yaml).toContain('- bar:');
    expect(yaml).toContain('- arc:');
    expect(yaml).toContain('lvgl.bar.update:');
    expect(yaml).toContain('lvgl.arc.update:');
    expect(yaml).toContain('attribute: media_title');
    expect(yaml.match(/^sensor:$/gm) ?? []).toHaveLength(1);
  });
});
