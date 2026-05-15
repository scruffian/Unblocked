# Unblocked

Drag and rotate any Gutenberg block without breaking the document flow. Pixel perfect designs at your fingertips.

<p align="center">
  <img src="assets/banner.svg" alt="Unblocked banner" width="100%" />
</p>

## ⚠️ Warning

**This is an experimental tool. Use it at your own risk and test thoroughly before shipping to production.**

Before you reach for it, be aware of the following:

- **Responsive breakage.** Positions are stored as absolute pixel offsets. They do not reflow on smaller screens or different viewports, so layouts that look right on the desktop editor can break on mobile.
- **Accessibility and reading order.** Once a block is moved, its visual position no longer matches its position in the DOM. This affects screen readers, keyboard navigation, and tab order.
- **Overlapping content.** Nothing prevents a transformed block from covering surrounding content, including interactive elements. Check for collisions manually.
- **Theme and style drift.** The frontend rendering depends on the active theme's styles. Switching themes — or even tweaking spacing in the current theme — can shift the anchor point and move blocks out of place.
- **Early stage.** The plugin is in active development. Expect bugs, breaking changes, and rough edges.

## What it does

Scruffian Drag and Rotate Blocks (released on WordPress.org under that name; this repo is called Unblocked because it's funnier) adds a per-block toggle to the WordPress block editor. When a block is "unblocked", you can drag and rotate it anywhere on the canvas, while the document keeps a placeholder for it in flow. The transform is applied via CSS `transform: translate() rotate()` — never baked into the saved markup — so:

- The block keeps its natural box and every CSS layout rule (flex / grid / aligned / theme styles) continues to apply.
- Saved post HTML stays canonical, so block validation can never drift.
- Disabling the plugin leaves clean output behind — no orphaned styles or wrappers.

## How to use it

Each selected block gets two independent controls.

1. **Toolbar button** (the four-arrow move icon). Pressing it puts the block into *editing mode* — a transparent overlay covers the block, four corner handles appear for rotation, and the cursor turns into a move icon. Click and drag to translate; drag a corner to rotate around the block's centre. While editing is active, text editing is suppressed so you don't type into the block while moving it.

2. **Inspector toggle**, in the *Unblocked* panel under Block → Styles. Toggling it on enables the feature for that block and reveals X / Y / Rotation sliders for fine-grained and keyboard control. Toggling it off clears the position and rotation values back to zero.

When a block is unblocked and selected, a light-blue dashed rectangle marks the spot the document still reserves for it in flow.

## Installation

1. Download or clone this repository into `wp-content/plugins/scruffian-drag-and-rotate-blocks` on your WordPress install.
2. Activate **Scruffian Drag and Rotate Blocks** from the Plugins screen.

That's it. The toolbar button and inspector panel show up on every block automatically.

## Requirements

- WordPress 6.4 or later
- PHP 7.4 or later

## Development

The plugin is plain PHP + JavaScript — no build step. Files of interest:

| File           | Purpose                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------- |
| `scruffian-drag-and-rotate-blocks.php` | Plugin bootstrap, asset enqueue, and the `render_block` filter that injects the runtime transform style. |
| `editor.js`    | Editor-only logic: attribute registration, toolbar/inspector controls, drag and rotate handlers, overlay portals. |
| `style.css`    | Loaded into both the editor canvas and the frontend (handle/overlay rules — handles never render on the frontend, the selectors simply don't match). |
| `editor.css`   | Editor-only styles (parent doc, not iframe).                                              |

## License

GPL-2.0-or-later. See the plugin header in `scruffian-drag-and-rotate-blocks.php`.
