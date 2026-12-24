/**
 * Dub Sirene – Mac-App: Studio-Erweiterungen rund um das Gerät aus dem Plugin.
 *
 *   Kopfleiste:  Presets (Studio + eigene), Tempo/BPM, MIDI-Clock, Echo-Teilung, Sirenen-Sync, MIDI Learn, Einstellungen
 *   Studio-Leiste: Track-Player (eigene Riddims), Live-Eingang, Sample-Pads, Dub-Looper, Reglerfahrten (Automation)
 *   Alles ist per MIDI Learn belegbar; Program Change wählt Presets, MIDI-Clock synchronisiert Echo und Sirene.
 */
( function () {
	'use strict';
	var DS = window.DubSirene, APP = window.DubApp, SET = APP.settings;
	if ( DS && ! DS.instances.length ) { DS.init(); }
	var S = DS && DS.instances[ 0 ];
	if ( ! S ) { return; }
	var root = S.root, EXT = DS.ext;
	var PRESETS = window.DUB_STUDIO_PRESETS || [];
	var UKEY = 'dubSireneUserPresets', LKEY = 'dubSireneLast', AKEY = 'dubSireneAutomation';

	function clamp( v, a, b ) { return Math.max( a, Math.min( b, v ) ); }
	function $( sel, el ) { return ( el || document ).querySelector( sel ); }
	function $$( sel, el ) { return Array.prototype.slice.call( ( el || document ).querySelectorAll( sel ) ); }
	function esc( s ) { return String( s ).replace( /[&<>"']/g, function ( c ) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ c ]; } ); }
	function load( k, d ) { try { var v = JSON.parse( localStorage.getItem( k ) ); return v === null || v === undefined ? d : v; } catch ( e ) { return d; } }
	function store( k, v ) { try { localStorage.setItem( k, JSON.stringify( v ) ); } catch ( e ) { toast( 'Speicher voll – Daten konnten nicht gesichert werden.' ); } }
	function fmtTime( s ) { s = Math.max( 0, s || 0 ); var m = Math.floor( s / 60 ), x = Math.floor( s % 60 ); return m + ':' + ( x < 10 ? '0' : '' ) + x; }
	function say( text, ms ) { S.readout( text, true, ms || 1500 ); }
	function toast( text ) {
		var t = $( '.st-toast' );
		t.textContent = text; t.classList.add( 'is-on' );
		clearTimeout( t.tm ); t.tm = setTimeout( function () { t.classList.remove( 'is-on' ); }, 2600 );
	}
	function download( name, data, type ) {
		var a = document.createElement( 'a' );
		a.href = URL.createObjectURL( new Blob( [ data ], { type: type || 'application/json' } ) );
		a.download = name; document.body.appendChild( a ); a.click(); a.remove();
		setTimeout( function () { URL.revokeObjectURL( a.href ); }, 30000 );
	}
	function pickFile( accept ) {
		return new Promise( function ( ok ) {
			var i = document.createElement( 'input' );
			i.type = 'file'; i.accept = accept || '';
			i.onchange = function () { ok( i.files && i.files[ 0 ] ); };
			i.click();
		} );
	}

	/* =====================================================================
	 * Oberfläche: Kopfleiste, Studio-Leiste, Dialoge
	 * ===================================================================== */
	function knob( id, label, title ) {
		return '<div class="st-knob" data-st="' + id + '" data-learn="' + id + '" role="slider" tabindex="0" aria-label="' + esc( title || label ) + '" aria-valuemin="0" aria-valuemax="100"><span class="st-cap"></span><span class="st-lbl">' + label + '</span></div>';
	}
	function btn( id, label, title, cls ) {
		return '<button type="button" class="st-btn ' + ( cls || '' ) + '" data-st="' + id + '" data-learn="' + id + '" aria-label="' + esc( title || label ) + '" title="' + esc( title || label ) + '"><span class="st-led"></span><span class="st-txt">' + label + '</span></button>';
	}
	var PADS = [
		{ id: 'airhorn', name: 'AIRHORN', key: 'a' },
		{ id: 'rewind', name: 'REWIND', key: 's' },
		{ id: 'laser', name: 'LASER', key: 'd' },
		{ id: 'thunder', name: 'THUNDER', key: 'g' },
		{ id: 'gun', name: 'GUN SHOT', key: 'j' },
		{ id: 'drop', name: 'BASS DROP', key: 'k' },
		{ id: 'spring', name: 'SPRING CRASH', key: 'l' },
		{ id: 'zap', name: 'ZAP', key: 'ö' }
	];

	var top = document.createElement( 'div' );
	top.className = 'st-top';
	top.innerHTML =
		'<div class="st-logo"><span class="st-stripe"></span>DUB SIRENE</div>' +
		'<div class="st-group st-presets">' +
			btn( 'p_prev', '◀', 'Vorheriges Preset (Taste ,)', 'st-mini' ) +
			'<select class="st-preset" aria-label="Preset wählen" data-learn="p_select"></select>' +
			btn( 'p_next', '▶', 'Nächstes Preset (Taste .)', 'st-mini' ) +
			'<button type="button" class="st-tbtn st-save" title="Aktuellen Klang im gewählten eigenen Preset speichern">Speichern</button>' +
			'<button type="button" class="st-tbtn st-saveas" title="Aktuellen Klang als neues Preset speichern">Neu …</button>' +
		'</div>' +
		'<div class="st-group st-tempo">' +
			'<label class="st-bpm-l">TEMPO <input class="st-bpm" type="number" min="40" max="200" step="0.1" aria-label="Tempo in BPM"> BPM</label>' +
			btn( 'clock_sync', 'CLOCK', 'MIDI-Clock folgen an/aus', 'st-mini st-clock' ) +
			btn( 'echo_div', 'ECHO 1/8', 'Echo-Notenwert zum Tempo (1/16 … 1/4)', 'st-mini st-div' ) +
			btn( 'siren_sync', 'SYNC AUS', 'Sirenen-Tempo zum Takt (aus, 1 Takt … 1/16)', 'st-mini st-ssync' ) +
			btn( 'tape_type', 'BAND: KLASSIK', 'Bandsorte durchschalten', 'st-mini st-ttype' ) +
		'</div>' +
		'<div class="st-group st-right">' +
			'<span class="st-midi-led" title="MIDI-Aktivität"></span>' +
			'<button type="button" class="st-tbtn st-learn" title="MIDI LEARN: Regler anklicken, dann am Controller bewegen (Taste M)">MIDI LEARN</button>' +
			'<button type="button" class="st-tbtn st-panel-t" title="Studio-Leiste ein-/ausblenden">STUDIO</button>' +
			'<button type="button" class="st-tbtn st-help-t" title="Kurzanleitung und Tastenkürzel">?</button>' +
			'<button type="button" class="st-tbtn st-set-t" title="Einstellungen (⌘,)">⚙</button>' +
		'</div>';

	var panel = document.createElement( 'div' );
	panel.className = 'st-panel';
	var padHtml = PADS.map( function ( p, i ) {
		return '<button type="button" class="st-pad" data-st="pad' + ( i + 1 ) + '" data-learn="pad' + ( i + 1 ) + '" data-pad="' + i + '" aria-label="Sample-Pad ' + ( i + 1 ) + '" title="Klick = abspielen · Rechtsklick oder Datei hierher ziehen = eigener Sound"><span class="st-pad-n">' + p.name + '</span><span class="st-pad-k">' + p.key.toUpperCase() + '</span></button>';
	} ).join( '' );
	panel.innerHTML =
		'<nav class="st-vtabs"><button type="button" data-page="studio" class="is-on" title="Studio: Track, Live In, Pads, Looper, Reglerfahrten (Taste Q wechselt)">STUDIO</button><button type="button" data-page="mix" title="Dub-Mischpult, Riddim-Maschine und Effekte (Taste Q wechselt)">DUB MIX</button></nav>' +
		'<div class="st-page" data-page="studio">' +
		'<section class="st-sec st-track"><h3>TRACK <small class="st-trname">Riddim hierher ziehen oder LADEN</small></h3>' +
			'<div class="st-wave"><canvas width="560" height="64"></canvas><span class="st-trtime">0:00 / 0:00</span></div>' +
			'<div class="st-row">' +
				'<button type="button" class="st-btn st-load" title="Audiodatei laden (⌘O)"><span class="st-led"></span><span class="st-txt">LADEN</span></button>' +
				btn( 'tr_play', '▶ ❚❚', 'Track abspielen / Pause (Taste X)' ) + btn( 'tr_stop', '■', 'Track stoppen, zurück zum Anfang' ) + btn( 'tr_loop', 'LOOP', 'Track in Schleife' ) +
			'</div><div class="st-row st-knobs">' +
				knob( 'tr_low', 'LOW', 'Track: Bass (ganz links = Kill)' ) + knob( 'tr_mid', 'MID', 'Track: Mitten (ganz links = Kill)' ) + knob( 'tr_high', 'HIGH', 'Track: Höhen (ganz links = Kill)' ) +
				knob( 'tr_rate', 'TEMPO', 'Track: Tempo ±8 %' ) + knob( 'tr_vol', 'VOL', 'Track: Lautstärke' ) + knob( 'tr_echo', 'ECHO', 'Track: Send ins Bandecho' ) +
			'</div></section>' +
		'<section class="st-sec st-live"><h3>LIVE IN</h3>' +
			'<select class="st-indev" aria-label="Eingangsgerät"></select>' +
			'<div class="st-row">' +
				'<button type="button" class="st-btn st-mic" data-learn="t_mic" aria-label="MIC-Eingang ins Bandecho (Mikrofon)"><span class="st-led"></span><span class="st-txt">MIC</span></button>' +
				'<button type="button" class="st-btn st-line" data-learn="t_line" aria-label="LINE-Eingang ins Bandecho (z. B. Mischpult, Plattenspieler)"><span class="st-led"></span><span class="st-txt">LINE</span></button>' +
			'</div><div class="st-row">' +
				'<div class="st-knob st-proxy" data-proxy="x_in" data-learn="x_in" role="slider" tabindex="0" aria-label="INPUT – Pegel von MIC/LINE ins Bandecho"><span class="st-cap"></span><span class="st-lbl">IN</span></div>' +
				knob( 'live_mon', 'MONITOR', 'Live-Eingang trocken mithören (Kopfhörer!)' ) +
				'<span class="st-meter"><i></i></span>' +
			'</div></section>' +
		'<section class="st-sec st-pads"><h3>SAMPLE PADS</h3><div class="st-padgrid">' + padHtml + '</div>' +
			'<div class="st-col">' + knob( 'pads_vol', 'VOL', 'Pads: Lautstärke' ) + knob( 'pads_echo', 'ECHO', 'Pads: Send ins Bandecho' ) + '</div></section>' +
		'<section class="st-sec st-looper"><h3>DUB LOOPER <small class="st-lpstate">LEER</small></h3>' +
			'<div class="st-bar"><i></i></div>' +
			'<div class="st-row">' + btn( 'lp_rec', 'REC', 'Looper: Aufnahme → Wiedergabe → Overdub (Taste O)', 'st-red' ) + btn( 'lp_play', 'PLAY', 'Looper abspielen / stoppen (Taste I)' ) + btn( 'lp_undo', 'UNDO', 'Letzte Overdub-Schicht entfernen' ) + btn( 'lp_clear', 'CLEAR', 'Loop löschen' ) + '</div>' +
			'<div class="st-row">' + btn( 'lp_sync', 'SYNC', 'Loop-Länge auf ganze Schläge im Tempo runden' ) + knob( 'lp_vol', 'VOL', 'Looper: Lautstärke' ) + knob( 'lp_echo', 'ECHO', 'Looper: Send ins Bandecho' ) + '</div></section>' +
		'<section class="st-sec st-auto"><h3>REGLERFAHRTEN <small class="st-austate">leer</small></h3>' +
			'<div class="st-bar"><i></i></div>' +
			'<div class="st-row">' + btn( 'au_rec', 'REC', 'Reglerfahrten aufnehmen (Taste U)', 'st-red' ) + btn( 'au_play', 'PLAY', 'Reglerfahrten abspielen (Taste Z)' ) + '</div>' +
			'<div class="st-row">' + btn( 'au_loop', 'LOOP', 'Reglerfahrten in Schleife abspielen' ) + btn( 'au_clear', 'CLEAR', 'Reglerfahrten löschen' ) + '</div></section></div>' +
		'<div class="st-page" data-page="mix" hidden></div>';

	var drop = document.createElement( 'div' );
	drop.className = 'st-drop';
	drop.innerHTML = '<span>Track hier ablegen</span>';
	var toastEl = document.createElement( 'div' );
	toastEl.className = 'st-toast';
	root.appendChild( top );
	root.appendChild( panel );
	root.appendChild( drop );
	document.body.appendChild( toastEl );
	root.classList.toggle( 'no-panel', ! SET.panel );

	/* =====================================================================
	 * Bedienelemente der App registrieren (für Maus, Tastatur, MIDI und Automation)
	 * ===================================================================== */
	var C = {};          // id → Steuerung
	var AU;              // Automation (weiter unten)
	function reg( id, o ) {
		o.id = id;
		o.els = $$( '[data-st="' + id + '"]', root );
		C[ id ] = o;
		if ( o.type === 'knob' ) {
			o.val = o.def === undefined ? 0.5 : o.def;
			o.els.forEach( function ( el ) { bindKnob( o, el ); } );
		} else {
			o.els.forEach( function ( el ) { bindBtn( o, el ); } );
		}
		EXT[ id ] = {
			name: o.name,
			midi: function ( m, rising ) {
				switch ( o.type ) {
					case 'knob': if ( m.kind === 'note' && ! m.on ) { return; } setVal( id, m.val ); break;
					case 'momentary': o.press( m.on ); break;
					case 'pad': if ( m.kind === 'note' ? m.on : rising ) { o.press( true, m.kind === 'note' ? m.val : 1 ); } break;
					case 'select':
						if ( m.kind === 'cc' || m.kind === 'pb' ) { o.choose( Math.min( o.count() - 1, Math.floor( m.val * o.count() ) ) ); }
						else if ( m.on ) { o.press( true ); }
						break;
					default: if ( rising ) { o.press( true ); }
				}
			}
		};
		if ( o.type === 'knob' ) { paint( id ); }
		return o;
	}
	function setVal( id, v, src ) {
		var o = C[ id ];
		v = clamp( v, 0, 1 );
		o.val = v;
		paint( id );
		if ( o.apply ) { o.apply( v ); }
		if ( src !== 'silent' && src !== 'auto' ) {
			say( o.name + ' ' + ( o.label ? o.label( v ) : ( v * 10 ).toFixed( 1 ) ) );
			if ( AU ) { AU.record( 'ext', [ id, v ] ); }
			dirty();
		}
	}
	function paint( id ) {
		var o = C[ id ];
		o.els.forEach( function ( el ) {
			var cap = el.querySelector( '.st-cap' );
			if ( cap ) { cap.style.setProperty( '--a', ( -135 + 270 * o.val ).toFixed( 1 ) + 'deg' ); }
			el.setAttribute( 'aria-valuenow', Math.round( o.val * 100 ) );
		} );
	}
	function lit( id, on, cls ) {
		var o = C[ id ];
		if ( o ) { o.els.forEach( function ( el ) { el.classList.toggle( cls || 'is-on', !! on ); } ); }
	}
	function dragKnob( el, get, set, def ) {
		var lastTap = 0;
		el.addEventListener( 'pointerdown', function ( e ) {
			if ( e.button !== 0 ) { return; }
			e.preventDefault();
			el.focus( { preventScroll: true } );
			var now = Date.now();
			if ( e.pointerType !== 'mouse' && now - lastTap < 320 ) { set( def() ); lastTap = 0; return; }
			lastTap = now;
			var start = get(), sx = e.clientX, sy = e.clientY;
			try { el.setPointerCapture( e.pointerId ); } catch ( err ) {}
			el.classList.add( 'is-dragging' );
			function move( ev ) { set( start + ( ( sy - ev.clientY ) + ( ev.clientX - sx ) * 0.5 ) / 200 * ( ev.shiftKey ? 0.25 : 1 ) ); }
			function up() {
				el.classList.remove( 'is-dragging' );
				el.removeEventListener( 'pointermove', move ); el.removeEventListener( 'pointerup', up ); el.removeEventListener( 'pointercancel', up );
			}
			el.addEventListener( 'pointermove', move ); el.addEventListener( 'pointerup', up ); el.addEventListener( 'pointercancel', up );
		} );
		el.addEventListener( 'dblclick', function () { set( def() ); } );
		el.addEventListener( 'wheel', function ( e ) { e.preventDefault(); set( get() - Math.sign( e.deltaY ) * 0.03 ); }, { passive: false } );
		el.addEventListener( 'keydown', function ( e ) {
			var map = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 };
			if ( map[ e.key ] !== undefined ) { e.preventDefault(); e.stopPropagation(); set( get() + map[ e.key ] * ( e.shiftKey ? 5 : 1 ) ); }
		} );
	}
	function bindKnob( o, el ) {
		dragKnob( el, function () { return o.val; }, function ( v ) { setVal( o.id, v ); }, function () { return o.def; } );
	}
	function attach( el ) {
		var o = C[ el.getAttribute( 'data-st' ) ];
		if ( ! o || o.els.indexOf( el ) > -1 ) { return; }
		o.els.push( el );
		if ( o.type === 'knob' ) { bindKnob( o, el ); paint( o.id ); } else { bindBtn( o, el ); }
	}
	function bindBtn( o, el ) {
		if ( o.type === 'momentary' || o.type === 'pad' ) {
			el.addEventListener( 'pointerdown', function ( e ) {
				if ( e.button !== 0 ) { return; }
				e.preventDefault();
				try { el.setPointerCapture( e.pointerId ); } catch ( err ) {}
				o.press( true, 1 );
			} );
			if ( o.type === 'momentary' ) {
				var up = function () { o.press( false ); };
				el.addEventListener( 'pointerup', up ); el.addEventListener( 'pointercancel', up );
			}
			el.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Enter' && ! e.repeat ) { e.preventDefault(); o.press( true, 1 ); } } );
		} else {
			el.addEventListener( 'click', function () { o.press( true ); } );
		}
	}

	/* =====================================================================
	 * Audio: Studio-Busse rund um das Gerät
	 *   Track / Pads / Looper → DRY (hinter dem Bandecho, vor OUTPUT + Limiter, also auch in der MP3-Aufnahme)
	 *                         → ECHO-Send (in den Bandecho-Eingang)
	 * ===================================================================== */
	var G = null, ctx = null;
	function graph() {
		if ( G ) { return G; }
		if ( ! S.ensure() || ! S.g.t ) { return null; }
		ctx = DS.audioContext();
		var c = ctx, g = S.g;
		function gn( v ) { var x = c.createGain(); x.gain.value = v === undefined ? 1 : v; return x; }
		G = {};
		G.dry = gn(); G.dry.connect( g.outVol );
		G.send = gn(); G.send.connect( g.t.inGain );
		// Track
		G.trIn = gn();
		G.trLow = c.createBiquadFilter(); G.trLow.type = 'lowshelf'; G.trLow.frequency.value = 220;
		G.trMid = c.createBiquadFilter(); G.trMid.type = 'peaking'; G.trMid.frequency.value = 1000; G.trMid.Q.value = 0.8;
		G.trHigh = c.createBiquadFilter(); G.trHigh.type = 'highshelf'; G.trHigh.frequency.value = 2800;
		G.trVol = gn( 0 ); G.trSend = gn( 0 );
		G.trIn.connect( G.trLow ); G.trLow.connect( G.trMid ); G.trMid.connect( G.trHigh ); G.trHigh.connect( G.trVol );
		G.trVol.connect( G.dry ); G.trVol.connect( G.trSend ); G.trSend.connect( G.send );
		// Pads
		G.padBus = gn(); G.padVol = gn( 0 ); G.padSend = gn( 0 );
		G.padBus.connect( G.padVol ); G.padVol.connect( G.dry ); G.padVol.connect( G.padSend ); G.padSend.connect( G.send );
		// Looper
		G.loopIn = gn();
		g.t.out.connect( G.loopIn ); G.padVol.connect( G.loopIn );
		G.lpVol = gn( 0 ); G.lpSend = gn( 0 );
		G.lpVol.connect( G.dry ); G.lpVol.connect( G.lpSend ); G.lpSend.connect( G.send );
		// Pegelanzeige Live-Eingang
		G.liveAn = c.createAnalyser(); G.liveAn.fftSize = 512; g.t.ext.connect( G.liveAn );
		G.liveBuf = new Float32Array( 512 );
		[ 'tr_low', 'tr_mid', 'tr_high', 'tr_vol', 'tr_echo', 'pads_vol', 'pads_echo', 'lp_vol', 'lp_echo' ].forEach( function ( id ) { if ( C[ id ] ) { C[ id ].apply( C[ id ].val ); } } );
		setLoopTrack();
		c.audioWorklet.addModule( '/looper-worklet.js' ).then( function () {
			G.loop = new AudioWorkletNode( c, 'dub-looper', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [ 2 ] } );
			G.loopIn.connect( G.loop ); G.loop.connect( G.lpVol );
			G.loop.port.onmessage = function ( e ) { LP.info = e.data; };
		} ).catch( function () { toast( 'Looper konnte nicht gestartet werden.' ); } );
		applySink();
		renderPads();
		return G;
	}
	function setLoopTrack() {
		if ( ! G ) { return; }
		try { G.trVol.disconnect( G.loopIn ); } catch ( e ) {}
		if ( SET.loopTrack ) { G.trVol.connect( G.loopIn ); }
	}
	var sinkSet = false;
	function applySink() {
		if ( ! SET.outDevice && ! sinkSet ) { return; }
		sinkSet = true;
		if ( ctx && ctx.setSinkId ) { ctx.setSinkId( SET.outDevice || '' ).catch( function () { toast( 'Ausgabegerät nicht verfügbar – Standardausgang wird benutzt.' ); } ); }
	}
	function param( p, v ) { if ( ctx ) { p.cancelScheduledValues( ctx.currentTime ); p.setTargetAtTime( v, ctx.currentTime, 0.03 ); } }
	function eqDb( v ) { return v >= 0.5 ? ( v - 0.5 ) * 12 : -40 * Math.pow( 1 - v / 0.5, 1.6 ); }
	function dbTxt( v ) { var d = eqDb( v ); return d <= -39.5 ? 'KILL' : ( d > 0.05 ? '+' : '' ) + d.toFixed( 1 ) + ' dB'; }

	/* =====================================================================
	 * TRACK-PLAYER
	 * ===================================================================== */
	var TR = { buf: null, rev: null, name: '', playing: false, startAt: 0, offset: 0, loop: false, src: null, rate: 1, peaks: null };
	function trPos() {
		if ( ! TR.buf ) { return 0; }
		if ( ! TR.playing ) { return TR.offset; }
		var p = TR.offset + ( ctx.currentTime - TR.startAt ) * TR.rate;
		return TR.loop ? p % TR.buf.duration : Math.min( p, TR.buf.duration );
	}
	function trLoad( file ) {
		if ( ! file ) { return; }
		if ( ! graph() ) { return; }
		say( 'LADE ' + file.name.toUpperCase(), 2500 );
		file.arrayBuffer().then( function ( ab ) { return ctx.decodeAudioData( ab ); } ).then( function ( buf ) {
			trStop( true );
			TR.buf = buf; TR.name = file.name.replace( /\.[^.]+$/, '' ); TR.offset = 0;
			// Rückwärts-Kopie für den echten REWIND-Effekt
			var rev = ctx.createBuffer( buf.numberOfChannels, buf.length, buf.sampleRate );
			for ( var ch = 0; ch < buf.numberOfChannels; ch++ ) {
				var s = buf.getChannelData( ch ), d = rev.getChannelData( ch ), n = s.length;
				for ( var i = 0; i < n; i++ ) { d[ i ] = s[ n - 1 - i ]; }
			}
			TR.rev = rev;
			var bins = 560, step = Math.floor( buf.length / bins ) || 1, data = buf.getChannelData( 0 ), pk = new Float32Array( bins );
			for ( var b = 0; b < bins; b++ ) {
				var m = 0, o = b * step;
				for ( var j = 0; j < step; j += 16 ) { var a = Math.abs( data[ o + j ] || 0 ); if ( a > m ) { m = a; } }
				pk[ b ] = m;
			}
			TR.peaks = pk;
			$( '.st-trname' ).textContent = TR.name;
			say( 'TRACK: ' + TR.name.toUpperCase(), 2200 );
			drawWave();
		} ).catch( function () { toast( 'Diese Datei kann nicht gelesen werden (MP3, WAV, AIFF, M4A, FLAC, OGG gehen).' ); } );
	}
	function trPlay() {
		if ( ! TR.buf ) { toast( 'Erst einen Track laden: Datei ins Fenster ziehen oder LADEN.' ); return; }
		if ( ! graph() ) { return; }
		if ( TR.playing ) { return; }
		var src = ctx.createBufferSource();
		src.buffer = TR.buf; src.loop = TR.loop; src.playbackRate.value = TR.rate;
		src.connect( G.trIn );
		if ( TR.offset >= TR.buf.duration - 0.01 ) { TR.offset = 0; }
		src.start( 0, TR.offset );
		src.onended = function () { if ( TR.src === src ) { TR.playing = false; TR.offset = 0; TR.src = null; lit( 'tr_play', false ); } };
		TR.src = src; TR.startAt = ctx.currentTime; TR.playing = true;
		lit( 'tr_play', true );
	}
	function trPause() {
		if ( ! TR.playing ) { return; }
		TR.offset = trPos();
		var s = TR.src; TR.src = null; TR.playing = false;
		try { s.onended = null; s.stop(); } catch ( e ) {}
		lit( 'tr_play', false );
	}
	function trStop( quiet ) { trPause(); TR.offset = 0; if ( ! quiet ) { say( 'TRACK STOP' ); } drawWave(); }
	function trSeek( p ) {
		if ( ! TR.buf ) { return; }
		var was = TR.playing; trPause(); TR.offset = clamp( p, 0, TR.buf.duration - 0.05 ); if ( was ) { trPlay(); }
		drawWave();
	}
	function trRewind() {
		// Echter Rewind / Pull-up: der Track dreht rückwärts hoch und startet von vorn
		if ( ! TR.playing || ! TR.rev ) { return false; }
		var p = trPos(); trPause();
		var c = ctx, now = c.currentTime;
		var rs = c.createBufferSource(), g = c.createGain();
		rs.buffer = TR.rev;
		rs.playbackRate.setValueAtTime( 1, now ); rs.playbackRate.exponentialRampToValueAtTime( 9, now + 0.75 );
		g.gain.setValueAtTime( 1, now ); g.gain.setTargetAtTime( 0, now + 0.45, 0.1 );
		rs.connect( g ); g.connect( G.trIn );
		rs.start( now, Math.max( 0, TR.buf.duration - p ) ); rs.stop( now + 0.95 );
		setTimeout( function () { TR.offset = 0; trPlay(); }, 980 );
		say( 'REWIND! ⟲', 1200 );
		return true;
	}
	function drawWave() {
		var cv = $( '.st-wave canvas' ), x = cv.getContext( '2d' ), w = cv.width, h = cv.height;
		x.clearRect( 0, 0, w, h );
		var dur = TR.buf ? TR.buf.duration : 0, pos = trPos();
		$( '.st-trtime' ).textContent = fmtTime( pos ) + ' / ' + fmtTime( dur );
		if ( ! TR.peaks ) {
			x.fillStyle = 'rgba(233,220,192,.25)'; x.font = '12px -apple-system, sans-serif'; x.textAlign = 'center';
			x.fillText( 'MP3 · WAV · AIFF · M4A · FLAC', w / 2, h / 2 + 4 ); return;
		}
		var px = dur ? pos / dur * w : 0;
		for ( var i = 0; i < TR.peaks.length; i++ ) {
			var bx = i / TR.peaks.length * w, bh = Math.max( 1, TR.peaks[ i ] * ( h - 6 ) );
			x.fillStyle = bx < px ? '#e8a33a' : 'rgba(233,220,192,.45)';
			x.fillRect( bx, ( h - bh ) / 2, Math.max( 1, w / TR.peaks.length - 0.4 ), bh );
		}
		x.fillStyle = '#ff5b3a'; x.fillRect( px - 1, 0, 2, h );
	}
	$( '.st-wave canvas' ).addEventListener( 'pointerdown', function ( e ) {
		if ( ! TR.buf ) { pickFile( 'audio/*' ).then( trLoad ); return; }
		var r = e.currentTarget.getBoundingClientRect();
		trSeek( ( e.clientX - r.left ) / r.width * TR.buf.duration );
	} );
	$( '.st-load' ).addEventListener( 'click', function () { pickFile( 'audio/*' ).then( trLoad ); } );

	reg( 'tr_play', { name: 'TRACK PLAY/PAUSE', type: 'toggle', group: 'Track', press: function () { if ( TR.playing ) { trPause(); say( 'TRACK PAUSE' ); } else { trPlay(); if ( TR.playing ) { say( 'TRACK PLAY' ); } } } } );
	reg( 'tr_stop', { name: 'TRACK STOP', type: 'trigger', group: 'Track', press: function () { trStop(); } } );
	reg( 'tr_loop', { name: 'TRACK LOOP', type: 'toggle', group: 'Track', press: function () { TR.loop = ! TR.loop; if ( TR.src ) { TR.src.loop = TR.loop; } lit( 'tr_loop', TR.loop ); say( TR.loop ? 'TRACK LOOP AN' : 'TRACK LOOP AUS' ); } } );
	reg( 'tr_low', { name: 'TRACK LOW', type: 'knob', def: 0.5, group: 'Track', label: dbTxt, apply: function ( v ) { if ( G ) { param( G.trLow.gain, eqDb( v ) ); } } } );
	reg( 'tr_mid', { name: 'TRACK MID', type: 'knob', def: 0.5, group: 'Track', label: dbTxt, apply: function ( v ) { if ( G ) { param( G.trMid.gain, eqDb( v ) ); } } } );
	reg( 'tr_high', { name: 'TRACK HIGH', type: 'knob', def: 0.5, group: 'Track', label: dbTxt, apply: function ( v ) { if ( G ) { param( G.trHigh.gain, eqDb( v ) ); } } } );
	reg( 'tr_rate', { name: 'TRACK TEMPO', type: 'knob', def: 0.5, group: 'Track',
		label: function ( v ) { var p = ( v - 0.5 ) * 16; return ( p > 0.05 ? '+' : '' ) + p.toFixed( 1 ) + ' %'; },
		apply: function ( v ) {
			var r = 1 + ( v - 0.5 ) * 0.16;
			if ( TR.playing ) { TR.offset = trPos(); TR.startAt = ctx.currentTime; }
			TR.rate = r;
			if ( TR.src ) { param( TR.src.playbackRate, r ); }
		} } );
	reg( 'tr_vol', { name: 'TRACK VOL', type: 'knob', def: 0.6, group: 'Track', apply: function ( v ) { if ( G ) { param( G.trVol.gain, v * v * 1.6 ); } } } );
	reg( 'tr_echo', { name: 'TRACK ECHO', type: 'knob', def: 0, group: 'Track', apply: function ( v ) { if ( G ) { param( G.trSend.gain, v * v * 1.5 ); } } } );

	/* =====================================================================
	 * LIVE-EINGANG (MIC / LINE gehen über die Buchsen des Bandechos)
	 * ===================================================================== */
	function liveSync() {
		$( '.st-mic' ).classList.toggle( 'is-on', S.inputKind === 'mic' );
		$( '.st-line' ).classList.toggle( 'is-on', S.inputKind === 'line' );
		if ( S.g && S.g.t && S.inputKind ) {
			var mon = C.live_mon.val;
			param( S.g.t.extDry.gain, S.inputKind === 'line' ? Math.max( 1 * ( mon > 0.01 ? mon * 2 : 1 ), 0 ) : mon * mon * 1.5 );
		}
	}
	var origSetInput = S.setInput;
	S.setInput = function ( kind, on ) {
		var r = origSetInput.apply( S, arguments );
		setTimeout( liveSync, 60 ); setTimeout( liveSync, 900 ); setTimeout( liveSync, 2500 );
		return r;
	};
	$( '.st-mic' ).addEventListener( 'click', function () { S.setInput( 'mic', S.inputKind !== 'mic' ); } );
	$( '.st-line' ).addEventListener( 'click', function () { S.setInput( 'line', S.inputKind !== 'line' ); } );
	// Spiegel-Drehknöpfe für Regler des Geräts (data-proxy = id im Gerät)
	function paintProxy( id ) {
		$$( '[data-proxy]', root ).forEach( function ( el ) {
			var k = el.getAttribute( 'data-proxy' );
			if ( id && k !== id ) { return; }
			var v = S.val[ k ] === undefined ? 0.5 : S.val[ k ];
			var cap = el.querySelector( '.st-cap' );
			if ( cap ) { cap.style.setProperty( '--a', ( -135 + 270 * v ).toFixed( 1 ) + 'deg' ); }
		} );
	}
	function bindProxy( el ) {
		var k = el.getAttribute( 'data-proxy' );
		dragKnob( el, function () { return S.val[ k ]; }, function ( v ) { S.ensure(); S.setKnob( k, v ); }, function () { return S.knobs[ k ].def; } );
	}
	$$( '.st-proxy', root ).forEach( bindProxy );
	reg( 'live_mon', { name: 'LIVE MONITOR', type: 'knob', def: 0, group: 'Live-Eingang', apply: function () { liveSync(); } } );
	function fillInputs() {
		if ( ! navigator.mediaDevices || ! navigator.mediaDevices.enumerateDevices ) { return Promise.resolve( [] ); }
		return navigator.mediaDevices.enumerateDevices().then( function ( list ) {
			var ins = list.filter( function ( d ) { return d.kind === 'audioinput'; } );
			var sel = $( '.st-indev' );
			sel.innerHTML = '<option value="">Standard-Eingang</option>' + ins.filter( function ( d ) { return d.deviceId && d.deviceId !== 'default'; } ).map( function ( d, i ) {
				return '<option value="' + esc( d.deviceId ) + '">' + esc( d.label || ( 'Eingang ' + ( i + 1 ) ) ) + '</option>';
			} ).join( '' );
			sel.value = SET.inDevice || '';
			if ( sel.value !== ( SET.inDevice || '' ) ) { sel.value = ''; }
			return list;
		} );
	}
	$( '.st-indev' ).addEventListener( 'change', function ( e ) {
		SET.inDevice = e.target.value; APP.save();
		var k = S.inputKind;
		if ( k ) { S.setInput( k, false ); setTimeout( function () { S.setInput( k, true ); }, 120 ); }
		toast( 'Eingang: ' + e.target.options[ e.target.selectedIndex ].text );
	} );
	if ( navigator.mediaDevices ) { navigator.mediaDevices.addEventListener( 'devicechange', function () { fillInputs(); } ); }

	/* =====================================================================
	 * SAMPLE-PADS – Klänge werden beim Start synthetisiert (keine fremden Samples),
	 * eigene Sounds per Rechtsklick oder Drag & Drop (gespeichert in IndexedDB)
	 * ===================================================================== */
	var PADBUF = [], PADVOICE = [], PADCUSTOM = [];
	function noiseBuf( o, sec ) {
		var b = o.createBuffer( 1, Math.ceil( o.sampleRate * sec ), o.sampleRate ), d = b.getChannelData( 0 ), r = 12345;
		for ( var i = 0; i < d.length; i++ ) { r = ( r * 16807 ) % 2147483647; d[ i ] = r / 2147483647 * 2 - 1; }
		return b;
	}
	function curve( k ) { var n = 1024, cv = new Float32Array( n ), m = Math.tanh( k ); for ( var i = 0; i < n; i++ ) { var x = i / ( n - 1 ) * 2 - 1; cv[ i ] = Math.tanh( k * x ) / m; } return cv; }
	var SYNTH = {
		airhorn: [ 1.5, function ( o ) {
			var sh = o.createWaveShaper(); sh.curve = curve( 2.6 );
			var hp = o.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
			var lp = o.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
			var bp = o.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 1500; bp.gain.value = 6;
			var out = o.createGain(); out.gain.value = 0.5;
			sh.connect( hp ); hp.connect( bp ); bp.connect( lp ); lp.connect( out ); out.connect( o.destination );
			[ [ 0, 0.11 ], [ 0.15, 0.11 ], [ 0.3, 0.95 ] ].forEach( function ( bl ) {
				[ 466, 469.5, 698, 702, 233 ].forEach( function ( f ) {
					var os = o.createOscillator(), g = o.createGain();
					os.type = 'sawtooth';
					os.frequency.setValueAtTime( f * 0.93, bl[ 0 ] ); os.frequency.exponentialRampToValueAtTime( f, bl[ 0 ] + 0.05 );
					g.gain.setValueAtTime( 0, bl[ 0 ] ); g.gain.linearRampToValueAtTime( 0.22, bl[ 0 ] + 0.012 );
					g.gain.setValueAtTime( 0.22, bl[ 0 ] + bl[ 1 ] ); g.gain.linearRampToValueAtTime( 0, bl[ 0 ] + bl[ 1 ] + ( bl[ 1 ] > 0.5 ? 0.16 : 0.03 ) );
					os.connect( g ); g.connect( sh ); os.start( bl[ 0 ] ); os.stop( bl[ 0 ] + bl[ 1 ] + 0.2 );
				} );
			} );
		} ],
		rewind: [ 1.05, function ( o ) {
			var os = o.createOscillator(), og = o.createGain(), vib = o.createOscillator(), vg = o.createGain();
			os.type = 'sawtooth'; os.frequency.setValueAtTime( 110, 0 ); os.frequency.exponentialRampToValueAtTime( 1900, 0.9 );
			vib.frequency.value = 13; vg.gain.value = 70; vib.connect( vg ); vg.connect( os.detune );
			og.gain.setValueAtTime( 0.32, 0 ); og.gain.linearRampToValueAtTime( 0.001, 1.0 );
			var nz = o.createBufferSource(); nz.buffer = noiseBuf( o, 1.1 );
			var bp = o.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
			bp.frequency.setValueAtTime( 400, 0 ); bp.frequency.exponentialRampToValueAtTime( 4200, 0.9 );
			var ng = o.createGain(); ng.gain.setValueAtTime( 0.9, 0 ); ng.gain.linearRampToValueAtTime( 0.001, 1.0 );
			var lp = o.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
			os.connect( og ); og.connect( lp ); nz.connect( bp ); bp.connect( ng ); ng.connect( lp ); lp.connect( o.destination );
			os.start( 0 ); vib.start( 0 ); nz.start( 0 );
		} ],
		laser: [ 0.75, function ( o ) {
			var lp = o.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect( o.destination );
			[ [ 0, 0.42 ], [ 0.17, 0.26 ], [ 0.34, 0.15 ] ].forEach( function ( z ) {
				var os = o.createOscillator(), g = o.createGain();
				os.type = 'square'; os.frequency.setValueAtTime( 2600, z[ 0 ] ); os.frequency.exponentialRampToValueAtTime( 130, z[ 0 ] + 0.23 );
				g.gain.setValueAtTime( z[ 1 ], z[ 0 ] ); g.gain.exponentialRampToValueAtTime( 0.001, z[ 0 ] + 0.25 );
				os.connect( g ); g.connect( lp ); os.start( z[ 0 ] ); os.stop( z[ 0 ] + 0.26 );
			} );
		} ],
		thunder: [ 4.2, function ( o ) {
			var nb = noiseBuf( o, 4.2 );
			var a = o.createBufferSource(); a.buffer = nb;
			var hp = o.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
			var ag = o.createGain(); ag.gain.setValueAtTime( 0, 0 ); ag.gain.linearRampToValueAtTime( 0.55, 0.01 );
			[ 0.06, 0.14, 0.22, 0.31 ].forEach( function ( t, i ) { ag.gain.setTargetAtTime( 0.08, t, 0.02 ); ag.gain.setValueAtTime( 0.45 - i * 0.09, t + 0.05 ); } );
			ag.gain.setTargetAtTime( 0, 0.4, 0.12 );
			a.connect( hp ); hp.connect( ag ); ag.connect( o.destination );
			var b = o.createBufferSource(); b.buffer = nb;
			var l1 = o.createBiquadFilter(); l1.type = 'lowpass'; l1.frequency.value = 170; l1.Q.value = 0.8;
			var l2 = o.createBiquadFilter(); l2.type = 'lowpass'; l2.frequency.value = 320;
			var bg = o.createGain();
			bg.gain.setValueAtTime( 0, 0 ); bg.gain.linearRampToValueAtTime( 4, 0.12 ); bg.gain.exponentialRampToValueAtTime( 1.6, 0.7 );
			bg.gain.linearRampToValueAtTime( 3.2, 1.05 ); bg.gain.exponentialRampToValueAtTime( 0.004, 4.1 );
			b.connect( l1 ); l1.connect( l2 ); l2.connect( bg ); bg.connect( o.destination );
			a.start( 0 ); b.start( 0 );
		} ],
		gun: [ 1.3, function ( o ) {
			var nb = noiseBuf( o, 1.3 );
			var a = o.createBufferSource(); a.buffer = nb;
			var bp = o.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.6;
			var ag = o.createGain(); ag.gain.setValueAtTime( 1.4, 0 ); ag.gain.exponentialRampToValueAtTime( 0.001, 0.2 );
			a.connect( bp ); bp.connect( ag ); ag.connect( o.destination );
			var os = o.createOscillator(), og = o.createGain();
			os.frequency.setValueAtTime( 130, 0 ); os.frequency.exponentialRampToValueAtTime( 38, 0.16 );
			og.gain.setValueAtTime( 1, 0 ); og.gain.exponentialRampToValueAtTime( 0.001, 0.32 );
			os.connect( og ); og.connect( o.destination ); os.start( 0 ); os.stop( 0.35 );
			var t = o.createBufferSource(); t.buffer = nb;
			var lp = o.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
			var tg = o.createGain(); tg.gain.setValueAtTime( 0.35, 0.02 ); tg.gain.exponentialRampToValueAtTime( 0.001, 1.25 );
			t.connect( lp ); lp.connect( tg ); tg.connect( o.destination );
			a.start( 0 ); t.start( 0 );
		} ],
		drop: [ 2.1, function ( o ) {
			var os = o.createOscillator(), o2 = o.createOscillator(), g = o.createGain(), sh = o.createWaveShaper();
			sh.curve = curve( 1.8 );
			os.frequency.setValueAtTime( 180, 0 ); os.frequency.exponentialRampToValueAtTime( 31, 1.75 );
			o2.frequency.setValueAtTime( 360, 0 ); o2.frequency.exponentialRampToValueAtTime( 62, 1.75 );
			var g2 = o.createGain(); g2.gain.value = 0.18;
			g.gain.setValueAtTime( 0, 0 ); g.gain.linearRampToValueAtTime( 0.85, 0.012 ); g.gain.setValueAtTime( 0.85, 1.35 ); g.gain.exponentialRampToValueAtTime( 0.001, 2.05 );
			os.connect( sh ); o2.connect( g2 ); g2.connect( sh ); sh.connect( g ); g.connect( o.destination );
			os.start( 0 ); o2.start( 0 );
		} ],
		spring: [ 0.3, function ( o ) {
			var nz = o.createBufferSource(); nz.buffer = noiseBuf( o, 0.3 );
			var g = o.createGain(); g.gain.setValueAtTime( 1, 0 ); g.gain.exponentialRampToValueAtTime( 0.001, 0.12 );
			var os = o.createOscillator(), og = o.createGain();
			os.type = 'square'; os.frequency.value = 95; og.gain.setValueAtTime( 0.8, 0 ); og.gain.exponentialRampToValueAtTime( 0.001, 0.05 );
			nz.connect( g ); g.connect( o.destination ); os.connect( og ); og.connect( o.destination );
			nz.start( 0 ); os.start( 0 ); os.stop( 0.06 );
		} ],
		zap: [ 0.65, function ( o ) {
			var car = o.createOscillator(), mod = o.createOscillator(), mg = o.createGain(), g = o.createGain();
			car.frequency.setValueAtTime( 300, 0 ); car.frequency.exponentialRampToValueAtTime( 2400, 0.4 );
			mod.frequency.setValueAtTime( 450, 0 ); mod.frequency.exponentialRampToValueAtTime( 3600, 0.4 );
			mg.gain.setValueAtTime( 1400, 0 ); mg.gain.exponentialRampToValueAtTime( 10, 0.5 );
			g.gain.setValueAtTime( 0.45, 0 ); g.gain.exponentialRampToValueAtTime( 0.001, 0.6 );
			mod.connect( mg ); mg.connect( car.frequency ); car.connect( g ); g.connect( o.destination );
			car.start( 0 ); mod.start( 0 );
		} ]
	};
	function renderPads() {
		var sr = ctx.sampleRate;
		PADS.forEach( function ( p, i ) {
			var def = SYNTH[ p.id ];
			var o = new OfflineAudioContext( 2, Math.ceil( sr * def[ 0 ] ), sr );
			def[ 1 ]( o );
			o.startRendering().then( function ( b ) { if ( ! PADCUSTOM[ i ] ) { PADBUF[ i ] = b; } } );
		} );
		idb( 'readonly', function ( st ) { return st.getAll(); } ).then( function ( rows ) {
			( rows || [] ).forEach( function ( r ) {
				ctx.decodeAudioData( r.data.slice( 0 ) ).then( function ( b ) { PADCUSTOM[ r.pad ] = r.name; PADBUF[ r.pad ] = b; padLabels(); } ).catch( function () {} );
			} );
		} ).catch( function () {} );
	}
	function padLabels() {
		$$( '.st-pad' ).forEach( function ( el, i ) {
			el.querySelector( '.st-pad-n' ).textContent = PADCUSTOM[ i ] ? PADCUSTOM[ i ].toUpperCase().slice( 0, 14 ) : PADS[ i ].name;
			el.classList.toggle( 'is-custom', !! PADCUSTOM[ i ] );
		} );
	}
	function padHit( i, vel, src ) {
		if ( ! graph() ) { return; }
		vel = vel === undefined ? 1 : vel;
		var el = $$( '.st-pad' )[ i ];
		if ( el ) { el.classList.add( 'is-hit' ); setTimeout( function () { el.classList.remove( 'is-hit' ); }, 120 ); }
		if ( src !== 'auto' && AU ) { AU.record( 'pad', [ i, vel ] ); }
		if ( PADS[ i ].id === 'rewind' && ! PADCUSTOM[ i ] && trRewind() ) { return; }
		var b = PADBUF[ i ];
		if ( ! b ) { return; }
		var now = ctx.currentTime, old = PADVOICE[ i ];
		if ( old ) { try { old.g.gain.setTargetAtTime( 0, now, 0.01 ); old.s.stop( now + 0.08 ); } catch ( e ) {} }
		var s = ctx.createBufferSource(), g = ctx.createGain();
		s.buffer = b; g.gain.value = 0.25 + 0.75 * vel;
		s.connect( g ); g.connect( G.padBus );
		if ( PADS[ i ].id === 'spring' && ! PADCUSTOM[ i ] ) {
			// Feder-Tank anstoßen: der Schlag geht direkt in die Federhall-Einheit
			var sp = ctx.createGain(); sp.gain.value = 2.6 * ( 0.4 + 0.6 * vel ) * ( 0.4 + C.pads_vol.val );
			g.connect( sp ); sp.connect( S.g.inDrive );
			g.gain.value *= 0.35;
		}
		s.start( now );
		PADVOICE[ i ] = { s: s, g: g };
		if ( src !== 'auto' ) { say( 'PAD ' + ( i + 1 ) + ' · ' + ( PADCUSTOM[ i ] || PADS[ i ].name ), 900 ); }
	}
	PADS.forEach( function ( p, i ) {
		reg( 'pad' + ( i + 1 ), { name: 'PAD ' + ( i + 1 ) + ' (' + p.name + ')', type: 'pad', group: 'Sample-Pads', press: function ( on, vel ) { padHit( i, vel ); } } );
	} );
	reg( 'pads_vol', { name: 'PADS VOL', type: 'knob', def: 0.7, group: 'Sample-Pads', apply: function ( v ) { if ( G ) { param( G.padVol.gain, v * v * 1.6 ); } } } );
	reg( 'pads_echo', { name: 'PADS ECHO', type: 'knob', def: 0.35, group: 'Sample-Pads', apply: function ( v ) { if ( G ) { param( G.padSend.gain, v * v * 1.5 ); } } } );

	// Eigene Sounds (IndexedDB)
	function idb( mode, fn ) {
		return new Promise( function ( ok, fail ) {
			var rq = indexedDB.open( 'dubSirene', 1 );
			rq.onupgradeneeded = function () { rq.result.createObjectStore( 'pads', { keyPath: 'pad' } ); };
			rq.onerror = function () { fail( rq.error ); };
			rq.onsuccess = function () {
				var tx = rq.result.transaction( 'pads', mode ), r = fn( tx.objectStore( 'pads' ) );
				tx.oncomplete = function () { ok( r && r.result ); };
				tx.onerror = function () { fail( tx.error ); };
			};
		} );
	}
	function padAssign( i, file ) {
		if ( ! file || ! graph() ) { return; }
		file.arrayBuffer().then( function ( ab ) {
			return ctx.decodeAudioData( ab.slice( 0 ) ).then( function ( b ) {
				var name = file.name.replace( /\.[^.]+$/, '' );
				PADBUF[ i ] = b; PADCUSTOM[ i ] = name; padLabels();
				toast( 'Pad ' + ( i + 1 ) + ': ' + name );
				return idb( 'readwrite', function ( st ) { return st.put( { pad: i, name: name, data: ab } ); } );
			} );
		} ).catch( function () { toast( 'Diese Datei kann nicht als Sound geladen werden.' ); } );
	}
	function padReset( i ) {
		PADCUSTOM[ i ] = null; padLabels();
		idb( 'readwrite', function ( st ) { return st.delete( i ); } ).catch( function () {} );
		var def = SYNTH[ PADS[ i ].id ], o = new OfflineAudioContext( 2, Math.ceil( ctx.sampleRate * def[ 0 ] ), ctx.sampleRate );
		def[ 1 ]( o ); o.startRendering().then( function ( b ) { PADBUF[ i ] = b; } );
		toast( 'Pad ' + ( i + 1 ) + ': ' + PADS[ i ].name + ' wiederhergestellt' );
	}
	var menu = document.createElement( 'div' );
	menu.className = 'st-menu'; menu.hidden = true;
	document.body.appendChild( menu );
	function closeMenu() { menu.hidden = true; }
	document.addEventListener( 'pointerdown', function ( e ) { if ( ! menu.contains( e.target ) ) { closeMenu(); } }, true );
	$$( '.st-pad' ).forEach( function ( el, i ) {
		el.addEventListener( 'contextmenu', function ( e ) {
			e.preventDefault();
			if ( S.learning ) { return; }
			menu.innerHTML = '<button type="button" data-a="load">Eigenen Sound laden …</button>' + ( PADCUSTOM[ i ] ? '<button type="button" data-a="reset">Standard (' + PADS[ i ].name + ') wiederherstellen</button>' : '' );
			menu.style.left = Math.min( e.clientX, innerWidth - 260 ) + 'px'; menu.style.top = Math.min( e.clientY, innerHeight - 90 ) + 'px';
			menu.hidden = false;
			menu.onclick = function ( ev ) {
				var a = ev.target.getAttribute( 'data-a' ); closeMenu();
				if ( a === 'load' ) { pickFile( 'audio/*' ).then( function ( f ) { padAssign( i, f ); } ); }
				if ( a === 'reset' ) { padReset( i ); }
			};
		} );
	} );

	/* =====================================================================
	 * DUB-LOOPER
	 * ===================================================================== */
	var LP = { info: { state: 'empty', len: 0, pos: 0, sr: 48000 }, recStart: 0 };
	function lpSend( m ) { if ( G && G.loop ) { G.loop.port.postMessage( m ); } }
	function lpRec() {
		if ( ! graph() ) { return; }
		if ( ! G.loop ) { toast( 'Looper startet noch …' ); return; }
		var st = LP.info.state;
		if ( st === 'empty' ) { lpSend( { cmd: 'rec' } ); LP.info.state = 'rec'; LP.recStart = ctx.currentTime; say( 'LOOP REC ●' ); }
		else if ( st === 'rec' ) { lpClose(); }
		else if ( st === 'play' ) { lpSend( { cmd: 'dub' } ); LP.info.state = 'dub'; say( 'OVERDUB ●' ); }
		else if ( st === 'dub' ) { lpSend( { cmd: 'dub' } ); LP.info.state = 'play'; say( 'LOOP PLAY' ); }
		else if ( st === 'stop' ) { lpSend( { cmd: 'play', restart: true } ); lpSend( { cmd: 'dub' } ); LP.info.state = 'dub'; say( 'OVERDUB ●' ); }
	}
	function lpClose() {
		var secs = ctx.currentTime - LP.recStart, len = 0;
		if ( SET.loopSync && S.bpm ) {
			var beat = 60 / S.bpm, beats = Math.max( 1, Math.round( secs / beat ) );
			len = beats * beat * ctx.sampleRate;
			say( 'LOOP ' + beats + ( beats === 1 ? ' SCHLAG' : ' SCHLÄGE' ) );
		} else { say( 'LOOP PLAY' ); }
		lpSend( { cmd: 'close', len: len } );
	}
	function lpPlay() {
		if ( ! G || ! G.loop ) { return; }
		var st = LP.info.state;
		if ( st === 'rec' ) { lpClose(); }
		else if ( st === 'play' || st === 'dub' ) { lpSend( { cmd: 'stop' } ); LP.info.state = 'stop'; say( 'LOOP STOP' ); }
		else if ( st === 'stop' ) { lpSend( { cmd: 'play', restart: true } ); LP.info.state = 'play'; say( 'LOOP PLAY' ); }
	}
	reg( 'lp_rec', { name: 'LOOPER REC/DUB', type: 'trigger', group: 'Dub-Looper', press: lpRec } );
	reg( 'lp_play', { name: 'LOOPER PLAY/STOP', type: 'trigger', group: 'Dub-Looper', press: lpPlay } );
	reg( 'lp_undo', { name: 'LOOPER UNDO', type: 'trigger', group: 'Dub-Looper', press: function () { if ( LP.info.undo ) { lpSend( { cmd: 'undo' } ); say( 'LOOP UNDO' ); } else { say( 'NICHTS ZUM RÜCKGÄNGIG MACHEN' ); } } } );
	reg( 'lp_clear', { name: 'LOOPER CLEAR', type: 'trigger', group: 'Dub-Looper', press: function () { lpSend( { cmd: 'clear' } ); LP.info.state = 'empty'; say( 'LOOP GELÖSCHT' ); } } );
	reg( 'lp_sync', { name: 'LOOPER SYNC', type: 'toggle', group: 'Dub-Looper', press: function () { SET.loopSync = ! SET.loopSync; APP.save(); lit( 'lp_sync', SET.loopSync ); say( SET.loopSync ? 'LOOP SYNC AN' : 'LOOP SYNC AUS' ); } } );
	reg( 'lp_vol', { name: 'LOOPER VOL', type: 'knob', def: 0.7, group: 'Dub-Looper', apply: function ( v ) { if ( G ) { param( G.lpVol.gain, v * v * 1.6 ); } } } );
	reg( 'lp_echo', { name: 'LOOPER ECHO', type: 'knob', def: 0, group: 'Dub-Looper', apply: function ( v ) { if ( G ) { param( G.lpSend.gain, v * v * 1.5 ); } } } );
	lit( 'lp_sync', SET.loopSync );

	/* =====================================================================
	 * TEMPO · MIDI-CLOCK · ECHO-TEILUNG · SIRENEN-SYNC
	 * ===================================================================== */
	var DIVS = [ [ '1/16', 0.25 ], [ '1/8T', 1 / 3 ], [ '1/8', 0.5 ], [ '1/8.', 0.75 ], [ '1/4', 1 ] ];
	var SSYNC = [ [ 'off', 0, 'SYNC AUS' ], [ '1/1', 0.25, 'SYNC 1 TAKT' ], [ '1/2', 0.5, 'SYNC 1/2' ], [ '1/4', 1, 'SYNC 1/4' ], [ '1/8', 2, 'SYNC 1/8' ], [ '1/16', 4, 'SYNC 1/16' ] ];
	function divFactor( name ) { for ( var i = 0; i < DIVS.length; i++ ) { if ( DIVS[ i ][ 0 ] === name ) { return DIVS[ i ][ 1 ]; } } return 0.5; }
	function divMs( name, bpm, clampOnly ) {
		var ms = divFactor( name ) * 60000 / bpm;
		if ( clampOnly ) { return clamp( ms, 50, 600 ); }
		while ( ms > 600 ) { ms /= 2; }
		while ( ms < 50 ) { ms *= 2; }
		return ms;
	}
	function applyDiv() {
		if ( ! S.knobs.t_time ) { return; }
		S.setKnob( 't_time', DS.tapeV( divMs( SET.echoDiv, S.bpm ) ), true );
		S.apply( 't_time' );
	}
	function applySirenSync() {
		var f = 0;
		SSYNC.forEach( function ( x ) { if ( x[ 0 ] === SET.sirenSync ) { f = x[ 1 ]; } } );
		if ( ! f ) { return; }
		var hz = clamp( S.bpm / 60 * f, 0.221, 10.5 );
		S.setSpeed( Math.log( hz / 0.22 ) / Math.log( 48 ), true );
		S.applySpeed();
	}
	function setTempo( bpm, src ) {
		bpm = Math.round( clamp( bpm, 40, 200 ) * 10 ) / 10;
		S.bpm = bpm;
		var inp = $( '.st-bpm' );
		if ( document.activeElement !== inp ) { inp.value = bpm; }
		if ( src !== 'preset' ) { applyDiv(); }
		applySirenSync();
		dirty();
	}
	var origTap = S.tap;
	S.tap = function () {
		var r = origTap.apply( S, arguments );
		if ( S.taps.length >= 2 ) { setTempo( S.bpm, 'tap' ); }
		return r;
	};
	$( '.st-bpm' ).addEventListener( 'change', function ( e ) { var v = parseFloat( e.target.value ); if ( v ) { setTempo( v, 'manual' ); say( 'TEMPO ' + S.bpm + ' BPM' ); } e.target.blur(); } );
	$( '.st-bpm' ).addEventListener( 'keydown', function ( e ) { e.stopPropagation(); if ( e.key === 'Enter' ) { e.target.blur(); } } );

	function cycleSetting( key, list, i ) {
		var cur = 0;
		list.forEach( function ( x, k ) { if ( x[ 0 ] === SET[ key ] ) { cur = k; } } );
		var n = i === undefined ? ( cur + 1 ) % list.length : i;
		SET[ key ] = list[ n ][ 0 ]; APP.save();
		return list[ n ];
	}
	reg( 'echo_div', { name: 'ECHO-NOTENWERT', type: 'select', group: 'Tempo & Sync',
		count: function () { return DIVS.length; },
		press: function () { this.choose(); },
		choose: function ( i ) { var d = cycleSetting( 'echoDiv', DIVS, i ); applyDiv(); paintTop(); say( 'ECHO ' + d[ 0 ] + ' · ' + Math.round( divMs( d[ 0 ], S.bpm ) ) + ' ms' ); } } );
	reg( 'siren_sync', { name: 'SIRENEN-SYNC', type: 'select', group: 'Tempo & Sync',
		count: function () { return SSYNC.length; },
		press: function () { this.choose(); },
		choose: function ( i ) { var d = cycleSetting( 'sirenSync', SSYNC, i ); applySirenSync(); paintTop(); say( d[ 2 ] ); } } );
	reg( 'clock_sync', { name: 'MIDI-CLOCK FOLGEN', type: 'toggle', group: 'Tempo & Sync',
		press: function () { SET.clockSync = ! SET.clockSync; APP.save(); paintTop(); say( SET.clockSync ? 'MIDI CLOCK: FOLGEN' : 'MIDI CLOCK: IGNORIEREN' ); } } );
	var TT = [ [ 'studio', 'STUDIO' ], [ 'classic', 'KLASSIK' ], [ 'worn', 'ABGENUTZT' ], [ 'broken', 'KAPUTT' ] ];
	function setTape( name, quiet ) {
		SET.tapeType = name; APP.save(); S.setTapeType( name ); paintTop();
		if ( ! quiet ) { TT.forEach( function ( t ) { if ( t[ 0 ] === name ) { say( 'BAND: ' + t[ 1 ] ); } } ); }
	}
	reg( 'tape_type', { name: 'BANDSORTE', type: 'select', group: 'Tempo & Sync',
		count: function () { return TT.length; },
		press: function () { this.choose(); },
		choose: function ( i ) { var cur = 0; TT.forEach( function ( t, k ) { if ( t[ 0 ] === S.cfg.tapeType ) { cur = k; } } ); setTape( TT[ i === undefined ? ( cur + 1 ) % TT.length : i ][ 0 ] ); dirty(); } } );

	var CLK = { ticks: [], n: 0, last: 0, bpm: 0, beat: 0 };
	var START_HOOKS = [];
	function onClock( d, ev ) {
		var st = d[ 0 ], now = ( ev && ev.timeStamp ) || performance.now();
		if ( st === 0xf8 ) {
			CLK.ticks.push( now ); if ( CLK.ticks.length > 73 ) { CLK.ticks.shift(); }
			CLK.last = now; CLK.n++;
			if ( CLK.n % 24 === 0 ) {
				CLK.beat++;
				if ( SET.clockSync ) { S.beat0 = performance.now(); }
			}
			if ( CLK.ticks.length >= 25 && CLK.n % 6 === 0 ) {
				var span = now - CLK.ticks[ 0 ];
				var bpm = 60000 * ( CLK.ticks.length - 1 ) / 24 / span;
				if ( bpm > 30 && bpm < 300 && Math.abs( bpm - CLK.bpm ) >= 0.3 ) {
					CLK.bpm = bpm;
					if ( SET.clockSync ) { setTempo( bpm, 'clock' ); }
				}
			}
			return;
		}
		if ( st === 0xfa || st === 0xfb ) {
			CLK.n = 0; CLK.ticks = [];
			if ( SET.clockSync ) {
				S.beat0 = performance.now();
				if ( LP.info.state === 'play' || LP.info.state === 'dub' ) { lpSend( { cmd: 'sync' } ); }
				if ( AU.playing ) { AU.restart(); }
				START_HOOKS.forEach( function ( fn ) { fn(); } );
				say( 'MIDI START' );
			}
		}
	}

	/* =====================================================================
	 * Roh-MIDI: Geräte- und Kanalfilter, Clock, Program Change → Preset, Aktivitäts-LED
	 * ===================================================================== */
	var midiLed = $( '.st-midi-led' );
	DS.setRawHook( function ( d, ev ) {
		var st = d[ 0 ];
		if ( SET.midiIn !== 'all' && ev && ev.target && ev.target.id && ev.target.id !== SET.midiIn ) { return true; }
		if ( st >= 0xf0 ) { onClock( d, ev ); return true; }
		if ( SET.midiCh && ( st & 0x0f ) !== SET.midiCh - 1 ) { return true; }
		midiLed.classList.add( 'is-on' ); clearTimeout( midiLed.tm ); midiLed.tm = setTimeout( function () { midiLed.classList.remove( 'is-on' ); }, 80 );
		if ( ( st & 0xf0 ) === 0xc0 ) {
			if ( SET.pcPresets && ! S.learning ) { var list = allPresets(); if ( d[ 1 ] < list.length ) { selectPreset( d[ 1 ] ); } }
			return true;
		}
		return false;
	} );

	/* =====================================================================
	 * ZUSTAND · PRESETS
	 * ===================================================================== */
	var EXT_KNOBS = [ 'tr_low', 'tr_mid', 'tr_high', 'tr_rate', 'tr_vol', 'tr_echo', 'live_mon', 'pads_vol', 'pads_echo', 'lp_vol', 'lp_echo' ];
	function getState( withExt ) {
		var st = { v: {}, wave: S.wave, speed: S.speed, heads: S.heads.slice(), power: S.power, tapeType: S.cfg.tapeType, bpm: S.bpm };
		Object.keys( S.knobs ).forEach( function ( id ) { st.v[ id ] = S.val[ id ]; } );
		if ( withExt ) { st.ext = {}; EXT_KNOBS.forEach( function ( id ) { st.ext[ id ] = C[ id ].val; } ); }
		return st;
	}
	function applyState( st ) {
		if ( ! st ) { return; }
		Object.keys( st.v || {} ).forEach( function ( id ) {
			if ( S.knobs[ id ] && typeof st.v[ id ] === 'number' ) { S.setKnob( id, st.v[ id ], true ); if ( S.g ) { S.apply( id ); } }
		} );
		if ( st.wave ) { S.setWave( st.wave, true ); }
		if ( typeof st.speed === 'number' ) { S.setSpeed( st.speed, true ); S.applySpeed(); }
		if ( st.heads && st.heads.length === 3 ) { S.heads = st.heads.map( Boolean ); S.applyHeads(); }
		if ( typeof st.power === 'boolean' ) { S.power = st.power; S.applyPower(); }
		S.updateTapeUi();
		if ( st.tapeType && DS.tapeTypes[ st.tapeType ] ) { setTape( st.tapeType, true ); }
		if ( st.ext ) { Object.keys( st.ext ).forEach( function ( id ) { if ( C[ id ] ) { setVal( id, st.ext[ id ], 'silent' ); } } ); }
		paintProxy();
		S.wake();
	}
	function presetState( p ) {
		var st = { v: {}, wave: p.wave, speed: p.speed / 10, heads: p.heads.map( Boolean ), power: true, tapeType: p.tape };
		[ 'depth', 'filter', 'volume', 'in_input', 'in_dwell', 'in_tone', 'in_mix', 't_input', 't_fb', 't_bass', 't_mid', 't_treble', 't_level', 'x_in', 'x_out' ].forEach( function ( k ) {
			if ( typeof p[ k ] === 'number' ) { st.v[ k ] = clamp( p[ k ] / 10, 0, 1 ); }
		} );
		st.v.pitch = ( clamp( p.pitch || 0, -12, 12 ) + 12 ) / 24;
		var clockOn = SET.clockSync && performance.now() - CLK.last < 1500;
		var bpm = clockOn ? S.bpm : ( p.bpm || S.bpm );
		var ms = typeof p.time === 'number' ? p.time : divMs( p.time || '1/8', bpm, true );
		st.v.t_time = DS.tapeV( clamp( ms, 50, 600 ) );
		st.bpm = bpm;
		return st;
	}
	function userPresets() { var u = load( UKEY, [] ); return Array.isArray( u ) ? u : []; }
	function allPresets() {
		return PRESETS.map( function ( p ) { return { name: p.name, info: p.info, studio: p }; } )
			.concat( userPresets().map( function ( u ) { return { name: u.name, info: 'Eigenes Preset', user: u }; } ) );
	}
	var curPreset = -1;
	function fillPresets() {
		var sel = $( '.st-preset' ), u = userPresets();
		sel.innerHTML = '<option value="-1" disabled>— Preset wählen —</option><optgroup label="Studio-Presets">' +
			PRESETS.map( function ( p, i ) { return '<option value="' + i + '" title="' + esc( p.info ) + '">' + esc( p.name ) + '</option>'; } ).join( '' ) + '</optgroup>' +
			( u.length ? '<optgroup label="Eigene Presets">' + u.map( function ( p, i ) { return '<option value="' + ( PRESETS.length + i ) + '">' + esc( p.name ) + '</option>'; } ).join( '' ) + '</optgroup>' : '' );
		sel.value = String( curPreset );
	}
	function selectPreset( i, quiet ) {
		var list = allPresets();
		if ( ! list.length ) { return; }
		i = ( i + list.length ) % list.length;
		var p = list[ i ];
		curPreset = i;
		if ( p.studio ) {
			var st = presetState( p.studio );
			applyState( st );
			if ( st.bpm !== S.bpm ) { setTempo( st.bpm, 'preset' ); }
		} else {
			applyState( p.user.state );
			if ( p.user.state.bpm && ! ( SET.clockSync && performance.now() - CLK.last < 1500 ) ) { setTempo( p.user.state.bpm, 'preset' ); }
		}
		applySirenSync();
		$( '.st-preset' ).value = String( i );
		$( '.st-preset' ).title = p.info || '';
		if ( ! quiet ) { say( 'PRESET ' + ( i + 1 ) + ': ' + p.name.toUpperCase(), 2200 ); toast( p.name + ( p.info && p.studio ? ' – ' + p.info : '' ) ); }
		dirty();
	}
	$( '.st-preset' ).addEventListener( 'change', function ( e ) { selectPreset( +e.target.value ); e.target.blur(); } );
	reg( 'p_prev', { name: 'PRESET ZURÜCK', type: 'trigger', group: 'Presets', press: function () { selectPreset( curPreset < 0 ? 0 : curPreset - 1 ); } } );
	reg( 'p_next', { name: 'PRESET VOR', type: 'trigger', group: 'Presets', press: function () { selectPreset( curPreset + 1 ); } } );
	EXT.p_select = {
		name: 'PRESET-WAHL (Drehregler)',
		midi: function ( m ) {
			var n = allPresets().length, i = Math.min( n - 1, Math.floor( m.val * n ) );
			if ( m.kind === 'note' ) { if ( m.on ) { selectPreset( curPreset + 1 ); } return; }
			if ( i !== curPreset ) { selectPreset( i ); }
		}
	};
	C.p_select = { id: 'p_select', name: EXT.p_select.name, group: 'Presets' };

	$( '.st-save' ).addEventListener( 'click', function () {
		var u = userPresets(), k = curPreset - PRESETS.length;
		if ( k >= 0 && u[ k ] ) { u[ k ].state = getState(); store( UKEY, u ); toast( '„' + u[ k ].name + '“ gespeichert' ); }
		else { saveAs(); }
	} );
	$( '.st-saveas' ).addEventListener( 'click', saveAs );
	function saveAs() {
		var base = curPreset >= 0 && allPresets()[ curPreset ] ? allPresets()[ curPreset ].name : 'Mein Sound';
		ask( 'Neues Preset', 'Name für den aktuellen Klang:', base + ' (eigen)' ).then( function ( name ) {
			if ( ! name ) { return; }
			var u = userPresets();
			u.push( { name: name.slice( 0, 60 ), state: getState() } );
			store( UKEY, u );
			curPreset = PRESETS.length + u.length - 1;
			fillPresets();
			toast( '„' + name + '“ gespeichert' );
		} );
	}

	var dirtyT = 0;
	function dirty() {
		clearTimeout( dirtyT );
		dirtyT = setTimeout( saveLast, 600 );
	}
	function saveLast() { var st = getState( true ); st.preset = curPreset; store( LKEY, st ); }
	window.addEventListener( 'beforeunload', saveLast );

	/* =====================================================================
	 * REGLERFAHRTEN (Automation): Bewegungen aufnehmen und abspielen
	 * ===================================================================== */
	AU = {
		events: [], len: 0, snap: null, rec: false, playing: false, loop: !! SET.autoLoop, replaying: false,
		t0: 0, idx: 0, pend: null, timer: 0, held: {},
		now: function () { return performance.now(); },
		record: function ( m, a ) {
			if ( ! this.rec || this.replaying ) { return; }
			var t = this.now() - this.t0;
			if ( this.playing && this.len ) { t = t % this.len; }
			( this.pend || this.events ).push( { t: t, m: m, a: a } );
			paintAuto();
		},
		startRec: function () {
			if ( this.playing && this.events.length ) { this.pend = []; }
			else { this.events = []; this.pend = null; this.snap = getState( true ); this.t0 = this.now(); this.len = 0; }
			this.rec = true; lit( 'au_rec', true ); say( this.pend ? 'REGLERFAHRTEN: OVERDUB ●' : 'REGLERFAHRTEN: AUFNAHME ●' );
		},
		stopRec: function () {
			if ( ! this.rec ) { return; }
			this.rec = false; lit( 'au_rec', false );
			if ( this.pend ) {
				this.events = this.events.concat( this.pend ).sort( function ( a, b ) { return a.t - b.t; } );
				this.pend = null;
				var el = ( this.now() - this.t0 ) % this.len, k = 0;
				while ( k < this.events.length && this.events[ k ].t <= el ) { k++; }
				this.idx = k;
			} else {
				this.len = this.now() - this.t0;
				if ( ! this.events.length ) { this.len = 0; this.snap = null; say( 'KEINE BEWEGUNG AUFGENOMMEN' ); paintAuto(); return; }
			}
			this.save(); paintAuto();
			say( 'REGLERFAHRTEN: ' + this.events.length + ' BEWEGUNGEN' );
		},
		play: function () {
			if ( ! this.events.length ) { say( 'KEINE REGLERFAHRTEN' ); return; }
			if ( this.rec ) { this.stopRec(); }
			this.playing = true; lit( 'au_play', true );
			this.restart();
			var self = this;
			clearInterval( this.timer );
			this.timer = setInterval( function () { self.tick(); }, 4 );
			say( 'REGLERFAHRTEN: PLAY' );
		},
		restart: function () {
			this.release();
			this.replaying = true; applyState( this.snap ); this.replaying = false;
			this.t0 = this.now(); this.idx = 0;
		},
		stop: function () {
			if ( this.rec ) { this.stopRec(); }
			this.playing = false; clearInterval( this.timer ); lit( 'au_play', false );
			this.release(); paintAuto();
			say( 'REGLERFAHRTEN: STOP' );
		},
		release: function () {
			this.replaying = true;
			if ( this.held.setPressed ) { S.setPressed( false ); }
			if ( this.held.setBrake ) { S.setBrake( false ); }
			if ( this.held.setThrow ) { S.setThrow( false ); }
			if ( this.held.setRunaway ) { S.setRunaway( false ); }
			this.held = {};
			this.replaying = false;
		},
		tick: function () {
			var el = this.now() - this.t0;
			this.replaying = true;
			try {
				while ( this.idx < this.events.length && this.events[ this.idx ].t <= el ) { this.fire( this.events[ this.idx++ ] ); }
			} finally { this.replaying = false; }
			if ( el >= this.len ) {
				if ( this.loop ) { this.restart(); }
				else { this.stop(); }
			}
		},
		fire: function ( e ) {
			if ( e.m === 'ext' ) { if ( C[ e.a[ 0 ] ] ) { setVal( e.a[ 0 ], e.a[ 1 ], 'auto' ); } return; }
			if ( e.m === 'pad' ) { padHit( e.a[ 0 ], e.a[ 1 ], 'auto' ); return; }
			if ( typeof S[ e.m ] === 'function' ) {
				if ( /^set(Pressed|Brake|Throw|Runaway)$/.test( e.m ) ) { this.held[ e.m ] = !! e.a[ 0 ]; }
				S[ e.m ].apply( S, e.a );
			}
		},
		clear: function () {
			this.stop(); this.events = []; this.len = 0; this.snap = null; this.save(); paintAuto();
			say( 'REGLERFAHRTEN GELÖSCHT' );
		},
		save: function () { store( AKEY, { events: this.events.slice( 0, 20000 ), len: this.len, snap: this.snap } ); }
	};
	( function () { var a = load( AKEY, null ); if ( a && Array.isArray( a.events ) ) { AU.events = a.events; AU.len = a.len || 0; AU.snap = a.snap; } } )();
	// Bewegungen am Gerät mitschreiben
	[ 'setKnob', 'setWave', 'setSpeed', 'setPressed', 'setHold', 'setHead', 'setPower', 'setBrake', 'setThrow', 'setRunaway' ].forEach( function ( name ) {
		var orig = S[ name ];
		S[ name ] = function () {
			var r = orig.apply( S, arguments ), a = Array.prototype.slice.call( arguments );
			var silent = ( name === 'setKnob' && a[ 2 ] ) || ( ( name === 'setWave' || name === 'setSpeed' ) && a[ 1 ] );
			if ( name === 'setKnob' ) { paintProxy( a[ 0 ] ); }
			if ( ! silent ) {
				AU.record( name, name === 'setKnob' ? [ a[ 0 ], S.val[ a[ 0 ] ] ] : a.slice( 0, 2 ) );
				if ( name !== 'setPressed' && name !== 'setBrake' && name !== 'setThrow' && name !== 'setRunaway' ) { dirty(); }
			}
			return r;
		};
	} );
	reg( 'au_rec', { name: 'REGLERFAHRTEN REC', type: 'toggle', group: 'Reglerfahrten', press: function () { if ( AU.rec ) { AU.stopRec(); } else { AU.startRec(); } } } );
	reg( 'au_play', { name: 'REGLERFAHRTEN PLAY', type: 'toggle', group: 'Reglerfahrten', press: function () { if ( AU.playing ) { AU.stop(); } else { AU.play(); } } } );
	reg( 'au_loop', { name: 'REGLERFAHRTEN LOOP', type: 'toggle', group: 'Reglerfahrten', press: function () { AU.loop = ! AU.loop; SET.autoLoop = AU.loop; APP.save(); lit( 'au_loop', AU.loop ); say( AU.loop ? 'REGLERFAHRTEN LOOP AN' : 'REGLERFAHRTEN LOOP AUS' ); } } );
	reg( 'au_clear', { name: 'REGLERFAHRTEN CLEAR', type: 'trigger', group: 'Reglerfahrten', press: function () { AU.clear(); } } );
	lit( 'au_loop', AU.loop );
	function paintAuto() {
		var n = AU.events.length + ( AU.pend ? AU.pend.length : 0 );
		$( '.st-austate' ).textContent = AU.rec ? 'AUFNAHME · ' + n : ( n ? n + ' Bewegungen · ' + fmtTime( AU.len / 1000 ) : 'leer' );
	}

	/* =====================================================================
	 * Kopfleiste: Anzeige, Learn, Panel, Hilfe
	 * ===================================================================== */
	function paintTop() {
		C.echo_div.els[ 0 ].querySelector( '.st-txt' ).textContent = 'ECHO ' + SET.echoDiv;
		SSYNC.forEach( function ( x ) { if ( x[ 0 ] === SET.sirenSync ) { C.siren_sync.els[ 0 ].querySelector( '.st-txt' ).textContent = x[ 2 ]; } } );
		lit( 'siren_sync', SET.sirenSync !== 'off' );
		TT.forEach( function ( t ) { if ( t[ 0 ] === S.cfg.tapeType ) { C.tape_type.els[ 0 ].querySelector( '.st-txt' ).textContent = 'BAND: ' + t[ 1 ]; } } );
		lit( 'clock_sync', SET.clockSync );
	}
	$( '.st-learn' ).addEventListener( 'click', function () { S.setLearn( ! S.learning ); } );
	function togglePanel() { SET.panel = ! SET.panel; APP.save(); root.classList.toggle( 'no-panel', ! SET.panel ); }
	$( '.st-panel-t' ).addEventListener( 'click', togglePanel );
	$( '.st-help-t' ).addEventListener( 'click', function () { openHelp(); } );
	$( '.st-set-t' ).addEventListener( 'click', function () { openSettings(); } );
	var learnObs = new MutationObserver( function () { $( '.st-learn' ).classList.toggle( 'is-on', root.classList.contains( 'is-learn' ) ); } );
	learnObs.observe( root, { attributes: true, attributeFilter: [ 'class' ] } );

	// Drag & Drop: Audiodatei aufs Fenster = Track, auf ein Pad = eigener Pad-Sound
	var dragN = 0, DROP_HOOKS = [];
	window.addEventListener( 'dragenter', function ( e ) { if ( e.dataTransfer && Array.prototype.indexOf.call( e.dataTransfer.types, 'Files' ) > -1 ) { dragN++; root.classList.add( 'is-drag' ); } } );
	window.addEventListener( 'dragleave', function () { dragN = Math.max( 0, dragN - 1 ); if ( ! dragN ) { root.classList.remove( 'is-drag' ); } } );
	window.addEventListener( 'dragover', function ( e ) {
		$$( '.st-pad' ).forEach( function ( p ) { p.classList.toggle( 'is-target', p.contains( e.target ) ); } );
		drop.classList.toggle( 'is-pad', !! ( e.target.closest && e.target.closest( '.st-pad' ) ) );
	} );
	window.addEventListener( 'drop', function ( e ) {
		dragN = 0; root.classList.remove( 'is-drag' );
		$$( '.st-pad' ).forEach( function ( p ) { p.classList.remove( 'is-target' ); } );
		var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[ 0 ];
		if ( ! f ) { return; }
		for ( var h = 0; h < DROP_HOOKS.length; h++ ) { if ( DROP_HOOKS[ h ]( e, f ) ) { return; } }
		var pad = e.target.closest && e.target.closest( '.st-pad' );
		if ( pad ) { padAssign( +pad.getAttribute( 'data-pad' ), f ); } else { trLoad( f ); }
	} );

	/* =====================================================================
	 * Tastatur (zusätzlich zu den Tasten des Geräts)
	 * ===================================================================== */
	var KEYMAP = { x: 'tr_play', o: 'lp_rec', i: 'lp_play', u: 'au_rec', z: 'au_play', y: 'au_play', ',': 'p_prev', '.': 'p_next' };
	function typing( el ) { return el && ( el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test( el.tagName ) ); }
	document.addEventListener( 'keydown', function ( e ) {
		if ( e.metaKey || e.ctrlKey || e.altKey || typing( e.target ) || $( '.st-modal' ) ) { return; }
		if ( ! SET.keys ) { return; }
		var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		if ( e.repeat ) { return; }
		for ( var i = 0; i < PADS.length; i++ ) { if ( PADS[ i ].key === k ) { e.preventDefault(); if ( S.learning ) { S.selectLearn( 'pad' + ( i + 1 ) ); } else { padHit( i, 1 ); } return; } }
		var map = KEYMAP;
		if ( map[ k ] ) { e.preventDefault(); if ( S.learning ) { S.selectLearn( map[ k ] ); } else { C[ map[ k ] ].press( true ); } }
	}, true );

	/* =====================================================================
	 * Dialoge: Eingabe, Hilfe, Einstellungen
	 * ===================================================================== */
	window.addEventListener( 'keydown', function ( e ) {
		var ms = $$( '.st-modal' );
		if ( ! ms.length ) { return; }
		var m = ms[ ms.length - 1 ];
		if ( e.key === 'Escape' ) { e.preventDefault(); e.stopPropagation(); m.close(); return; }
		if ( typing( e.target ) && m.contains( e.target ) ) { return; }
		e.stopPropagation();
	}, true );
	window.addEventListener( 'keyup', function ( e ) { if ( $( '.st-modal' ) && ! typing( e.target ) ) { e.stopPropagation(); } }, true );
	function modal( cls, html ) {
		var m = document.createElement( 'div' );
		m.className = 'st-modal ' + cls;
		m.innerHTML = '<div class="st-dlg" role="dialog" aria-modal="true">' + html + '</div>';
		document.body.appendChild( m );
		m.addEventListener( 'pointerdown', function ( e ) { if ( e.target === m ) { m.close(); } } );
		m.close = function () { m.remove(); if ( m.onclose ) { m.onclose(); } };
		return m;
	}
	function ask( title, text, value ) {
		return new Promise( function ( ok ) {
			var m = modal( 'st-ask', '<h2>' + esc( title ) + '</h2><p>' + esc( text ) + '</p><input type="text" class="st-in" maxlength="60"><div class="st-acts"><button type="button" class="st-tbtn" data-a="no">Abbrechen</button><button type="button" class="st-tbtn st-pri" data-a="ok">OK</button></div>' );
			var inp = $( '.st-in', m ); inp.value = value || ''; setTimeout( function () { inp.focus(); inp.select(); }, 20 );
			var done = function ( v ) { m.onclose = null; m.close(); ok( v ); };
			m.onclose = function () { ok( null ); };
			$( '[data-a="ok"]', m ).onclick = function () { done( inp.value.trim() ); };
			$( '[data-a="no"]', m ).onclick = function () { done( null ); };
			inp.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Enter' ) { done( inp.value.trim() ); } } );
		} );
	}
	function openHelp() {
		var m = modal( 'st-help', '<button type="button" class="st-x" aria-label="Schließen">×</button><h2>Kurzanleitung</h2><div class="st-cols">' +
			'<div><h3>Sirene & Bandecho</h3><ul>' +
			'<li><b>Leertaste</b> oder SPEED halten = Sirene spielt und wird schneller</li><li><b>1–4</b> Wellenform · <b>H</b> ON/HOLD</li>' +
			'<li><b>B</b> Tape Stop · <b>E</b> Dub Throw · <b>F</b> Runaway (gedrückt halten)</li><li><b>T</b> Tap Tempo · <b>R</b> MP3-Aufnahme · <b>P</b> Bandecho an/aus</li>' +
			'<li>Drehknöpfe ziehen, <b>Shift</b> = fein, Doppelklick = Startwert</li></ul>' +
			'<h3>Presets</h3><ul><li><b>,</b> und <b>.</b> = vorheriges / nächstes Preset</li><li>„Neu …“ speichert den aktuellen Klang als eigenes Preset</li><li>MIDI Program Change 0–127 wählt Preset 1–128</li></ul></div>' +
			'<div><h3>Studio-Leiste</h3><ul>' +
			'<li><b>Track:</b> Audiodatei ins Fenster ziehen, <b>X</b> Play/Pause. LOW/MID/HIGH ganz links = Kill (Dub-Mix!)</li>' +
			'<li><b>Pads:</b> Tasten <b>A S D G J K L Ö</b>. Rechtsklick oder Datei auf ein Pad ziehen = eigener Sound. REWIND dreht einen laufenden Track zurück.</li>' +
			'<li><b>Looper:</b> <b>O</b> = Aufnahme → Wiedergabe → Overdub, <b>I</b> = Play/Stop. SYNC rundet auf ganze Schläge.</li>' +
			'<li><b>Reglerfahrten:</b> <b>U</b> = Aufnahme, <b>Z</b> = Abspielen. REC während PLAY = Bewegungen dazu aufnehmen.</li>' +
			'<li><b>Live In:</b> MIC (nur ins Echo) oder LINE (trocken + Echo), Gerät oben wählen. Kopfhörer benutzen!</li></ul>' +
			'<h3>Dub Mix (Version 2.1)</h3><ul><li><b>Q</b> wechselt zwischen STUDIO und DUB MIX · <b>N</b> Mix Play/Stop</li>' +
			'<li>Stems (Drums, Bass …) per Klick oder Ziehen laden, sonst spielt die <b>Riddim-Maschine</b> (One Drop, Rockers, Steppers). <b>5–0</b> = Kanal stumm, THROW halten = Kanal ins Echo.</li>' +
			'<li><b>C</b> Federhall anstoßen · Big-Knob-Hochpass und Phaser wirken auf den Mix (oder alles)</li>' +
			'<li><b>V</b> Soundsystem-Ansicht (Vollbild, <b>Esc</b> zurück) · HANDY oben = Fernbedienung per QR-Code im WLAN</li></ul>' +
			'<h3>MIDI</h3><ul><li><b>M</b> oder MIDI LEARN: Element anklicken, dann am Controller bewegen. <b>Entf</b> löscht, <b>Esc</b> beendet.</li>' +
			'<li>Jeder Regler, Knopf, Schalter, jedes Pad, Looper und Presets sind belegbar – Übersicht unter ⚙ → MIDI.</li>' +
			'<li>MIDI-Clock: Echo und (wenn SYNC) Sirene folgen dem Tempo, START setzt Looper und Reglerfahrten auf Takt 1.</li></ul></div></div>' );
		$( '.st-x', m ).onclick = function () { m.close(); };
	}

	var GROUPS = [
		[ 'Sirene', [ 'speed', 'hold', 'wave', 'pitch', 'depth', 'filter', 'volume' ] ],
		[ 'Federhall', [ 'in_input', 'in_dwell', 'in_tone', 'in_mix' ] ],
		[ 'Bandecho', [ 't_input', 't_time', 't_fb', 't_bass', 't_mid', 't_treble', 't_level', 't_head1', 't_head2', 't_head3', 't_power', 't_mic', 't_line' ] ],
		[ 'Effekt-Leiste', [ 'x_stop', 'x_throw', 'x_runaway', 'x_tap', 'x_rec', 'x_in', 'x_out' ] ]
	];
	function mapGroups() {
		var g = GROUPS.slice(), by = {};
		Object.keys( C ).forEach( function ( id ) { var gr = C[ id ].group || 'Weitere'; ( by[ gr ] = by[ gr ] || [] ).push( id ); } );
		[ 'Presets', 'Tempo & Sync', 'Track', 'Live-Eingang', 'Sample-Pads', 'Dub-Looper', 'Reglerfahrten', 'Dub-Mischpult', 'Riddim-Maschine', 'Effekte', 'Ansicht' ].forEach( function ( k ) { if ( by[ k ] ) { g.push( [ k, by[ k ] ] ); } } );
		return g;
	}
	var NAMES = {
		speed: 'SPEED (Sirene spielen)', hold: 'ON / HOLD', wave: 'WAVEFORM', pitch: 'PITCH', depth: 'MOD DEPTH', filter: 'TONE / FILTER', volume: 'VOLUME',
		in_input: 'Federhall INPUT', in_dwell: 'Federhall DWELL', in_tone: 'Federhall TONE', in_mix: 'Federhall MIX',
		t_input: 'Echo INPUT', t_time: 'DELAY TIME', t_fb: 'FEEDBACK', t_bass: 'BASS', t_mid: 'MID', t_treble: 'TREBLE', t_level: 'ECHO LEVEL',
		t_head1: 'TONKOPF 1', t_head2: 'TONKOPF 2', t_head3: 'TONKOPF 3', t_power: 'POWER (Bandecho)', t_mic: 'MIC-Eingang', t_line: 'LINE-Eingang',
		x_stop: 'TAPE STOP', x_throw: 'DUB THROW', x_runaway: 'RUNAWAY', x_tap: 'TAP TEMPO', x_rec: 'RECORD (MP3)', x_in: 'INPUT (MIC/LINE-Pegel)', x_out: 'OUTPUT'
	};
	var origName = S.ctlName;
	S.ctlName = function ( id ) { return NAMES[ id ] || origName.call( S, id ); };
	function assigned() { var m = DS.loadMap(), by = {}; Object.keys( m ).forEach( function ( k ) { by[ m[ k ] ] = DS.keyName( k ); } ); return by; }

	function openSettings( tab ) {
		var tapes = [ [ 'studio', 'Studio – frisches Band, sauber und klar', 'Kaum Leiern, helle Wiederholungen, wenig Sättigung.' ], [ 'classic', 'Klassik – Space-Echo-Sound (Standard)', 'Warm, leicht leiernd, jede Wiederholung dunkler.' ], [ 'worn', 'Abgenutzt – King-Tubby-Band', 'Deutliches Leiern, dumpfe Wiederholungen, leises Bandrauschen.' ], [ 'broken', 'Kaputt – Lo-Fi', 'Starkes Eiern und Flattern, sehr dunkel, dreckig, hörbares Rauschen.' ] ];
		var reels = [ [ 'reel-1', 'Dub Recorder Studio – Creme' ], [ 'reel-1-alu', 'Dub Recorder Studio – Aluminium' ], [ 'reel-1-black', 'Dub Recorder Studio – Bakelit schwarz' ], [ 'reel-1-red', 'Dub Recorder Studio – Rot' ], [ 'reel-1-gold', 'Dub Recorder Studio – Messing' ], [ 'reel-2', 'Jah Sound System – Creme' ], [ 'reel-2-alu', 'Jah Sound System – Aluminium' ], [ 'reel-2-black', 'Jah Sound System – Bakelit schwarz' ], [ 'reel-2-red', 'Jah Sound System – Rot' ], [ 'reel-2-gold', 'Jah Sound System – Messing' ], [ 'custom', 'Eigenes Bild …' ] ];
		function reelSel( side ) { return '<select data-reel="' + side + '">' + reels.map( function ( r ) { return '<option value="' + r[ 0 ] + '"' + ( SET[ 'reel' + side ] === r[ 0 ] ? ' selected' : '' ) + '>' + r[ 1 ] + '</option>'; } ).join( '' ) + '</select>'; }
		function chk( key, label, hint ) { return '<label class="st-chk"><input type="checkbox" data-set="' + key + '"' + ( SET[ key ] ? ' checked' : '' ) + '> <span>' + label + ( hint ? '<small>' + hint + '</small>' : '' ) + '</span></label>'; }
		var html = '<button type="button" class="st-x" aria-label="Schließen">×</button><h2>Einstellungen</h2>' +
			'<nav class="st-tabs">' + [ [ 'gen', 'Allgemein' ], [ 'tape', 'Tonbänder' ], [ 'audio', 'Audio' ], [ 'midi', 'MIDI' ], [ 'data', 'Presets & Daten' ] ].map( function ( t ) { return '<button type="button" data-tab="' + t[ 0 ] + '">' + t[ 1 ] + '</button>'; } ).join( '' ) + '</nav>' +
			'<div class="st-pane" data-pane="gen">' +
				chk( 'keys', 'Tastaturkürzel', 'Leertaste, 1–4, H, B, E, F, T, R, M, P und die Studio-Tasten' ) +
				chk( 'limiter', 'Limiter am Ausgang', 'Schützt Ohren und Boxen. Änderung wirkt nach „Neu laden“.' ) +
				chk( 'loopTrack', 'Looper nimmt den Track mit auf', 'Sonst nur Sirene, Echo, Pads und Live-Eingang' ) +
				'<label class="st-row2">Beim Start laden <select data-set="startMode"><option value="last">zuletzt benutzten Klang</option><option value="preset">ein bestimmtes Preset</option></select></label>' +
				'<label class="st-row2 st-sp">Start-Preset <select data-set="startPreset">' + allPresets().map( function ( p, i ) { return '<option value="' + i + '">' + esc( p.name ) + '</option>'; } ).join( '' ) + '</select></label>' +
				'<div class="st-acts"><button type="button" class="st-tbtn" data-act="reload">Neu laden</button></div>' +
			'</div>' +
			'<div class="st-pane" data-pane="tape"><h3>Bandsorte</h3>' +
				tapes.map( function ( t ) { return '<label class="st-chk"><input type="radio" name="tt" value="' + t[ 0 ] + '"' + ( S.cfg.tapeType === t[ 0 ] ? ' checked' : '' ) + '> <span>' + t[ 1 ] + '<small>' + t[ 2 ] + '</small></span></label>'; } ).join( '' ) +
				'<h3>Spulen</h3><label class="st-row2">Linke Spule ' + reelSel( 'L' ) + '</label><label class="st-row2">Rechte Spule ' + reelSel( 'R' ) + '</label>' +
				'<p class="st-note">Eigenes Bild: am besten ein quadratisches PNG mit transparentem Hintergrund.</p>' +
			'</div>' +
			'<div class="st-pane" data-pane="audio">' +
				'<label class="st-row2">Ausgabegerät <select data-dev="out"><option value="">Systemstandard</option></select></label>' +
				'<label class="st-row2">Eingangsgerät (MIC / LINE) <select data-dev="in"><option value="">Standard-Eingang</option></select></label>' +
				'<p class="st-note">Audio-Interface hier wählen. Für niedrige Latenz das Interface auch in „Audio-MIDI-Setup“ auf 48 kHz stellen. Beim ersten Einschalten von MIC/LINE fragt macOS nach dem Mikrofonzugriff.</p>' +
			'</div>' +
			'<div class="st-pane" data-pane="midi">' +
				'<div class="st-grid2"><label class="st-row2">MIDI-Eingang <select data-set="midiIn"><option value="all">Alle Geräte</option></select></label>' +
				'<label class="st-row2">MIDI-Kanal <select data-set="midiCh"><option value="0">Omni (alle)</option>' + Array.apply( null, Array( 16 ) ).map( function ( x, i ) { return '<option value="' + ( i + 1 ) + '">Kanal ' + ( i + 1 ) + '</option>'; } ).join( '' ) + '</select></label></div>' +
				chk( 'pcPresets', 'Program Change wählt Presets', 'PC 0 = Preset 1, PC 1 = Preset 2 …' ) +
				chk( 'clockSync', 'MIDI-Clock folgen', 'Tempo, Echo und (bei SYNC) Sirene laufen mit deiner Hardware' ) +
				'<h3>Belegung <small>– „Anlernen“ klicken und am Controller bewegen</small></h3><div class="st-map"></div>' +
				'<div class="st-acts"><button type="button" class="st-tbtn" data-act="mexp">Belegung exportieren</button><button type="button" class="st-tbtn" data-act="mimp">Belegung importieren</button><button type="button" class="st-tbtn st-warn" data-act="mclr">Alle Belegungen löschen</button></div>' +
			'</div>' +
			'<div class="st-pane" data-pane="data"><h3>Eigene Presets</h3><div class="st-ulist"></div>' +
				'<div class="st-acts"><button type="button" class="st-tbtn" data-act="pexp">Presets exportieren</button><button type="button" class="st-tbtn" data-act="pimp">Presets importieren</button></div>' +
				'<h3>Alles sichern</h3><p class="st-note">Einstellungen, eigene Presets, MIDI-Belegung, Reglerfahrten und der letzte Klang in einer Datei.</p>' +
				'<div class="st-acts"><button type="button" class="st-tbtn" data-act="aexp">Alles exportieren</button><button type="button" class="st-tbtn" data-act="aimp">Alles importieren</button><button type="button" class="st-tbtn st-warn" data-act="reset">Alles zurücksetzen</button></div>' +
				'<p class="st-note">Die Studio-Presets sind Klang-Hommagen an berühmte Studios und Sound Systems – nachempfunden, keine offiziellen Produkte.</p>' +
			'</div>';
		var m = modal( 'st-settings', html );
		function show( t ) {
			$$( '[data-tab]', m ).forEach( function ( b ) { b.classList.toggle( 'is-on', b.getAttribute( 'data-tab' ) === t ); } );
			$$( '[data-pane]', m ).forEach( function ( p ) { p.hidden = p.getAttribute( 'data-pane' ) !== t; } );
		}
		$$( '[data-tab]', m ).forEach( function ( b ) { b.onclick = function () { show( b.getAttribute( 'data-tab' ) ); }; } );
		show( tab || 'gen' );
		$( '.st-x', m ).onclick = function () { m.close(); };
		$( '[data-set="startMode"]', m ).value = SET.startMode;
		$( '[data-set="startPreset"]', m ).value = String( SET.startPreset );
		$( '[data-set="midiCh"]', m ).value = String( SET.midiCh );
		var spRow = $( '.st-sp', m );
		spRow.hidden = SET.startMode !== 'preset';
		$$( '[data-set]', m ).forEach( function ( el ) {
			el.addEventListener( 'change', function () {
				var k = el.getAttribute( 'data-set' );
				var v = el.type === 'checkbox' ? el.checked : el.value;
				if ( k === 'midiCh' || k === 'startPreset' ) { v = +v; }
				SET[ k ] = v; APP.save();
				if ( k === 'keys' ) { S.cfg.keys = v; }
				if ( k === 'loopTrack' ) { setLoopTrack(); }
				if ( k === 'clockSync' ) { paintTop(); }
				if ( k === 'startMode' ) { spRow.hidden = v !== 'preset'; }
				if ( k === 'limiter' ) { toast( 'Limiter ' + ( v ? 'an' : 'aus' ) + ' – wirkt nach „Neu laden“' ); }
			} );
		} );
		$$( 'input[name="tt"]', m ).forEach( function ( r ) { r.onchange = function () { setTape( r.value ); dirty(); }; } );
		$$( '[data-reel]', m ).forEach( function ( sel ) {
			sel.onchange = function () {
				var side = sel.getAttribute( 'data-reel' ), img = $$( '.ds-reel img', root )[ side === 'L' ? 0 : 1 ];
				if ( sel.value === 'custom' ) {
					pickFile( 'image/*' ).then( function ( f ) {
						if ( ! f ) { sel.value = SET[ 'reel' + side ]; return; }
						var fr = new FileReader();
						fr.onload = function () { SET[ 'reel' + side ] = 'custom'; SET[ 'reel' + side + 'Custom' ] = fr.result; APP.save(); img.src = fr.result; };
						fr.readAsDataURL( f );
					} );
					return;
				}
				SET[ 'reel' + side ] = sel.value; APP.save();
				img.src = '/plugin/assets/img/v121/' + sel.value + '.webp';
			};
		} );
		// Audio-Geräte
		if ( navigator.mediaDevices && navigator.mediaDevices.enumerateDevices ) {
			navigator.mediaDevices.enumerateDevices().then( function ( list ) {
				[ [ 'out', 'audiooutput', 'outDevice' ], [ 'in', 'audioinput', 'inDevice' ] ].forEach( function ( x ) {
					var sel = $( '[data-dev="' + x[ 0 ] + '"]', m );
					list.filter( function ( d ) { return d.kind === x[ 1 ] && d.deviceId && d.deviceId !== 'default'; } ).forEach( function ( d, i ) {
						var o = document.createElement( 'option' ); o.value = d.deviceId; o.textContent = d.label || ( x[ 0 ] === 'out' ? 'Ausgang ' : 'Eingang ' ) + ( i + 1 ); sel.appendChild( o );
					} );
					sel.value = SET[ x[ 2 ] ] || ''; if ( sel.value !== ( SET[ x[ 2 ] ] || '' ) ) { sel.value = ''; }
					sel.onchange = function () {
						SET[ x[ 2 ] ] = sel.value; APP.save();
						if ( x[ 0 ] === 'out' ) { applySink(); } else { fillInputs(); var k = S.inputKind; if ( k ) { S.setInput( k, false ); setTimeout( function () { S.setInput( k, true ); }, 120 ); } }
					};
				} );
			} );
		}
		// MIDI-Geräte
		DS.midiInit( false ).then( function ( acc ) {
			var sel = $( '[data-set="midiIn"]', m );
			acc.inputs.forEach( function ( inp ) { var o = document.createElement( 'option' ); o.value = inp.id; o.textContent = inp.name + ( inp.manufacturer ? ' (' + inp.manufacturer + ')' : '' ); sel.appendChild( o ); } );
			sel.value = SET.midiIn; if ( sel.value !== SET.midiIn ) { sel.value = 'all'; }
		} ).catch( function () {} );
		// Belegungsliste
		var mapEl = $( '.st-map', m );
		function renderMap() {
			var by = assigned(), sel = S.learning ? S.learnSel : null;
			mapEl.innerHTML = mapGroups().map( function ( g ) {
				return '<div class="st-mg"><h4>' + g[ 0 ] + '</h4>' + g[ 1 ].map( function ( id ) {
					var name = C[ id ] ? C[ id ].name : S.ctlName( id );
					return '<div class="st-mr' + ( sel === id ? ' is-sel' : '' ) + '" data-id="' + id + '"><span class="st-mn">' + esc( name ) + '</span><span class="st-mk">' + ( by[ id ] ? esc( by[ id ] ) : '–' ) + '</span>' +
						'<button type="button" data-l="' + id + '">' + ( sel === id ? 'Warte auf MIDI …' : 'Anlernen' ) + '</button><button type="button" data-d="' + id + '" title="Belegung löschen"' + ( by[ id ] ? '' : ' disabled' ) + '>×</button></div>';
				} ).join( '' ) + '</div>';
			} ).join( '' );
		}
		mapEl.addEventListener( 'click', function ( e ) {
			var l = e.target.getAttribute( 'data-l' ), d = e.target.getAttribute( 'data-d' );
			if ( l ) {
				if ( ! S.learning ) { S.setLearn( true ); }
				DS.midiInit( true ).then( function () { setTimeout( function () { S.selectLearn( l ); renderMap(); }, 30 ); } ).catch( function () { toast( 'Kein MIDI-Zugriff.' ); } );
			}
			if ( d ) {
				var map = DS.loadMap();
				Object.keys( map ).forEach( function ( k ) { if ( map[ k ] === d ) { delete map[ k ]; } } );
				DS.saveMap( map ); S.updateBadges(); renderMap();
			}
		} );
		renderMap();
		var mapSig = JSON.stringify( DS.loadMap() ) + S.learnSel;
		var iv = setInterval( function () { var s2 = JSON.stringify( DS.loadMap() ) + S.learnSel; if ( s2 !== mapSig ) { mapSig = s2; renderMap(); } }, 250 );
		// Eigene Presets
		var ul = $( '.st-ulist', m );
		function renderU() {
			var u = userPresets();
			ul.innerHTML = u.length ? u.map( function ( p, i ) { return '<div class="st-mr"><span class="st-mn">' + esc( p.name ) + '</span><button type="button" data-ren="' + i + '">Umbenennen</button><button type="button" data-del="' + i + '">Löschen</button></div>'; } ).join( '' ) : '<p class="st-note">Noch keine eigenen Presets – oben in der Leiste „Neu …“ klicken.</p>';
		}
		ul.addEventListener( 'click', function ( e ) {
			var r = e.target.getAttribute( 'data-ren' ), d = e.target.getAttribute( 'data-del' ), u = userPresets();
			if ( r !== null ) { ask( 'Preset umbenennen', 'Neuer Name:', u[ +r ].name ).then( function ( n ) { if ( n ) { u[ +r ].name = n; store( UKEY, u ); renderU(); fillPresets(); } } ); }
			if ( d !== null ) { var gone = u.splice( +d, 1 )[ 0 ]; store( UKEY, u ); if ( curPreset >= PRESETS.length ) { curPreset = -1; } renderU(); fillPresets(); toast( '„' + gone.name + '“ gelöscht' ); }
		} );
		renderU();
		function readJson( f ) { return f ? f.text().then( JSON.parse ) : Promise.reject(); }
		m.addEventListener( 'click', function ( e ) {
			var a = e.target.getAttribute( 'data-act' );
			if ( ! a ) { return; }
			if ( a === 'reload' ) { saveLast(); location.reload(); }
			if ( a === 'mexp' ) { download( 'dub-sirene-midi.json', JSON.stringify( { type: 'dub-sirene-midi', map: DS.loadMap() }, null, 1 ) ); }
			if ( a === 'mimp' ) { pickFile( '.json,application/json' ).then( readJson ).then( function ( j ) { DS.saveMap( j.map || j ); S.updateBadges(); renderMap(); toast( 'MIDI-Belegung importiert' ); } ).catch( function () { toast( 'Datei konnte nicht gelesen werden.' ); } ); }
			if ( a === 'mclr' ) { DS.saveMap( {} ); S.updateBadges(); renderMap(); toast( 'Alle MIDI-Belegungen gelöscht' ); }
			if ( a === 'pexp' ) { download( 'dub-sirene-presets.json', JSON.stringify( { type: 'dub-sirene-presets', presets: userPresets() }, null, 1 ) ); }
			if ( a === 'pimp' ) {
				pickFile( '.json,application/json' ).then( readJson ).then( function ( j ) {
					var add = ( j.presets || [] ).filter( function ( p ) { return p && p.name && p.state; } );
					store( UKEY, userPresets().concat( add ) ); renderU(); fillPresets(); toast( add.length + ' Presets importiert' );
				} ).catch( function () { toast( 'Datei konnte nicht gelesen werden.' ); } );
			}
			if ( a === 'aexp' ) {
				saveLast();
				var all = { type: 'dub-sirene-backup', version: 1 };
				for ( var i = 0; i < localStorage.length; i++ ) { var k = localStorage.key( i ); if ( /^dubSirene/.test( k ) ) { all[ k ] = localStorage.getItem( k ); } }
				download( 'dub-sirene-backup.json', JSON.stringify( all ) );
			}
			if ( a === 'aimp' ) {
				pickFile( '.json,application/json' ).then( readJson ).then( function ( j ) {
					if ( j.type !== 'dub-sirene-backup' ) { throw new Error(); }
					Object.keys( j ).forEach( function ( k ) { if ( /^dubSirene/.test( k ) ) { localStorage.setItem( k, j[ k ] ); } } );
					location.reload();
				} ).catch( function () { toast( 'Das ist keine Dub-Sirene-Sicherung.' ); } );
			}
			if ( a === 'reset' ) {
				ask( 'Alles zurücksetzen?', 'Tippe JA, um Einstellungen, eigene Presets, MIDI-Belegung und Reglerfahrten zu löschen.', '' ).then( function ( v ) {
					if ( ! v || v.toUpperCase() !== 'JA' ) { return; }
					Object.keys( localStorage ).forEach( function ( k ) { if ( /^dubSirene/.test( k ) ) { localStorage.removeItem( k ); } } );
					idb( 'readwrite', function ( st ) { return st.clear(); } ).catch( function () {} ).then( function () { location.reload(); } );
				} );
			}
		} );
		var wasLearning = S.learning;
		m.onclose = function () { clearInterval( iv ); if ( S.learning && ! wasLearning ) { S.setLearn( false ); } };
	}

	/* =====================================================================
	 * Anzeige-Schleife: Looper, Automation, Track, Pegel
	 * ===================================================================== */
	var LPTXT = { empty: 'LEER', rec: 'AUFNAHME ●', play: 'PLAY', dub: 'OVERDUB ●', stop: 'STOP' };
	function frame() {
		var i = LP.info;
		$( '.st-lpstate' ).textContent = LPTXT[ i.state ] + ( i.len ? ' · ' + ( i.len / i.sr ).toFixed( 1 ) + ' s' : '' );
		$( '.st-looper .st-bar i' ).style.width = ( i.len ? i.pos / i.len * 100 : ( i.state === 'rec' ? 100 : 0 ) ) + '%';
		root.classList.toggle( 'lp-rec', i.state === 'rec' || i.state === 'dub' );
		lit( 'lp_rec', i.state === 'rec' || i.state === 'dub' );
		lit( 'lp_play', i.state === 'play' || i.state === 'dub' );
		lit( 'lp_undo', !! i.undo );
		$( '.st-auto .st-bar i' ).style.width = ( AU.playing && AU.len ? clamp( ( performance.now() - AU.t0 ) / AU.len, 0, 1 ) * 100 : 0 ) + '%';
		if ( AU.rec ) { paintAuto(); }
		if ( TR.playing ) { drawWave(); }
		if ( G && G.liveAn && S.inputKind ) {
			G.liveAn.getFloatTimeDomainData( G.liveBuf );
			var m = 0; for ( var k = 0; k < G.liveBuf.length; k += 2 ) { var a = Math.abs( G.liveBuf[ k ] ); if ( a > m ) { m = a; } }
			$( '.st-meter i' ).style.width = Math.min( 100, m * 140 ) + '%';
		} else { $( '.st-meter i' ).style.width = '0%'; }
		lit( 'clock_sync', SET.clockSync );
		$( '.st-clock' ).classList.toggle( 'is-live', performance.now() - CLK.last < 600 );
		requestAnimationFrame( frame );
	}

	/* =====================================================================
	 * Start
	 * ===================================================================== */
	fillPresets();
	drawWave();
	paintTop();
	paintAuto();
	paintProxy();
	$( '.st-bpm' ).value = S.bpm;
	var last = load( LKEY, null );
	if ( SET.startMode === 'preset' ) { selectPreset( SET.startPreset || 0, true ); }
	else if ( last && last.v ) {
		applyState( last );
		if ( last.bpm ) { S.bpm = last.bpm; $( '.st-bpm' ).value = last.bpm; }
		curPreset = typeof last.preset === 'number' && last.preset < allPresets().length ? last.preset : -1;
		$( '.st-preset' ).value = String( curPreset );
	} else { selectPreset( 0, true ); }
	graph();
	fillInputs();
	DS.midiInit( false ).catch( function () {} );
	requestAnimationFrame( frame );
	window.DubStudio = {
		openSettings: openSettings, openHelp: openHelp, togglePanel: togglePanel,
		loadTrack: function () { pickFile( 'audio/*' ).then( trLoad ); },
		nextPreset: function () { selectPreset( curPreset + 1 ); }, prevPreset: function () { selectPreset( curPreset < 0 ? 0 : curPreset - 1 ); },
		learn: function () { S.setLearn( ! S.learning ); },
		graph: function () { return G; }, state: getState, presets: allPresets, selectPreset: selectPreset, pad: padHit, C: C, AU: AU, LP: LP, TR: TR, setTempo: setTempo, onClock: onClock,
		presetName: function () { var p = allPresets()[ curPreset ]; return p ? p.name : ''; }
	};
	// Für die Erweiterungen der App (mixer.js)
	window.DubStudio._ = {
		S: S, SET: SET, APP: APP, C: C, AU: AU, LP: LP, TR: TR, CLK: CLK, KEYMAP: KEYMAP, EXT_KNOBS: EXT_KNOBS, START_HOOKS: START_HOOKS, DROP_HOOKS: DROP_HOOKS,
		reg: reg, setVal: setVal, lit: lit, paint: paint, attach: attach, bindProxy: bindProxy, paintProxy: paintProxy, dragKnob: dragKnob,
		knob: knob, btn: btn, esc: esc, $: $, $$: $$, say: say, toast: toast, pickFile: pickFile, modal: modal, dirty: dirty, fmtTime: fmtTime,
		graph: function () { return G; }, ctx: function () { return ctx; }, noiseBuf: noiseBuf, curve: curve, load: load, store: store, LKEY: LKEY
	};
} )();
