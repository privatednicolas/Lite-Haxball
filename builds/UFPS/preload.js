'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * IPC bridge exposed to the renderer under window.__spotifyBridge.
 * contextIsolation: true means renderer JS cannot access Node APIs directly;
 * this is the only sanctioned channel between the two worlds.
 */
contextBridge.exposeInMainWorld('__spotifyBridge', {
    /** Send the Spotify OAuth authorization URL to the main process so it can open a dedicated auth window. */
    openAuth: (url) => ipcRenderer.send('spotify-open-auth', url),

    /** Register a one-time listener for the OAuth authorization code forwarded by the main process. */
    onCallback: (fn) => ipcRenderer.on('spotify-callback', (_event, code) => fn(code)),

    /** Open a URL in the system browser instead of inside Electron. */
    openExternal: (url) => ipcRenderer.send('open-external', url),
});
