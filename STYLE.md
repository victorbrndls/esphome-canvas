# ESPHome Canvas UI & Copy Style Guide

This guide defines the visual system, copywriting tone, and quality guardrails for **ESPHome Canvas**. All starter, onboarding, marketing/explainer, and light-shell modal changes must follow this specification.

---

## 1. Two-Environment Architecture

ESPHome Canvas intentionally separates its **Starter / Onboarding Shell** from the **Canvas Studio Workspace**:

| Surface | Palette & Role | Where Used |
| --- | --- | --- |
| **Product & Onboarding Shell (`.stitch-shell`)** | Light architectural stone-gray canvas (`#d9d9d9`), layered matte cards (`#e5e7ea`, `#f2f3f5`), obsidian ink (`#07060c`), crisp hairlines (`rgba(7, 6, 12, 0.14)`). | `StartScreen.tsx`, `NewProjectModal.tsx`, `InteractiveHeroPanel.tsx` outer chrome, `HaConnectionErrorCard.tsx` (`appearance="light"`). |
| **Canvas Studio (`.stitch-dark-shell`)** | Floating dark Stitch bento studio (`#090a0d` ground, `.stitch-bench-grid` drafting bench `#0c0e13`, `#12141a` rounded-`[22px]` side panes, `#191c24` elevated controls, `#0b0c10` sunken wells) so the simulated 480×480 display bezel stays focal in both Dark and Light LVGL modes. | `CanvasEditor.tsx`, `CatalogSidebar.tsx`, `RightSidebar.tsx`, `CanvasStage.tsx`, `HaConnectionErrorCard.tsx` (`appearance="dark"`). |
| **1:1 LVGL Panel Tokens (`src/tokens/designTokens.ts`)** | Exact compile-time Dark (`#101216`) and Light (`#F3F4F6`) panel colors, `GEOMETRY_TOKENS`, `INTER_FONT_TOKENS`, and `MDI_FONT_TOKENS`. | `TileCard.tsx`, `DimmerModal.tsx`, `yamlGenerator.ts`. **Never modify hardware tokens for web decoration—they govern 1:1 firmware parity.** |

---

## 2. Visual Tokens (`.stitch-shell` in `src/index.css`)

### Color & Surface Hierarchy
- **Page Ground (`--stitch-bg`)**: `#d9d9d9` — calm, neutral stone-gray backdrop.
- **Primary Container Cards (`--stitch-container`)**: `#e5e7ea` (`rounded-[24px]`). Use for top-level section cards, board registry panels, and simulator frames.
- **Elevated Inner Surfaces (`--stitch-elevated`)**: `#f2f3f5` (`rounded-[16px]` to `rounded-[20px]`, or `rounded-full` for pills/inputs). Use for project cards, workflow timeline cards, form fields, and spec chips.
- **Primary Ink (`--stitch-fg`)**: `#07060c`.
- **Muted Copy (`--stitch-muted`)**: `rgba(7, 6, 12, 0.62)`.
- **Eyebrows (`--stitch-eyebrow`)**: `rgba(7, 6, 12, 0.78)`.
- **Hairline Borders (`--stitch-border`)**: `rgba(7, 6, 12, 0.14)` (`border-[#07060c]/12`–`/15`).
- **Technical Accent (`--stitch-accent`)**: `#4f44e1` (focus rings, live simulator indicators, reset links—use sparingly).
- **Code / YAML Frames**: `#0a0a0c` (`rounded-[16px]`, `border border-white/10`) with `#aef5ed` / `zinc-200` monospace text so YAML and CLI snippets stay high-contrast.

### Signature Surfaces & Controls
- **Floating Frosted Top Bar (`.stitch-glass-pill`)**: `rounded-full`, `rgba(247, 247, 250, 0.86)`, `1px solid rgba(255, 255, 255, 0.78)`, `backdrop-filter: blur(18px) saturate(1.3)`.
- **Primary Action CTA (`.stitch-cta-glow`)**: Capsule (`9999px`) with soft pastel mint-cyan / lavender / warm-cream radial gradient and `#07060c` ink. Reserve `.stitch-cta-glow` strictly for the primary action in a view (`New panel project`, modal primary advance/create button)—never stack multiple glowing buttons side by side.
- **Secondary & Tertiary Actions**:
  - High-contrast solid pill: `bg-[#07060c] text-[#f2f3f5] rounded-full`
  - Elevated pill: `bg-[#f2f3f5] border border-[#07060c]/15 text-[#07060c] rounded-full`
  - Technical outline badge (`.stitch-outline-tag`): `1px solid #07060c`, uppercase monospace, `9999px` radius.
- **Footer Wash (`.stitch-footer-aurora`)**: Subtle bottom pastel tint fading cleanly from `#d9d9d9`.

---

## 2B. Dark Studio Tokens (`.stitch-dark-shell` in `src/index.css`)

The editor workspace uses a floating dark bento layout framed in `10px` (`gap-2.5 p-2.5`) channels over obsidian `#090a0d`:

