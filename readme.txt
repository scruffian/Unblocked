=== Scruffian Drag and Rotate Blocks ===
Contributors: scruffian
Tags: gutenberg, blocks, drag, rotate, layout
Requires at least: 6.4
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 0.5.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Drag, rotate, and freely position any Gutenberg block — without breaking the document flow.

== Description ==

Scruffian Drag and Rotate Blocks adds a per-block toggle to the WordPress block editor. When you "unblock" a block you can drag and rotate it anywhere on the canvas, while the document keeps a placeholder for it in flow.

The transform is applied via CSS `transform: translate() rotate()` — never baked into the saved markup. So:

* The block keeps its natural box and every CSS layout rule (flex / grid / aligned / theme styles) continues to apply.
* Saved post HTML stays canonical, so block validation can never drift.
* Disabling the plugin leaves clean output behind — no orphaned styles or wrappers.

= How to use =

Each selected block gets two independent controls:

1. **Toolbar button** (the four-arrow move icon). Press it to enter *editing mode*: an overlay covers the block, four corner rotation handles appear, and the cursor becomes a move icon. Click and drag anywhere on the overlay to translate; drag a corner to rotate around the block's centre. Editing state is transient — it resets on reload.
2. **Inspector toggle**, in the *Unblocked* panel under Block → Styles. Toggle it on to enable the feature for that block and reveal X / Y / Rotation sliders. Toggling it off clears the position values back to zero.

When a block is unblocked and selected, a light-blue dashed rectangle marks the spot the document still reserves for it.

== Installation ==

1. Upload the plugin folder to `/wp-content/plugins/`, or install through the WordPress Plugins screen directly.
2. Activate the plugin through the Plugins screen.
3. Open any post or page in the block editor — the toolbar button and inspector panel appear on every block.

== Frequently Asked Questions ==

= Does this change my saved post HTML? =

No. The transform is injected at render time by a `render_block` filter — it never touches saved markup. If you deactivate the plugin, every post still validates and renders cleanly without it.

= Will it break theme layout? =

No, by design. The block keeps its in-flow box; only the visual position is shifted via CSS transform. Flex, grid, alignments, and theme spacing rules all continue to apply.

= Does it work with any block? =

Yes. The plugin registers `unblocked`, `positionX`, `positionY`, and `positionRotation` attributes on every registered block type.

= Is it accessible? =

Drag and rotate gestures are mouse-only. The inspector sliders cover positioning for keyboard users.

== Screenshots ==

1. Per-block toolbar button (the four-arrow icon) and inspector panel.
2. Selected unblocked block, rotated, with the in-flow placeholder visible behind it and rotation handles at each corner.

== Changelog ==

= 0.5.0 =
* Initial public release.
* Per-block toggle in the Block toolbar and inspector.
* Drag-to-translate via the block overlay; rotate from any corner handle.
* In-flow base overlay marks the block's reserved position while it's displaced.
* Transforms persist purely via attributes; saved markup remains canonical.

== Upgrade Notice ==

= 0.5.0 =
First public release.
