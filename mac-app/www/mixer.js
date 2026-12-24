/**
 * Dub Sirene – Mac-App 2.1:
 *   Dub-Mischpult (6 Spuren: Einzelspuren laden oder Riddim-Maschine), Riddim-Maschine (One Drop, Rockers, Steppers),
 *   Effekte (Big-Knob-Hochpass, Black-Ark-Phaser, Federhall zum Anstoßen), Soundsystem-Modus, Handy als Fernbedienung.
 *   Alle Bedienelemente sind per MIDI Learn belegbar und werden von den Reglerfahrten mit aufgenommen.
 */
( function () {
	'use strict';
	var D = window.DubStudio;
	if ( ! D || ! D._ ) { return; }
	var _ = D._, S = _.S, C = _.C, SET = _.SET, APP = _.APP, $ = _.$, $$ = _.$$;
	var reg = _.reg, setVal = _.setVal, lit = _.lit, say = _.say, toast = _.toast, knob = _.knob, btn = _.btn, esc = _.esc;
	var G = _.graph(), ctx = _.ctx();
	if ( ! G || ! ctx ) { return; }
	var root = S.root, g = S.g;
	function clamp( v, a, b ) { return Math.max( a, Math.min( b, v ) ); }
	function gn( v ) { var x = ctx.createGain(); x.gain.value = v === undefined ? 1 : v; return x; }
	function param( p, v, tc ) { p.cancelScheduledValues( ctx.currentTime ); p.setTargetAtTime( v, ctx.currentTime, tc || 0.03 ); }
	function mtof( m ) { return 440 * Math.pow( 2, ( m - 69 ) / 12 ); }
	[ 'riddimOn', 'riddimStyle', 'riddimKey', 'fxTarget' ].forEach( function ( k, i ) { if ( ! ( k in SET ) ) { SET[ k ] = [ true, 'onedrop', 'A', 'music' ][ i ]; } } );

	/* =====================================================================
	 * AUDIO: Musik-Bus → Effekte (Big Knob → Phaser) → Ausgang, Federhall-Tank
	 * ===================================================================== */
	var M = {};
	M.music = gn();
	M.fxIn = gn();
	M.hpf = ctx.createBiquadFilter(); M.hpf.type = 'highpass'; M.hpf.frequency.value = 18; M.hpf.Q.value = 1.1;
	M.fxIn.connect( M.hpf );
	// Phaser (Bi-Phase-Stil): 6 Allpass-Stufen, LFO, Rückkopplung
	M.phDry = gn( 1 ); M.phWet = gn( 0 ); M.phSum = gn( 1 ); M.phFb = gn( 0.45 );
	M.phDelay = ctx.createDelay( 0.05 ); M.phDelay.delayTime.value = 0.003;
	M.fxOut = gn();
	M.hpf.connect( M.phDry ); M.phDry.connect( M.fxOut );
	M.hpf.connect( M.phSum );
	M.lfo = ctx.createOscillator(); M.lfo.frequency.value = 0.4;
	M.lfoG = gn( 700 ); M.lfo.connect( M.lfoG );
	var last = M.phSum;
	M.ap = [];
	for ( var i = 0; i < 6; i++ ) {
		var ap = ctx.createBiquadFilter(); ap.type = 'allpass'; ap.frequency.value = 900; ap.Q.value = 0.55;
		M.lfoG.connect( ap.frequency ); last.connect( ap ); last = ap; M.ap.push( ap );
	}
	last.connect( M.phWet ); M.phWet.connect( M.fxOut );
	last.connect( M.phFb ); M.phFb.connect( M.phDelay ); M.phDelay.connect( M.phSum );
	M.lfo.start();
	// Federhall-Tank (eigener Tank für das Mischpult – „zum Anstoßen“)
	M.spIn = gn(); M.spConv = ctx.createConvolver();
	M.spHp = ctx.createBiquadFilter(); M.spHp.type = 'highpass'; M.spHp.frequency.value = 160;
	M.spLp = ctx.createBiquadFilter(); M.spLp.type = 'lowpass'; M.spLp.frequency.value = 4200;
	M.spRet = gn( 0.8 );
	M.spIn.connect( M.spConv ); M.spConv.connect( M.spHp ); M.spHp.connect( M.spLp ); M.spLp.connect( M.spRet ); M.spRet.connect( M.fxIn );
	M.music.connect( M.fxIn );
	// Track aus der Studio-Leiste läuft jetzt auch durch die Effekte
	try { G.trVol.disconnect( G.dry ); } catch ( e ) {}
	G.trVol.connect( M.music );
	// Pegel für Soundsystem-Modus / Fernbedienung
	M.split = ctx.createChannelSplitter( 2 ); g.out.connect( M.split );
	M.anL = ctx.createAnalyser(); M.anR = ctx.createAnalyser(); M.anL.fftSize = M.anR.fftSize = 1024;
	M.split.connect( M.anL, 0 ); M.split.connect( M.anR, 1 );
	M.buf = new Float32Array( 1024 );

	function setTarget( t ) {
		SET.fxTarget = t === 'all' ? 'all' : 'music'; APP.save();
		[ [ M.fxOut, G.dry ], [ M.fxOut, g.outVol ], [ g.t.out, g.outVol ], [ g.t.out, M.fxIn ], [ G.dry, g.outVol ], [ G.dry, M.fxIn ] ].forEach( function ( p ) { try { p[ 0 ].disconnect( p[ 1 ] ); } catch ( e ) {} } );
		if ( SET.fxTarget === 'all' ) {
			g.t.out.connect( M.fxIn ); G.dry.connect( M.fxIn ); M.fxOut.connect( g.outVol );
		} else {
			g.t.out.connect( g.outVol ); G.dry.connect( g.outVol ); M.fxOut.connect( G.dry );
		}
		lit( 'fx_target', SET.fxTarget === 'all' );
		var b = C.fx_target && C.fx_target.els[ 0 ];
		if ( b ) { b.querySelector( '.st-txt' ).textContent = SET.fxTarget === 'all' ? 'FX: ALLES' : 'FX: MUSIK'; }
	}

	function springIR( seconds ) {
		var sr = ctx.sampleRate, len = Math.max( 1, Math.floor( sr * seconds ) ), buf = ctx.createBuffer( 2, len, sr ), k = 6.9 / seconds, rnd = 7;
		function rand() { rnd = ( rnd * 16807 ) % 2147483647; return rnd / 2147483647 * 2 - 1; }
		for ( var ch = 0; ch < 2; ch++ ) {
			var d = buf.getChannelData( ch ), lp = 0, lp2 = 0, echo = Math.floor( sr * ( 0.033 + ch * 0.005 ) );
			for ( var n = 0; n < len; n++ ) {
				var t = n / sr, x = rand() * Math.exp( -k * t ) * ( 1 + 0.5 * Math.sin( 2 * Math.PI * ( 23 + ch * 4 ) * t ) );
				if ( n >= echo ) { x += d[ n - echo ] * 0.42; }
				lp += ( x - lp ) * clamp( 0.5 - t / seconds * 0.38, 0.07, 0.6 ); lp2 += ( lp - lp2 ) * 0.88;
				d[ n ] = lp2 - lp * 0.1;
			}
			for ( var j = 0; j < Math.min( len, sr * 0.003 ); j++ ) { d[ j ] *= j / ( sr * 0.003 ); }
		}
		return buf;
	}
	var irT = 0;
	function buildIR( fast ) { clearTimeout( irT ); irT = setTimeout( function () { M.spConv.buffer = springIR( 0.9 + C.fx_dwell.val * 3.8 ); }, fast ? 0 : 200 ); }
	var NOISE = _.noiseBuf( ctx, 2 );
	function noise( t, dur, dest ) {
		var s = ctx.createBufferSource(); s.buffer = NOISE; s.connect( dest );
		s.start( t, Math.random() * 1.5, dur + 0.05 );
		return s;
	}
	function springKick( vel ) {
		vel = vel === undefined ? 1 : vel;
		var t = ctx.currentTime, gk = gn( 0 );
		gk.gain.setValueAtTime( 2.2 * ( 0.4 + 0.6 * vel ), t ); gk.gain.exponentialRampToValueAtTime( 0.001, t + 0.09 );
		noise( t, 0.1, gk ); gk.connect( M.spIn );
		var o = ctx.createOscillator(), og = gn( 0 ); o.type = 'square'; o.frequency.value = 85;
		og.gain.setValueAtTime( 0.9 * vel, t ); og.gain.exponentialRampToValueAtTime( 0.001, t + 0.05 );
		o.connect( og ); og.connect( M.spIn ); o.start( t ); o.stop( t + 0.06 );
		var b = C.fx_kick && C.fx_kick.els;
		( b || [] ).forEach( function ( el ) { el.classList.add( 'is-hit' ); setTimeout( function () { el.classList.remove( 'is-hit' ); }, 140 ); } );
	}

	/* =====================================================================
	 * DUB-MISCHPULT – 6 Spuren
	 * ===================================================================== */
	var CH = [
		{ id: 'drums', name: 'DRUMS', gen: true, key: '5' },
		{ id: 'bass', name: 'BASS', gen: true, key: '6' },
		{ id: 'gtr', name: 'GITARRE', gen: true, key: '7' },
		{ id: 'organ', name: 'ORGEL', gen: true, key: '8' },
		{ id: 'horns', name: 'BLÄSER', gen: false, key: '9' },
		{ id: 'vox', name: 'GESANG', gen: false, key: '0' }
	];
	CH.forEach( function ( ch ) {
		ch.in = gn(); ch.mute = gn( 1 ); ch.vol = gn( 0.8 ); ch.send = gn( 0 ); ch.spr = gn( 0 );
		ch.in.connect( ch.mute ); ch.mute.connect( ch.vol ); ch.vol.connect( M.music );
		ch.mute.connect( ch.send ); ch.send.connect( G.send );
		ch.mute.connect( ch.spr ); ch.spr.connect( M.spIn );
		ch.muted = false; ch.throwing = false; ch.buf = null; ch.file = ''; ch.src = null;
		ch.an = ctx.createAnalyser(); ch.an.fftSize = 256; ch.mute.connect( ch.an );
	} );

	/* =====================================================================
	 * RIDDIM-MASCHINE – 16 Schritte pro Takt, 2 Takte, Basslinie, Skank, Orgel-Bubble
	 * ===================================================================== */
	var KEYS = [ [ 'E', 28 ], [ 'F', 29 ], [ 'G', 31 ], [ 'A', 33 ], [ 'B', 35 ], [ 'C', 36 ], [ 'D', 38 ] ];
	var STYLES = {
		onedrop: { name: 'ONE DROP', swing: 0.16, kick: [ 8 ], rim: [ 8 ], snare: [], hat: [ 0, 2, 4, 6, 8, 10, 12, 14 ], open: [], skank: [ 4, 12 ], organ: [ 2, 3, 6, 7, 10, 11, 14, 15 ],
			chords: [ [ 0, 'm' ], [ 5, 'm' ] ],
			bass: [ [ 0, 0, 3 ], [ 3, 0, 1 ], [ 6, 3, 2 ], [ 8, 7, 4 ], [ 12, 5, 2 ], [ 14, 3, 2 ], [ 16, 5, 3 ], [ 19, 5, 1 ], [ 22, 8, 2 ], [ 24, 12, 4 ], [ 28, 10, 2 ], [ 30, 7, 2 ] ] },
		rockers: { name: 'ROCKERS', swing: 0.08, kick: [ 0, 8 ], rim: [ 8 ], snare: [], hat: [ 0, 4, 8, 12 ], open: [ 2, 6, 10, 14 ], skank: [ 2, 6, 10, 14 ], organ: [ 3, 7, 11, 15 ],
			chords: [ [ 0, 'm' ], [ -2, 'M' ] ],
			bass: [ [ 0, 0, 2 ], [ 2, 0, 2 ], [ 4, 12, 1 ], [ 6, 10, 2 ], [ 8, 7, 2 ], [ 10, 7, 2 ], [ 12, 3, 2 ], [ 14, 5, 2 ], [ 16, -2, 2 ], [ 18, -2, 2 ], [ 20, 10, 1 ], [ 22, 5, 2 ], [ 24, 2, 2 ], [ 26, 2, 2 ], [ 28, 5, 2 ], [ 30, 7, 2 ] ] },
		steppers: { name: 'STEPPERS', swing: 0.04, kick: [ 0, 4, 8, 12 ], rim: [], snare: [ 8 ], hat: [ 0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15 ], open: [ 2, 6, 10, 14 ], skank: [ 4, 12 ], organ: [ 2, 6, 10, 14 ],
			chords: [ [ 0, 'm' ], [ 0, 'm' ] ],
			bass: [ [ 0, 0, 2 ], [ 2, 0, 2 ], [ 4, 7, 2 ], [ 6, 0, 2 ], [ 8, 3, 2 ], [ 10, 0, 2 ], [ 12, 5, 2 ], [ 14, 7, 2 ], [ 16, 0, 2 ], [ 18, 0, 2 ], [ 20, 7, 2 ], [ 22, 0, 2 ], [ 24, 10, 2 ], [ 26, 12, 2 ], [ 28, 10, 2 ], [ 30, 7, 2 ] ] }
	};
	var STYLE_ORDER = [ 'onedrop', 'rockers', 'steppers' ];
	function keyRoot() { for ( var i = 0; i < KEYS.length; i++ ) { if ( KEYS[ i ][ 0 ] === SET.riddimKey ) { return KEYS[ i ][ 1 ]; } } return 33; }
	function genOut( i ) { return CH[ i ].buf ? null : CH[ i ].in; }   // eine geladene Einzelspur ersetzt die Riddim-Stimme

	function vKick( t, out ) {
		var o = ctx.createOscillator(), a = gn( 0 );
		o.frequency.setValueAtTime( 110, t ); o.frequency.exponentialRampToValueAtTime( 46, t + 0.12 );
		a.gain.setValueAtTime( 0.95, t ); a.gain.exponentialRampToValueAtTime( 0.001, t + 0.48 );
		o.connect( a ); a.connect( out ); o.start( t ); o.stop( t + 0.5 );
		var c = gn( 0 ), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
		c.gain.setValueAtTime( 0.25, t ); c.gain.exponentialRampToValueAtTime( 0.001, t + 0.012 );
		noise( t, 0.02, lp ); lp.connect( c ); c.connect( out );
	}
	function vRim( t, out ) {
		var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 4;
		var a = gn( 0 ); a.gain.setValueAtTime( 0.9, t ); a.gain.exponentialRampToValueAtTime( 0.001, t + 0.05 );
		noise( t, 0.06, bp ); bp.connect( a ); a.connect( out );
		var o = ctx.createOscillator(), og = gn( 0 ); o.type = 'triangle'; o.frequency.value = 820;
		og.gain.setValueAtTime( 0.45, t ); og.gain.exponentialRampToValueAtTime( 0.001, t + 0.035 );
		o.connect( og ); og.connect( out ); o.start( t ); o.stop( t + 0.05 );
	}
	function vSnare( t, out ) {
		var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1100;
		var a = gn( 0 ); a.gain.setValueAtTime( 0.55, t ); a.gain.exponentialRampToValueAtTime( 0.001, t + 0.2 );
		noise( t, 0.22, hp ); hp.connect( a ); a.connect( out );
		var o = ctx.createOscillator(), og = gn( 0 ); o.frequency.setValueAtTime( 210, t ); o.frequency.exponentialRampToValueAtTime( 160, t + 0.08 );
		og.gain.setValueAtTime( 0.5, t ); og.gain.exponentialRampToValueAtTime( 0.001, t + 0.1 );
		o.connect( og ); og.connect( out ); o.start( t ); o.stop( t + 0.12 );
	}
	function vHat( t, out, open, acc ) {
		var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7200;
		var a = gn( 0 ), d = open ? 0.2 : 0.035;
		a.gain.setValueAtTime( ( open ? 0.16 : 0.13 ) * ( acc ? 1.3 : 0.8 ), t ); a.gain.exponentialRampToValueAtTime( 0.001, t + d );
		noise( t, d + 0.02, hp ); hp.connect( a ); a.connect( out );
	}
	function vBass( t, m, dur, out ) {
		var o = ctx.createOscillator(), o2 = ctx.createOscillator(), o2g = gn( 0.22 ), lp = ctx.createBiquadFilter(), a = gn( 0 );
		o.frequency.value = mtof( m ); o2.type = 'triangle'; o2.frequency.value = mtof( m + 12 );
		lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.8;
		a.gain.setValueAtTime( 0, t ); a.gain.linearRampToValueAtTime( 0.6, t + 0.008 );
		a.gain.setValueAtTime( 0.56, t + Math.max( 0.02, dur * 0.85 ) ); a.gain.linearRampToValueAtTime( 0, t + dur * 0.85 + 0.06 );
		o.connect( lp ); o2.connect( o2g ); o2g.connect( lp ); lp.connect( a ); a.connect( out );
		o.start( t ); o2.start( t ); o.stop( t + dur + 0.1 ); o2.stop( t + dur + 0.1 );
	}
	function chordNotes( base, ch ) { var r = base + ch[ 0 ]; return ch[ 1 ] === 'm' ? [ r, r + 3, r + 7 ] : [ r, r + 4, r + 7 ]; }
	function vSkank( t, notes, out ) {
		var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8;
		var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
		var a = gn( 0 ); a.gain.setValueAtTime( 0.2, t ); a.gain.exponentialRampToValueAtTime( 0.001, t + 0.11 );
		bp.connect( hp ); hp.connect( a ); a.connect( out );
		notes.forEach( function ( n, k ) {
			var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof( n ); o.detune.value = ( k - 1 ) * 6;
			o.connect( bp ); o.start( t + k * 0.004 ); o.stop( t + 0.13 );
		} );
	}
	function vOrgan( t, notes, hi, out ) {
		var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
		var a = gn( 0 ); a.gain.setValueAtTime( hi ? 0.075 : 0.06, t ); a.gain.exponentialRampToValueAtTime( 0.001, t + 0.12 );
		lp.connect( a ); a.connect( out );
		notes.forEach( function ( n ) {
			[ 1, 2, 3 ].forEach( function ( h ) {
				var o = ctx.createOscillator(); o.frequency.value = mtof( n + ( hi ? 12 : 0 ) ) * h;
				var og = gn( 1 / ( h * 1.4 ) ); o.connect( og ); og.connect( lp ); o.start( t ); o.stop( t + 0.14 );
			} );
		} );
	}
	var RM = { step: 0, grid: 0, timer: 0, running: false };
	function rmStep( s, t ) {
		var st = STYLES[ SET.riddimStyle ] || STYLES.onedrop, k = s & 15, bar = s >> 4, root = keyRoot();
		var dr = genOut( 0 ), ba = genOut( 1 ), gt = genOut( 2 ), og = genOut( 3 );
		if ( dr ) {
			if ( st.kick.indexOf( k ) > -1 ) { vKick( t, dr ); }
			if ( st.rim.indexOf( k ) > -1 ) { vRim( t, dr ); }
			if ( st.snare.indexOf( k ) > -1 ) { vSnare( t, dr ); }
			if ( st.hat.indexOf( k ) > -1 ) { vHat( t, dr, false, k % 4 === 2 ); }
			if ( st.open.indexOf( k ) > -1 ) { vHat( t, dr, true, true ); }
		}
		var d16 = 60 / S.bpm / 4;
		if ( ba ) { st.bass.forEach( function ( b ) { if ( b[ 0 ] === s ) { vBass( t, root + b[ 1 ], b[ 2 ] * d16, ba ); } } ); }
		var chord = chordNotes( root + 24, st.chords[ bar ] );
		if ( gt && st.skank.indexOf( k ) > -1 ) { vSkank( t, chord, gt ); }
		if ( og && st.organ.indexOf( k ) > -1 ) { vOrgan( t, chord, k % 2 === 1, og ); }
	}
	function rmSched() {
		var st = STYLES[ SET.riddimStyle ] || STYLES.onedrop;
		while ( RM.grid < ctx.currentTime + 0.12 ) {
			var d16 = 60 / S.bpm / 4;
			var t = RM.grid + ( RM.step % 2 ? st.swing * d16 : 0 );
			if ( SET.riddimOn && t >= ctx.currentTime - 0.01 ) { rmStep( RM.step, t ); }
			RM.grid += d16;
			RM.step = ( RM.step + 1 ) % 32;
		}
	}
	function rmStart( t ) { RM.step = 0; RM.grid = t; RM.running = true; clearInterval( RM.timer ); RM.timer = setInterval( rmSched, 20 ); rmSched(); }
	function rmStop() { RM.running = false; clearInterval( RM.timer ); }

	/* ---------- Transport: Einzelspuren + Riddim starten gemeinsam ---------- */
	var MX = { playing: false, t0: 0 };
	function mixPlay() {
		if ( MX.playing ) { return; }
		var t = ctx.currentTime + 0.06;
		CH.forEach( function ( ch ) {
			if ( ! ch.buf ) { return; }
			var s = ctx.createBufferSource(); s.buffer = ch.buf; s.loop = true; s.connect( ch.in ); s.start( t ); ch.src = s;
		} );
		rmStart( t );
		MX.playing = true; MX.t0 = t;
		lit( 'm_play', true );
		say( 'DUB MIX PLAY · ' + ( SET.riddimOn ? STYLES[ SET.riddimStyle ].name + ' IN ' + SET.riddimKey + '-MOLL' : 'EINZELSPUREN' ) );
	}
	function mixStop() {
		if ( ! MX.playing ) { return; }
		CH.forEach( function ( ch ) { if ( ch.src ) { try { ch.src.stop(); } catch ( e ) {} ch.src = null; } } );
		rmStop();
		MX.playing = false; lit( 'm_play', false ); say( 'DUB MIX STOP' );
	}
	_.START_HOOKS.push( function () { if ( MX.playing ) { mixStop(); mixPlay(); } } );

	/* =====================================================================
	 * Oberfläche: Seite „DUB MIX“ in der Studio-Leiste
	 * ===================================================================== */
	var page = $( '.st-page[data-page="mix"]', root );
	var strips = CH.map( function ( ch ) {
		return '<div class="mx-strip" data-ch="' + ch.id + '">' +
			'<button type="button" class="mx-name" title="Klick oder Datei hierher ziehen = Einzelspur laden · Rechtsklick = entfernen">' + ch.name + '<small>' + ( ch.gen ? 'RIDDIM' : 'LEER' ) + '</small></button>' +
			'<span class="mx-led"><i></i></span>' +
			'<div class="st-row">' + btn( 'm_' + ch.id + '_mute', 'MUTE', ch.name + ': stumm (Taste ' + ch.key + ')', 'st-red mx-b' ) + btn( 'm_' + ch.id + '_throw', 'THROW', ch.name + ': gedrückt halten = ins Echo werfen', 'mx-b' ) + '</div>' +
			knob( 'm_' + ch.id + '_vol', 'VOL', ch.name + ': Lautstärke' ) +
			'<div class="st-row mx-sends">' + knob( 'm_' + ch.id + '_echo', 'ECHO', ch.name + ': Echo-Send' ) + knob( 'm_' + ch.id + '_spr', 'SPRING', ch.name + ': Federhall-Send' ) + '</div>' +
		'</div>';
	} ).join( '' );
	page.innerHTML =
		'<section class="st-sec mx-riddim"><h3>RIDDIM <small class="mx-rinfo"></small></h3>' +
			'<div class="mx-steps">' + Array.apply( null, Array( 16 ) ).map( function () { return '<i></i>'; } ).join( '' ) + '</div>' +
			'<div class="st-row">' + btn( 'm_play', 'PLAY', 'Dub Mix: Einzelspuren und Riddim starten/stoppen (Taste N)', 'mx-play' ) + btn( 'r_on', 'RIDDIM', 'Riddim-Maschine an/aus' ) + '</div>' +
			'<div class="st-row">' + btn( 'r_style', 'ONE DROP', 'Riddim-Stil: One Drop, Rockers, Steppers' ) + btn( 'r_key', 'A-MOLL', 'Tonart der Riddim-Maschine' ) + '</div>' +
			'<p class="mx-hint">Tempo oben in der Leiste. Einzelspuren (WAV/MP3) auf einen Kanal ziehen – sie ersetzen die Riddim-Stimme.</p>' +
		'</section>' +
		'<section class="st-sec mx-desk"><h3>DUB-MISCHPULT</h3><div class="mx-strips">' + strips + '</div></section>' +
		'<section class="st-sec mx-fx"><h3>EFFEKTE</h3><div class="mx-fxrow">' +
			'<div class="mx-unit mx-big"><h4>BIG KNOB</h4>' + knob( 'fx_hpf', 'HOCHPASS', 'Big Knob: Hochpassfilter (King-Tubby-Stil)' ) + '</div>' +
			'<div class="mx-unit"><h4>PHASER</h4>' + btn( 'fx_ph', 'PHASE', 'Phaser an/aus (Black-Ark-Stil)' ) + '<div class="st-row">' + knob( 'fx_rate', 'RATE', 'Phaser: Geschwindigkeit' ) + knob( 'fx_depth', 'DEPTH', 'Phaser: Tiefe' ) + '</div></div>' +
			'<div class="mx-unit"><h4>SPRING TANK</h4>' + btn( 'fx_kick', 'KICK!', 'Federhall anstoßen (Taste C)', 'st-red' ) + '<div class="st-row">' + knob( 'fx_dwell', 'DWELL', 'Federhall-Tank: Hall-Länge' ) + knob( 'fx_spret', 'RETURN', 'Federhall-Tank: Rückweg-Pegel' ) + '</div></div>' +
		'</div>' + btn( 'fx_target', 'FX: MUSIK', 'Effekte nur auf die Musik oder auf alles (auch Sirene und Echo)', 'st-mini mx-target' ) + '</section>';

	// Seiten-Umschalter der Studio-Leiste
	function showPage( p ) {
		$$( '.st-vtabs button', root ).forEach( function ( b ) { b.classList.toggle( 'is-on', b.getAttribute( 'data-page' ) === p ); } );
		$$( '.st-page', root ).forEach( function ( el ) { el.hidden = el.getAttribute( 'data-page' ) !== p; } );
		SET.panelPage = p; APP.save();
	}
	$$( '.st-vtabs button', root ).forEach( function ( b ) { b.addEventListener( 'click', function () { showPage( b.getAttribute( 'data-page' ) ); } ); } );

	/* ---------- Soundsystem-Modus (Markup vor den Registrierungen, damit die Spiegel-Elemente gebunden werden) ---------- */
	var ss = document.createElement( 'div' );
	ss.className = 'ss'; ss.hidden = true;
	function ssBtn( id, label, cls ) { return '<button type="button" class="ss-b ' + ( cls || '' ) + '" data-ctl="' + id + '" data-learn="' + id + '">' + label + '</button>'; }
	function ssExt( id, label, cls ) { return '<button type="button" class="ss-b ' + ( cls || '' ) + '" data-st="' + id + '" data-learn="' + id + '"><span class="st-led"></span><span class="st-txt">' + label + '</span></button>'; }
	function ssProxy( id, label ) { return '<div class="st-knob st-proxy ss-k" data-proxy="' + id + '" data-learn="' + id + '" role="slider" tabindex="0" aria-label="' + label + '"><span class="st-cap"></span><span class="st-lbl">' + label + '</span></div>'; }
	function ssKnob( id, label ) { return '<div class="st-knob ss-k" data-st="' + id + '" data-learn="' + id + '" role="slider" tabindex="0" aria-label="' + label + '"><span class="st-cap"></span><span class="st-lbl">' + label + '</span></div>'; }
	ss.innerHTML =
		'<header class="ss-top"><button type="button" class="ss-x" title="Soundsystem-Modus beenden (Esc oder V)">✕ ZURÜCK</button>' +
			ssExt( 'p_prev', '◀' ) + '<span class="ss-preset"></span>' + ssExt( 'p_next', '▶' ) +
			'<span class="ss-bpm"></span><span class="ss-status"></span></header>' +
		'<div class="ss-grid">' +
			'<div class="ss-col ss-siren">' + ssBtn( 'speed', 'SIREN', 'ss-siren-b' ) +
				'<div class="ss-row">' + ssBtn( 'hold', 'HOLD', 'ss-hold' ) + ssExt( 'pad1', 'AIRHORN' ) + '</div>' +
				'<div class="ss-row ss-waves">' + [ [ 'sine', 'SINE' ], [ 'sawtooth', 'SAW' ], [ 'triangle', 'TRI' ], [ 'square', 'SQUARE' ] ].map( function ( w ) { return '<button type="button" class="ss-b ss-w" data-wave="' + w[ 0 ] + '" data-learn="wave">' + w[ 1 ] + '</button>'; } ).join( '' ) + '</div>' +
			'</div>' +
			'<div class="ss-col ss-fx">' +
				'<div class="ss-row">' + ssBtn( 'x_throw', 'DUB THROW', 'ss-big' ) + ssBtn( 'x_stop', 'TAPE STOP', 'ss-big' ) + '</div>' +
				'<div class="ss-row">' + ssBtn( 'x_runaway', 'RUNAWAY', 'ss-big' ) + ssExt( 'fx_kick', 'SPRING KICK', 'ss-big' ) + '</div>' +
				'<div class="ss-row ss-knobs">' + ssProxy( 't_time', 'TIME' ) + ssProxy( 't_fb', 'FEEDBACK' ) + ssProxy( 't_level', 'ECHO' ) + ssKnob( 'fx_hpf', 'BIG KNOB' ) + ssProxy( 'pitch', 'PITCH' ) + '</div>' +
			'</div>' +
			'<div class="ss-col ss-meters"><div class="ss-vu"><i data-m="0"></i><b>L</b></div><div class="ss-vu"><i data-m="1"></i><b>R</b></div><div class="ss-vu ss-echo"><i data-m="2"></i><b>ECHO</b></div></div>' +
			'<div class="ss-col ss-right">' +
				'<div class="ss-pads">' + [ 2, 3, 4, 5, 6, 7, 8 ].map( function ( n ) { return ssExt( 'pad' + n, $$( '.st-pad .st-pad-n', root )[ n - 1 ].textContent ); } ).join( '' ) + '</div>' +
				'<div class="ss-mix">' + ssExt( 'm_play', 'MIX PLAY', 'ss-play' ) + CH.map( function ( ch ) { return ssExt( 'm_' + ch.id + '_mute', ch.name, 'ss-mute' ); } ).join( '' ) + '</div>' +
			'</div>' +
		'</div>';
	root.appendChild( ss );

	/* =====================================================================
	 * Registrieren (MIDI Learn, Tastatur, Automation)
	 * ===================================================================== */
	CH.forEach( function ( ch, i ) {
		reg( 'm_' + ch.id + '_mute', { name: ch.name + ' MUTE', type: 'toggle', group: 'Dub-Mischpult', press: function () { setMute( i, ! ch.muted ); } } );
		reg( 'm_' + ch.id + '_throw', { name: ch.name + ' THROW', type: 'momentary', group: 'Dub-Mischpult', press: function ( on ) { setThrow( i, on ); } } );
		reg( 'm_' + ch.id + '_vol', { name: ch.name + ' VOL', type: 'knob', def: 0.7, group: 'Dub-Mischpult', apply: function ( v ) { param( ch.vol.gain, v * v * 1.6 ); } } );
		reg( 'm_' + ch.id + '_echo', { name: ch.name + ' ECHO', type: 'knob', def: 0, group: 'Dub-Mischpult', apply: function ( v ) { if ( ! ch.throwing ) { param( ch.send.gain, v * v * 1.5 ); } } } );
		reg( 'm_' + ch.id + '_spr', { name: ch.name + ' SPRING', type: 'knob', def: 0, group: 'Dub-Mischpult', apply: function ( v ) { param( ch.spr.gain, v * v * 1.8 ); } } );
		_.KEYMAP[ ch.key ] = 'm_' + ch.id + '_mute';
		_.EXT_KNOBS.push( 'm_' + ch.id + '_vol', 'm_' + ch.id + '_echo', 'm_' + ch.id + '_spr' );
	} );
	function setMute( i, on, src ) {
		var ch = CH[ i ];
		ch.muted = !! on;
		param( ch.mute.gain, ch.muted ? 0 : 1, 0.004 );
		lit( 'm_' + ch.id + '_mute', ch.muted );
		$$( '.mx-strip[data-ch="' + ch.id + '"]', root ).forEach( function ( el ) { el.classList.toggle( 'is-muted', ch.muted ); } );
		if ( src !== 'auto' ) { _.AU.record( 'ext', [ 'mute:' + i, ch.muted ? 1 : 0 ] ); say( ch.name + ( ch.muted ? ' AUS' : ' AN' ), 700 ); }
	}
	function setThrow( i, on, src ) {
		var ch = CH[ i ];
		on = !! on;
		if ( ch.throwing === on ) { return; }
		ch.throwing = on;
		var v = C[ 'm_' + ch.id + '_echo' ].val;
		param( ch.send.gain, on ? Math.max( 1.3, v * v * 1.5 ) : v * v * 1.5, on ? 0.004 : 0.04 );
		lit( 'm_' + ch.id + '_throw', on );
		if ( src !== 'auto' ) { _.AU.record( 'ext', [ 'throw:' + i, on ? 1 : 0 ] ); if ( on ) { say( ch.name + ' → ECHO', 700 ); } }
	}
	// Mute/Throw in den Reglerfahrten: kleine Erweiterung von AU.fire
	var origFire = _.AU.fire;
	_.AU.fire = function ( e ) {
		if ( e.m === 'ext' && typeof e.a[ 0 ] === 'string' && /^(mute|throw):/.test( e.a[ 0 ] ) ) {
			var p = e.a[ 0 ].split( ':' );
			( p[ 0 ] === 'mute' ? setMute : setThrow )( +p[ 1 ], !! e.a[ 1 ], 'auto' );
			return;
		}
		if ( e.m === 'kick' ) { springKick( e.a[ 0 ] ); return; }
		return origFire.call( this, e );
	};
	var origRelease = _.AU.release;
	_.AU.release = function () { CH.forEach( function ( ch, i ) { setThrow( i, false, 'auto' ); } ); return origRelease.call( this ); };

	reg( 'm_play', { name: 'DUB MIX PLAY/STOP', type: 'toggle', group: 'Riddim-Maschine', press: function () { if ( MX.playing ) { mixStop(); } else { mixPlay(); } } } );
	reg( 'r_on', { name: 'RIDDIM AN/AUS', type: 'toggle', group: 'Riddim-Maschine', press: function () { SET.riddimOn = ! SET.riddimOn; APP.save(); paintRiddim(); say( SET.riddimOn ? 'RIDDIM AN' : 'RIDDIM AUS' ); } } );
	reg( 'r_style', { name: 'RIDDIM-STIL', type: 'select', group: 'Riddim-Maschine', count: function () { return 3; },
		press: function () { this.choose(); },
		choose: function ( i ) { var k = STYLE_ORDER.indexOf( SET.riddimStyle ); SET.riddimStyle = STYLE_ORDER[ i === undefined ? ( k + 1 ) % 3 : i ]; APP.save(); paintRiddim(); say( 'RIDDIM: ' + STYLES[ SET.riddimStyle ].name ); } } );
	reg( 'r_key', { name: 'RIDDIM-TONART', type: 'select', group: 'Riddim-Maschine', count: function () { return KEYS.length; },
		press: function () { this.choose(); },
		choose: function ( i ) { var k = 0; KEYS.forEach( function ( x, n ) { if ( x[ 0 ] === SET.riddimKey ) { k = n; } } ); SET.riddimKey = KEYS[ i === undefined ? ( k + 1 ) % KEYS.length : i ][ 0 ]; APP.save(); paintRiddim(); say( 'TONART: ' + SET.riddimKey + '-MOLL' ); } } );
	_.KEYMAP.n = 'm_play';

	function hz( v ) { return 18 * Math.pow( 170, v ); }
	reg( 'fx_hpf', { name: 'BIG KNOB (HOCHPASS)', type: 'knob', def: 0, group: 'Effekte',
		label: function ( v ) { return v < 0.02 ? 'AUS' : Math.round( hz( v ) ) + ' Hz'; },
		apply: function ( v ) { param( M.hpf.frequency, v < 0.02 ? 18 : hz( v ), 0.02 ); } } );
	var phOn = false;
	function applyPh() {
		param( M.phWet.gain, phOn ? 0.75 : 0, 0.05 ); param( M.phDry.gain, phOn ? 0.75 : 1, 0.05 );
		lit( 'fx_ph', phOn );
	}
	reg( 'fx_ph', { name: 'PHASER AN/AUS', type: 'toggle', group: 'Effekte', press: function () { phOn = ! phOn; applyPh(); say( phOn ? 'PHASER AN' : 'PHASER AUS' ); _.AU.record( 'ext', [ 'ph', phOn ? 1 : 0 ] ); } } );
	reg( 'fx_rate', { name: 'PHASER RATE', type: 'knob', def: 0.3, group: 'Effekte',
		label: function ( v ) { return ( 0.05 * Math.pow( 120, v ) ).toFixed( 2 ) + ' Hz'; },
		apply: function ( v ) { param( M.lfo.frequency, 0.05 * Math.pow( 120, v ) ); } } );
	reg( 'fx_depth', { name: 'PHASER DEPTH', type: 'knob', def: 0.7, group: 'Effekte', apply: function ( v ) { param( M.lfoG.gain, 80 + v * 820 ); param( M.phFb.gain, 0.2 + v * 0.45 ); } } );
	reg( 'fx_kick', { name: 'SPRING KICK', type: 'pad', group: 'Effekte', press: function ( on, vel ) { springKick( vel ); _.AU.record( 'kick', [ vel === undefined ? 1 : vel ] ); say( 'SPRING KICK!', 600 ); } } );
	reg( 'fx_dwell', { name: 'SPRING DWELL', type: 'knob', def: 0.5, group: 'Effekte', apply: function () { buildIR(); } } );
	reg( 'fx_spret', { name: 'SPRING RETURN', type: 'knob', def: 0.6, group: 'Effekte', apply: function ( v ) { param( M.spRet.gain, v * v * 2 ); } } );
	reg( 'fx_target', { name: 'FX-ZIEL MUSIK/ALLES', type: 'toggle', group: 'Effekte', press: function () { setTarget( SET.fxTarget === 'all' ? 'music' : 'all' ); say( SET.fxTarget === 'all' ? 'FX AUF ALLES' : 'FX NUR AUF MUSIK' ); } } );
	_.KEYMAP.c = 'fx_kick';
	_.EXT_KNOBS.push( 'fx_hpf', 'fx_rate', 'fx_depth', 'fx_dwell', 'fx_spret' );
	var origFire2 = _.AU.fire;
	_.AU.fire = function ( e ) {
		if ( e.m === 'ext' && e.a[ 0 ] === 'ph' ) { phOn = !! e.a[ 1 ]; applyPh(); return; }
		return origFire2.call( this, e );
	};

	// Ansicht
	function ssToggle( on ) {
		on = on === undefined ? ss.hidden : on;
		ss.hidden = ! on;
		root.classList.toggle( 'is-ss', on );
		if ( on ) { ssPaint( true ); try { if ( ! document.fullscreenElement ) { document.documentElement.requestFullscreen().catch( function () {} ); } } catch ( e ) {} }
		else { try { if ( document.fullscreenElement ) { document.exitFullscreen(); } } catch ( e ) {} }
	}
	reg( 'ui_ss', { name: 'SOUNDSYSTEM-MODUS', type: 'trigger', group: 'Ansicht', press: function () { ssToggle(); } } );
	reg( 'ui_page', { name: 'STUDIO / DUB MIX umschalten', type: 'trigger', group: 'Ansicht', press: function () { if ( ! SET.panel ) { D.togglePanel(); } showPage( SET.panelPage === 'mix' ? 'studio' : 'mix' ); } } );
	_.KEYMAP.v = 'ui_ss';
	_.KEYMAP.q = 'ui_page';

	// Soundsystem-Modus: Spiegel-Elemente binden
	$$( '[data-st]', ss ).forEach( function ( el ) { if ( C[ el.getAttribute( 'data-st' ) ] ) { _.attach( el ); } } );
	$$( '[data-proxy]', ss ).forEach( _.bindProxy );
	var MOMENT = { speed: 1, x_throw: 1, x_stop: 1, x_runaway: 1 };
	$$( '[data-ctl]', ss ).forEach( function ( el ) {
		var id = el.getAttribute( 'data-ctl' );
		if ( MOMENT[ id ] ) {
			el.addEventListener( 'pointerdown', function ( e ) { if ( e.button ) { return; } e.preventDefault(); try { el.setPointerCapture( e.pointerId ); } catch ( err ) {} S.ensure(); S.control( id, true ); } );
			var up = function () { S.control( id, false ); };
			el.addEventListener( 'pointerup', up ); el.addEventListener( 'pointercancel', up );
		} else { el.addEventListener( 'click', function () { S.ensure(); S.control( id ); } ); }
	} );
	$$( '.ss-w', ss ).forEach( function ( el ) { el.addEventListener( 'click', function () { S.ensure(); S.setWave( el.getAttribute( 'data-wave' ) ); } ); } );
	$( '.ss-x', ss ).addEventListener( 'click', function () { ssToggle( false ); } );
	document.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Escape' && ! ss.hidden && ! S.learning && ! $( '.st-modal' ) ) { ssToggle( false ); } } );
	document.addEventListener( 'fullscreenchange', function () { if ( ! document.fullscreenElement && ! ss.hidden ) { /* Fenster bleibt im Modus */ } } );
	var top = $( '.st-top .st-right', root );
	var ssBtnTop = document.createElement( 'button' );
	ssBtnTop.type = 'button'; ssBtnTop.className = 'st-tbtn'; ssBtnTop.textContent = 'SOUNDSYSTEM'; ssBtnTop.title = 'Große Bühnen-Ansicht (Taste V)';
	top.insertBefore( ssBtnTop, $( '.st-panel-t', top ) );
	ssBtnTop.addEventListener( 'click', function () { ssToggle( true ); } );

	/* ---------- Einzelspuren laden ---------- */
	function loadStem( i, file ) {
		if ( ! file ) { return; }
		var ch = CH[ i ];
		say( 'LADE ' + file.name.toUpperCase(), 2000 );
		file.arrayBuffer().then( function ( ab ) { return ctx.decodeAudioData( ab ); } ).then( function ( b ) {
			ch.buf = b; ch.file = file.name.replace( /\.[^.]+$/, '' );
			paintStrip( i );
			if ( MX.playing ) { mixStop(); mixPlay(); }
			toast( ch.name + ': ' + ch.file + ' (' + Math.round( b.duration ) + ' s)' );
		} ).catch( function () { toast( 'Diese Datei kann nicht gelesen werden.' ); } );
	}
	function clearStem( i ) {
		var ch = CH[ i ];
		if ( ch.src ) { try { ch.src.stop(); } catch ( e ) {} ch.src = null; }
		ch.buf = null; ch.file = ''; paintStrip( i );
	}
	function paintStrip( i ) {
		var ch = CH[ i ], el = $( '.mx-strip[data-ch="' + ch.id + '"] .mx-name small', root );
		el.textContent = ch.buf ? ch.file.slice( 0, 12 ) : ( ch.gen ? 'RIDDIM' : 'LEER' );
		el.parentNode.classList.toggle( 'has-stem', !! ch.buf );
	}
	$$( '.mx-strip', root ).forEach( function ( el, i ) {
		var nm = $( '.mx-name', el );
		nm.addEventListener( 'click', function () { if ( ! S.learning ) { _.pickFile( 'audio/*' ).then( function ( f ) { loadStem( i, f ); } ); } } );
		nm.addEventListener( 'contextmenu', function ( e ) { e.preventDefault(); if ( CH[ i ].buf ) { clearStem( i ); toast( CH[ i ].name + ': Einzelspur entfernt' ); } } );
	} );
	_.DROP_HOOKS.push( function ( e, f ) {
		var st = e.target.closest && e.target.closest( '.mx-strip' );
		if ( ! st ) { return false; }
		loadStem( CH.map( function ( c ) { return c.id; } ).indexOf( st.getAttribute( 'data-ch' ) ), f );
		return true;
	} );

	function paintRiddim() {
		var st = STYLES[ SET.riddimStyle ] || STYLES.onedrop;
		C.r_style.els.forEach( function ( el ) { el.querySelector( '.st-txt' ).textContent = st.name; } );
		C.r_key.els.forEach( function ( el ) { el.querySelector( '.st-txt' ).textContent = SET.riddimKey + '-MOLL'; } );
		lit( 'r_on', SET.riddimOn );
		$( '.mx-rinfo', root ).textContent = SET.riddimOn ? st.name + ' · ' + SET.riddimKey + '-Moll' : 'aus';
	}

	/* =====================================================================
	 * Anzeige
	 * ===================================================================== */
	var stepEls = $$( '.mx-steps i', root ), peaks = [ 0, 0, 0 ], ssVu = $$( '.ss-vu i', ss );
	function rms( an, buf ) { an.getFloatTimeDomainData( buf ); var s = 0; for ( var k = 0; k < buf.length; k += 2 ) { s += buf[ k ] * buf[ k ]; } return Math.sqrt( s / ( buf.length / 2 ) ); }
	function toLvl( r ) { return r > 0 ? clamp( ( 20 * Math.log10( r ) + 42 ) / 45, 0, 1 ) : 0; }
	var chBuf = new Float32Array( 256 );
	function frame() {
		// Lauflicht der Riddim-Maschine
		if ( RM.running ) {
			var d16 = 60 / S.bpm / 4, cur = ( ( RM.step - Math.round( ( RM.grid - ctx.currentTime ) / d16 ) ) % 16 + 16 ) % 16;
			stepEls.forEach( function ( el, k ) { el.classList.toggle( 'is-on', k === cur ); el.classList.toggle( 'is-beat', k % 4 === 0 ); } );
		} else { stepEls.forEach( function ( el, k ) { el.classList.remove( 'is-on' ); el.classList.toggle( 'is-beat', k % 4 === 0 ); } ); }
		// Kanal-LEDs
		CH.forEach( function ( ch ) {
			var l = toLvl( rms( ch.an, chBuf ) ), led = $( '.mx-strip[data-ch="' + ch.id + '"] .mx-led i', root );
			if ( led ) { led.style.height = ( l * 100 ).toFixed( 0 ) + '%'; }
		} );
		if ( ! ss.hidden ) { ssPaint(); }
		requestAnimationFrame( frame );
	}
	function ssPaint( full ) {
		var lv = [ toLvl( rms( M.anL, M.buf ) ), toLvl( rms( M.anR, M.buf ) ), g.t && g.t.an ? toLvl( rms( g.t.an, M.buf ) ) : 0 ];
		lv.forEach( function ( v, k ) {
			peaks[ k ] = Math.max( v, peaks[ k ] - 0.008 );
			if ( ssVu[ k ] ) { ssVu[ k ].style.height = ( v * 100 ).toFixed( 1 ) + '%'; ssVu[ k ].style.setProperty( '--pk', ( peaks[ k ] * 100 ).toFixed( 1 ) + '%' ); }
		} );
		$( '.ss-preset', ss ).textContent = D.presetName() || 'Eigener Klang';
		$( '.ss-bpm', ss ).textContent = S.bpm + ' BPM';
		$( '.ss-status', ss ).textContent = ( MX.playing ? '● MIX ' : '' ) + ( _.LP.info.state !== 'empty' ? 'LOOP ' + _.LP.info.state.toUpperCase() + ' ' : '' ) + ( performance.now() - _.CLK.last < 600 ? 'CLOCK' : '' );
		$( '.ss-hold', ss ).classList.toggle( 'is-on', !! S.hold );
		$( '[data-ctl="speed"]', ss ).classList.toggle( 'is-on', !! S.pressed );
		[ 'x_throw', 'x_stop', 'x_runaway' ].forEach( function ( id ) { var map = { x_throw: 'throwing', x_stop: 'braking', x_runaway: 'running' }; $( '[data-ctl="' + id + '"]', ss ).classList.toggle( 'is-on', !! S[ map[ id ] ] ); } );
		$$( '.ss-w', ss ).forEach( function ( el ) { el.classList.toggle( 'is-on', el.getAttribute( 'data-wave' ) === S.wave ); } );
		if ( full ) { _.paintProxy(); $$( '.ss-pads [data-st] .st-txt', ss ).forEach( function ( el, k ) { var n = $$( '.st-pad .st-pad-n', root )[ k + 1 ]; if ( n ) { el.textContent = n.textContent; } } ); }
	}

	/* =====================================================================
	 * HANDY ALS FERNBEDIENUNG (nur in der Mac-App: Server im Hauptprozess)
	 * ===================================================================== */
	var BR = window.DubBridge;
	var REMOTE_KNOBS = [ 'pitch', 'depth', 'filter', 'volume', 't_time', 't_fb', 't_level', 'in_mix' ];
	var REMOTE_EXT = [ 'fx_hpf', 'fx_rate' ];
	function remoteCmd( c ) {
		if ( ! c || typeof c.id !== 'string' ) { return; }
		S.ensure();
		var id = c.id, v = +c.v;
		if ( c.t === 'knob' && isFinite( v ) ) {
			if ( REMOTE_KNOBS.indexOf( id ) > -1 && S.knobs[ id ] ) { S.setKnob( id, clamp( v, 0, 1 ) ); }
			else if ( REMOTE_EXT.indexOf( id ) > -1 || /^m_[a-z]+_(vol|echo)$/.test( id ) ) { if ( C[ id ] ) { setVal( id, clamp( v, 0, 1 ) ); } }
		} else if ( c.t === 'press' ) {
			var on = !! c.on;
			if ( MOMENT[ id ] ) { S.control( id, on ); }
			else if ( { hold: 1, x_tap: 1 }[ id ] ) { if ( on ) { S.control( id ); } }
			else if ( C[ id ] && C[ id ].press ) {
				var o = C[ id ];
				if ( o.type === 'momentary' ) { o.press( on ); }
				else if ( on ) { o.press( true, 1 ); }
			}
		} else if ( c.t === 'wave' && DubSirene.waveOrder.indexOf( c.v ) > -1 ) { S.setWave( c.v ); }
	}
	function remoteState() {
		var st = { preset: D.presetName() || 'Eigener Klang', bpm: S.bpm, wave: S.wave, hold: !! S.hold, k: {}, mute: CH.map( function ( ch ) { return ch.muted; } ), names: CH.map( function ( ch ) { return ch.name; } ),
			play: MX.playing, ph: phOn, lp: _.LP.info.state, pads: $$( '.st-pad .st-pad-n', root ).map( function ( el ) { return el.textContent; } ) };
		REMOTE_KNOBS.forEach( function ( id ) { st.k[ id ] = +( S.val[ id ] || 0 ).toFixed( 3 ); } );
		REMOTE_EXT.forEach( function ( id ) { st.k[ id ] = +C[ id ].val.toFixed( 3 ); } );
		CH.forEach( function ( ch ) { st.k[ 'm_' + ch.id + '_vol' ] = +C[ 'm_' + ch.id + '_vol' ].val.toFixed( 3 ); st.k[ 'm_' + ch.id + '_echo' ] = +C[ 'm_' + ch.id + '_echo' ].val.toFixed( 3 ); } );
		return st;
	}
	var remoteOn = false, lastSent = '';
	if ( BR ) {
		BR.onCmd( remoteCmd );
		setInterval( function () {
			var s = JSON.stringify( remoteState() );
			if ( s !== lastSent ) { lastSent = s; BR.state( JSON.parse( s ) ); }
		}, 120 );
		BR.info().then( function ( inf ) { remoteOn = !! ( inf && inf.running ); paintRemote(); } );
	}
	var rBtn = document.createElement( 'button' );
	rBtn.type = 'button'; rBtn.className = 'st-tbtn st-remote-t'; rBtn.textContent = 'HANDY'; rBtn.title = 'Handy als Fernbedienung im WLAN';
	top.insertBefore( rBtn, ssBtnTop );
	function paintRemote() { rBtn.classList.toggle( 'is-on', remoteOn ); }
	rBtn.addEventListener( 'click', openRemote );
	function openRemote() {
		if ( ! BR ) { toast( 'Die Handy-Fernbedienung gibt es nur in der Mac-App.' ); return; }
		var m = _.modal( 'st-remote', '<button type="button" class="st-x" aria-label="Schließen">×</button><h2>Handy als Fernbedienung</h2>' +
			'<label class="st-chk"><input type="checkbox" class="rm-on"' + ( remoteOn ? ' checked' : '' ) + '> <span>Fernbedienung einschalten<small>Mac und Handy müssen im selben WLAN sein. Beim ersten Mal fragt macOS, ob Dub Sirene eingehende Verbindungen annehmen darf – bitte erlauben.</small></span></label>' +
			'<div class="rm-box"></div>' );
		$( '.st-x', m ).onclick = function () { m.close(); };
		function show( inf ) {
			var box = $( '.rm-box', m );
			if ( ! inf || ! inf.running ) { box.innerHTML = '<p class="st-note">Ausgeschaltet.</p>'; return; }
			box.innerHTML = '<div class="rm-qr">' + inf.qr + '</div><div><p>Mit der Handy-Kamera den QR-Code scannen oder im Browser öffnen:</p><p class="rm-url">' + esc( inf.url ) + '</p>' +
				( inf.urls && inf.urls.length > 1 ? '<p class="st-note">Weitere Adressen: ' + inf.urls.slice( 1 ).map( esc ).join( ' · ' ) + '</p>' : '' ) +
				'<p class="st-note">Die Adresse enthält einen geheimen Schlüssel – nur an Leute weitergeben, die mitsteuern dürfen. Beim Ausschalten wird er ungültig.</p><p class="st-note">Verbundene Handys: ' + ( inf.clients || 0 ) + '</p></div>';
		}
		BR.info().then( show );
		$( '.rm-on', m ).onchange = function ( e ) {
			( e.target.checked ? BR.start() : BR.stop() ).then( function ( inf ) {
				remoteOn = !! ( inf && inf.running ); lastSent = ''; paintRemote(); show( inf );
				if ( e.target.checked && ! remoteOn ) { toast( 'Server konnte nicht starten' + ( inf && inf.error ? ': ' + inf.error : '' ) ); e.target.checked = false; }
			} );
		};
	}

	/* =====================================================================
	 * Start
	 * ===================================================================== */
	var lastSt = _.load( _.LKEY, null );
	if ( lastSt && lastSt.ext ) { Object.keys( lastSt.ext ).forEach( function ( id ) { if ( C[ id ] && /^(m_|fx_)/.test( id ) ) { setVal( id, lastSt.ext[ id ], 'silent' ); } } ); }
	buildIR( true );
	setTarget( SET.fxTarget );
	paintRiddim();
	applyPh();
	showPage( SET.panelPage === 'mix' ? 'mix' : 'studio' );
	S.updateBadges();
	requestAnimationFrame( frame );
	D.mixer = { CH: CH, M: M, MX: MX, RM: RM, play: mixPlay, stop: mixStop, setMute: setMute, setThrow: setThrow, kick: springKick, ss: ssToggle, remoteCmd: remoteCmd, remoteState: remoteState, loadStem: loadStem };
} )();
