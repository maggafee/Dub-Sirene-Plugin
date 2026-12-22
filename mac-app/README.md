# Dub Sirene – Mac-App (Studio-Edition 2.0)

Eigenständige Mac-App (Electron) um das Gerät aus dem WordPress-Plugin Dub Sirene 1.3:
Bandecho, Federhall, Sirene, Effekt-Leiste – plus Studio-Funktionen.

- `www/index.html` – vom Plugin gerendertes Gerät (`build/assemble.sh <plugin-ordner>` mit PHP-CLI)
- `www/plugin/` – CSS, JS und Grafiken aus dem Plugin; `dub-sirene.js` hat kleine Erweiterungs-Hooks
  (`DubSirene.ext`, `setRawHook`) für App-Bedienelemente, MIDI-Clock und Program Change
- `www/studio.js` – Kopfleiste, Studio-Leiste (Track, Live In, Pads, Looper, Reglerfahrten), Einstellungen, MIDI-Belegung
- `www/presets.js` – Studio-Presets (Klang-Hommagen, keine offiziellen Produkte der Studios)
- `www/looper-worklet.js` – AudioWorklet für den Dub-Looper
- `www/boot.js` – wendet gespeicherte Einstellungen vor dem Start des Geräts an
- `main.js` – Fenster, Menüs, sicheres Schema `app://dub/`, Rechte für MIDI/Mikrofon

Bauen (Linux oder Mac): `npm i @electron/packager@20`, dann `node build/pack.mjs arm64`
(Pfade in `pack.mjs` anpassen). Unter Linux danach ad-hoc signieren: `rcodesign sign "Dub Sirene.app"`.
