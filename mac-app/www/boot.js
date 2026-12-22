/**
 * Mac-App: Einstellungen anwenden, bevor das Gerät startet (Bandsorte, Limiter, Tastatur, Spulen, Eingangsgerät).
 */
( function () {
	'use strict';
	var KEY = 'dubSireneApp';
	var DEF = {
		keys: true, limiter: true, help: true, panel: true,
		tapeType: 'classic', reelL: 'reel-1', reelR: 'reel-2', reelLCustom: '', reelRCustom: '',
		startMode: 'last', startPreset: 0,
		outDevice: '', inDevice: '',
		midiIn: 'all', midiCh: 0, pcPresets: true,
		clockSync: true, echoDiv: '1/8', sirenSync: 'off',
		loopTrack: false, loopSync: true, autoLoop: true
	};
	var s = {};
	try { s = JSON.parse( localStorage.getItem( KEY ) || '{}' ) || {}; } catch ( e ) { s = {}; }
	for ( var k in DEF ) { if ( ! ( k in s ) ) { s[ k ] = DEF[ k ]; } }
	window.DubApp = { settings: s, defaults: DEF, save: function () { try { localStorage.setItem( KEY, JSON.stringify( s ) ); } catch ( e ) {} } };

	var root = document.querySelector( '.dub-sirene[data-ds]' );
	if ( root ) {
		var cfg = {};
		try { cfg = JSON.parse( root.getAttribute( 'data-ds' ) ); } catch ( e ) {}
		cfg.limiter = !! s.limiter;
		cfg.keys = !! s.keys;
		cfg.tapeType = s.tapeType;
		cfg.lame = '/plugin/assets/js/vendor/lame.min.js';
		root.setAttribute( 'data-ds', JSON.stringify( cfg ) );
		root.classList.add( 'is-full', 'is-app' );
		root.classList.toggle( 'no-help', ! s.help );
		var reels = root.querySelectorAll( '.ds-reel img' );
		var url = function ( side ) {
			var v = s[ 'reel' + side ], c = s[ 'reel' + side + 'Custom' ];
			if ( v === 'custom' && c ) { return c; }
			return '/plugin/assets/img/v121/' + ( /^reel-[12](-alu|-black|-red|-gold)?$/.test( v ) ? v : ( side === 'L' ? 'reel-1' : 'reel-2' ) ) + '.webp';
		};
		if ( reels[ 0 ] ) { reels[ 0 ].src = url( 'L' ); }
		if ( reels[ 1 ] ) { reels[ 1 ].src = url( 'R' ); }
	}

	// Eingangsgerät für MIC / LINE (Einstellungen → Audio)
	if ( navigator.mediaDevices && navigator.mediaDevices.getUserMedia ) {
		var gum = navigator.mediaDevices.getUserMedia.bind( navigator.mediaDevices );
		navigator.mediaDevices.getUserMedia = function ( c ) {
			if ( c && c.audio && s.inDevice ) {
				var a = typeof c.audio === 'object' ? Object.assign( {}, c.audio ) : {};
				a.deviceId = { exact: s.inDevice };
				c = Object.assign( {}, c, { audio: a } );
				return gum( c ).catch( function () { delete a.deviceId; return gum( Object.assign( {}, c, { audio: a } ) ); } );
			}
			return gum( c );
		};
	}
	// Dateien, die neben die Bedienelemente fallen, sollen nicht das Fenster ersetzen
	window.addEventListener( 'dragover', function ( e ) { e.preventDefault(); } );
	window.addEventListener( 'drop', function ( e ) { e.preventDefault(); } );
} )();
