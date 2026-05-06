<?php
/**
 * Plugin Name: Unblocked
 * Description: Per-block toggle to drag, rotate, and freely position any Gutenberg block via CSS transform — while preserving the document flow.
 * Version: 0.5.0
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * Author: Ben Dwyer
 * License: GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: unblocked
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'UNBLOCKED_PLUGIN_URL', plugin_dir_url( __FILE__ ) );
define( 'UNBLOCKED_VERSION', '0.5.0' );

/**
 * Enqueue editor assets.
 */
function unblocked_enqueue_editor_assets() {
	wp_enqueue_script(
		'unblocked-editor',
		UNBLOCKED_PLUGIN_URL . 'editor.js',
		array(
			'wp-blocks',
			'wp-element',
			'wp-hooks',
			'wp-compose',
			'wp-block-editor',
			'wp-components',
			'wp-i18n',
			'wp-data',
		),
		UNBLOCKED_VERSION,
		true
	);

	wp_enqueue_style(
		'unblocked-editor',
		UNBLOCKED_PLUGIN_URL . 'editor.css',
		array(),
		UNBLOCKED_VERSION
	);
}
add_action( 'enqueue_block_editor_assets', 'unblocked_enqueue_editor_assets' );

/**
 * Enqueue frontend styles.
 */
function unblocked_enqueue_frontend_assets() {
	wp_enqueue_style(
		'unblocked-style',
		UNBLOCKED_PLUGIN_URL . 'style.css',
		array(),
		UNBLOCKED_VERSION
	);
}
add_action( 'wp_enqueue_scripts', 'unblocked_enqueue_frontend_assets' );

/**
 * Ensure the frontend stylesheet is also loaded in the editor iframe so handle
 * rules take effect inside the canvas.
 */
add_action( 'enqueue_block_assets', 'unblocked_enqueue_frontend_assets' );

/**
 * Build the transform declarations for a positioned block.
 *
 * Translate then rotate, around center: screen-space mouse delta maps 1:1 to
 * translate delta, and rotation pivots around the block's visual center.
 *
 * @param array $attrs Block attributes.
 * @return string Style declarations terminated with a trailing semicolon, or '' when no offset.
 */
function unblocked_build_style( array $attrs ): string {
	$x = isset( $attrs['positionX'] ) ? (float) $attrs['positionX'] : 0;
	$y = isset( $attrs['positionY'] ) ? (float) $attrs['positionY'] : 0;
	$r = isset( $attrs['positionRotation'] ) ? (float) $attrs['positionRotation'] : 0;

	if ( 0.0 === $x && 0.0 === $y && 0.0 === $r ) {
		return '';
	}

	$transform = 'translate(' . $x . 'px,' . $y . 'px)';
	if ( 0.0 !== $r ) {
		$transform .= ' rotate(' . $r . 'deg)';
	}

	return 'transform:' . $transform . ';transform-origin:center center;';
}

/**
 * Inject the transform style on every positioned block at render time.
 *
 * Saved markup is intentionally untouched — this filter is the only place the
 * transform ever lands on output, so block validation can't drift and
 * deactivating the plugin leaves clean HTML behind.
 */
function unblocked_render_block( string $block_content, array $block ): string {
	if ( ! isset( $block['attrs'] ) || ! is_array( $block['attrs'] ) ) {
		return $block_content;
	}
	// `unblocked` is the per-block master switch — defer to it so a
	// stale or hand-edited positionX/Y/Rotation never leaks a transform
	// onto a block whose feature is disabled.
	if ( empty( $block['attrs']['unblocked'] ) ) {
		return $block_content;
	}
	$style = unblocked_build_style( $block['attrs'] );
	if ( '' === $style ) {
		return $block_content;
	}
	if ( '' === trim( $block_content ) ) {
		return $block_content;
	}

	$processor = new WP_HTML_Tag_Processor( $block_content );
	if ( ! $processor->next_tag() ) {
		return $block_content;
	}

	$existing_class = $processor->get_attribute( 'class' );
	$existing_class = is_string( $existing_class ) ? $existing_class : '';
	$existing_style = $processor->get_attribute( 'style' );
	$existing_style = is_string( $existing_style ) ? rtrim( trim( $existing_style ), ';' ) : '';
	$merged_style   = '' === $existing_style ? $style : $existing_style . ';' . $style;
	$processor->set_attribute( 'style', $merged_style );
	$processor->set_attribute( 'class', trim( $existing_class . ' unblocked-positioned' ) );

	return $processor->get_updated_html();
}
add_filter( 'render_block', 'unblocked_render_block', 10, 2 );
