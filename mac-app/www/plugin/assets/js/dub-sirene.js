/**
 * Dub Sirene – spielbare Vintage-Dub-Sirene (Web Audio).
 *
 * Klangweg:
 *   Oszillator (Tonhöhe + LFO in der gewählten Wellenform)
 *   → Tor (SPEED-Taste / ON-HOLD) → Tone/Filter
 *   → Federhall-Einheit (oben, Send: Input → Dwell/Tone → Mix – hallt auch die Echos)
 *   → Volume
 *   → Tape-Echo (oben, 70er/80er-Bandecho: Input-Sättigung → Band → 3 Tonköpfe mit Wow & Flutter,
 *     Feedback-Schleife mit Bandsättigung, Bass/Mitten/Höhen, Echo Level, Tape Stop, Dub Throw, Runaway)
 *   → Limiter → VU-Meter L/R → Ausgang (+ Aufnahme)
 *
 * Bedienung zusätzlich: Leertaste = SPEED, Tastenkürzel, Web-MIDI mit MIDI Learn.
 */
( function () {
	'use strict';

	var ctx = null;
	var BASE_HZ = 520;
	var VU_DB = [ -20, -10, -5, 0, 3 ];
	var VU_DEG = [ -30, -14, -2.3, 11.7, 30.6 ];
	var WAVE_DOTS = { sine: [ 278, 547 ], sawtooth: [ 375, 640 ], triangle: [ 278, 728 ], square: [ 181, 640 ] };
	var WAVE_ANGLE = { sine: 0, sawtooth: 90, triangle: 180, square: 270 };
	var WAVE_ORDER = [ 'sine', 'sawtooth', 'triangle', 'square' ];
	var IMG_POINTER = -25; // Richtung des Wellenform-Zeigers in der Grafik (Grad).
	// Tape-Echo
	var HEAD_RATIO = [ 1, 2, 3 ];              // Abstand der Tonköpfe zum Aufnahmekopf
	var HEADS_DEFAULT = [ true, false, true ];
	var TVU_DB = [ -20, -10, -7, -5, -3, -1, 0, 1, 3 ];
	var TVU_DEG = [ -24.9, -18.8, -14.9, -10.8, -5.5, 0, 3.5, 6.8, 13.6 ];
	var MIDI_KEY = 'dubSireneMidi';
	var midiDefault = null;     // Standardbelegung aus dem Backend (gilt, solange der Besucher nichts selbst anlernt)
	// Bandsorten: Faktoren für Wow, Flutter, Drift, Tiefpass der Schleife, Sättigung, Rauschen
	var TAPE_TYPES = {
		studio:  { wow: 0.35, flut: 0.4, drift: 0.5, lp: 5600, age: 9000, sat: 0.8, hiss: 0 },
		classic: { wow: 1, flut: 1, drift: 1, lp: 3900, age: 6000, sat: 1, hiss: 0 },
		worn:    { wow: 1.9, flut: 1.7, drift: 1.6, lp: 2900, age: 4200, sat: 1.35, hiss: 0.0025 },
		broken:  { wow: 3.6, flut: 3.2, drift: 3, lp: 2100, age: 3000, sat: 1.8, hiss: 0.008 }
	};
	var reduceMotion = window.matchMedia && window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
	function tapeMs( v ) { return 50 * Math.pow( 12, v ); }   // 50 … 600 ms
	function tapeV( ms ) { return Math.log( ms / 50 ) / Math.log( 12 ); }
	function eqDb( v ) { return ( v * 2 - 1 ) * 12; }

	function clamp( v, a, b ) { return Math.max( a, Math.min( b, v ) ); }
	function lerp( a, b, t ) { return a + ( b - a ) * t; }

	function audio() {
		if ( ! ctx ) {
			var AC = window.AudioContext || window.webkitAudioContext;
			if ( ! AC ) { return null; }
			try { ctx = new AC( { latencyHint: 'interactive' } ); } catch ( e ) { ctx = new AC(); }
		}
		if ( ctx.state === 'suspended' ) { ctx.resume(); }
		return ctx;
	}

	function shaperCurve( k ) {
		var n = 1024, c = new Float32Array( n ), norm = Math.tanh( k );
		for ( var i = 0; i < n; i++ ) {
			var x = i / ( n - 1 ) * 2 - 1;
			c[ i ] = Math.tanh( k * x ) / norm;
		}
		return c;
	}

	/* Federhall-Impulsantwort: abklingendes Rauschen, Federflattern und das typische „Tropfen“. */
	function springIR( seconds, seed ) {
		var sr = ctx.sampleRate, len = Math.max( 1, Math.floor( sr * seconds ) );
		var buf = ctx.createBuffer( 2, len, sr );
		var k = 6.9 / seconds, rnd = seed || 1;
		function rand() { rnd = ( rnd * 16807 ) % 2147483647; return rnd / 2147483647 * 2 - 1; }
		for ( var ch = 0; ch < 2; ch++ ) {
			var d = buf.getChannelData( ch ), lp = 0, lp2 = 0;
			var echo = Math.floor( sr * ( 0.029 + ch * 0.004 ) );
			for ( var i = 0; i < len; i++ ) {
				var t = i / sr;
				var env = Math.exp( -k * t );
				var flutter = 1 + 0.45 * Math.sin( 2 * Math.PI * ( 26 + ch * 3 ) * t + ch );
				var x = rand() * env * flutter;
				// Federechos (die Feder „klingelt“ zurück)
				if ( i >= echo ) { x += d[ i - echo ] * 0.38; }
				// Höhen klingen schneller ab als Tiefen
				var damp = clamp( 0.55 - t / seconds * 0.4, 0.08, 0.6 );
				lp += ( x - lp ) * damp;
				lp2 += ( lp - lp2 ) * 0.9;
				d[ i ] = lp2 - lp * 0.12;
			}
			// Einschwingen, damit es nicht knackt
			for ( var j = 0; j < Math.min( len, sr * 0.004 ); j++ ) { d[ j ] *= j / ( sr * 0.004 ); }
		}
		return buf;
	}

	function Siren( root ) {
		var self = this;
		this.root = root;
		try { this.cfg = JSON.parse( root.getAttribute( 'data-ds' ) || '{}' ); } catch ( e ) { this.cfg = {}; }
		this.t = this.cfg.i18n || {};
		this.bpm = this.cfg.bpm || 75;
		this.wave = this.cfg.wave || 'triangle';
		this.val = {};
		this.hold = false;
		this.pressed = false;
		var st = this.cfg.start || {};
		this.speed = typeof st.speed === 'number' ? st.speed : 0.45;
		if ( this.cfg.midi && typeof this.cfg.midi === 'object' && ! midiDefault ) { midiDefault = this.cfg.midi; }
		this.lvl = [ 0, 0 ];
		this.vu = [ -33, -33 ];
		this.device = root.querySelector( '.ds-device' );
		this.tapeEl = root.querySelector( '.ds-tape' );
		this.rackEl = root.querySelector( '.ds-rack' );
		this.readoutEl = root.querySelector( '.ds-device .ds-readout' );
		this.treadoutEl = root.querySelector( '.ds-treadout' );
		this.visible = true;
		this.heads = st.heads && st.heads.length === 3 ? st.heads.map( Boolean ) : HEADS_DEFAULT.slice();
		this.power = st.power !== false;
		this.hold = !! st.hold;
		this.braking = false;
		this.reelSpeed = 0;
		this.reelAngle = [ Math.random() * 90, Math.random() * 90 ];
		this.beat0 = 0;
		this.taps = [];
		this.ccPrev = {};
		this.leds = {
			siren: root.querySelector( '.ds-led-siren' )
		};
		this.needles = root.querySelectorAll( '.ds-needle' );
		this.glows = root.querySelectorAll( '.ds-glow' );
		this.arc = root.querySelector( '.ds-arc' );

		// Drehknöpfe
		this.knobs = {};
		root.querySelectorAll( '.ds-knob' ).forEach( function ( el ) {
			var id = el.getAttribute( 'data-id' );
			var def = ( self.cfg.knobs && self.cfg.knobs[ id ] ) || { def: 0.5, steps: 0 };
			self.knobs[ id ] = { el: el, cap: el.querySelector( '.ds-cap' ), def: def.def, steps: def.steps, tape: !! el.closest( '.ds-tape, .ds-rack' ) };
			self.setKnob( id, def.def, true );
			self.bindKnob( id );
		} );

		this.setupWave();
		this.setupSpeed();
		this.setupToggle();
		this.setupTape();
		this.setupRack();
		this.setupLearn();
		this.setupFullscreen();
		this.setupVisibility();
		this.checkImages();
		root.addEventListener( 'pointerdown', function () { current = self; }, true );
		this.setSpeed( this.speed, true );
		if ( this.toggleEl ) { this.toggleEl.setAttribute( 'aria-checked', String( this.hold ) ); }
		this.updateLeds();
		this.render();
	}

	/* ---------- Audio-Graph (wird beim ersten Antippen gebaut) ---------- */
	Siren.prototype.ensure = function () {
		if ( this.g ) { audio(); return true; }
		var c = audio();
		if ( ! c ) { this.readout( this.t.noAudio || 'No Web Audio' ); return false; }
		var g = this.g = {}, now = c.currentTime;

		g.osc = c.createOscillator(); g.osc.type = 'square'; g.osc.frequency.value = BASE_HZ;
		g.sub = c.createOscillator(); g.sub.type = 'triangle'; g.sub.frequency.value = BASE_HZ;
		g.subGain = c.createGain(); g.subGain.gain.value = 0.55;
		g.lfo = c.createOscillator(); g.lfo.type = this.wave; g.lfo.frequency.value = this.rate( this.speed ); // nicht der Standardwert 440 Hz
		g.lfoDepth = c.createGain();
		g.lfo.connect( g.lfoDepth ); g.lfoDepth.connect( g.osc.detune ); g.lfoDepth.connect( g.sub.detune );

		g.gate = c.createGain(); g.gate.gain.value = 0;
		g.osc.connect( g.gate ); g.sub.connect( g.subGain ); g.subGain.connect( g.gate );
		g.filter = c.createBiquadFilter(); g.filter.type = 'lowpass'; g.filter.Q.value = 3.2;
		g.hp = c.createBiquadFilter(); g.hp.type = 'highpass'; g.hp.frequency.value = 140;
		g.gate.connect( g.hp ); g.hp.connect( g.filter );
		g.voice = c.createGain(); g.voice.gain.value = 0.32;
		g.filter.connect( g.voice );

		g.sum2 = c.createGain();
		g.voice.connect( g.sum2 );

		// Federhall-Einheit (oben) als Send – hallt Sirene und Echos
		g.sum3 = c.createGain();
		g.sum2.connect( g.sum3 );
		g.inSend = c.createGain(); g.inDrive = c.createWaveShaper(); g.inDrive.oversample = '2x';
		g.inConv = c.createConvolver(); g.inHp = c.createBiquadFilter(); g.inHp.type = 'highpass'; g.inHp.frequency.value = 180;
		g.inTone = c.createBiquadFilter(); g.inTone.type = 'lowpass'; g.inWet = c.createGain();
		g.sum2.connect( g.inSend ); g.inSend.connect( g.inDrive ); g.inDrive.connect( g.inConv ); g.inConv.connect( g.inHp );
		g.inHp.connect( g.inTone ); g.inTone.connect( g.inWet ); g.inWet.connect( g.sum3 );

		// Summe
		g.master = c.createGain();
		g.sum3.connect( g.master );
		var last = g.master;
		// Tape-Echo hinter der Sirene (und für MIC/LINE)
		if ( this.tapeEl ) { this.buildTape( c, g.master ); last = g.t.out; }
		g.outVol = c.createGain(); last.connect( g.outVol ); last = g.outVol;   // OUTPUT (Effekt-Leiste)
		if ( this.cfg.limiter !== false ) {
			g.lim = c.createDynamicsCompressor();
			g.lim.threshold.value = -8; g.lim.knee.value = 4; g.lim.ratio.value = 14; g.lim.attack.value = 0.002; g.lim.release.value = 0.18;
			last.connect( g.lim ); last = g.lim;
		}
		g.out = c.createGain(); last.connect( g.out ); g.out.connect( c.destination );
		g.split = c.createChannelSplitter( 2 );
		g.out.connect( g.split );
		g.anL = c.createAnalyser(); g.anR = c.createAnalyser(); g.anL.fftSize = g.anR.fftSize = 1024;
		g.split.connect( g.anL, 0 ); g.split.connect( g.anR, 1 );
		g.buf = new Float32Array( 1024 );

		g.osc.start( now ); g.sub.start( now ); g.lfo.start( now );
		if ( g.t ) { g.t.wow.start( now ); g.t.flut.start( now ); g.t.drift.start( now ); this.applyHeads( true ); this.applyPower( true ); }
		var ids = Object.keys( this.knobs );
		for ( var i = 0; i < ids.length; i++ ) { this.apply( ids[ i ], true ); }
		this.applySpeed( true );
		this.buildIR( 'in', true );
		if ( this.hold ) { this.gate(); }
		return true;
	};

	Siren.prototype.param = function ( p, v, fast ) {
		if ( ! ctx ) { return; }
		var t = ctx.currentTime;
		p.cancelScheduledValues( t );
		if ( fast ) { p.setValueAtTime( v, t ); } else { p.setTargetAtTime( v, t, 0.03 ); }
	};

	Siren.prototype.buildIR = function ( which, now ) {
		var self = this;
		clearTimeout( this[ 'ir_' + which ] );
		this[ 'ir_' + which ] = setTimeout( function () {
			if ( ! self.g ) { return; }
			self.g.inConv.buffer = springIR( 0.8 + self.val.in_dwell * 3.6, 11 );
		}, now ? 0 : 220 );
	};

	/* Wert eines Knopfs in Klang übersetzen */
	Siren.prototype.apply = function ( id, fast ) {
		var g = this.g, v = this.val[ id ];
		if ( ! g ) { return; }
		switch ( id ) {
			case 'pitch':
				var hz = BASE_HZ * Math.pow( 2, Math.round( v * 24 - 12 ) / 12 );
				this.param( g.osc.frequency, hz, fast ); this.param( g.sub.frequency, hz / 2, fast );
				break;
			case 'depth': this.param( g.lfoDepth.gain, v * 1250, fast ); break;
			case 'filter': this.param( g.filter.frequency, 220 * Math.pow( 2, v * 6.2 ), fast ); break;
			case 'volume': this.param( g.master.gain, Math.pow( v, 2 ) * 1.1, fast ); break;
			case 'x_out': this.param( g.outVol.gain, Math.pow( v * 1.25, 2 ), fast ); break;
			case 'in_input':
				var gain = v < 0.01 ? 0 : Math.pow( 10, ( -30 + 42 * v ) / 20 );
				this.param( g.inSend.gain, Math.min( gain, 1 ), fast );
				g.inDrive.curve = shaperCurve( 1 + Math.max( 0, gain - 1 ) * 2.2 );
				break;
			case 'in_dwell': this.buildIR( 'in', fast ); break;
			case 'in_tone': this.param( g.inTone.frequency, 1200 * Math.pow( 2, v * 3.3 ), fast ); break;
			case 'in_mix': this.param( g.inWet.gain, v * 1.5, fast ); break;
			default: this.applyTape( id, fast );
		}
	};

	/* ---------- Drehknöpfe ---------- */
	Siren.prototype.setKnob = function ( id, v, silent ) {
		var k = this.knobs[ id ];
		v = clamp( v, 0, 1 );
		if ( k.steps > 1 ) { v = Math.round( v * ( k.steps - 1 ) ) / ( k.steps - 1 ); }
		if ( this.val[ id ] === v && ! silent ) { return; }
		this.val[ id ] = v;
		k.cap.style.setProperty( '--a', ( -135 + 270 * v ).toFixed( 1 ) + 'deg' );
		k.el.setAttribute( 'aria-valuenow', Math.round( v * 100 ) );
		k.el.setAttribute( 'aria-valuetext', this.label( id ) );
		if ( ! silent ) {
			this.apply( id );
			this.readout( this.label( id ), k.tape );
			this.updateLeds();
		}
	};

	Siren.prototype.label = function ( id ) {
		var v = this.val[ id ], n = ( v * 10 ).toFixed( 1 );
		switch ( id ) {
			case 'pitch': var st = Math.round( v * 24 - 12 ); return 'PITCH ' + ( st > 0 ? '+' : '' ) + st + ' ST';
			case 'depth': return 'MOD DEPTH ' + n;
			case 'filter': return 'TONE / FILTER ' + Math.round( 220 * Math.pow( 2, v * 6.2 ) ) + ' Hz';
			case 'volume': return 'VOLUME ' + n;
			case 'x_in': return 'INPUT (MIC / LINE) ' + n;
			case 'x_out': return 'OUTPUT ' + n;
			case 'in_input': return 'INPUT ' + ( v < 0.01 ? '−∞' : ( ( -30 + 42 * v ) > 0 ? '+' : '' ) + Math.round( -30 + 42 * v ) ) + ' dB';
			case 'in_dwell': return 'DWELL ' + n;
			case 'in_tone': return 'TONE ' + n;
			case 'in_mix': return 'MIX ' + n;
			case 't_input': return 'TAPE INPUT ' + n + ( v > 0.7 ? ' · SAT' : '' );
			case 't_time': return 'DELAY TIME ' + Math.round( tapeMs( v ) ) + ' ms';
			case 't_fb': return 'FEEDBACK ' + n;
			case 't_bass': case 't_mid': case 't_treble':
				var db = eqDb( v );
				return { t_bass: 'BASS ', t_mid: 'MID ', t_treble: 'TREBLE ' }[ id ] + ( db > 0.05 ? '+' : '' ) + db.toFixed( 1 ) + ' dB';
			case 't_level': return 'ECHO LEVEL ' + n;
		}
		return id;
	};

	Siren.prototype.readout = function ( text, tape, ms ) {
		var el = tape && this.treadoutEl ? this.treadoutEl : this.readoutEl;
		if ( ! el ) { return; }
		el.textContent = text;
		el.classList.add( 'is-on' );
		clearTimeout( el.dsTimer );
		el.dsTimer = setTimeout( function () { el.classList.remove( 'is-on' ); }, ms || 1100 );
	};

	/* Ziehen: senkrecht (und waagrecht) – 240 px = ganzer Weg; Doppelklick/-tipp = Startwert */
	Siren.prototype.bindKnob = function ( id ) {
		var self = this, k = this.knobs[ id ], el = k.el;
		var start = 0, sx = 0, sy = 0, lastTap = 0;
		el.addEventListener( 'pointerdown', function ( e ) {
			if ( e.button !== 0 ) { return; }
			e.preventDefault();
			el.focus( { preventScroll: true } );
			self.ensure();
			var now = Date.now();
			if ( e.pointerType !== 'mouse' && now - lastTap < 320 ) { self.setKnob( id, k.def ); lastTap = 0; return; }
			lastTap = now;
			start = self.val[ id ]; sx = e.clientX; sy = e.clientY;
			try { el.setPointerCapture( e.pointerId ); } catch ( err ) {}
			el.classList.add( 'is-dragging' );
			self.readout( self.label( id ), k.tape );
			var span = Math.max( 160, self.device.clientWidth * 0.32 );
			function move( ev ) {
				var d = ( sy - ev.clientY ) + ( ev.clientX - sx ) * 0.5;
				var fine = ev.shiftKey ? 0.25 : 1;
				self.setKnob( id, start + d / span * fine );
			}
			function up() {
				el.classList.remove( 'is-dragging' );
				el.removeEventListener( 'pointermove', move );
				el.removeEventListener( 'pointerup', up );
				el.removeEventListener( 'pointercancel', up );
			}
			el.addEventListener( 'pointermove', move );
			el.addEventListener( 'pointerup', up );
			el.addEventListener( 'pointercancel', up );
		} );
		el.addEventListener( 'dblclick', function () { self.setKnob( id, k.def ); } );
		el.addEventListener( 'wheel', function ( e ) {
			if ( document.activeElement !== el ) { return; }
			e.preventDefault();
			self.ensure();
			self.setKnob( id, self.val[ id ] - Math.sign( e.deltaY ) * ( k.steps > 1 ? 1 / ( k.steps - 1 ) : 0.03 ) );
		}, { passive: false } );
		el.addEventListener( 'keydown', function ( e ) {
			var step = k.steps > 1 ? 1 / ( k.steps - 1 ) : ( e.shiftKey ? 0.1 : 0.02 );
			var map = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 };
			if ( map[ e.key ] !== undefined ) { e.preventDefault(); self.ensure(); self.setKnob( id, self.val[ id ] + map[ e.key ] ); }
			else if ( e.key === 'Home' ) { e.preventDefault(); self.ensure(); self.setKnob( id, 0 ); }
			else if ( e.key === 'End' ) { e.preventDefault(); self.ensure(); self.setKnob( id, 1 ); }
		} );
	};

	/* ---------- Wellenform ---------- */
	Siren.prototype.setupWave = function () {
		var self = this;
		this.waveCap = this.root.querySelector( '.ds-wave-knob .ds-cap' );
		this.spots = this.root.querySelectorAll( '.ds-wave-spot' );
		this.dot = document.createElement( 'span' );
		this.dot.className = 'ds-wave-dot';
		this.dot.setAttribute( 'aria-hidden', 'true' );
		this.device.appendChild( this.dot );
		this.spots.forEach( function ( b ) {
			b.addEventListener( 'click', function () { self.ensure(); self.setWave( b.getAttribute( 'data-wave' ) ); } );
			b.addEventListener( 'keydown', function ( e ) {
				var i = WAVE_ORDER.indexOf( self.wave );
				if ( e.key === 'ArrowRight' || e.key === 'ArrowDown' ) { i = ( i + 1 ) % 4; }
				else if ( e.key === 'ArrowLeft' || e.key === 'ArrowUp' ) { i = ( i + 3 ) % 4; }
				else { return; }
				e.preventDefault(); self.ensure(); self.setWave( WAVE_ORDER[ i ] );
				self.root.querySelector( '.ds-wave-spot[data-wave="' + WAVE_ORDER[ i ] + '"]' ).focus();
			} );
		} );
		// Klick auf den Drehschalter selbst: eine Stellung weiter (im Uhrzeigersinn)
		var knob = this.root.querySelector( '.ds-wave-knob' );
		knob.style.pointerEvents = 'auto';
		knob.style.cursor = 'pointer';
		knob.addEventListener( 'click', function () {
			self.ensure();
			self.setWave( WAVE_ORDER[ ( WAVE_ORDER.indexOf( self.wave ) + 1 ) % 4 ] );
		} );
		this.waveTurns = 0;
		this.setWave( this.wave, true );
	};

	Siren.prototype.setWave = function ( w, silent ) {
		if ( ! WAVE_DOTS[ w ] ) { return; }
		var target = WAVE_ANGLE[ w ] - IMG_POINTER;
		// Immer den kurzen Weg drehen
		if ( this.waveAngle !== undefined ) {
			var d = ( ( target - this.waveAngle ) % 360 + 540 ) % 360 - 180;
			target = this.waveAngle + d;
		}
		this.waveAngle = target;
		this.wave = w;
		this.waveCap.style.setProperty( '--a', target + 'deg' );
		this.spots.forEach( function ( b ) { b.setAttribute( 'aria-checked', String( b.getAttribute( 'data-wave' ) === w ) ); b.tabIndex = b.getAttribute( 'data-wave' ) === w ? 0 : -1; } );
		var p = WAVE_DOTS[ w ];
		this.dot.style.left = ( p[ 0 ] / 1448 * 100 ) + '%';
		this.dot.style.top = ( p[ 1 ] / 902 * 100 ) + '%';
		if ( this.g ) { this.g.lfo.type = w; }
		if ( ! silent ) { this.readout( 'WAVEFORM ' + ( ( this.t.waves && this.t.waves[ w ] ) || w ) ); }
	};

	/* ---------- SPEED: gedrückt halten = spielen + schneller werden, ziehen = Grundtempo ---------- */
	Siren.prototype.rate = function ( v ) { return 0.22 * Math.pow( 48, v ); };

	Siren.prototype.setSpeed = function ( v, silent ) {
		this.speed = clamp( v, 0, 1 );
		if ( this.arc ) { this.arc.style.setProperty( '--sa', ( -78 + 156 * this.speed ).toFixed( 1 ) + 'deg' ); }
		if ( ! silent ) { this.applySpeed(); this.readout( 'SPEED ' + this.rate( this.speed ).toFixed( 1 ) + ' Hz' ); }
	};

	Siren.prototype.applySpeed = function ( fast ) {
		if ( ! this.g ) { return; }
		var base = this.rate( this.speed ), t = ctx.currentTime, f = this.g.lfo.frequency;
		f.cancelScheduledValues( t );
		if ( fast ) { f.setValueAtTime( base, t ); return; }
		// Startpunkt: aktueller Wert (direkt nach dem Aufbau kann .value noch veraltet sein)
		var from = f.value > 45 || ! isFinite( f.value ) ? base : f.value;
		f.setValueAtTime( from, t );
		// „Push to change speed“: solange gedrückt, läuft die Sirene hoch
		if ( this.pressed ) { f.setTargetAtTime( Math.min( 40, base * 3.2 ), t, 0.9 ); }
		else { f.setTargetAtTime( base, t, 0.18 ); }
	};

	Siren.prototype.gate = function () {
		if ( ! this.g ) { return; }
		var on = this.pressed || this.hold, t = ctx.currentTime, gg = this.g.gate.gain;
		gg.cancelScheduledValues( t );
		gg.setValueAtTime( gg.value, t );
		gg.setTargetAtTime( on ? 1 : 0, t, on ? 0.006 : 0.045 );
		if ( on && ! this.sounding ) {
			// Sirene startet am Anfang der LFO-Welle (wie beim echten Gerät)
			this.sounding = true;
		}
		this.sounding = on;
		this.root.classList.toggle( 'is-sounding', on );
		this.updateLeds();
		this.wake();
	};

	Siren.prototype.setupSpeed = function () {
		var self = this, el = this.root.querySelector( '.ds-speed' );
		if ( ! el ) { return; }
		var sy = 0, sv = 0, dragging = false;
		el.addEventListener( 'pointerdown', function ( e ) {
			if ( e.button !== 0 ) { return; }
			e.preventDefault();
			if ( ! self.ensure() ) { return; }
			try { el.setPointerCapture( e.pointerId ); } catch ( err ) {}
			sy = e.clientY; sv = self.speed; dragging = false;
			self.setPressed( true );
			function move( ev ) {
				var d = sy - ev.clientY;
				if ( ! dragging && Math.abs( d ) < 6 ) { return; }
				dragging = true;
				self.setSpeed( sv + d / Math.max( 160, self.device.clientWidth * 0.3 ) );
			}
			function up() {
				self.setPressed( false );
				el.removeEventListener( 'pointermove', move );
				el.removeEventListener( 'pointerup', up );
				el.removeEventListener( 'pointercancel', up );
			}
			el.addEventListener( 'pointermove', move );
			el.addEventListener( 'pointerup', up );
			el.addEventListener( 'pointercancel', up );
		} );
		el.addEventListener( 'contextmenu', function ( e ) { e.preventDefault(); } );
		// Tastatur: Enter halten = spielen (Leertaste geht global); Pfeile = Grundtempo
		el.addEventListener( 'keydown', function ( e ) {
			if ( e.key === 'Enter' ) {
				e.preventDefault(); if ( ! e.repeat ) { self.setPressed( true ); }
			} else if ( e.key === 'ArrowUp' || e.key === 'ArrowRight' ) { e.preventDefault(); self.ensure(); self.setSpeed( self.speed + 0.03 ); }
			else if ( e.key === 'ArrowDown' || e.key === 'ArrowLeft' ) { e.preventDefault(); self.ensure(); self.setSpeed( self.speed - 0.03 ); }
		} );
		el.addEventListener( 'keyup', function ( e ) {
			if ( e.key === 'Enter' ) { e.preventDefault(); self.setPressed( false ); }
		} );
		el.addEventListener( 'blur', function () { if ( self.pressed && ! self.spaceDown ) { self.setPressed( false ); } } );
		this.speedEl = el;
	};

	/* SPEED drücken/loslassen – Maus, Touch, Leertaste und MIDI landen alle hier */
	Siren.prototype.setPressed = function ( on ) {
		if ( on && ! this.ensure() ) { return; }
		on = !! on;
		if ( this.pressed === on ) { return; }
		this.pressed = on;
		if ( this.speedEl ) { this.speedEl.classList.toggle( 'is-down', on ); }
		this.applySpeed(); this.gate();
	};

	/* ---------- ON / HOLD ---------- */
	Siren.prototype.setupToggle = function () {
		var self = this, el = this.root.querySelector( '.ds-toggle' );
		if ( ! el ) { return; }
		this.toggleEl = el;
		el.addEventListener( 'click', function () { self.setHold( ! self.hold ); } );
	};

	Siren.prototype.setHold = function ( on ) {
		if ( ! this.ensure() ) { return; }
		this.hold = !! on;
		if ( this.toggleEl ) { this.toggleEl.setAttribute( 'aria-checked', String( this.hold ) ); }
		this.gate();
		this.readout( this.hold ? 'SIREN ON / HOLD' : 'SIREN OFF' );
	};

	Siren.prototype.updateLeds = function () {
		if ( this.leds.siren ) { this.leds.siren.classList.toggle( 'is-on', !! ( this.pressed || this.hold ) ); }
	};

	/* ---------- Anzeige: VU-Meter, Glühen, Tempo-Punkt ---------- */
	function dbToDeg( db ) {
		if ( db <= VU_DB[ 0 ] ) { return lerp( -33, VU_DEG[ 0 ], clamp( ( db + 40 ) / 20, 0, 1 ) ); }
		for ( var i = 1; i < VU_DB.length; i++ ) {
			if ( db <= VU_DB[ i ] ) { return lerp( VU_DEG[ i - 1 ], VU_DEG[ i ], ( db - VU_DB[ i - 1 ] ) / ( VU_DB[ i ] - VU_DB[ i - 1 ] ) ); }
		}
		return Math.min( 36, VU_DEG[ VU_DEG.length - 1 ] + ( db - 3 ) * 2 );
	}

	Siren.prototype.wake = function () {
		var self = this;
		if ( this.raf ) { return; }
		this.quiet = 0;
		var tick = function ( ts ) {
			self.raf = 0;
			self.ts = ts;
			var alive = self.render();
			if ( alive ) { self.raf = requestAnimationFrame( tick ); }
		};
		this.raf = requestAnimationFrame( tick );
	};

	Siren.prototype.render = function () {
		var g = this.g, levels = [ -60, -60 ];
		if ( g ) {
			[ g.anL, g.anR ].forEach( function ( an, i ) {
				an.getFloatTimeDomainData( g.buf );
				var sum = 0;
				for ( var j = 0; j < g.buf.length; j++ ) { sum += g.buf[ j ] * g.buf[ j ]; }
				var rms = Math.sqrt( sum / g.buf.length );
				// +7 dB: eine normal laute Sirene pendelt um 0 VU
				levels[ i ] = rms > 0 ? 20 * Math.log10( rms ) + 7 : -60;
			} );
		}
		var active = false;
		for ( var i = 0; i < 2; i++ ) {
			var target = dbToDeg( levels[ i ] );
			// VU-Trägheit (~300 ms)
			this.vu[ i ] += ( target - this.vu[ i ] ) * 0.16;
			if ( this.needles[ i ] ) { this.needles[ i ].style.transform = 'rotate(' + this.vu[ i ].toFixed( 2 ) + 'deg)'; }
			this.lvl[ i ] += ( clamp( ( levels[ i ] + 30 ) / 33, 0, 1 ) - this.lvl[ i ] ) * 0.12;
			if ( levels[ i ] > -50 || Math.abs( target - this.vu[ i ] ) > 0.2 ) { active = true; }
		}
		var glow = Math.max( this.lvl[ 0 ], this.lvl[ 1 ] );
		this.glows.forEach( function ( el ) { el.style.setProperty( '--lvl', ( glow * 0.9 ).toFixed( 3 ) ); } );
		if ( this.leds.siren && g ) { this.leds.siren.style.setProperty( '--glow', ( 0.65 + glow * 0.5 ).toFixed( 2 ) ); }
		if ( this.sounding ) { active = true; }
		if ( this.tapeEl && this.renderTape( g ) ) { active = true; }
		if ( ! active ) { this.quiet++; } else { this.quiet = 0; }
		return this.quiet < 90;
	};

	/* ---------- Vollbild (auf dem Handy am besten quer) ---------- */
	Siren.prototype.setupFullscreen = function () {
		var self = this, btn = this.root.querySelector( '.ds-full' ), root = this.root;
		if ( ! btn ) { return; }
		var label = function () {
			var on = document.fullscreenElement === root || root.classList.contains( 'is-fake-full' );
			root.classList.toggle( 'is-full', on );
			btn.textContent = on ? ( self.t.exit || 'Exit' ) : ( self.t.full || 'Fullscreen' );
		};
		btn.addEventListener( 'click', function () {
			if ( document.fullscreenElement === root ) { document.exitFullscreen(); return; }
			if ( root.classList.contains( 'is-fake-full' ) ) { root.classList.remove( 'is-fake-full' ); document.documentElement.style.overflow = ''; label(); return; }
			if ( root.requestFullscreen ) {
				root.requestFullscreen().then( function () {
					try { if ( screen.orientation && screen.orientation.lock ) { screen.orientation.lock( 'landscape' ).catch( function () {} ); } } catch ( e ) {}
				} ).catch( function () { root.classList.add( 'is-fake-full' ); document.documentElement.style.overflow = 'hidden'; label(); } );
			} else {
				// iPhone: kein echtes Vollbild für Elemente – als Overlay
				root.classList.add( 'is-fake-full' ); document.documentElement.style.overflow = 'hidden'; label();
			}
		} );
		document.addEventListener( 'fullscreenchange', label );
	};

	/* =====================================================================
	 * TAPE-ECHO – 70er/80er-Bandecho (King Tubby / Space-Echo-Schule)
	 *
	 *   Eingang (Sirene + MIC/LINE) → INPUT (über 7 = Vorstufen-Sättigung) → Dub-Throw-Send
	 *   → Aufnahmekopf (Höhenverlust, Bandsättigung) → Band → 3 Wiedergabeköpfe (1× 2× 3× DELAY TIME)
	 *     mit Wow (langsames Leiern), Flutter (schnelles Flattern) und Drift
	 *   → Feedback-Schleife: EQ (abgeschwächt), Bandfilter, Sättigung → zurück aufs Band
	 *   → Ausgang: BASS / MID / TREBLE → ECHO LEVEL → POWER → zur Sirene dazugemischt
	 * ===================================================================== */
	Siren.prototype.buildTape = function ( c, input ) {
		var t = this.g.t = {};
		function bq( type, f, q, gain ) {
			var b = c.createBiquadFilter(); b.type = type; b.frequency.value = f;
			if ( q !== undefined ) { b.Q.value = q; }
			if ( gain !== undefined ) { b.gain.value = gain; }
			return b;
		}
		function gn( v ) { var x = c.createGain(); x.gain.value = v === undefined ? 1 : v; return x; }

		t.in = gn(); input.connect( t.in );
		t.out = gn();
		t.dry = gn(); t.in.connect( t.dry ); t.dry.connect( t.out );
		t.ext = gn();                                   // MIC / LINE (nur ins Echo)
		t.extDry = gn( 0 ); t.ext.connect( t.extDry ); t.extDry.connect( t.out );   // LINE auch trocken

		t.inGain = gn( 0.8 ); t.in.connect( t.inGain ); t.ext.connect( t.inGain );
		t.throwG = gn( 1 ); t.inGain.connect( t.throwG );
		t.pre = c.createWaveShaper(); t.pre.oversample = '4x'; t.pre.curve = shaperCurve( 1 );
		t.throwG.connect( t.pre );
		t.powerIn = gn( 1 ); t.pre.connect( t.powerIn );

		// Aufnahmekopf: Band nimmt Höhen und tiefen Bass nicht voll auf
		t.write = gn( 1 ); t.powerIn.connect( t.write );
		t.recHp = bq( 'highpass', 55, 0.6 ); t.recLp = bq( 'lowpass', 7200, 0.6 );
		t.tapeSat = c.createWaveShaper(); t.tapeSat.oversample = '2x'; t.tapeSat.curve = shaperCurve( 1.35 );
		t.write.connect( t.recHp ); t.recHp.connect( t.recLp ); t.recLp.connect( t.tapeSat );

		// Wow / Flutter / Drift → Modulation der Kopf-Laufzeiten
		t.wow = c.createOscillator(); t.wow.type = 'sine'; t.wow.frequency.value = 0.55;
		t.flut = c.createOscillator(); t.flut.type = 'sine'; t.flut.frequency.value = 6.8;
		t.drift = c.createOscillator(); t.drift.type = 'triangle'; t.drift.frequency.value = 0.13;
		t.wowG = gn( 0 ); t.flutG = gn( 0 ); t.driftG = gn( 0 );
		t.wow.connect( t.wowG ); t.flut.connect( t.flutG ); t.drift.connect( t.driftG );
		t.mod = gn( 1 ); t.wowG.connect( t.mod ); t.flutG.connect( t.mod ); t.driftG.connect( t.mod );

		t.fbSum = gn( 1 );                                  // Summe der Köpfe für die Schleife
		t.wetBus = gn( 1 );
		t.d = []; t.hg = []; t.hm = [];
		var pans = [ -0.35, 0, 0.35 ];
		for ( var i = 0; i < 3; i++ ) {
			var d = c.createDelay( 6 ); d.delayTime.value = 0.4 * HEAD_RATIO[ i ];
			var hg = gn( 0 );
			var hm = gn( HEAD_RATIO[ i ] ); t.mod.connect( hm ); hm.connect( d.delayTime );
			t.tapeSat.connect( d ); d.connect( hg ); hg.connect( t.fbSum );
			var pn = c.createStereoPanner ? c.createStereoPanner() : null;
			if ( pn ) { pn.pan.value = pans[ i ]; hg.connect( pn ); pn.connect( t.wetBus ); } else { hg.connect( t.wetBus ); }
			t.d.push( d ); t.hg.push( hg ); t.hm.push( hm );
		}

		// Feedback-Schleife – jede Wiederholung wird dunkler, wärmer, schmutziger
		t.lb = bq( 'lowshelf', 160, undefined, 0 ); t.lm = bq( 'peaking', 900, 0.8, 0 ); t.lt = bq( 'highshelf', 3200, undefined, 0 );
		t.loopLp = bq( 'lowpass', 3900, 0.5 ); t.loopHp = bq( 'highpass', 120, 0.5 );
		t.loopSat = c.createWaveShaper(); t.loopSat.oversample = '2x'; t.loopSat.curve = shaperCurve( 1.8 );
		t.fb = gn( 0 ); t.runG = gn( 1 );
		t.fbSum.connect( t.lb ); t.lb.connect( t.lm ); t.lm.connect( t.lt ); t.lt.connect( t.loopLp ); t.loopLp.connect( t.loopHp );
		t.loopHp.connect( t.loopSat ); t.loopSat.connect( t.fb ); t.fb.connect( t.runG ); t.runG.connect( t.write );

		// Ausgang: BASS / MID / TREBLE → ECHO LEVEL → Tape-Stop → POWER
		t.eb = bq( 'lowshelf', 120, undefined, 0 ); t.em = bq( 'peaking', 1000, 0.7, 0 ); t.et = bq( 'highshelf', 3500, undefined, 0 );
		t.age = bq( 'lowpass', 6000, 0.4 );
		t.wet = gn( 0.8 ); t.stopG = gn( 1 ); t.powerOut = gn( 1 );
		t.wetBus.connect( t.eb ); t.eb.connect( t.em ); t.em.connect( t.et ); t.et.connect( t.age ); t.age.connect( t.wet );
		t.wet.connect( t.stopG ); t.stopG.connect( t.powerOut ); t.powerOut.connect( t.out );

		// Bandrauschen (nur bei abgenutzten Bändern hörbar)
		var nb = c.createBuffer( 1, c.sampleRate * 2, c.sampleRate ), nd = nb.getChannelData( 0 ), b0 = 0;
		for ( var ni = 0; ni < nd.length; ni++ ) { b0 = 0.97 * b0 + ( Math.random() * 2 - 1 ) * 0.25; nd[ ni ] = b0; }
		t.hiss = c.createBufferSource(); t.hiss.buffer = nb; t.hiss.loop = true;
		t.hissG = gn( 0 ); t.hiss.connect( t.hissG ); t.hissG.connect( t.eb );
		t.hiss.start();

		t.an = c.createAnalyser(); t.an.fftSize = 1024; t.powerOut.connect( t.an );
		t.buf = new Float32Array( 1024 );
		this.tvu = -28;
		this.applyTapeType( true );
	};

	/* Bandsorte (Backend: Tonbänder) – ändert Leiern, Dunkelheit, Sättigung, Rauschen */
	Siren.prototype.tapeType = function () { return TAPE_TYPES[ this.cfg.tapeType ] || TAPE_TYPES.classic; };
	Siren.prototype.setTapeType = function ( name ) {
		this.cfg.tapeType = TAPE_TYPES[ name ] ? name : 'classic';
		this.applyTapeType();
	};
	Siren.prototype.applyTapeType = function ( fast ) {
		var t = this.g && this.g.t;
		if ( ! t ) { return; }
		var tt = this.tapeType();
		this.param( t.loopLp.frequency, tt.lp, fast );
		this.param( t.age.frequency, tt.age, fast );
		t.tapeSat.curve = shaperCurve( 1.35 * tt.sat );
		t.loopSat.curve = shaperCurve( 1.8 * tt.sat );
		this.param( t.hissG.gain, tt.hiss, fast );
		this.applyTimes( fast );
	};

	/* Laufzeit der Köpfe (Sekunden) */
	Siren.prototype.headTime = function () { return tapeMs( this.val.t_time === undefined ? 0.8 : this.val.t_time ) / 1000; };

	Siren.prototype.applyTape = function ( id, fast ) {
		var g = this.g, t = g && g.t, v = this.val[ id ];
		if ( ! t ) { return; }
		switch ( id ) {
			case 't_input':
				this.param( t.inGain.gain, Math.pow( v * 1.6, 2 ), fast );
				t.pre.curve = shaperCurve( 1 + Math.max( 0, v - 0.6 ) * 9 );
				break;
			case 't_time': this.applyTimes( fast ); break;
			case 't_fb': this.applyHeads( fast ); break;
			case 't_bass': this.param( t.eb.gain, eqDb( v ), fast ); this.param( t.lb.gain, eqDb( v ) * 0.4, fast ); break;
			case 't_mid': this.param( t.em.gain, eqDb( v ), fast ); this.param( t.lm.gain, eqDb( v ) * 0.4, fast ); break;
			case 't_treble': this.param( t.et.gain, eqDb( v ), fast ); this.param( t.lt.gain, eqDb( v ) * 0.4, fast ); break;
			case 't_level': this.param( t.wet.gain, v * 1.6, fast ); break;
			case 'x_in': this.param( t.ext.gain, Math.pow( v * 2, 2 ), fast ); break;
		}
	};

	/* Kopf-Laufzeiten; beim Drehen gleitet das Band (Tonhöhe „schmiert“ wie beim echten Gerät) */
	Siren.prototype.applyTimes = function ( fast ) {
		var t = this.g && this.g.t;
		if ( ! t ) { return; }
		var base = this.headTime(), now = ctx.currentTime;
		var slow = this.braking ? 0.06 : 1;              // Tape Stop: Band läuft fast nicht mehr
		for ( var i = 0; i < 3; i++ ) {
			var p = t.d[ i ].delayTime, target = Math.min( 5.6, base * HEAD_RATIO[ i ] / slow );
			p.cancelScheduledValues( now );
			if ( fast ) { p.setValueAtTime( target, now ); }
			else { p.setValueAtTime( p.value, now ); p.setTargetAtTime( target, now, this.braking ? 0.45 : 0.14 ); }
		}
		// Wow & Flutter in Millisekunden – skaliert mit der Bandgeschwindigkeit
		var tt = this.tapeType();
		this.param( t.wowG.gain, base * 0.0028 * tt.wow, fast );
		this.param( t.flutG.gain, base * 0.00028 * tt.flut, fast );
		this.param( t.driftG.gain, base * 0.004 * tt.drift, fast );
	};

	Siren.prototype.applyHeads = function ( fast ) {
		var t = this.g && this.g.t;
		if ( ! t ) { return; }
		var n = 0;
		for ( var i = 0; i < 3; i++ ) { this.param( t.hg[ i ].gain, this.heads[ i ] ? 1 : 0, fast ); if ( this.heads[ i ] ) { n++; } }
		// mehr Köpfe = mehr Rückkopplung – etwas ausgleichen, damit FEEDBACK gleich „greift“
		var fb = ( this.val.t_fb || 0 ) * 1.02 / Math.sqrt( Math.max( 1, n ) );
		this.param( t.fb.gain, fb, fast );
	};

	Siren.prototype.applyPower = function ( fast ) {
		var t = this.g && this.g.t;
		if ( ! t ) { return; }
		this.param( t.powerOut.gain, this.power ? 1 : 0, fast );
		this.param( t.powerIn.gain, this.power ? 1 : 0, fast );
	};

	/* ---------- Bedienelemente am Bandecho ---------- */
	Siren.prototype.setupTape = function () {
		var self = this, el = this.tapeEl;
		if ( ! el ) { return; }
		this.reels = el.querySelectorAll( '.ds-reel img' );
		this.tneedle = el.querySelector( '.ds-tneedle' );
		this.tlamp = el.querySelector( '.ds-tlamp' );
		this.headEls = el.querySelectorAll( '.ds-head' );
		this.headEls.forEach( function ( b, i ) {
			b.addEventListener( 'click', function () { self.setHead( i, ! self.heads[ i ] ); } );
		} );
		this.powerEl = el.querySelector( '.ds-power' );
		if ( this.powerEl ) { this.powerEl.addEventListener( 'click', function () { self.setPower( ! self.power ); } ); }
		this.jacks = {};
		el.querySelectorAll( '.ds-jack' ).forEach( function ( j ) {
			var kind = j.getAttribute( 'data-jack' );
			self.jacks[ kind ] = j;
			j.addEventListener( 'click', function () { self.setInput( kind, self.inputKind !== kind ); } );
		} );
		this.updateTapeUi();
		this.wake();
	};

	Siren.prototype.setHead = function ( i, on ) {
		this.ensure();
		this.heads[ i ] = !! on;
		this.applyHeads();
		this.updateTapeUi();
		var names = [];
		for ( var k = 0; k < 3; k++ ) { if ( this.heads[ k ] ) { names.push( k + 1 ); } }
		this.readout( 'HEAD ' + ( names.length ? names.join( ' + ' ) : 'OFF' ), true );
	};

	Siren.prototype.setPower = function ( on ) {
		this.ensure();
		this.power = !! on;
		this.applyPower();
		this.updateTapeUi();
		this.readout( this.power ? 'TAPE ECHO ON' : 'TAPE ECHO OFF', true );
		this.wake();
	};

	Siren.prototype.updateTapeUi = function () {
		var self = this;
		if ( this.headEls ) {
			this.headEls.forEach( function ( b, i ) {
				b.setAttribute( 'aria-checked', String( self.heads[ i ] ) );
				b.classList.toggle( 'is-on', self.heads[ i ] && self.power );
			} );
		}
		if ( this.powerEl ) { this.powerEl.setAttribute( 'aria-checked', String( this.power ) ); }
		if ( this.tlamp ) { this.tlamp.classList.toggle( 'is-on', this.power ); }
		if ( this.tapeEl ) { this.tapeEl.classList.toggle( 'is-off', ! this.power ); }
	};

	/* MIC / LINE in das Bandecho (MIC nur ins Echo – sonst pfeift es über die Boxen) */
	Siren.prototype.setInput = function ( kind, on ) {
		var self = this;
		if ( ! this.ensure() || ! this.g.t ) { return; }
		var t = this.g.t;
		if ( this.inStream ) { this.inStream.getTracks().forEach( function ( tr ) { tr.stop(); } ); this.inStream = null; }
		if ( this.inSrc ) { try { this.inSrc.disconnect(); } catch ( e ) {} this.inSrc = null; }
		this.inputKind = null;
		this.param( t.extDry.gain, 0 );
		var done = function () {
			Object.keys( self.jacks ).forEach( function ( k ) {
				self.jacks[ k ].setAttribute( 'aria-checked', String( self.inputKind === k ) );
				self.jacks[ k ].classList.toggle( 'is-on', self.inputKind === k );
			} );
		};
		if ( ! on ) { done(); this.readout( kind.toUpperCase() + ' OFF', true ); return; }
		if ( ! navigator.mediaDevices || ! navigator.mediaDevices.getUserMedia ) { this.readout( this.t.noMic || 'No input', true, 2600 ); done(); return; }
		navigator.mediaDevices.getUserMedia( { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: kind === 'mic' } } ).then( function ( stream ) {
			self.inStream = stream;
			self.inSrc = ctx.createMediaStreamSource( stream );
			self.inSrc.connect( t.ext );
			self.inputKind = kind;
			if ( kind === 'line' ) { self.param( t.extDry.gain, 1 ); }
			done();
			self.readout( kind === 'mic' ? ( self.t.micOn || 'MIC ON' ) : 'LINE → TAPE ECHO', true, 2400 );
		} ).catch( function () { done(); self.readout( self.t.noMic || 'No input', true, 2600 ); } );
	};

	/* ---------- Effekt-Leiste ---------- */
	Siren.prototype.setupRack = function () {
		var self = this, el = this.rackEl;
		if ( ! el ) { return; }
		this.rk = {
			stop: el.querySelector( '.ds-stop' ),
			throw: el.querySelector( '.ds-throw' ),
			runaway: el.querySelector( '.ds-runaway' ),
			tap: el.querySelector( '.ds-tap' ),
			rec: el.querySelector( '.ds-rec' ),
			midi: el.querySelector( '.ds-midi' ),
			ledMidi: el.querySelector( '.ds-led-midi' )
		};
		var momentary = { stop: 'setBrake', throw: 'setThrow', runaway: 'setRunaway' };
		Object.keys( momentary ).forEach( function ( k ) {
			var b = self.rk[ k ], fn = momentary[ k ];
			if ( ! b ) { return; }
			b.addEventListener( 'pointerdown', function ( e ) {
				if ( e.button !== 0 ) { return; }
				e.preventDefault();
				try { b.setPointerCapture( e.pointerId ); } catch ( err ) {}
				self[ fn ]( true );
			} );
			var up = function () { self[ fn ]( false ); };
			b.addEventListener( 'pointerup', up );
			b.addEventListener( 'pointercancel', up );
			b.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Enter' && ! e.repeat ) { e.preventDefault(); self[ fn ]( true ); } } );
			b.addEventListener( 'keyup', function ( e ) { if ( e.key === 'Enter' ) { self[ fn ]( false ); } } );
			b.addEventListener( 'blur', up );
			b.addEventListener( 'contextmenu', function ( e ) { e.preventDefault(); } );
		} );
		if ( this.rk.tap ) { this.rk.tap.addEventListener( 'pointerdown', function ( e ) { if ( e.button === 0 ) { e.preventDefault(); self.tap(); } } ); this.rk.tap.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Enter' ) { e.preventDefault(); self.tap(); } } ); }
		if ( this.rk.rec ) { this.rk.rec.addEventListener( 'click', function () { self.toggleRec(); } ); }
		if ( this.rk.midi ) { this.rk.midi.addEventListener( 'click', function () { self.setLearn( ! self.learning ); } ); }
		var clear = this.root.querySelector( '.ds-midi-clear' );
		if ( clear ) {
			clear.addEventListener( 'click', function () {
				saveMap( {} );
				all.forEach( function ( s ) { s.updateBadges(); } );
				self.readout( self.t.clear || 'MIDI cleared', true );
			} );
		}
	};

	/* TAPE STOP: das Band bremst ab – Echos sacken in der Tonhöhe ab und verstummen; loslassen = läuft wieder an */
	Siren.prototype.setBrake = function ( on ) {
		on = !! on;
		if ( on && ! this.ensure() ) { return; }
		if ( this.braking === on ) { return; }
		this.braking = on;
		if ( this.rk && this.rk.stop ) { this.rk.stop.classList.toggle( 'is-on', on ); }
		var t = this.g && this.g.t;
		if ( t ) {
			var now = ctx.currentTime;
			t.stopG.gain.cancelScheduledValues( now );
			t.stopG.gain.setValueAtTime( t.stopG.gain.value, now );
			t.stopG.gain.setTargetAtTime( on ? 0 : 1, now, on ? 0.7 : 0.05 );
			this.applyTimes();
		}
		if ( on ) { this.readout( 'TAPE STOP', true ); }
		this.wake();
	};

	/* DUB THROW: alles kräftig aufs Band schicken (Send +8 dB, Echo lauter) */
	Siren.prototype.setThrow = function ( on ) {
		on = !! on;
		if ( on && ! this.ensure() ) { return; }
		if ( this.throwing === on ) { return; }
		this.throwing = on;
		var t = this.g && this.g.t;
		if ( t ) { this.param( t.throwG.gain, on ? 2.5 : 1 ); }
		if ( this.rk && this.rk.throw ) { this.rk.throw.classList.toggle( 'is-on', on ); }
		if ( on ) { this.readout( 'DUB THROW', true ); }
	};

	/* RUNAWAY: Rückkopplung über 100 % – das Echo schaukelt sich auf (Bandsättigung hält es im Zaum) */
	Siren.prototype.setRunaway = function ( on ) {
		on = !! on;
		if ( on && ! this.ensure() ) { return; }
		if ( this.running === on ) { return; }
		this.running = on;
		var t = this.g && this.g.t;
		if ( t ) {
			var fb = Math.max( 0.05, t.fb.gain.value );
			this.param( t.runG.gain, on ? Math.max( 1.25, 1.18 / fb ) : 1 );
		}
		if ( this.rk && this.rk.runaway ) { this.rk.runaway.classList.toggle( 'is-on', on ); }
		if ( on ) { this.readout( 'RUNAWAY', true ); }
	};

	Siren.prototype.releaseAll = function () {
		if ( this.braking ) { this.setBrake( false ); }
		if ( this.throwing ) { this.setThrow( false ); }
		if ( this.running ) { this.setRunaway( false ); }
	};

	/* TAP TEMPO: Tempo eintippen – stellt das Bandecho (Kopf 1 = Achtel, Kopf 2 = Viertel, Kopf 3 = punktierte Viertel) */
	Siren.prototype.tap = function () {
		this.ensure();
		var now = performance.now();
		if ( ! this.taps.length || now - this.taps[ this.taps.length - 1 ] > 2000 ) { this.taps = []; }
		this.taps.push( now );
		if ( this.taps.length > 5 ) { this.taps.shift(); }
		this.beat0 = now;
		if ( this.rk && this.rk.tap ) { this.rk.tap.classList.add( 'is-hit' ); var b = this.rk.tap; setTimeout( function () { b.classList.remove( 'is-hit' ); }, 90 ); }
		if ( this.taps.length < 2 ) { this.readout( 'TAP …', true ); return; }
		var sum = 0;
		for ( var i = 1; i < this.taps.length; i++ ) { sum += this.taps[ i ] - this.taps[ i - 1 ]; }
		var beat = sum / ( this.taps.length - 1 );
		this.bpm = Math.round( clamp( 60000 / beat, 40, 200 ) );
		beat = 60000 / this.bpm;
		if ( this.knobs.t_time ) {
			var ms = beat / 2;
			while ( ms > 600 ) { ms /= 2; }
			while ( ms < 50 ) { ms *= 2; }
			this.setKnob( 't_time', tapeV( ms ), true );
			this.apply( 't_time' );
		}
		this.readout( 'TAP ' + this.bpm + ' BPM', true );
		this.wake();
	};

	/* RECORD: Ausgang aufnehmen und als MP3 (192 kbit/s, Stereo) herunterladen.
	   Das Kodieren läuft schon während der Aufnahme – beim Stoppen ist die Datei sofort fertig. */
	var lamePending = null;
	function loadLame( url ) {
		if ( window.lamejs && window.lamejs.Mp3Encoder ) { return Promise.resolve( window.lamejs ); }
		if ( lamePending ) { return lamePending; }
		lamePending = new Promise( function ( ok, fail ) {
			var sc = document.createElement( 'script' );
			sc.src = url; sc.async = true;
			sc.onload = function () { if ( window.lamejs && window.lamejs.Mp3Encoder ) { ok( window.lamejs ); } else { lamePending = null; fail(); } };
			sc.onerror = function () { lamePending = null; fail(); };
			document.head.appendChild( sc );
		} );
		return lamePending;
	}
	function toPcm( f32, i16 ) {
		for ( var i = 0; i < f32.length; i++ ) { var x = Math.max( -1, Math.min( 1, f32[ i ] ) ); i16[ i ] = x < 0 ? x * 32768 : x * 32767; }
		return i16;
	}

	Siren.prototype.toggleRec = function () {
		var self = this;
		if ( this.rec ) { this.stopRec(); return; }
		if ( this.recLoading ) { return; }
		if ( ! this.ensure() ) { return; }
		if ( this.cfg.record === false ) { this.readout( 'RECORD OFF', true ); return; }
		if ( ! this.cfg.lame || ! ctx.createScriptProcessor ) { this.readout( this.t.noRec || 'No recording', true, 2600 ); return; }
		this.recLoading = true;
		loadLame( this.cfg.lame ).then( function ( lame ) {
			self.recLoading = false;
			self.startRec( lame );
		} ).catch( function () {
			self.recLoading = false;
			self.readout( self.t.noRec || 'No recording', true, 2600 );
		} );
	};

	Siren.prototype.startRec = function ( lame ) {
		var self = this, g = this.g, N = 4096;
		var enc = new lame.Mp3Encoder( 2, ctx.sampleRate, 192 );
		var proc = ctx.createScriptProcessor( N, 2, 2 );
		var mute = ctx.createGain(); mute.gain.value = 0;
		var l16 = new Int16Array( N ), r16 = new Int16Array( N );
		var rec = { chunks: [], started: Date.now(), proc: proc, mute: mute, enc: enc };
		proc.onaudioprocess = function ( e ) {
			if ( self.rec !== rec ) { return; }
			var L = e.inputBuffer.getChannelData( 0 ), R = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData( 1 ) : L;
			if ( l16.length !== L.length ) { l16 = new Int16Array( L.length ); r16 = new Int16Array( L.length ); }
			var buf = enc.encodeBuffer( toPcm( L, l16 ), toPcm( R, r16 ) );
			if ( buf.length ) { rec.chunks.push( new Uint8Array( buf ) ); }
		};
		g.out.connect( proc ); proc.connect( mute ); mute.connect( ctx.destination );
		this.rec = rec;
		if ( this.rk && this.rk.rec ) { this.rk.rec.classList.add( 'is-on' ); }
		this.readout( 'REC ●', true );
		this.recTimer = setInterval( function () {
			var s = Math.round( ( Date.now() - rec.started ) / 1000 );
			self.readout( 'REC ● ' + Math.floor( s / 60 ) + ':' + ( s % 60 < 10 ? '0' : '' ) + ( s % 60 ), true, 1500 );
		}, 1000 );
	};

	Siren.prototype.stopRec = function () {
		var rec = this.rec;
		if ( ! rec ) { return; }
		this.rec = null;
		clearInterval( this.recTimer );
		try { this.g.out.disconnect( rec.proc ); } catch ( e ) {}
		rec.proc.disconnect(); rec.mute.disconnect(); rec.proc.onaudioprocess = null;
		var end = rec.enc.flush();
		if ( end.length ) { rec.chunks.push( new Uint8Array( end ) ); }
		if ( this.rk && this.rk.rec ) { this.rk.rec.classList.remove( 'is-on' ); }
		var blob = new Blob( rec.chunks, { type: 'audio/mpeg' } );
		this.lastRec = blob;
		var d = new Date(), pad = function ( n ) { return ( n < 10 ? '0' : '' ) + n; };
		var a = document.createElement( 'a' );
		a.href = URL.createObjectURL( blob );
		a.download = 'dub-sirene-' + d.getFullYear() + pad( d.getMonth() + 1 ) + pad( d.getDate() ) + '-' + pad( d.getHours() ) + pad( d.getMinutes() ) + pad( d.getSeconds() ) + '.mp3';
		document.body.appendChild( a ); a.click(); a.remove();
		setTimeout( function () { URL.revokeObjectURL( a.href ); }, 60000 );
		this.readout( ( this.t.recSave || 'MP3' ) + ' (' + Math.round( ( Date.now() - rec.started ) / 1000 ) + ' s)', true, 2400 );
	};

	/* ---------- Anzeige am Bandecho: Spulen, VU, Lampen ---------- */
	function tvuDeg( db ) {
		if ( db <= TVU_DB[ 0 ] ) { return lerp( -28, TVU_DEG[ 0 ], clamp( ( db + 40 ) / 20, 0, 1 ) ); }
		for ( var i = 1; i < TVU_DB.length; i++ ) {
			if ( db <= TVU_DB[ i ] ) { return lerp( TVU_DEG[ i - 1 ], TVU_DEG[ i ], ( db - TVU_DB[ i - 1 ] ) / ( TVU_DB[ i ] - TVU_DB[ i - 1 ] ) ); }
		}
		return Math.min( 20, TVU_DEG[ TVU_DEG.length - 1 ] + ( db - 3 ) * 2.5 );
	}

	Siren.prototype.renderTape = function ( g ) {
		var now = this.ts || performance.now();
		var dt = this.lastTs ? clamp( ( now - this.lastTs ) / 1000, 0, 0.1 ) : 0;
		this.lastTs = now;
		var alive = false;

		// Spulen: Drehzahl folgt der Bandgeschwindigkeit (kurze DELAY TIME = schnelles Band)
		var target = ( this.power && ! this.braking && this.visible && ! reduceMotion ) ? 1 : 0;
		var tc = target ? 0.35 : ( this.braking ? 0.45 : 0.8 );
		this.reelSpeed += ( target - this.reelSpeed ) * ( 1 - Math.exp( -dt / tc ) );
		if ( Math.abs( target - this.reelSpeed ) < 0.002 ) { this.reelSpeed = target; }
		if ( this.reelSpeed > 0 ) {
			var rps = clamp( 0.32 / this.headTime(), 0.25, 2.2 ) * this.reelSpeed;
			for ( var i = 0; i < this.reels.length; i++ ) {
				this.reelAngle[ i ] = ( this.reelAngle[ i ] + rps * 360 * dt * ( i ? 1 : 0.9 ) ) % 360;
				this.reels[ i ].style.transform = 'rotate(' + this.reelAngle[ i ].toFixed( 2 ) + 'deg)';
			}
			if ( this.visible ) { alive = true; }
		}

		// VU-Meter des Bandechos (Echo-Signal)
		var lvl = -60;
		if ( g && g.t ) {
			g.t.an.getFloatTimeDomainData( g.t.buf );
			var sum = 0;
			for ( var j = 0; j < g.t.buf.length; j++ ) { sum += g.t.buf[ j ] * g.t.buf[ j ]; }
			var rms = Math.sqrt( sum / g.t.buf.length );
			lvl = rms > 0 ? 20 * Math.log10( rms ) + 9 : -60;
		}
		var deg = tvuDeg( lvl );
		this.tvu += ( deg - this.tvu ) * 0.16;
		if ( this.tneedle ) { this.tneedle.style.transform = 'rotate(' + this.tvu.toFixed( 2 ) + 'deg)'; }
		if ( lvl > -50 || Math.abs( deg - this.tvu ) > 0.2 ) { alive = true; }

		// TAP-Lampe blinkt im Takt
		if ( this.rk && this.rk.tap ) {
			var beat = 60000 / this.bpm;
			var ph = ( ( now - this.beat0 ) % beat + beat ) % beat;
			this.rk.tap.classList.toggle( 'is-on', ph < 110 );
			if ( this.visible ) { alive = true; }
		}
		return alive;
	};

	/* Schutz gegen veraltete Grafiken aus einem Cache: passt die geladene Grafik nicht zu den
	   erwarteten Maßen, wird sie einmal frisch geladen – Hintergrund und Knopf-Ausschnitte zusammen. */
	Siren.prototype.checkImages = function () {
		var root = this.root;
		root.querySelectorAll( 'img.ds-bg' ).forEach( function ( img ) {
			var w = +img.getAttribute( 'width' ), h = +img.getAttribute( 'height' );
			if ( ! w || ! h ) { return; }
			var verify = function () {
				if ( ! img.naturalWidth || img.dataset.dsFresh ) { return; }
				if ( Math.abs( img.naturalWidth / img.naturalHeight - w / h ) < 0.01 ) { return; }
				img.dataset.dsFresh = '1';
				var url = img.src.split( '#' )[ 0 ];
				url += ( url.indexOf( '?' ) > -1 ? '&' : '?' ) + 'fresh=' + Date.now();
				img.src = url;
				if ( img.closest( '.ds-device' ) ) { root.style.setProperty( '--ds-img', 'url("' + url + '")' ); }
				if ( img.closest( '.ds-tape' ) ) { root.style.setProperty( '--ds-timg', 'url("' + url + '")' ); }
			};
			if ( img.complete ) { verify(); } else { img.addEventListener( 'load', verify ); }
		} );
	};

	/* Sichtbarkeit: Spulen nur drehen und Tasten nur abfangen, wenn das Gerät zu sehen ist */
	Siren.prototype.setupVisibility = function () {
		var self = this;
		if ( ! ( 'IntersectionObserver' in window ) ) { return; }
		var io = new IntersectionObserver( function ( entries ) {
			entries.forEach( function ( en ) {
				self.visible = en.isIntersecting && en.intersectionRatio > 0.12;
				if ( self.visible ) { self.lastTs = 0; self.wake(); }
			} );
		}, { threshold: [ 0, 0.12, 0.3 ] } );
		io.observe( this.root );
	};

	/* =====================================================================
	 * MIDI LEARN
	 *   MIDI IN anklicken → Lernmodus. Regler/Knopf anklicken → am Controller bewegen → fertig.
	 *   Entf/Backspace löscht die Zuordnung des gewählten Reglers, Esc beendet.
	 *   Zuordnungen bleiben im Browser gespeichert (localStorage).
	 * ===================================================================== */
	var CONTROL_TYPE = {
		speed: 'momentary', x_stop: 'momentary', x_throw: 'momentary', x_runaway: 'momentary',
		hold: 'toggle', t_power: 'toggle', t_head1: 'toggle', t_head2: 'toggle', t_head3: 'toggle', t_mic: 'toggle', t_line: 'toggle',
		x_tap: 'trigger', x_rec: 'trigger', wave: 'select'
	};
	var midi = null, midiPending = null;
	// Mac-App: zusätzliche Bedienelemente (Studio-Leiste, Presets …) und Roh-MIDI (Clock, Program Change, Filter)
	var EXT = {};
	var rawHook = null;

	function loadMap() {
		try {
			var raw = window.localStorage.getItem( MIDI_KEY );
			if ( raw === null && midiDefault ) { return JSON.parse( JSON.stringify( midiDefault ) ); }
			var m = JSON.parse( raw || '{}' ); return m && typeof m === 'object' ? m : {};
		} catch ( e ) { return midiDefault ? JSON.parse( JSON.stringify( midiDefault ) ) : {}; }
	}
	function saveMap( m ) { try { window.localStorage.setItem( MIDI_KEY, JSON.stringify( m ) ); } catch ( e ) {} }
	function keyName( key ) {
		var p = key.split( ':' );
		if ( p[ 0 ] === 'pb' ) { return 'PB ' + ( +p[ 1 ] + 1 ); }
		return ( p[ 0 ] === 'cc' ? 'CC ' : 'N ' ) + p[ 2 ] + ( p[ 1 ] !== '0' ? ' /' + ( +p[ 1 ] + 1 ) : '' );
	}

	function midiInit( loud ) {
		if ( midi ) { return Promise.resolve( midi ); }
		if ( ! navigator.requestMIDIAccess ) { return Promise.reject( 'unsupported' ); }
		if ( midiPending ) { return midiPending; }
		midiPending = navigator.requestMIDIAccess( { sysex: false } ).then( function ( access ) {
			midi = access;
			var hook = function () {
				access.inputs.forEach( function ( input ) { input.onmidimessage = onMidi; } );
			};
			hook();
			access.onstatechange = hook;
			return access;
		} );
		midiPending.catch( function () { midiPending = null; } );
		return midiPending;
	}

	function onMidi( ev ) {
		var d = ev.data;
		if ( rawHook && d && d.length && rawHook( d, ev ) === true ) { return; }
		if ( ! d || d.length < 2 ) { return; }
		var st = d[ 0 ] & 0xf0, ch = d[ 0 ] & 0x0f, d1 = d[ 1 ], d2 = d.length > 2 ? d[ 2 ] : 0, msg;
		if ( st === 0xb0 ) { msg = { key: 'cc:' + ch + ':' + d1, kind: 'cc', val: d2 / 127, on: d2 >= 64 }; }
		else if ( st === 0x90 && d2 > 0 ) { msg = { key: 'note:' + ch + ':' + d1, kind: 'note', val: d2 / 127, on: true }; }
		else if ( st === 0x80 || st === 0x90 ) { msg = { key: 'note:' + ch + ':' + d1, kind: 'note', val: 0, on: false }; }
		else if ( st === 0xe0 ) { msg = { key: 'pb:' + ch + ':0', kind: 'pb', val: ( ( d2 << 7 ) | d1 ) / 16383, on: d2 >= 64 }; }
		else { return; }
		all.forEach( function ( s ) { s.midiIn( msg ); } );
	}

	Siren.prototype.midiIn = function ( m ) {
		if ( ! this.tapeEl ) { return; }
		var led = this.rk && this.rk.ledMidi;
		if ( led ) { led.classList.add( 'is-on' ); clearTimeout( this.midiLedT ); this.midiLedT = setTimeout( function () { led.classList.remove( 'is-on' ); }, 70 ); }
		// Lernen
		if ( this.learning ) {
			if ( ! this.learnSel || ( m.kind === 'note' && ! m.on ) ) { return; }
			var map = loadMap(), id = this.learnSel;
			Object.keys( map ).forEach( function ( k ) { if ( map[ k ] === id ) { delete map[ k ]; } } );
			map[ m.key ] = id;
			saveMap( map );
			all.forEach( function ( s ) { s.updateBadges(); } );
			this.readout( 'MIDI ' + keyName( m.key ) + ' → ' + this.ctlName( id ), true, 1800 );
			this.selectLearn( null );
			return;
		}
		var target = loadMap()[ m.key ];
		if ( ! target ) { return; }
		this.ensure();
		var prev = this.ccPrev[ m.key ], rising = m.kind === 'note' ? m.on : ( m.on && ! prev );
		this.ccPrev[ m.key ] = m.on;
		if ( EXT[ target ] ) { EXT[ target ].midi( m, rising, this ); return; }
		if ( this.knobs[ target ] ) {
			if ( m.kind === 'note' && ! m.on ) { return; }
			this.setKnob( target, m.val );
			return;
		}
		switch ( CONTROL_TYPE[ target ] ) {
			case 'momentary': this.control( target, m.on ); break;
			case 'toggle': case 'trigger': if ( rising ) { this.control( target ); } break;
			case 'select':
				if ( m.kind === 'note' ) { if ( m.on ) { this.setWave( WAVE_ORDER[ ( WAVE_ORDER.indexOf( this.wave ) + 1 ) % 4 ] ); } }
				else { var w = WAVE_ORDER[ Math.min( 3, Math.floor( m.val * 4 ) ) ]; if ( w !== this.wave ) { this.setWave( w ); } }
				break;
		}
	};

	/* Ein Bedienelement auslösen – gemeinsam für MIDI und Tastatur. on: gedrückt/losgelassen (momentary) */
	Siren.prototype.control = function ( id, on ) {
		switch ( id ) {
			case 'speed': this.setPressed( on ); break;
			case 'x_stop': this.setBrake( on ); break;
			case 'x_throw': this.setThrow( on ); break;
			case 'x_runaway': this.setRunaway( on ); break;
			case 'hold': this.setHold( ! this.hold ); break;
			case 't_power': this.setPower( ! this.power ); break;
			case 't_head1': case 't_head2': case 't_head3': var i = +id.slice( -1 ) - 1; this.setHead( i, ! this.heads[ i ] ); break;
			case 't_mic': this.setInput( 'mic', this.inputKind !== 'mic' ); break;
			case 't_line': this.setInput( 'line', this.inputKind !== 'line' ); break;
			case 'x_tap': this.tap(); break;
			case 'x_rec': this.toggleRec(); break;
		}
	};

	Siren.prototype.ctlName = function ( id ) {
		if ( EXT[ id ] && EXT[ id ].name ) { return EXT[ id ].name; }
		var el = this.root.querySelector( '[data-learn="' + id + '"]' );
		var n = el ? ( el.getAttribute( 'aria-label' ) || id ) : id;
		return n.split( ' – ' )[ 0 ].split( ':' ).pop().replace( /\s*\(.*\)$/, '' ).trim();
	};

	Siren.prototype.setupLearn = function () {
		var self = this, root = this.root;
		if ( ! this.tapeEl ) { return; }
		var pick = function ( e ) {
			if ( ! self.learning ) { return; }
			var el = e.target.closest && e.target.closest( '[data-learn]' );
			if ( ! el || ! root.contains( el ) ) { return; }
			e.preventDefault(); e.stopPropagation();
			if ( e.type === 'pointerdown' ) { self.selectLearn( el.getAttribute( 'data-learn' ) ); }
		};
		root.addEventListener( 'pointerdown', pick, true );
		root.addEventListener( 'click', pick, true );
		root.addEventListener( 'dblclick', pick, true );
		root.addEventListener( 'keydown', function ( e ) {
			if ( ! self.learning ) { return; }
			var el = e.target.closest && e.target.closest( '[data-learn]' );
			if ( el && ( e.key === 'Enter' || e.key === ' ' ) ) { e.preventDefault(); e.stopPropagation(); self.selectLearn( el.getAttribute( 'data-learn' ) ); }
		}, true );
		this.updateBadges();
	};

	Siren.prototype.setLearn = function ( on ) {
		var self = this;
		on = !! on;
		if ( on ) {
			midiInit( true ).then( function ( access ) {
				self.learning = true;
				self.root.classList.add( 'is-learn' );
				if ( self.rk && self.rk.midi ) { self.rk.midi.setAttribute( 'aria-pressed', 'true' ); }
				var clear = self.root.querySelector( '.ds-midi-clear' );
				if ( clear ) { clear.hidden = false; }
				var n = 0; access.inputs.forEach( function () { n++; } );
				self.readout( ( self.t.learn || 'MIDI LEARN' ) + ( n ? '' : ' (kein Gerät gefunden)' ), true, 3200 );
			} ).catch( function ( err ) {
				self.readout( err === 'unsupported' ? ( self.t.noMidi || 'No Web MIDI' ) : ( self.t.midiDen || 'MIDI denied' ), true, 3600 );
			} );
			return;
		}
		this.learning = false;
		this.selectLearn( null );
		this.root.classList.remove( 'is-learn' );
		if ( this.rk && this.rk.midi ) { this.rk.midi.setAttribute( 'aria-pressed', 'false' ); }
		var clear = this.root.querySelector( '.ds-midi-clear' );
		if ( clear ) { clear.hidden = true; }
		this.readout( 'MIDI LEARN OFF', true );
	};

	Siren.prototype.selectLearn = function ( id ) {
		this.learnSel = id;
		this.root.querySelectorAll( '.is-learn-sel' ).forEach( function ( el ) { el.classList.remove( 'is-learn-sel' ); } );
		if ( id ) {
			this.root.querySelectorAll( '[data-learn="' + id + '"]' ).forEach( function ( el ) { el.classList.add( 'is-learn-sel' ); } );
			var cur = '';
			var map = loadMap();
			Object.keys( map ).forEach( function ( k ) { if ( map[ k ] === id ) { cur = ' [' + keyName( k ) + ']'; } } );
			this.readout( this.ctlName( id ) + cur + ' – ' + ( this.t.learnOn || 'move a control' ), true, 4000 );
		}
	};

	Siren.prototype.unlearnSelected = function () {
		if ( ! this.learnSel ) { return; }
		var map = loadMap(), id = this.learnSel;
		Object.keys( map ).forEach( function ( k ) { if ( map[ k ] === id ) { delete map[ k ]; } } );
		saveMap( map );
		all.forEach( function ( s ) { s.updateBadges(); } );
		this.readout( this.ctlName( id ) + ': MIDI –', true );
	};

	Siren.prototype.updateBadges = function () {
		var root = this.root, map = loadMap(), by = {};
		Object.keys( map ).forEach( function ( k ) { by[ map[ k ] ] = keyName( k ); } );
		root.querySelectorAll( '.ds-midi-badge' ).forEach( function ( b ) { b.remove(); } );
		var seen = {};
		root.querySelectorAll( '[data-learn]' ).forEach( function ( el ) {
			var id = el.getAttribute( 'data-learn' );
			el.classList.toggle( 'is-mapped', !! by[ id ] );
			if ( ! by[ id ] || seen[ id ] ) { return; }
			seen[ id ] = true;
			var b = document.createElement( 'span' );
			b.className = 'ds-midi-badge';
			b.setAttribute( 'aria-hidden', 'true' );
			b.textContent = by[ id ];
			el.appendChild( b );
		} );
	};

	/* =====================================================================
	 * TASTATUR (global, solange das Gerät sichtbar ist und nicht in ein Feld getippt wird)
	 *   Leertaste = SPEED · 1–4 Wellenform · H Hold · B Tape Stop · E Dub Throw · F Runaway
	 *   T Tap · R Aufnahme · M MIDI Learn · P Bandecho an/aus · Esc MIDI Learn beenden
	 * ===================================================================== */
	var current = null;
	function typing( el ) {
		if ( ! el || el === document.body ) { return false; }
		var tag = el.tagName;
		return el.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
	}
	function target() {
		if ( current && current.visible && current.cfg.keys !== false ) { return current; }
		for ( var i = 0; i < all.length; i++ ) { if ( all[ i ].visible && all[ i ].cfg.keys !== false ) { return all[ i ]; } }
		return null;
	}
	function onKey( e ) {
		var down = e.type === 'keydown', k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		var space = e.code === 'Space' || k === ' ';
		var hold = { b: 'x_stop', e: 'x_throw', f: 'x_runaway' };
		// Loslassen immer bei allen Geräten ankommen lassen (auch wenn inzwischen weggescrollt)
		if ( ! down && ( space || hold[ k ] ) ) {
			var hit = false;
			all.forEach( function ( x ) {
				if ( space && x.spaceDown ) { x.spaceDown = false; x.setPressed( false ); hit = true; }
				if ( hold[ k ] && x.tapeEl && x.keyHeld && x.keyHeld[ k ] ) { x.keyHeld[ k ] = false; x.control( hold[ k ], false ); hit = true; }
			} );
			if ( hit ) { e.preventDefault(); e.stopPropagation(); }
			return;
		}
		if ( e.ctrlKey || e.metaKey || e.altKey || typing( e.target ) ) { return; }
		var s = target();
		if ( ! s ) { return; }
		if ( space ) {
			// Leertaste = großer SPEED-Knopf (auch wenn gerade ein anderer Knopf den Fokus hat)
			e.preventDefault(); e.stopPropagation();
			if ( s.learning ) { if ( down && ! e.repeat ) { s.selectLearn( 'speed' ); } return; }
			if ( ! e.repeat && ! s.spaceDown ) { s.spaceDown = true; s.setPressed( true ); }
			return;
		}
		if ( s.learning && down && ( k === 'Delete' || k === 'Backspace' ) ) { e.preventDefault(); s.unlearnSelected(); return; }
		if ( down && k === 'Escape' && s.learning ) { s.setLearn( false ); return; }
		if ( hold[ k ] && s.tapeEl ) {
			e.preventDefault();
			if ( e.repeat ) { return; }
			s.keyHeld = s.keyHeld || {};
			s.keyHeld[ k ] = true;
			s.control( hold[ k ], true );
			return;
		}
		if ( ! down || e.repeat ) { return; }
		var waves = { 1: 0, 2: 1, 3: 2, 4: 3 };
		if ( waves[ k ] !== undefined ) { s.ensure(); s.setWave( WAVE_ORDER[ waves[ k ] ] ); return; }
		if ( k === 'h' ) { s.setHold( ! s.hold ); return; }
		if ( ! s.tapeEl ) { return; }
		if ( k === 't' ) { s.tap(); }
		else if ( k === 'r' ) { s.toggleRec(); }
		else if ( k === 'm' ) { s.setLearn( ! s.learning ); }
		else if ( k === 'p' ) { s.setPower( ! s.power ); }
	}

	/* ---------- Start ---------- */
	var all = [];
	function init( scope ) {
		( scope || document ).querySelectorAll( '.dub-sirene[data-ds]' ).forEach( function ( el ) {
			if ( el.dsSiren ) { return; }
			el.dsSiren = new Siren( el );
			all.push( el.dsSiren );
			if ( el.dsSiren.cfg.tape !== false && el.dsSiren.tapeEl && Object.keys( loadMap() ).length ) { midiInit( false ).catch( function () {} ); }
		} );
	}
	// Seite verlassen/verstecken: Sirenen verstummen
	document.addEventListener( 'visibilitychange', function () {
		if ( document.hidden ) {
			all.forEach( function ( s ) {
				s.spaceDown = false;
				if ( s.pressed ) { s.setPressed( false ); }
				s.gate();
				s.releaseAll();
			} );
		}
	} );
	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', function () { init(); } ); }
	else { init(); }
	document.addEventListener( 'visibilitychange', function () { if ( ! document.hidden ) { all.forEach( function ( s ) { s.wake(); } ); } } );
	document.addEventListener( 'keydown', onKey, true );
	document.addEventListener( 'keyup', onKey, true );
	window.addEventListener( 'blur', function () { all.forEach( function ( s ) { if ( s.spaceDown ) { s.spaceDown = false; s.setPressed( false ); } s.releaseAll(); } ); } );
	window.DubSirene = {
		init: init, instances: all, ext: EXT, Siren: Siren,
		setRawHook: function ( fn ) { rawHook = fn; },
		loadMap: loadMap, saveMap: saveMap, keyName: keyName, midiInit: midiInit,
		controlType: CONTROL_TYPE, waveOrder: WAVE_ORDER, tapeTypes: TAPE_TYPES,
		tapeMs: tapeMs, tapeV: tapeV,
		midiAccess: function () { return midi; },
		audioContext: function () { return ctx; }
	};
} )();
