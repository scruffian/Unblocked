( function ( wp ) {
	'use strict';

	const { createElement: el, Fragment, useRef, useEffect, useCallback } = wp.element;
	const { addFilter } = wp.hooks;
	const { createHigherOrderComponent } = wp.compose;
	const { InspectorControls } = wp.blockEditor;
	const {
		PanelBody,
		ToggleControl,
		__experimentalNumberControl,
		RangeControl,
		Button,
		Flex,
		FlexItem,
	} = wp.components;
	const { __ } = wp.i18n;

	const NumberControl = __experimentalNumberControl || wp.components.NumberControl;

	const ATTRS = {
		absolutePosition: { type: 'boolean', default: false },
		positionX: { type: 'number', default: 0 },
		positionY: { type: 'number', default: 0 },
		positionWidth: { type: 'number' },
		positionHeight: { type: 'number' },
		positionRotation: { type: 'number', default: 0 },
	};

	/* ------------------------------------------------------------------ */
	/* 1. Register attributes on every block.                              */
	/* ------------------------------------------------------------------ */
	addFilter(
		'blocks.registerBlockType',
		'unblocked/register-attributes',
		function ( settings ) {
			settings.attributes = Object.assign( {}, settings.attributes, ATTRS );
			return settings;
		}
	);

	/* ------------------------------------------------------------------ */
	/* 2. Inspector controls: toggle + numeric inputs.                     */
	/* ------------------------------------------------------------------ */
	const withInspector = createHigherOrderComponent( function ( BlockEdit ) {
		return function ( props ) {
			const { attributes, setAttributes, isSelected } = props;
			const {
				absolutePosition,
				positionX,
				positionY,
				positionWidth,
				positionHeight,
				positionRotation,
			} = attributes;

			const controls = isSelected
				? el(
						InspectorControls,
						null,
						el(
							PanelBody,
							{ title: __( 'Absolute positioning', 'unblocked' ), initialOpen: false },
							el( ToggleControl, {
								label: __( 'Enable absolute positioning', 'unblocked' ),
								checked: !! absolutePosition,
								onChange: function ( value ) {
									setAttributes( { absolutePosition: value } );
								},
							} ),
							absolutePosition &&
								el(
									Fragment,
									null,
									el(
										Flex,
										{ gap: 3 },
										el(
											FlexItem,
											{ isBlock: true },
											el( NumberControl, {
												label: __( 'X (px)', 'unblocked' ),
												value: positionX || 0,
												onChange: function ( value ) {
													setAttributes( { positionX: parseFloat( value ) || 0 } );
												},
											} )
										),
										el(
											FlexItem,
											{ isBlock: true },
											el( NumberControl, {
												label: __( 'Y (px)', 'unblocked' ),
												value: positionY || 0,
												onChange: function ( value ) {
													setAttributes( { positionY: parseFloat( value ) || 0 } );
												},
											} )
										)
									),
									el(
										Flex,
										{ gap: 3 },
										el(
											FlexItem,
											{ isBlock: true },
											el( NumberControl, {
												label: __( 'Width (px)', 'unblocked' ),
												value: positionWidth || '',
												onChange: function ( value ) {
													const num = parseFloat( value );
													setAttributes( {
														positionWidth: isNaN( num ) ? undefined : num,
													} );
												},
											} )
										),
										el(
											FlexItem,
											{ isBlock: true },
											el( NumberControl, {
												label: __( 'Height (px)', 'unblocked' ),
												value: positionHeight || '',
												onChange: function ( value ) {
													const num = parseFloat( value );
													setAttributes( {
														positionHeight: isNaN( num ) ? undefined : num,
													} );
												},
											} )
										)
									),
									el( RangeControl, {
										label: __( 'Rotation (deg)', 'unblocked' ),
										value: positionRotation || 0,
										min: -180,
										max: 180,
										step: 1,
										onChange: function ( value ) {
											setAttributes( { positionRotation: value || 0 } );
										},
									} ),
									el(
										Button,
										{
											variant: 'secondary',
											isSmall: true,
											onClick: function () {
												setAttributes( {
													positionX: 0,
													positionY: 0,
													positionWidth: undefined,
													positionHeight: undefined,
													positionRotation: 0,
												} );
											},
										},
										__( 'Reset position', 'unblocked' )
									)
								)
						)
				  )
				: null;

			return el( Fragment, null, el( BlockEdit, props ), controls );
		};
	}, 'withInspector' );
	addFilter( 'editor.BlockEdit', 'unblocked/with-inspector', withInspector );

	/* ------------------------------------------------------------------ */
	/* 3. Wrap BlockListBlock: apply positioning styles and render handles */
	/*    that drive drag, resize, and rotate gestures.                    */
	/* ------------------------------------------------------------------ */

	function buildStyle( attrs ) {
		const style = {
			position: 'absolute',
			left: ( attrs.positionX || 0 ) + 'px',
			top: ( attrs.positionY || 0 ) + 'px',
			transformOrigin: 'center center',
		};
		if ( attrs.positionWidth ) {
			style.width = attrs.positionWidth + 'px';
		}
		if ( attrs.positionHeight ) {
			style.height = attrs.positionHeight + 'px';
		}
		if ( attrs.positionRotation ) {
			style.transform = 'rotate(' + attrs.positionRotation + 'deg)';
		}
		return style;
	}

	function PositionedBlock( props ) {
		const { attributes, setAttributes, isSelected, BlockListBlock } = props;
		const rafRef = useRef( 0 );
		const pendingRef = useRef( null );

		// Schedule a single attribute update per animation frame during gestures.
		const scheduleUpdate = useCallback(
			function ( partial ) {
				pendingRef.current = Object.assign( pendingRef.current || {}, partial );
				if ( rafRef.current ) {
					return;
				}
				rafRef.current = window.requestAnimationFrame( function () {
					rafRef.current = 0;
					const next = pendingRef.current;
					pendingRef.current = null;
					if ( next ) {
						setAttributes( next );
					}
				} );
			},
			[ setAttributes ]
		);

		useEffect( function () {
			return function () {
				if ( rafRef.current ) {
					window.cancelAnimationFrame( rafRef.current );
				}
			};
		}, [] );

		const wrapperRef = useRef( null );

		// Intercept the block toolbar's drag handle (the grip icon) so that, for
		// positioned blocks, dragging it updates X/Y instead of reordering the block.
		// We cancel the gesture at mousedown (before the browser starts its HTML5 drag)
		// and drive position updates from mousemove on both the main document and the
		// editor canvas iframe (the pointer frequently crosses between them).
		useEffect(
			function () {
				if ( ! isSelected ) {
					return;
				}

				const iframeDoc = wrapperRef.current && wrapperRef.current.ownerDocument;
				const docs = [ document ];
				if ( iframeDoc && iframeDoc !== document ) {
					docs.push( iframeDoc );
				}

				function onMouseDownCapture( event ) {
					if ( event.button !== 0 ) {
						return;
					}
					const handle = event.target.closest && event.target.closest( '.block-editor-block-mover__drag-handle' );
					if ( ! handle ) {
						return;
					}
					// preventDefault on mousedown prevents the subsequent HTML5 dragstart,
					// which is what Gutenberg's Draggable listens to for block reordering.
					event.preventDefault();
					event.stopPropagation();

					const startX = event.clientX;
					const startY = event.clientY;
					const originX = attributes.positionX || 0;
					const originY = attributes.positionY || 0;

					function onMove( ev ) {
						scheduleUpdate( {
							positionX: Math.round( originX + ev.clientX - startX ),
							positionY: Math.round( originY + ev.clientY - startY ),
						} );
					}
					function cleanup() {
						docs.forEach( function ( d ) {
							d.removeEventListener( 'mousemove', onMove, true );
							d.removeEventListener( 'mouseup', cleanup, true );
							d.removeEventListener( 'dragstart', swallow, true );
						} );
					}
					function swallow( ev ) {
						// Belt-and-braces: if any dragstart slips through, cancel it.
						ev.preventDefault();
						ev.stopPropagation();
					}

					docs.forEach( function ( d ) {
						d.addEventListener( 'mousemove', onMove, true );
						d.addEventListener( 'mouseup', cleanup, true );
						d.addEventListener( 'dragstart', swallow, true );
					} );
				}

				docs.forEach( function ( d ) {
					d.addEventListener( 'mousedown', onMouseDownCapture, true );
				} );
				return function () {
					docs.forEach( function ( d ) {
						d.removeEventListener( 'mousedown', onMouseDownCapture, true );
					} );
				};
			},
			[ isSelected, attributes.positionX, attributes.positionY, scheduleUpdate ]
		);

		// Resize from a given corner.
		const onResizeStart = useCallback(
			function ( corner ) {
				return function ( event ) {
					event.stopPropagation();
					if ( event.button !== 0 ) {
						return;
					}

					const startX = event.clientX;
					const startY = event.clientY;
					const wrapper = wrapperRef.current;
					const rect = wrapper.getBoundingClientRect();

					// Use current rendered size as the baseline so auto-sized blocks become numeric on first drag.
					const originW = attributes.positionWidth || rect.width;
					const originH = attributes.positionHeight || rect.height;
					const originX = attributes.positionX || 0;
					const originY = attributes.positionY || 0;

					const doc = event.target.ownerDocument;

					function onMove( ev ) {
						const dx = ev.clientX - startX;
						const dy = ev.clientY - startY;
						const next = {};

						if ( corner.indexOf( 'e' ) !== -1 ) {
							next.positionWidth = Math.max( 20, Math.round( originW + dx ) );
						}
						if ( corner.indexOf( 's' ) !== -1 ) {
							next.positionHeight = Math.max( 20, Math.round( originH + dy ) );
						}
						if ( corner.indexOf( 'w' ) !== -1 ) {
							const newW = Math.max( 20, Math.round( originW - dx ) );
							next.positionWidth = newW;
							next.positionX = Math.round( originX + ( originW - newW ) );
						}
						if ( corner.indexOf( 'n' ) !== -1 ) {
							const newH = Math.max( 20, Math.round( originH - dy ) );
							next.positionHeight = newH;
							next.positionY = Math.round( originY + ( originH - newH ) );
						}

						scheduleUpdate( next );
					}
					function onUp() {
						doc.removeEventListener( 'pointermove', onMove );
						doc.removeEventListener( 'pointerup', onUp );
						doc.removeEventListener( 'pointercancel', onUp );
					}
					doc.addEventListener( 'pointermove', onMove );
					doc.addEventListener( 'pointerup', onUp );
					doc.addEventListener( 'pointercancel', onUp );
				};
			},
			[
				attributes.positionWidth,
				attributes.positionHeight,
				attributes.positionX,
				attributes.positionY,
				scheduleUpdate,
			]
		);

		// Rotation handle.
		const onRotateStart = useCallback(
			function ( event ) {
				event.stopPropagation();
				if ( event.button !== 0 ) {
					return;
				}
				const wrapper = wrapperRef.current;
				const rect = wrapper.getBoundingClientRect();
				const cx = rect.left + rect.width / 2;
				const cy = rect.top + rect.height / 2;
				const startAngle =
					( Math.atan2( event.clientY - cy, event.clientX - cx ) * 180 ) / Math.PI;
				const originRotation = attributes.positionRotation || 0;
				const doc = event.target.ownerDocument;

				function onMove( ev ) {
					const angle =
						( Math.atan2( ev.clientY - cy, ev.clientX - cx ) * 180 ) / Math.PI;
					let next = originRotation + ( angle - startAngle );
					// Snap to 15° when shift is held.
					if ( ev.shiftKey ) {
						next = Math.round( next / 15 ) * 15;
					}
					// Normalize to -180..180 range.
					while ( next > 180 ) next -= 360;
					while ( next < -180 ) next += 360;
					scheduleUpdate( { positionRotation: Math.round( next ) } );
				}
				function onUp() {
					doc.removeEventListener( 'pointermove', onMove );
					doc.removeEventListener( 'pointerup', onUp );
					doc.removeEventListener( 'pointercancel', onUp );
				}
				doc.addEventListener( 'pointermove', onMove );
				doc.addEventListener( 'pointerup', onUp );
				doc.addEventListener( 'pointercancel', onUp );
			},
			[ attributes.positionRotation, scheduleUpdate ]
		);

		const style = buildStyle( attributes );

		const baseWrapperProps = props.wrapperProps || {};
		const mergedWrapperProps = Object.assign( {}, baseWrapperProps, {
			style: Object.assign( {}, baseWrapperProps.style || {}, style, {
				// Overlap the draggable block on top of its siblings while being manipulated.
				zIndex: isSelected ? 20 : 10,
			} ),
			className:
				( baseWrapperProps.className ? baseWrapperProps.className + ' ' : '' ) +
				'unblocked-positioned' +
				( isSelected ? ' unblocked-is-selected' : '' ),
			ref: function ( node ) {
				wrapperRef.current = node;
				if ( typeof baseWrapperProps.ref === 'function' ) {
					baseWrapperProps.ref( node );
				} else if ( baseWrapperProps.ref && typeof baseWrapperProps.ref === 'object' ) {
					baseWrapperProps.ref.current = node;
				}
			},
		} );

		const handles =
			isSelected &&
			el(
				Fragment,
				null,
				el( 'div', {
					className: 'unblocked-handle unblocked-handle-nw',
					onPointerDown: onResizeStart( 'nw' ),
				} ),
				el( 'div', {
					className: 'unblocked-handle unblocked-handle-ne',
					onPointerDown: onResizeStart( 'ne' ),
				} ),
				el( 'div', {
					className: 'unblocked-handle unblocked-handle-sw',
					onPointerDown: onResizeStart( 'sw' ),
				} ),
				el( 'div', {
					className: 'unblocked-handle unblocked-handle-se',
					onPointerDown: onResizeStart( 'se' ),
				} ),
				el( 'div', {
					className: 'unblocked-handle unblocked-handle-rotate',
					onPointerDown: onRotateStart,
				} )
			);

		// BlockListBlock doesn't accept children that render inside its wrapper.
		// Instead we pass the handles via wrapperProps.children, which older versions of
		// Gutenberg ignore. As a reliable fallback we imperatively mount the handles into
		// the rendered DOM node with a ref-driven portal.
		return el(
			Fragment,
			null,
			el( BlockListBlock, Object.assign( {}, props, { wrapperProps: mergedWrapperProps } ) ),
			isSelected && el( HandlePortal, { wrapperRef, handles } )
		);
	}

	/**
	 * Render a set of handle elements as children of the block's wrapper DOM node.
	 * Uses createPortal so we can target a DOM element we don't own.
	 */
	function HandlePortal( { wrapperRef, handles } ) {
		const [ target, setTarget ] = wp.element.useState( null );
		// No deps: refs attach during commit (before effects), so reading wrapperRef
		// in an effect is safe. setTarget with the same value is a no-op.
		useEffect( function () {
			setTarget( wrapperRef.current || null );
		} );
		if ( ! target ) {
			return null;
		}
		return wp.element.createPortal( handles, target );
	}

	const withBlockListWrapper = createHigherOrderComponent( function ( BlockListBlock ) {
		return function ( props ) {
			if ( ! props.attributes || ! props.attributes.absolutePosition ) {
				return el( BlockListBlock, props );
			}
			return el( PositionedBlock, Object.assign( {}, props, { BlockListBlock } ) );
		};
	}, 'withBlockListWrapper' );
	addFilter( 'editor.BlockListBlock', 'unblocked/with-block-list-wrapper', withBlockListWrapper );

	/* ------------------------------------------------------------------ */
	/* 4. Persist styles to saved markup for static blocks.                */
	/* ------------------------------------------------------------------ */
	addFilter(
		'blocks.getSaveContent.extraProps',
		'unblocked/save-extra-props',
		function ( extraProps, blockType, attributes ) {
			if ( ! attributes || ! attributes.absolutePosition ) {
				return extraProps;
			}
			const style = Object.assign( {}, extraProps.style || {}, buildStyle( attributes ) );
			const className =
				( extraProps.className ? extraProps.className + ' ' : '' ) + 'unblocked-positioned';
			return Object.assign( {}, extraProps, { style, className } );
		}
	);
} )( window.wp );
