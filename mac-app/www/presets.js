/**
 * Dub Sirene – Studio-Presets.
 * Klangvorlagen, nachempfunden dem Sound bekannter Dub- und Reggae-Studios und Sound Systems.
 * Es sind Hommagen an den Klangcharakter – keine offiziellen Produkte der Studios.
 *
 * Werte wie im Backend des Plugins: Drehknöpfe 0–10, PITCH in Halbtönen (−12 … +12),
 * DELAY TIME als Notenwert zum Tempo (1/16, 1/8T, 1/8, 1/8., 1/4) oder in ms.
 * heads = Tonköpfe 1/2/3 an/aus, tape = Bandsorte (studio, classic, worn, broken).
 */
window.DUB_STUDIO_PRESETS = [
	{
		name: 'Werkseinstellung',
		info: 'Der Grundklang der Dub Sirene – guter Startpunkt für eigene Presets.',
		bpm: 75, wave: 'triangle', speed: 4.5, pitch: 0, depth: 5.5, filter: 5.5, volume: 7,
		in_input: 7.1, in_dwell: 6, in_tone: 5, in_mix: 3.5,
		t_input: 5.5, time: '1/8', t_fb: 4.5, t_bass: 5, t_mid: 5, t_treble: 5, t_level: 5,
		heads: [ 1, 0, 1 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Black Ark – Upsetter Swamp',
		info: 'Kingston, Washington Gardens, 70er. Dunkel, sumpfig, verschmiertes Band, viel Feder – der Sound von Lee „Scratch“ Perrys Studio.',
		bpm: 68, wave: 'sine', speed: 3, pitch: -3, depth: 6.5, filter: 4.2, volume: 7,
		in_input: 7.6, in_dwell: 8.2, in_tone: 3.4, in_mix: 5.6,
		t_input: 7.8, time: '1/8.', t_fb: 6.6, t_bass: 6.6, t_mid: 4, t_treble: 3, t_level: 6.5,
		heads: [ 1, 0, 1 ], tape: 'worn', x_in: 5, x_out: 8
	},
	{
		name: 'King Tubby’s – Waterhouse Drop',
		info: 'Dromilly Avenue, Waterhouse. Knallige Federhall-Schläge, ein klarer Echo-Kopf, schlanker Bass – Hochpass-Dub-Schule.',
		bpm: 72, wave: 'triangle', speed: 4.5, pitch: 0, depth: 6, filter: 6.6, volume: 7,
		in_input: 8.4, in_dwell: 6.6, in_tone: 6.2, in_mix: 6.2,
		t_input: 6, time: '1/8', t_fb: 5.6, t_bass: 3.8, t_mid: 5.6, t_treble: 6.2, t_level: 5.6,
		heads: [ 1, 0, 0 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Channel One – Rockers',
		info: 'Maxfield Avenue, späte 70er. Tight, druckvoll, kurze Slapback-Echos – militanter Rockers-Sound.',
		bpm: 78, wave: 'sawtooth', speed: 5.6, pitch: 2, depth: 5, filter: 7, volume: 7,
		in_input: 6.5, in_dwell: 4, in_tone: 5.6, in_mix: 3,
		t_input: 5.6, time: '1/16', t_fb: 4, t_bass: 5, t_mid: 6, t_treble: 6.6, t_level: 5,
		heads: [ 1, 1, 0 ], tape: 'studio', x_in: 5, x_out: 8
	},
	{
		name: 'Studio One – Brentford Road',
		info: 'Die Foundation-Schule. Sauber, warm, maßvolles Echo – klassischer Ska-, Rocksteady- und Roots-Klang.',
		bpm: 74, wave: 'triangle', speed: 4, pitch: 0, depth: 5, filter: 5.6, volume: 7,
		in_input: 6.6, in_dwell: 5, in_tone: 5, in_mix: 4,
		t_input: 5, time: '1/8', t_fb: 3.6, t_bass: 5.2, t_mid: 5, t_treble: 5, t_level: 4.6,
		heads: [ 1, 0, 1 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Joe Gibbs – African Dub Laser',
		info: 'Retirement Crescent, 1978. Sci-Fi-Dub: schnelles Rechteck, hohe Laser-Sirene, alle drei Köpfe an.',
		bpm: 76, wave: 'square', speed: 7, pitch: 7, depth: 8, filter: 7.6, volume: 6.6,
		in_input: 6.6, in_dwell: 5, in_tone: 6.6, in_mix: 3.6,
		t_input: 6, time: '1/16', t_fb: 6, t_bass: 4.6, t_mid: 5.6, t_treble: 7, t_level: 5.6,
		heads: [ 1, 1, 1 ], tape: 'studio', x_in: 5, x_out: 8
	},
	{
		name: 'Harry J – Roots Warmth',
		info: 'Roosevelt Avenue. Runder, warmer Roots-Klang, weiches Sinus-Heulen, punktierte Echos.',
		bpm: 72, wave: 'sine', speed: 3.6, pitch: -2, depth: 4.6, filter: 4.8, volume: 7,
		in_input: 7, in_dwell: 6, in_tone: 4.4, in_mix: 4.6,
		t_input: 6.4, time: '1/8.', t_fb: 5, t_bass: 6, t_mid: 5, t_treble: 4, t_level: 5,
		heads: [ 1, 0, 1 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Tuff Gong – Hope Road',
		info: 'Polierter 80er-Studioklang: klar, breit, wenig Leiern, langes punktiertes Echo.',
		bpm: 76, wave: 'triangle', speed: 4.2, pitch: 0, depth: 5, filter: 6, volume: 7,
		in_input: 6, in_dwell: 5.4, in_tone: 5.6, in_mix: 3.6,
		t_input: 5, time: '1/8.', t_fb: 4, t_bass: 5, t_mid: 5, t_treble: 5.4, t_level: 4.4,
		heads: [ 1, 0, 0 ], tape: 'studio', x_in: 5, x_out: 8
	},
	{
		name: 'Wackies – Bronx Basement',
		info: 'New York, frühe 80er. Lo-Fi-Kellerstudio: dumpf, eiernd, dichtes Rauschen und viel Atmosphäre.',
		bpm: 70, wave: 'sine', speed: 3.2, pitch: -4, depth: 5.6, filter: 4, volume: 7,
		in_input: 7.4, in_dwell: 7.4, in_tone: 3, in_mix: 5,
		t_input: 7.4, time: '1/8', t_fb: 6.2, t_bass: 6.4, t_mid: 4.4, t_treble: 2.8, t_level: 6,
		heads: [ 1, 1, 0 ], tape: 'worn', x_in: 5, x_out: 8
	},
	{
		name: 'Ariwa – Mad Professor',
		info: 'London, 80er/90er. Britischer Studio-Dub: crisp, hell, verspielt – Mehrfach-Echos über alle Köpfe.',
		bpm: 74, wave: 'sawtooth', speed: 5, pitch: 3, depth: 6.6, filter: 7, volume: 7,
		in_input: 6.6, in_dwell: 5, in_tone: 6.4, in_mix: 4,
		t_input: 6, time: '1/8', t_fb: 6, t_bass: 5.6, t_mid: 6, t_treble: 7, t_level: 5.6,
		heads: [ 1, 1, 1 ], tape: 'studio', x_in: 5, x_out: 8
	},
	{
		name: 'On-U Sound – Industrial Dub',
		info: 'London, Adrian-Sherwood-Schule. Kaputtes Band, übersteuerter Eingang, Feedback am Limit – Chaos mit System.',
		bpm: 80, wave: 'square', speed: 6, pitch: -5, depth: 7, filter: 5, volume: 6.6,
		in_input: 8.6, in_dwell: 7, in_tone: 4.6, in_mix: 6,
		t_input: 8.6, time: '1/8T', t_fb: 7.6, t_bass: 6, t_mid: 6.4, t_treble: 4.6, t_level: 6.4,
		heads: [ 1, 1, 1 ], tape: 'broken', x_in: 5, x_out: 8
	},
	{
		name: 'Jah Shaka – Sound System Warrior',
		info: 'UK-Sound-System-Kultur. Tiefe, langsame Sinus-Sirene mit riesiger Modulation, schweres Echo – für große Boxentürme.',
		bpm: 70, wave: 'sine', speed: 2.4, pitch: -7, depth: 9, filter: 3.8, volume: 8,
		in_input: 7, in_dwell: 7.2, in_tone: 3.6, in_mix: 5,
		t_input: 6.6, time: 600, t_fb: 6.2, t_bass: 7.6, t_mid: 4.6, t_treble: 3, t_level: 6,
		heads: [ 1, 0, 1 ], tape: 'worn', x_in: 5, x_out: 8
	},
	{
		name: 'Aba Shanti – Steppers',
		info: 'UK-Steppers: treibender Sägezahn, schnelle Sirene, Sechzehntel-Echos, die nach vorne schieben.',
		bpm: 72, wave: 'sawtooth', speed: 6.6, pitch: 5, depth: 7, filter: 6.4, volume: 7.2,
		in_input: 6.6, in_dwell: 5.6, in_tone: 5.4, in_mix: 4.2,
		t_input: 6.4, time: '1/16', t_fb: 6.6, t_bass: 6.4, t_mid: 5.4, t_treble: 5.6, t_level: 6,
		heads: [ 1, 1, 0 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Kingston Soundclash – Classic Siren',
		info: 'Die klassische Dancehall-Sirene: Dreieck, mittleres Tempo, kräftiger Federhall – sofort erkennbar.',
		bpm: 76, wave: 'triangle', speed: 5.2, pitch: 2, depth: 7.4, filter: 6.2, volume: 7.4,
		in_input: 7.6, in_dwell: 5.6, in_tone: 5.6, in_mix: 4.6,
		t_input: 6, time: '1/8', t_fb: 5, t_bass: 5, t_mid: 5.6, t_treble: 5.6, t_level: 5.4,
		heads: [ 1, 0, 1 ], tape: 'classic', x_in: 5, x_out: 8
	},
	{
		name: 'Scientist – Space Invaders',
		info: 'Der Wissenschaftler am Pult: Rechteck-Zweiklang, Laser-Tonhöhe, hektische Triolen-Echos.',
		bpm: 74, wave: 'square', speed: 8, pitch: 10, depth: 6, filter: 8, volume: 6.4,
		in_input: 6, in_dwell: 4.6, in_tone: 7, in_mix: 3.4,
		t_input: 6.4, time: '1/8T', t_fb: 6.4, t_bass: 4.4, t_mid: 6, t_treble: 7.2, t_level: 6,
		heads: [ 1, 0, 1 ], tape: 'studio', x_in: 5, x_out: 8
	}
];
