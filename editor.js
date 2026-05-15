( function ( wp ) {
	'use strict';

	const { createElement: el, Fragment, useRef, useEffect, useCallback } = wp.element;
	const { addFilter } = wp.hooks;
	const { createHigherOrderComponent } = wp.compose;
	const { InspectorControls, BlockControls } = wp.blockEditor;
	const {
		PanelBody,
		RangeControl,
		ToggleControl,
		ToolbarGroup,
		ToolbarButton,
	} = wp.components;
	const { __ } = wp.i18n;

	const ATTRS = {
		// Per-block master toggle. When true, this block can be moved /
		// rotated and the runtime transform is applied. When flipped back to
		// false (via the inspector toggle) positionX/Y/Rotation are reset
		// to 0 — `unblocked` is the single source of truth for "this block
		// uses unblocked positioning", and every other gate (editor UI and
		// frontend render) defers to it.
		unblocked: { type: 'boolean', default: false },
		positionX: { type: 'number', default: 0 },
		positionY: { type: 'number', default: 0 },
		positionRotation: { type: 'number', default: 0 },
	};

	// Transient per-block "currently editing position" state. The toolbar
	// button toggles this; entries are NOT saved so the editor never
	// persists an open editing state across reloads. Distinct from the
	// `unblocked` block attribute (the inspector toggle) which is saved.
	const STORE_NAME = 'sdrb';
	if ( wp.data.createReduxStore && ! wp.data.select( STORE_NAME ) ) {
		wp.data.register(
			wp.data.createReduxStore( STORE_NAME, {
				reducer: function ( state, action ) {
					if ( ! state ) {
						state = { editing: {} };
					}
					if ( action.type === 'TOGGLE_EDITING' ) {
						const next = Object.assign( {}, state.editing );
						if ( next[ action.clientId ] ) {
							delete next[ action.clientId ];
						} else {
							next[ action.clientId ] = true;
						}
						return Object.assign( {}, state, { editing: next } );
					}
					return state;
				},
				actions: {
					toggleEditing: function ( clientId ) {
						return { type: 'TOGGLE_EDITING', clientId: clientId };
					},
				},
				selectors: {
					isEditing: function ( state, clientId ) {
						return !! ( state.editing && state.editing[ clientId ] );
					},
				},
			} )
		);
	}

	function useEditing( clientId ) {
		return wp.data.useSelect(
			function ( select ) {
				return select( STORE_NAME ).isEditing( clientId );
			},
			[ clientId ]
		);
	}

	// Locate a block's rendered DOM node by clientId. The editor canvas lives
	// inside an iframe and listeners may run from the parent doc, so walk
	// every accessible iframe before falling back to the parent document.
	function findBlock( clientId ) {
		const selector = '[data-block="' + clientId + '"]';
		const frames = document.querySelectorAll( 'iframe' );
		for ( let i = 0; i < frames.length; i++ ) {
			try {
				const doc = frames[ i ].contentDocument;
				if ( doc ) {
					const node = doc.querySelector( selector );
					if ( node ) {
						return node;
					}
				}
			} catch ( e ) {}
		}
		return document.querySelector( selector );
	}

	// Find the block's DOM node + a positioned ancestor to portal into. The
	// block may not be mounted yet (initial editor render lags by a frame),
	// so we poll until it is. Used by both the rotate-handle overlay and
	// the in-flow base overlay.
	//
	// A ResizeObserver on the block AND on the portal parent forces the
	// caller to re-render whenever the block resizes (e.g. a background
	// colour adds padding, growing the box) or whenever a sibling change
	// shifts this block's offsetTop within the parent. Without this the
	// overlays read stale offsetWidth/offsetHeight values.
	function useBlockPortalTarget( clientId ) {
		const [ state, setState ] = wp.element.useState( null );
		const [ , bumpTick ] = wp.element.useState( 0 );
		useEffect(
			function () {
				let cancelled = false;
				function attempt() {
					if ( cancelled ) {
						return;
					}
					const node = findBlock( clientId );
					const parent = node && ( node.offsetParent || node.parentNode );
					if ( node && parent ) {
						setState( { node, parent } );
						return;
					}
					window.setTimeout( attempt, 50 );
				}
				attempt();
				return function () {
					cancelled = true;
				};
			},
			[ clientId ]
		);
		useEffect(
			function () {
				if ( ! state ) {
					return;
				}
				const view =
					state.node.ownerDocument &&
					state.node.ownerDocument.defaultView;
				if ( ! view || ! view.ResizeObserver ) {
					return;
				}
				const observer = new view.ResizeObserver( function () {
					bumpTick( function ( n ) {
						return n + 1;
					} );
				} );
				observer.observe( state.node );
				observer.observe( state.parent );
				return function () {
					observer.disconnect();
				};
			},
			[ state ]
		);
		return state;
	}

	/* ------------------------------------------------------------------ */
	/* 1. Register positioning attributes on every block.                  */
	/* ------------------------------------------------------------------ */
	addFilter(
		'blocks.registerBlockType',
		'scruffian-drag-and-rotate-blocks/register-attributes',
		function ( settings ) {
			settings.attributes = Object.assign( {}, settings.attributes, ATTRS );
			return settings;
		}
	);

	/* ------------------------------------------------------------------ */
	/* 2. Per-block toolbar button + inspector panel.                      */
	/*                                                                    */
	/*    Two independent controls:                                       */
	/*    - Toolbar button → toggles transient "currently editing" state  */
	/*      in our custom data store (drives drag handles, overlay,       */
	/*      contenteditable suppression). Pressing it ON also one-way     */
	/*      enables the inspector toggle below; pressing it OFF doesn't   */
	/*      disable it.                                                   */
	/*    - Inspector toggle → flips the saved `unblocked` attribute      */
	/*      and reveals X/Y/Rotation sliders. Untoggling resets all       */
	/*      transforms to 0 — the toggle is the single source of truth    */
	/*      for "this block uses unblocked positioning".                  */
	/* ------------------------------------------------------------------ */
	const withInspector = createHigherOrderComponent( function ( BlockEdit ) {
		return function ( props ) {
			const { attributes, setAttributes, isSelected, clientId } = props;
			const { unblocked, positionX, positionY, positionRotation } =
				attributes || {};
			const editing = useEditing( clientId );

			const blockToolbar = isSelected
				? el(
						BlockControls,
						null,
						el(
							ToolbarGroup,
							null,
							el( ToolbarButton, {
								icon: moveIcon,
								label: __( 'Unblock', 'scruffian-drag-and-rotate-blocks' ),
								isActive: !! editing,
								onClick: function () {
									// Turning editing ON also enables the
									// inspector toggle (one-way: turning
									// editing OFF doesn't disable it).
									if ( ! editing && ! unblocked ) {
										setAttributes( { unblocked: true } );
									}
									wp.data
										.dispatch( STORE_NAME )
										.toggleEditing( clientId );
								},
							} )
						)
				  )
				: null;

			const controls = isSelected
				? el(
						InspectorControls,
						{ group: 'styles' },
						el(
							PanelBody,
							{ title: __( 'Unblocked', 'scruffian-drag-and-rotate-blocks' ), initialOpen: true },
							el( ToggleControl, {
								label: __( 'Unblock', 'scruffian-drag-and-rotate-blocks' ),
								checked: !! unblocked,
								onChange: function ( value ) {
									// Untoggling clears transforms AND exits
									// any in-progress editing — `unblocked`
									// is the single source of truth, so we
									// don't leave the toolbar's transient
									// state hanging around to re-enter the
									// drag/rotate UI on a disabled block.
									if ( value ) {
										setAttributes( { unblocked: true } );
									} else {
										setAttributes( {
											unblocked: false,
											positionX: 0,
											positionY: 0,
											positionRotation: 0,
										} );
										if (
											wp.data
												.select( STORE_NAME )
												.isEditing( clientId )
										) {
											wp.data
												.dispatch( STORE_NAME )
												.toggleEditing( clientId );
										}
									}
								},
							} ),
							unblocked &&
								el(
									Fragment,
									null,
									el( RangeControl, {
										label: __( 'X (px)', 'scruffian-drag-and-rotate-blocks' ),
										value: positionX || 0,
										min: -500,
										max: 500,
										step: 1,
										onChange: function ( value ) {
											setAttributes( { positionX: value || 0 } );
										},
									} ),
									el( RangeControl, {
										label: __( 'Y (px)', 'scruffian-drag-and-rotate-blocks' ),
										value: positionY || 0,
										min: -500,
										max: 500,
										step: 1,
										onChange: function ( value ) {
											setAttributes( { positionY: value || 0 } );
										},
									} ),
									el( RangeControl, {
										label: __( 'Rotation (deg)', 'scruffian-drag-and-rotate-blocks' ),
										value: positionRotation || 0,
										min: -180,
										max: 180,
										step: 1,
										onChange: function ( value ) {
											setAttributes( {
												positionRotation: value || 0,
											} );
										},
									} )
								)
						)
				  )
				: null;

			return el(
				Fragment,
				null,
				el( BlockEdit, props ),
				blockToolbar,
				controls
			);
		};
	}, 'withInspector' );
	addFilter( 'editor.BlockEdit', 'scruffian-drag-and-rotate-blocks/with-inspector', withInspector );

	/* ------------------------------------------------------------------ */
	/* 3. Build the transform style for an absolutely-positioned block.    */
	/*    We use `transform: translate() rotate()` rather than             */
	/*    `position:absolute` so the block keeps its natural box in flow — */
	/*    every CSS layout rule (flex/grid/aligned) continues to apply,    */
	/*    and dragging just visually offsets it. Translate happens before  */
	/*    rotate so screen-space mouse delta maps 1:1 to translate delta.  */
	/* ------------------------------------------------------------------ */
	function buildTransform( attrs ) {
		const x = attrs.positionX || 0;
		const y = attrs.positionY || 0;
		const r = attrs.positionRotation || 0;
		if ( ! x && ! y && ! r ) {
			return '';
		}
		let t = 'translate(' + x + 'px,' + y + 'px)';
		if ( r ) {
			t += ' rotate(' + r + 'deg)';
		}
		return t;
	}

	/* ------------------------------------------------------------------ */
	/* 4. Apply the transform via wrapperProps and render handles.         */
	/* ------------------------------------------------------------------ */
	function PositionedBlock( props ) {
		const { attributes, isSelected, BlockListBlock, clientId } = props;
		const unblocked = !! ( attributes && attributes.unblocked );
		const editing = useEditing( clientId );
		// `unblocked` (the saved attribute) is the master gate — if it's
		// off, no overlay, no handles, no contenteditable suppression, no
		// drag listener, regardless of any leftover transient editing state.
		const active = !! ( unblocked && editing );
		const interactive = !! ( active && isSelected );
		const rafRef = useRef( 0 );
		const pendingRef = useRef( null );

		// Keep the latest attributes accessible from imperative handlers so
		// the mousedown/pointermove effects don't have to be re-installed on
		// every drag tick (their deps would otherwise include positionX/Y).
		const attrsRef = useRef( attributes );
		attrsRef.current = attributes;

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
						props.setAttributes( next );
					}
				} );
			},
			[ props.setAttributes ]
		);

		useEffect( function () {
			return function () {
				if ( rafRef.current ) {
					window.cancelAnimationFrame( rafRef.current );
				}
			};
		}, [] );

		// While the block is unblocked AND in editing mode, neutralise
		// contenteditable on it so typing can't reach the rich-text
		// content. Even with our overlay catching mouse events, Gutenberg
		// auto-focuses the selected block's editable region — without
		// this, keyboard input still lands there. A MutationObserver
		// re-flips the attribute back to "false" if the editor re-renders
		// with "true".
		useEffect(
			function () {
				if ( ! active ) {
					return;
				}
				const node = findBlock( clientId );
				if ( ! node ) {
					return;
				}
				const view = node.ownerDocument && node.ownerDocument.defaultView;
				if ( ! view ) {
					return;
				}
				function disableEditables() {
					const list = [];
					if ( node.getAttribute( 'contenteditable' ) === 'true' ) {
						list.push( node );
					}
					node
						.querySelectorAll( '[contenteditable="true"]' )
						.forEach( function ( el ) {
							list.push( el );
						} );
					list.forEach( function ( el ) {
						el.setAttribute( 'data-sdrb-was-editable', '1' );
						el.setAttribute( 'contenteditable', 'false' );
					} );
				}
				disableEditables();
				const observer = new view.MutationObserver( disableEditables );
				observer.observe( node, {
					attributes: true,
					attributeFilter: [ 'contenteditable' ],
					subtree: true,
				} );
				return function () {
					observer.disconnect();
					const restore = node
						.querySelectorAll( '[data-sdrb-was-editable="1"]' );
					restore.forEach( function ( el ) {
						el.setAttribute( 'contenteditable', 'true' );
						el.removeAttribute( 'data-sdrb-was-editable' );
					} );
					if ( node.getAttribute( 'data-sdrb-was-editable' ) === '1' ) {
						node.setAttribute( 'contenteditable', 'true' );
						node.removeAttribute( 'data-sdrb-was-editable' );
					}
				};
			},
			[ active, clientId ]
		);

		// While the block is unblocked AND in editing mode it gets a
		// pointer-events-auto overlay, so a mouse-press anywhere on the
		// overlay starts a drag translated into positionX/Y updates.
		// mousemove/up are tracked on both the main document and the
		// iframe document because the pointer crosses between them.
		// Gutenberg's own block-mover drag handle in the toolbar is
		// intentionally NOT intercepted.
		useEffect(
			function () {
				if ( ! active ) {
					return;
				}
				const node = findBlock( clientId );
				const iframeDoc = node && node.ownerDocument;
				const docs = [ document ];
				if ( iframeDoc && iframeDoc !== document ) {
					docs.push( iframeDoc );
				}

				function onMouseDownCapture( event ) {
					if ( event.button !== 0 || ! event.target.closest ) {
						return;
					}
					// Rotate handles install their own pointerdown listener;
					// don't double-handle them as a drag.
					if ( event.target.closest( '.sdrb-handle' ) ) {
						return;
					}
					if (
						! event.target.closest(
							'.sdrb-overlay[data-sdrb-of="' + clientId + '"]'
						)
					) {
						return;
					}
					event.preventDefault();
					event.stopPropagation();
					event.stopImmediatePropagation();

					// Blur whatever currently has focus before re-selecting:
					// Gutenberg's "selection follows focus" rule will snap the
					// selected block back to the focused contenteditable
					// otherwise, undoing our explicit selectBlock below.
					const ownerDoc = node && node.ownerDocument;
					const active = ownerDoc && ownerDoc.activeElement;
					if ( active && active !== ownerDoc.body && active.blur ) {
						active.blur();
					}

					// Selecting before the drag begins so that clicking an
					// unselected block in mode lands on this block (so its
					// inspector / rotate handle become available immediately).
					const sel = wp.data.select( 'core/block-editor' );
					if ( sel && sel.getSelectedBlockClientId() !== clientId ) {
						wp.data.dispatch( 'core/block-editor' ).selectBlock( clientId );
					}

					// Convert all pointer coordinates into the parent document's
					// frame so deltas are consistent regardless of which document
					// the event came from. mousedown lands inside the iframe but
					// mousemove can fire from either the iframe or the parent —
					// without this, dragging across the iframe boundary would
					// jump the block by the iframe's page offset.
					function toPageCoords( ev ) {
						const owner = ev.target && ev.target.ownerDocument;
						if ( ! owner || owner === document ) {
							return { x: ev.clientX, y: ev.clientY };
						}
						const frameEl = owner.defaultView && owner.defaultView.frameElement;
						if ( ! frameEl ) {
							return { x: ev.clientX, y: ev.clientY };
						}
						const fr = frameEl.getBoundingClientRect();
						return { x: ev.clientX + fr.left, y: ev.clientY + fr.top };
					}

					const start = toPageCoords( event );
					const startX = start.x;
					const startY = start.y;
					const originX = attrsRef.current.positionX || 0;
					const originY = attrsRef.current.positionY || 0;

					// CSS evaluates `translate() rotate()` as rotate-then-translate
					// (functions apply right-to-left to points), so positionX/Y
					// translate in the parent's coordinate space, not the block's
					// rotated local space. If any ancestor is rotated/scaled, screen
					// mouse delta must be mapped through the inverse of the cumulative
					// ancestor transform to land on the right positionX/Y delta.
					let invA = 1, invB = 0, invC = 0, invD = 1;
					const dragNode = findBlock( clientId );
					if ( dragNode ) {
						const view =
							( dragNode.ownerDocument &&
								dragNode.ownerDocument.defaultView ) ||
							window;
						const m = new view.DOMMatrix();
						let cursor = dragNode.parentElement;
						while ( cursor ) {
							const t =
								view.getComputedStyle( cursor ) &&
								view.getComputedStyle( cursor ).transform;
							if ( t && t !== 'none' ) {
								m.preMultiplySelf( new view.DOMMatrix( t ) );
							}
							cursor = cursor.parentElement;
						}
						const inv = m.inverse();
						invA = inv.a;
						invB = inv.b;
						invC = inv.c;
						invD = inv.d;
					}

					// Clamp displacement to ±25% of the block's natural size so
					// users can fine-tune position without breaking surrounding
					// layout. Measured once at drag start; mid-drag size changes
					// (from the position update itself) shouldn't move the bounds.
					const maxX = dragNode ? dragNode.offsetWidth * 0.25 : Infinity;
					const maxY = dragNode ? dragNode.offsetHeight * 0.25 : Infinity;

					function clamp( value, limit ) {
						if ( value > limit ) return limit;
						if ( value < -limit ) return -limit;
						return value;
					}

					function onMove( ev ) {
						const cur = toPageCoords( ev );
						const dx = cur.x - startX;
						const dy = cur.y - startY;
						const localDx = invA * dx + invC * dy;
						const localDy = invB * dx + invD * dy;
						scheduleUpdate( {
							positionX: Math.round( clamp( originX + localDx, maxX ) ),
							positionY: Math.round( clamp( originY + localDy, maxY ) ),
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
			[ active, clientId, scheduleUpdate ]
		);

		const onRotateStart = useCallback(
			function ( event ) {
				event.stopPropagation();
				event.preventDefault();
				if ( event.button !== 0 ) {
					return;
				}
				const measureEl = findBlock( clientId );
				if ( ! measureEl ) {
					return;
				}
				// Rotation pivots around the block's center. With our transform
				// (translate then rotate around center), the AABB center returned
				// by getBoundingClientRect equals the rotation pivot — rotation
				// around center preserves the center.
				const rect = measureEl.getBoundingClientRect();
				const cx = rect.left + rect.width / 2;
				const cy = rect.top + rect.height / 2;
				const startAngle =
					( Math.atan2( event.clientY - cy, event.clientX - cx ) * 180 ) / Math.PI;
				const originRotation = attrsRef.current.positionRotation || 0;

				// Listen on both documents (main + iframe) — pointerCapture is
				// unreliable across the iframe boundary, so the cursor leaving
				// the 12px handle would otherwise stop the gesture immediately.
				const iframeDoc =
					measureEl.ownerDocument && measureEl.ownerDocument !== document
						? measureEl.ownerDocument
						: null;
				const docs = [ document ];
				if ( iframeDoc ) {
					docs.push( iframeDoc );
				}

				function onMove( ev ) {
					const angle =
						( Math.atan2( ev.clientY - cy, ev.clientX - cx ) * 180 ) / Math.PI;
					let next = originRotation + ( angle - startAngle );
					if ( ev.shiftKey ) {
						next = Math.round( next / 15 ) * 15;
					}
					while ( next > 180 ) next -= 360;
					while ( next < -180 ) next += 360;
					scheduleUpdate( { positionRotation: Math.round( next ) } );
				}
				function onUp() {
					docs.forEach( function ( d ) {
						d.removeEventListener( 'pointermove', onMove, true );
						d.removeEventListener( 'pointerup', onUp, true );
						d.removeEventListener( 'pointercancel', onUp, true );
					} );
				}
				docs.forEach( function ( d ) {
					d.addEventListener( 'pointermove', onMove, true );
					d.addEventListener( 'pointerup', onUp, true );
					d.addEventListener( 'pointercancel', onUp, true );
				} );
			},
			[ scheduleUpdate, clientId ]
		);

		const transform = buildTransform( attributes );
		const baseWrapperProps = props.wrapperProps || {};
		const transformStyle = transform
			? { transform, transformOrigin: 'center center' }
			: null;
		const mergedWrapperProps = Object.assign( {}, baseWrapperProps, {
			style: Object.assign(
				{},
				baseWrapperProps.style || {},
				transformStyle || {},
				{ zIndex: isSelected ? 20 : 10 }
			),
			className: [
				baseWrapperProps.className,
				'sdrb-positioned',
				active && 'sdrb-mode',
				isSelected && 'sdrb-is-selected',
			]
				.filter( Boolean )
				.join( ' ' ),
		} );

		const handles =
			interactive &&
			el(
				Fragment,
				null,
				[ 'tl', 'tr', 'bl', 'br' ].map( function ( pos ) {
					return el( 'div', {
						key: pos,
						className:
							'sdrb-handle sdrb-handle-rotate sdrb-handle-' +
							pos,
						'data-sdrb-handle': 'rotate',
					} );
				} )
			);

		return el(
			Fragment,
			null,
			isSelected &&
				attributes &&
				attributes.unblocked &&
				el( BaseOverlay, { clientId: props.clientId } ),
			el(
				BlockListBlock,
				Object.assign( {}, props, { wrapperProps: mergedWrapperProps } )
			),
			active &&
				el( HandlePortal, {
					clientId: props.clientId,
					transform,
					handles,
					onRotateStart,
				} )
		);
	}

	/**
	 * Portal an overlay + handles into the block's parent inside the editor iframe.
	 * The overlay is positioned at the block's untransformed offset and applies the
	 * same transform as the block, so handles visually track the block under any
	 * translate/rotate.
	 *
	 * React synthetic events don't fire for portaled DOM inside an iframe — so the
	 * overlay installs a native delegated pointerdown listener.
	 */
	function HandlePortal( { clientId, transform, handles, onRotateStart } ) {
		const target = useBlockPortalTarget( clientId );
		const overlayRef = wp.element.useRef( null );

		useEffect(
			function () {
				const overlay = overlayRef.current;
				if ( ! overlay ) {
					return;
				}
				function onPointerDown( event ) {
					const handle = event.target.closest( '.sdrb-handle' );
					if ( ! handle || ! overlay.contains( handle ) ) {
						return;
					}
					if ( handle.getAttribute( 'data-sdrb-handle' ) === 'rotate' ) {
						onRotateStart( event );
					}
				}
				overlay.addEventListener( 'pointerdown', onPointerDown );
				return function () {
					overlay.removeEventListener( 'pointerdown', onPointerDown );
				};
			},
			[ target, onRotateStart ]
		);

		if ( ! target ) {
			return null;
		}
		const { node, parent } = target;
		const overlayStyle = {
			position: 'absolute',
			left: node.offsetLeft + 'px',
			top: node.offsetTop + 'px',
			width: node.offsetWidth + 'px',
			height: node.offsetHeight + 'px',
			zIndex: 25,
			transformOrigin: 'center center',
		};
		if ( transform ) {
			overlayStyle.transform = transform;
		}
		const overlay = el(
			'div',
			{
				className: 'sdrb-overlay',
				'data-sdrb-of': clientId,
				ref: overlayRef,
				style: overlayStyle,
			},
			handles
		);
		return wp.element.createPortal( overlay, parent );
	}

	/**
	 * "Base" overlay portaled into the same parent as the block, sized to
	 * match the block's in-flow box but with NO transform applied. Sits
	 * behind the block (lower z-index) so when the block is at its origin
	 * it's hidden behind it; when the block is translated/rotated, the
	 * base overlay marks the spot the document still reserves for it.
	 */
	function BaseOverlay( { clientId } ) {
		const target = useBlockPortalTarget( clientId );
		if ( ! target ) {
			return null;
		}
		const { node, parent } = target;
		return wp.element.createPortal(
			el( 'div', {
				className: 'sdrb-base-overlay',
				style: {
					position: 'absolute',
					left: node.offsetLeft + 'px',
					top: node.offsetTop + 'px',
					width: node.offsetWidth + 'px',
					height: node.offsetHeight + 'px',
				},
			} ),
			parent
		);
	}

	const withBlockListWrapper = createHigherOrderComponent( function ( BlockListBlock ) {
		return function ( props ) {
			const a = props.attributes || {};
			// `unblocked` is the master gate. Transforms imply unblocked
			// (the inspector toggle clears them on disable), and editing
			// state is meaningless without it, so a single check covers
			// every wrap case and stays consistent with the PHP render gate.
			if ( ! a.unblocked ) {
				return el( BlockListBlock, props );
			}
			return el(
				PositionedBlock,
				Object.assign( {}, props, { BlockListBlock } )
			);
		};
	}, 'withBlockListWrapper' );
	addFilter(
		'editor.BlockListBlock',
		'scruffian-drag-and-rotate-blocks/with-block-list-wrapper',
		withBlockListWrapper
	);

	// Inline SVG four-direction "move" glyph used by the per-block toolbar
	// button. Bypasses wp.icons (not always on the global) and the
	// ToolbarButton's Dashicon string fallback (which doesn't reliably
	// render in this header context).
	const moveIcon = el(
		'svg',
		{
			xmlns: 'http://www.w3.org/2000/svg',
			viewBox: '0 0 24 24',
			width: 24,
			height: 24,
			'aria-hidden': true,
			focusable: false,
		},
		el( 'path', {
			fill: 'currentColor',
			d: 'M12 2 L8 6 L11 6 L11 11 L6 11 L6 8 L2 12 L6 16 L6 13 L11 13 L11 18 L8 18 L12 22 L16 18 L13 18 L13 13 L18 13 L18 16 L22 12 L18 8 L18 11 L13 11 L13 6 L16 6 Z',
		} )
	);
} )( window.wp );
