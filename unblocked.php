<?php
/**
 * Plugin Name: Unblocked
 * Description: Adds drag, resize, and rotate controls for absolutely positioning any block in the editor. Styles persist on the frontend.
 * Version: 0.1.0
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * Author: Ben Dwyer
 * License: GPL-2.0-or-later
 * Text Domain: unblocked
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'UNBLOCKED_PLUGIN_FILE', __FILE__ );
define( 'UNBLOCKED_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'UNBLOCKED_PLUGIN_URL', plugin_dir_url( __FILE__ ) );
define( 'UNBLOCKED_VERSION', '0.1.0' );

/**
 * Enqueue editor assets.
 */
function unblocked_enqueue_editor_assets() {
	wp_enqueue_script(
		'unblocked-editor',
		UNBLOCKED_PLUGIN_URL . 'editor.js',
		array( 'wp-blocks', 'wp-element', 'wp-hooks', 'wp-compose', 'wp-block-editor', 'wp-components', 'wp-i18n', 'wp-data' ),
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
 * Ensure the frontend stylesheet is also loaded in the editor so parent
 * containers gain position: relative when they host a positioned child.
 */
add_action( 'enqueue_block_assets', 'unblocked_enqueue_frontend_assets' );

/**
 * Build the inline style declarations for an absolutely-positioned block.
 *
 * @param array $attrs Block attributes.
 * @return string Style declarations (no leading/trailing whitespace).
 */
function unblocked_build_style( array $attrs ): string {
	$x = isset( $attrs['positionX'] ) ? (float) $attrs['positionX'] : 0;
	$y = isset( $attrs['positionY'] ) ? (float) $attrs['positionY'] : 0;
	$r = isset( $attrs['positionRotation'] ) ? (float) $attrs['positionRotation'] : 0;

	$declarations = array(
		'position:absolute',
		'left:' . $x . 'px',
		'top:' . $y . 'px',
	);

	if ( ! empty( $attrs['positionWidth'] ) ) {
		$declarations[] = 'width:' . (float) $attrs['positionWidth'] . 'px';
	}
	if ( ! empty( $attrs['positionHeight'] ) ) {
		$declarations[] = 'height:' . (float) $attrs['positionHeight'] . 'px';
	}
	if ( 0.0 !== (float) $r ) {
		$declarations[] = 'transform:rotate(' . $r . 'deg)';
		$declarations[] = 'transform-origin:center center';
	}

	return implode( ';', $declarations ) . ';';
}

/**
 * Inject the position style and class on the frontend for dynamic blocks.
 *
 * Static blocks already carry the inline style because `blocks.getSaveContent.extraProps`
 * writes it into saved markup at authoring time. We still run for all blocks so that
 * classes and styles stay consistent if a block transitions from static to dynamic.
 */
function unblocked_render_block( string $block_content, array $block ): string {
	if ( empty( $block['attrs']['absolutePosition'] ) ) {
		return $block_content;
	}
	if ( '' === trim( $block_content ) ) {
		return $block_content;
	}

	$style = unblocked_build_style( $block['attrs'] );

	$processor = new WP_HTML_Tag_Processor( $block_content );
	if ( ! $processor->next_tag() ) {
		return $block_content;
	}

	// Static blocks already carry the style + class via blocks.getSaveContent.extraProps.
	// Re-injecting would duplicate declarations, so bail when the marker class is present.
	$existing_class = $processor->get_attribute( 'class' );
	$existing_class = is_string( $existing_class ) ? $existing_class : '';
	if ( false !== strpos( ' ' . $existing_class . ' ', ' unblocked-positioned ' ) ) {
		return $block_content;
	}

	$existing_style = $processor->get_attribute( 'style' );
	$existing_style = is_string( $existing_style ) ? rtrim( trim( $existing_style ), ';' ) : '';
	$merged_style   = '' === $existing_style ? $style : $existing_style . ';' . $style;
	$processor->set_attribute( 'style', $merged_style );
	$processor->set_attribute( 'class', trim( $existing_class . ' unblocked-positioned' ) );

	return $processor->get_updated_html();
}
add_filter( 'render_block', 'unblocked_render_block', 10, 2 );
