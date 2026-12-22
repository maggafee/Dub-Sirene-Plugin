'use strict';
const { app, BrowserWindow, Menu, session, shell, dialog, screen, protocol, net } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');

const VERSION = require('./package.json').version;
app.setName('Dub Sirene');
// Ton ohne vorherigen Klick, kein Drosseln im Hintergrund (Looper, Clock, Automation laufen weiter)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// Eigenes, sicheres Schema app://dub/ (Web MIDI, Mikrofon und AudioWorklet brauchen einen sicheren Kontext)
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const WWW = path.join(__dirname, 'www');

let win;
const statePath = () => path.join(app.getPath('userData'), 'window.json');
function loadBounds() { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return null; } }
function saveBounds() {
  if (!win || win.isFullScreen() || win.isMinimized()) return;
  try { fs.writeFileSync(statePath(), JSON.stringify(win.getBounds())); } catch (e) {}
}
function run(js) { if (win) win.webContents.executeJavaScript(js, true).catch(() => {}); }

function manual(name) {
  const p = path.join(process.resourcesPath, 'manuals', name);
  if (fs.existsSync(p)) shell.openPath(p);
  else dialog.showMessageBox({ message: 'Anleitung nicht gefunden: ' + name });
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workAreaSize;
  const saved = loadBounds();
  const w = Math.min(wa.width - 20, 1680);
  const h = Math.min(wa.height - 20, Math.round(w * 0.64));
  win = new BrowserWindow({
    width: saved ? saved.width : w,
    height: saved ? saved.height : h,
    x: saved ? saved.x : undefined,
    y: saved ? saved.y : undefined,
    minWidth: 960, minHeight: 640,
    backgroundColor: '#0d0a08',
    title: 'Dub Sirene',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 15 },
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.loadURL('app://dub/index.html');
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // Nichts anderes ins Fenster laden (z. B. eine fallengelassene Datei)
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://dub/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname);
    const file = path.normalize(path.join(WWW, rel));
    if (!file.startsWith(WWW)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  const ses = session.defaultSession;
  // MIDI, Mikrofon/Line, Ausgabegeräte und Vollbild erlauben
  const allowed = new Set(['midi', 'midiSysex', 'media', 'fullscreen', 'audioCapture', 'speaker-selection']);
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm)));
  ses.setPermissionCheckHandler((wc, perm) => allowed.has(perm));
  ses.setDevicePermissionHandler(() => true);

  // Downloads: MP3-Aufnahmen in „Musik“, Sicherungen/Presets als JSON
  ses.on('will-download', (e, item) => {
    const name = item.getFilename();
    const json = /\.json$/i.test(name);
    item.setSaveDialogOptions({
      title: json ? 'Datei sichern' : 'Aufnahme speichern',
      defaultPath: path.join(app.getPath(json ? 'documents' : 'music'), name),
      filters: json ? [{ name: 'JSON', extensions: ['json'] }] : [{ name: 'MP3', extensions: ['mp3'] }]
    });
  });

  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu', label: 'Dub Sirene', submenu: [
      { role: 'about', label: 'Über Dub Sirene' }, { type: 'separator' },
      { label: 'Einstellungen …', accelerator: 'Cmd+,', click: () => run('DubStudio.openSettings()') },
      { type: 'separator' },
      { role: 'hide', label: 'Dub Sirene ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { role: 'unhide', label: 'Alle einblenden' },
      { type: 'separator' }, { role: 'quit', label: 'Dub Sirene beenden' }] }] : []),
    { label: 'Ablage', submenu: [
      { label: 'Track öffnen …', accelerator: 'CmdOrCtrl+O', click: () => run('DubStudio.loadTrack()') },
      { type: 'separator' },
      { role: 'close', label: 'Fenster schließen' }] },
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Widerrufen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'Presets', submenu: [
      { label: 'Nächstes Preset', accelerator: 'CmdOrCtrl+Right', click: () => run('DubStudio.nextPreset()') },
      { label: 'Vorheriges Preset', accelerator: 'CmdOrCtrl+Left', click: () => run('DubStudio.prevPreset()') }] },
    { label: 'MIDI', submenu: [
      { label: 'MIDI Learn ein/aus', accelerator: 'CmdOrCtrl+L', click: () => run('DubStudio.learn()') },
      { label: 'Belegung und MIDI-Einstellungen …', accelerator: 'CmdOrCtrl+Shift+M', click: () => run('DubStudio.openSettings("midi")') }] },
    { label: 'Darstellung', submenu: [
      { label: 'Studio-Leiste ein/aus', accelerator: 'CmdOrCtrl+B', click: () => run('DubStudio.togglePanel()') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Vollbild' },
      { type: 'separator' },
      { role: 'resetZoom', label: 'Originalgröße' }, { role: 'zoomIn', label: 'Vergrößern' }, { role: 'zoomOut', label: 'Verkleinern' },
      { type: 'separator' },
      { role: 'reload', label: 'Neu laden' }] },
    { role: 'windowMenu', label: 'Fenster' },
    { role: 'help', label: 'Hilfe', submenu: [
      { label: 'Kurzanleitung und Tastenkürzel', accelerator: 'CmdOrCtrl+/', click: () => run('DubStudio.openHelp()') },
      { type: 'separator' },
      { label: 'Bedienungsanleitung (Deutsch, Gerät)', click: () => manual('Dub-Sirene-Bedienungsanleitung.pdf') },
      { label: "Operator's Manual (English, device)", click: () => manual('Dub-Sirene-Operators-Manual-EN.pdf') }] }
  ]));

  app.setAboutPanelOptions({ applicationName: 'Dub Sirene', applicationVersion: VERSION, copyright: 'GeyserHaus e.V. · Roots & Culture', credits: 'Gerät: Dub-Sirene-Plugin 1.3 · MP3-Encoder: lamejs (LGPL-3.0)' });

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
