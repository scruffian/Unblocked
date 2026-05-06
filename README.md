# Unblocked

Drag, rotate, and freely position any Gutenberg block — without breaking the document flow.

<p align="center">
  <img src="assets/banner.svg" alt="Unblocked banner" width="100%" />
</p>

## What it does

Unblocked adds a per-block toggle to the WordPress block editor. When you "unblock" a block you can drag and rotate it anywhere on the canvas, while the document keeps a placeholder for it in flow. The transform is applied via CSS `transform: translate() rotate()` — never baked into the saved markup — so:

- The block keeps its natural box and every CSS layout rule (flex / grid / aligned / theme styles) continues to apply.
- Saved post HTML stays canonical, so block validation can never drift.
- Disabling the plugin leaves clean output behind — no orphaned styles or wrappers.

## How to use it

Each selected block gets two independent controls.

1. **Toolbar button** (the four-arrow move icon). Pressing it puts the block into *editing mode* — a transparent overlay covers the block, four corner handles appear for rotation, and the cursor turns into a move icon. Click anywhere on the overlay and drag to translate; drag a corner to rotate around the block's centre. While editing is active, text editing is suppressed so you don't type into the block while moving it. Editing state resets when you reload the editor.

2. **Inspector toggle**, in the *Unblocked* panel under Block → Styles. Toggling it on enables the feature for that block and reveals X / Y / Rotation sliders for fine-grained control. Toggling it off clears the position and rotation values back to zero — the toggle is the single source of truth for "this block uses unblocked positioning". Pressing the toolbar button while the inspector toggle is off will turn it on for you (one-way: toggling editing back off doesn't disable the inspector).

When a block is unblocked and selected, a light-blue dashed rectangle marks the spot the document still reserves for it in flow.

## Installation

1. Download or clone this repository into `wp-content/plugins/unblocked` on your WordPress install.
2. Activate **Unblocked** from the Plugins screen.

That's it. The toolbar button and inspector panel show up on every block automatically.

## Requirements

- WordPress 6.4 or later
- PHP 7.4 or later

## Development

The plugin is plain PHP + JavaScript — no build step. Files of interest:

| File           | Purpose                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------- |
| `unblocked.php` | Plugin bootstrap, asset enqueue, and the `render_block` filter that injects the runtime transform style. |
| `editor.js`    | Editor-only logic: attribute registration, toolbar/inspector controls, drag and rotate handlers, overlay portals. |
| `style.css`    | Loaded into both the editor canvas and the frontend (handle/overlay rules — handles never render on the frontend, the selectors simply don't match). |
| `editor.css`   | Editor-only styles (parent doc, not iframe).                                              |

## License

GPL-2.0-or-later. See the plugin header in `unblocked.php`.