- **Studio Ground (`--stitch-dark-bg`)**: `#090a0d`.
- **Floating Bento Panes (`--stitch-dark-container`)**: `#12141a` with `rounded-[22px]` (`rounded-full` for the floating top bar) and `border-white/[0.09]` hairlines.
- **Drafting Bench (`.stitch-bench-grid`)**: `#0c0e13` with a `1px` architectural dot grid (`20px × 20px`, `rgba(255, 255, 255, 0.065)`) behind the `#16181f` hardware bezel (`rounded-[28px]`, `border-white/[0.11]`).
- **Elevated Controls (`--stitch-dark-elevated`)**: `#191c24` / `#181b22` (`rounded-full` for pills/buttons, `rounded-[16px]` to `rounded-[18px]` for catalog cards and inspector sections).
- **Sunken Input Wells & Tracks (`--stitch-dark-sunken`)**: `#0b0c10` (`rounded-full` for search & segmented tracks, `rounded-xl` for inspector inputs/selects).
- **Color Discipline**:
  - Active segmented tabs (`Inspector` / `Live YAML`, `Edit` / `Simulate`, `Dark` / `Light`, mode toggles), active domain filters, and selected tile size cards use inverted Stitch monochrome (`bg-[#f2f3f5] text-[#07060c]`) so studio chrome never competes with LVGL tile state colors (`amber`, `sky`, `indigo`).
  - Reserve `.stitch-cta-glow` strictly for the single primary top-bar export CTA (`Export ZIP`).
  - Use subtle dark-mode technical indigo (`#7c74ff`, `--stitch-dark-accent`) exclusively for focus rings, the left-sidebar resize guide, and the Edit-mode tile selection ring (`TileCard.tsx`).
- **Live YAML Frame**: `#08090c` (`rounded-[16px]`, `border-white/10`) with `.stitch-mono` (`#d9f7f3`) code text.

---

## 3. Typography Rules

- **Sans / Display (`--font-stitch-sans`)**: `'Google Sans Flex', 'Inter', system-ui, sans-serif`
  - **Headings (`h1`, `h2`, `h3`)**: Use **regular weight `400`** (`font-normal`) with tight negative letter-spacing (`tracking-[-0.02em]` to `tracking-[-0.025em]`) and tight line-height (`1.05`–`1.15`). Avoid heavy `font-bold` / `font-extrabold` SaaS shouting.
  - **Card titles & interactive controls**: `font-medium` (`500`).
- **Monospace / Technical Labels (`--font-stitch-mono`, `.stitch-mono`)**: `'Google Sans Code', ui-monospace, monospace`
  - Use for uppercase eyebrows, step indices (`STEP 01 · ...`), pixel resolutions (`480×480`), `.local` hostnames, entity domain pills, and `READY` / `PLANNED` board tags.
  - Standard eyebrow treatment: `text-[11px]` or `text-xs`, `uppercase`, `tracking-[0.12em]` to `tracking-[0.16em]`.

---

## 4. Product Framing & Copywriting (Tessera Principles)

1. **Plain English over technical plumbing**: Lead with what the hardware does in a room (*"Turn an ESP32 touch screen into a dedicated Home Assistant wall panel"*), not internal rendering pipelines.
2. **Explain interactions concretely**: Describe real gestures and physical behavior (*"1×1 tiles toggle on tap and open brightness presets on hold. Wider tiles add an inline slider."*).
3. **Say each fact once per view**: Explain local storage, zero-backend execution, and excluded credentials where they belong once—do not repeat the same pitch across every eyebrow, empty state, code caption, and modal header.
4. **One job per UI element**: Keep button labels to 1–3 words (Verb + Noun), empty states to 1 short sentence plus 1 action, and helper text to 1 concise sentence without repeating raw YAML keys unless the user needs them.
5. **Stay factual to the codebase**: Only list boards, tile types, and capabilities that actually exist in `src/data/boards.ts`, `src/utils/tileCatalog.ts`, and `src/utils/yamlGenerator.ts`. Clearly distinguish `READY` boards from `PLANNED` ones.

---

## 5. Anti-"AI Slop" Checklist (Never Do These)

- **No dark-mode neon purple/blue glow blobs**, abstract particle networks, or floating 3D clay shapes.
- **No hype icons or badges**: Never use sparkle icons (`✨`, `mdiCreation`), rocket emojis (`🚀`), or `"Introducing v2.0"` pills.
- **No AI copy clichés**: Ban words like *"empower"*, *"seamless"*, *"unlock"*, *"revolutionize"*, *"next-gen"*, or *"at the speed of thought"*.
- **No em-dash clause stuffing or slogan triads**: Split long sentences or cut trailing qualifiers instead of gluing clauses with `—`. Avoid three-fragment slogans (*"Your home. Your browser. All local."*).
- **No spec, YAML, or HTTP plumbing in labels/errors**: Write user-facing labels (*"Brightness"*, *"Simulate offline"*, *"Paste access token"*), not implementation terms (*"Hold dimmer modal"*, *"Unavailable Fault"*, *"Bearer token"*, *"emit manual_ip"*).
- **No filler adverbs or courtesies**: Cut *"Please"*, *"It looks like"*, *"cleanly"*, *"completely"*, *"automatically"*, and *"strictly"* from UI copy.
- **No fake social proof or fabricated metrics**: Never invent user counts, testimonial quotes, or partner logo marquees.
- **No generic placeholder mockups**: Show actual working components (`InteractiveHeroPanel` using `TileCard` + `usePanelSimulation`) and real ESPHome YAML excerpts.
- **Keep `CanvasEditor` dark**: Do not force `.stitch-shell` light backgrounds onto `CanvasEditor.tsx` without an explicit architectural decision; the dark `#0b0c0f` bench keeps the simulated 480×480 hardware screen legible.
