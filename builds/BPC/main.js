'use strict';

const { app, BrowserWindow, session, ipcMain, shell } = require('electron');
const path = require('path');
const fs   = require('fs');
const http = require('http');

// ─── CHROMIUM FLAGS ───────────────────────────────────────────────────────────
// Guard prevents double-application if Electron hot-reloads the main process.
if (!global.__flagsDone) {
    global.__flagsDone = true;

    app.commandLine.appendSwitch('js-flags',
        '--expose-gc --max-old-space-size=256 --gc-interval=2000 --optimize-for-size'
    );

    // GPU: hardware-accelerated rasterization and zero-copy frame delivery.
    app.commandLine.appendSwitch('disable-gpu-vsync');
    app.commandLine.appendSwitch('enable-gpu-rasterization');
    app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
    app.commandLine.appendSwitch('enable-zero-copy');
    app.commandLine.appendSwitch('disable-software-rasterizer');
    app.commandLine.appendSwitch('ignore-gpu-blocklist');

    // Scheduler: keep the renderer at full speed when the window loses focus.
    app.commandLine.appendSwitch('disable-renderer-backgrounding');
    app.commandLine.appendSwitch('disable-background-timer-throttling');
    app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

    // Network: skip CORS preflights for local resources (haxball serves from localhost).
    app.commandLine.appendSwitch('disable-features',
        'PrivateNetworkAccessSendPreflights,' +
        'PrivateNetworkAccessRespectPreflightResults,' +
        'BlockInsecurePrivateNetworkRequests'
    );
}

// ─── LOCAL GAME SERVER ────────────────────────────────────────────────────────
// Serves game-min.js from disk on a random port so the bundle loads instantly
// instead of downloading it from haxball.com on every session.
let localPort = 0;

async function startLocalServer() {
    const gameBundle = await fs.promises.readFile(path.join(__dirname, 'game-min.js'));

    return new Promise((resolve) => {
        const server = http.createServer((_req, res) => {
            res.writeHead(200, {
                'Content-Type': 'application/javascript',
                'Access-Control-Allow-Origin': '*',
            });
            res.end(gameBundle);
        });

        server.listen(0, '127.0.0.1', () => {
            localPort = server.address().port;
            resolve(localPort);
        });
    });
}

// ─── SPOTIFY OAUTH SERVER ─────────────────────────────────────────────────────
// Created lazily on first use so port 8888 stays free when Spotify is unused.
let oauthServer = null;
let mainWinRef  = null;

function ensureOAuthServer() {
    if (oauthServer) return;

    oauthServer = http.createServer((req, res) => {
        const urlObj = new URL('http://127.0.0.1:8888' + req.url);

        if (urlObj.pathname !== '/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
        }

        const code  = urlObj.searchParams.get('code');
        const error = urlObj.searchParams.get('error');

        if (error) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(oauthResultPage(`<h2>Error: ${error}</h2>`, '#f87171'));
            return;
        }

        if (code && mainWinRef && !mainWinRef.isDestroyed()) {
            mainWinRef.webContents.send('spotify-callback', code);
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(oauthResultPage('<h2>Spotify conectado ✓</h2><p>Puedes cerrar esta ventana.</p>', '#1db954'));
        } else {
            res.writeHead(400);
            res.end('Bad request');
        }
    });

    oauthServer.listen(8888, '127.0.0.1');
    oauthServer.on('error', (err) => {
        if (err.code !== 'EADDRINUSE') throw err;
    });
}

function oauthResultPage(body, color) {
    return `<html><body style="background:#111;color:${color};font-family:sans-serif;
            text-align:center;padding:60px">${body}
            <script>setTimeout(()=>window.close(),2000)</script>
            </body></html>`;
}

// ─── IPC HANDLERS ─────────────────────────────────────────────────────────────
ipcMain.on('open-external', (_event, url) => shell.openExternal(url));

ipcMain.on('spotify-open-auth', (_event, url) => {
    ensureOAuthServer();

    const authWin = new BrowserWindow({
        width:           480,
        height:          680,
        title:           'Conectar Spotify',
        autoHideMenuBar: true,
        backgroundColor: '#121212',
        webPreferences: {
            nodeIntegration:  false,
            contextIsolation: true,
        },
    });
    authWin.removeMenu();
    authWin.loadURL(url);

    // Intercept the callback redirect before the renderer tries to load it.
    function handleCallbackUrl(navUrl) {
        if (!navUrl.startsWith('http://127.0.0.1:8888/callback')) return false;

        const code = new URL(navUrl).searchParams.get('code');
        if (code && mainWinRef && !mainWinRef.isDestroyed()) {
            mainWinRef.webContents.send('spotify-callback', code);
        }
        setImmediate(() => { if (!authWin.isDestroyed()) authWin.destroy(); });
        return true;
    }

    authWin.webContents.on('will-navigate', (e, navUrl) => { if (handleCallbackUrl(navUrl)) e.preventDefault(); });
    authWin.webContents.on('will-redirect', (e, navUrl) => { if (handleCallbackUrl(navUrl)) e.preventDefault(); });
});

