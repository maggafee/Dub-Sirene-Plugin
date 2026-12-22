/**
 * Dub-Looper (AudioWorklet): Aufnahme, Wiedergabe, Overdub, Undo der letzten Schicht.
 * Zustände: empty → rec → play ⇄ dub, stop. Steuerung über port-Nachrichten.
 */
class DubLooper extends AudioWorkletProcessor {
	constructor() {
		super();
		this.max = Math.floor( sampleRate * 64 );
		this.L = new Float32Array( this.max ); this.R = new Float32Array( this.max );
		this.uL = new Float32Array( this.max ); this.uR = new Float32Array( this.max );   // letzte Schicht (für Undo)
		this.state = 'empty'; this.len = 0; this.pos = 0; this.target = 0; this.hasUndo = false;
		this.tick = 0;
		this.port.onmessage = ( e ) => this.cmd( e.data || {} );
	}
	cmd( m ) {
		switch ( m.cmd ) {
			case 'rec':
				this.L.fill( 0 ); this.R.fill( 0 );
				this.state = 'rec'; this.len = 0; this.pos = 0; this.target = 0; this.hasUndo = false; break;
			case 'close':
				if ( this.state !== 'rec' ) { break; }
				this.target = m.len ? Math.min( this.max, Math.max( 128, Math.floor( m.len ) ) ) : 0;
				if ( ! this.target || this.target <= this.len ) { this.finish( this.target || this.len ); }
				break;
			case 'dub':
				if ( this.state === 'play' ) {
					this.uL.fill( 0, 0, this.len ); this.uR.fill( 0, 0, this.len ); this.hasUndo = true; this.state = 'dub';
				} else if ( this.state === 'dub' ) { this.state = 'play'; }
				break;
			case 'play': if ( this.len ) { this.state = 'play'; this.pos = m.restart ? 0 : this.pos; } break;
			case 'stop': if ( this.len ) { this.state = 'stop'; this.pos = 0; } else if ( this.state === 'rec' ) { this.state = 'empty'; } break;
			case 'sync': if ( this.len ) { this.pos = 0; } break;
			case 'clear': this.state = 'empty'; this.len = 0; this.pos = 0; this.hasUndo = false; break;
			case 'undo':
				if ( this.hasUndo && this.len ) {
					for ( let i = 0; i < this.len; i++ ) { this.L[ i ] -= this.uL[ i ]; this.R[ i ] -= this.uR[ i ]; }
					this.hasUndo = false;
					if ( this.state === 'dub' ) { this.state = 'play'; }
				}
				break;
		}
		this.report();
	}
	finish( len ) {
		this.len = Math.max( 128, Math.min( len, this.max ) );
		// Kurze Blende an den Loop-Grenzen gegen Knacken
		const f = Math.min( 256, this.len >> 2 );
		for ( let i = 0; i < f; i++ ) {
			const g = i / f;
			this.L[ i ] *= g; this.R[ i ] *= g;
			this.L[ this.len - 1 - i ] *= g; this.R[ this.len - 1 - i ] *= g;
		}
		this.state = 'play'; this.pos = 0; this.target = 0;
	}
	report() {
		this.port.postMessage( { state: this.state, len: this.len, pos: this.pos, sr: sampleRate, undo: this.hasUndo } );
	}
	process( inputs, outputs ) {
		const inp = inputs[ 0 ], out = outputs[ 0 ];
		const iL = inp && inp[ 0 ], iR = inp && ( inp[ 1 ] || inp[ 0 ] );
		const oL = out[ 0 ], oR = out[ 1 ] || out[ 0 ];
		const n = oL.length;
		for ( let i = 0; i < n; i++ ) {
			const a = iL ? iL[ i ] : 0, b = iR ? iR[ i ] : 0;
			let l = 0, r = 0;
			if ( this.state === 'rec' ) {
				this.L[ this.len ] = a; this.R[ this.len ] = b; this.len++;
				if ( ( this.target && this.len >= this.target ) || this.len >= this.max ) { this.finish( this.len ); this.report(); }
			} else if ( this.state === 'play' || this.state === 'dub' ) {
				const p = this.pos;
				l = this.L[ p ]; r = this.R[ p ];
				if ( this.state === 'dub' ) {
					this.L[ p ] = l + a; this.R[ p ] = r + b;
					this.uL[ p ] += a; this.uR[ p ] += b;
				}
				this.pos = p + 1 >= this.len ? 0 : p + 1;
			}
			oL[ i ] = l; if ( oR !== oL ) { oR[ i ] = r; }
		}
		if ( ++this.tick >= 24 ) { this.tick = 0; this.report(); }
		return true;
	}
}
registerProcessor( 'dub-looper', DubLooper );