// ─── PROCESS PRIORITY (Windows only) ──────────────────────────────────────────
function setProcessPriority(pid) {
    try { process.setpriority(pid, -20); } catch (_) {}
}

function elevateRendererPriority(webContents) {
    if (process.platform !== 'win32') return;
    const pid = webContents.getOSProcessId();
    if (pid) setProcessPriority(pid);
}

function elevateAllChildPriorities() {
    if (process.platform !== 'win32') return;
    try {
        for (const m of app.getAppMetrics()) {
            if (m.type === 'GPU' || m.type === 'Tab' || m.type === 'Utility') {
                setProcessPriority(m.pid);
            }
        }
    } catch (_) {}
}

// ─── EXTENSIONS ───────────────────────────────────────────────────────────────
// Load order matters: core.js must run first because all other extensions depend
// on the global Injector API it exposes.
const EXT_ORDER = ['core.js', 'ads.js', 'stretched.js', 'header.js', 'spotify.js', 'haxopt.js'];

async function loadExtensions() {
    const cache = {};
    for (const name of EXT_ORDER) {
        try {
            cache[name] = await fs.promises.readFile(path.join(__dirname, 'extensions', name), 'utf8');
        } catch (_) {
            cache[name] = '';
        }
    }
    return cache;
}

async function injectScripts(target, cache) {
    // core.js is awaited so Injector is ready before the rest run.
    if (cache['core.js']) {
        await target.executeJavaScript(cache['core.js']).catch(() => {});
    }
    for (const name of EXT_ORDER) {
        if (name === 'core.js') continue;
        if (cache[name]) target.executeJavaScript(cache[name]).catch(() => {});
    }
}

// ─── APP INIT ─────────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
    if (process.platform === 'win32') setProcessPriority(process.pid);

    await startLocalServer();
    const extCache = await loadExtensions();

    // Redirect game bundle requests to the local server.
    session.defaultSession.webRequest.onBeforeRequest(
        { urls: ['*://*.haxball.com/*game*min*.js*', '*://*.haxball.com/*game*.js*'] },
        (_details, callback) => callback({ redirectURL: `http://127.0.0.1:${localPort}/game-min.js` })
    );

    const win = new BrowserWindow({
        width:           1280,
        height:          720,
        title:           'HaxBall',
        autoHideMenuBar: true,
        backgroundColor: '#000000',
        webPreferences: {
            backgroundThrottling: false,
            nodeIntegration:      false,
            contextIsolation:     true,
            spellcheck:           false,
            preload:              path.join(__dirname, 'preload.js'),
        },
    });

    mainWinRef = win;
    win.webContents.setMaxListeners(30);
    win.removeMenu();

    const inject = (target) => injectScripts(target, extCache);

    win.webContents.on('did-finish-load', () => {
        inject(win.webContents);
        elevateRendererPriority(win.webContents);
        elevateAllChildPriorities();
    });

    // The game logic runs inside an iframe on html5.haxball.com.
    win.webContents.on('frame-created', (_e, { frame }) => {
        frame.on('dom-ready', () => { try { inject(frame); } catch (_) {} });
    });

    win.webContents.on('did-navigate', () => {
        inject(win.webContents);
        elevateRendererPriority(win.webContents);
        elevateAllChildPriorities();
    });

    win.webContents.on('before-input-event', (_event, input) => {
        if (input.type === 'keyDown' && input.key === 'F11') {
            win.setFullScreen(!win.isFullScreen());
        }
    });

    win.on('close', () => {
        if (oauthServer) oauthServer.close();
        app.quit();
    });

    win.loadURL('https://www.haxball.com/play');

    // Child processes may not exist yet at startup; elevate after short delays.
    if (process.platform === 'win32') {
        setTimeout(elevateAllChildPriorities, 3000);
        setTimeout(elevateAllChildPriorities, 8000);
    }
});

app.on('window-all-closed', () => app.quit());
