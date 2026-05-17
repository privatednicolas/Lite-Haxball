(function () {
    if (!Injector.isMainFrame()) return;
    if (window.__hxliteSpotifyInjected) return;
    window.__hxliteSpotifyInjected = true;

    // ─── CONFIG ───────────────────────────────────────────────────────────────
    var REDIRECT_URI = 'http://127.0.0.1:8888/callback';
    var SCOPES = [
        'user-read-playback-state',
        'user-modify-playback-state',
        'user-read-currently-playing',
    ].join(' ');

    var POLL_MS  = 5000; // playback polling interval
    var MQ_SPEED = 45;   // marquee scroll speed in px/s
    var MQ_GAP   = 52;   // px between repeated marquee copies

    // Client ID is provided by the user via the setup screen and persisted in localStorage.
    var CLIENT_ID = localStorage.getItem('spotify_client_id') || null;

    // ─── STATE ────────────────────────────────────────────────────────────────
    var token        = null;
    var refreshTimer = null;
    var pollTimer    = null;
    var isPlaying    = false;
    var trackName    = '';
    var artistName   = '';
    var albumArt     = '';
    var progressMs   = 0;
    var durationMs   = 1;
    var progressAnim = null;
    var lastRAFTime  = null;
    var lastTrackId  = null;
    var lastPct      = -1;

    // ─── MARQUEE ENGINE ───────────────────────────────────────────────────────
    // A single rAF loop drives all active marquees so there is at most one
    // timer regardless of how many text elements are scrolling.
    var mqActive = [];
    var mqRaf    = null;
    var mqStartT = performance.now();

    // Canvas used to measure text widths without touching the DOM.
    var _measureCanvas = null;
    var _measureCache  = {};

    function mqResetTimer() { mqStartT = performance.now(); _measureCache = {}; }

    function mqTick(now) {
        if (!mqActive.length) { mqRaf = null; return; }
        var elapsed = now - mqStartT;
        for (var i = 0; i < mqActive.length; i++) {
            var m = mqActive[i];
            if (!m.inner || !m.inner.isConnected) { mqActive.splice(i--, 1); continue; }
            m.inner.style.transform = 'translate3d(' + (-(elapsed / 1000 * MQ_SPEED % m.cw)) + 'px,0,0)';
        }
        mqRaf = requestAnimationFrame(mqTick);
    }

    function mqStart() { if (!mqRaf) mqRaf = requestAnimationFrame(mqTick); }
    function mqStop()  { if (mqRaf) { cancelAnimationFrame(mqRaf); mqRaf = null; } }
    function mqReg(inner, cw)    { mqActive.push({ inner: inner, cw: cw }); mqStart(); }
    function mqUnreg(container) {
        for (var i = mqActive.length - 1; i >= 0; i--) {
            if (container.contains(mqActive[i].inner)) mqActive.splice(i, 1);
        }
        if (!mqActive.length) mqStop();
    }

    function measureText(el, text) {
        var font     = getComputedStyle(el).font;
        var cacheKey = font + '|' + text;
        if (_measureCache[cacheKey] !== undefined) return _measureCache[cacheKey];
        if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
        var ctx = _measureCanvas.getContext('2d');
        ctx.font = font;
        var w = Math.ceil(ctx.measureText(text).width);
        _measureCache[cacheKey] = w;
        return w;
    }

    function buildMarquee(el, label, cw) {
        mqUnreg(el); el.innerHTML = '';
        if (!label) return;
        var tw  = measureText(el, label);
        var pad = Math.max(MQ_GAP, cw - tw);
        var clip  = document.createElement('div');
        clip.style.cssText = 'overflow:hidden;width:100%';
        var inner = document.createElement('div');
        inner.style.cssText = 'display:inline-flex;white-space:nowrap;will-change:transform';
        [label, label].forEach(function (t) {
            var s = document.createElement('span');
            s.textContent  = t;
            s.style.paddingRight = pad + 'px';
            s.style.flexShrink   = '0';
            inner.appendChild(s);
        });
        clip.appendChild(inner);
        el.appendChild(clip);
        mqReg(inner, cw);
    }

    function setMarqueePair(trackEl, artistEl, tText, aText) {
        if (!trackEl || !artistEl) return;
        var tl = (tText && tText.trim()) ? tText : '\u2014';
        var al = (aText && aText.trim()) ? aText : '';
        var cw = trackEl.offsetWidth;
        var tw = measureText(trackEl, tl);
        var aw = al ? measureText(artistEl, al) : 0;
        if (tw <= cw && aw <= cw) {
            mqUnreg(trackEl); mqUnreg(artistEl);
            trackEl.innerHTML = ''; artistEl.innerHTML = '';
            trackEl.textContent  = tl;
            artistEl.textContent = al;
            return;
        }
        var shared = Math.max(tw, aw) + MQ_GAP;
        buildMarquee(trackEl, tl, shared);
        buildMarquee(artistEl, al, shared);
    }

    function setMarqueeText(el, text) {
        if (!el) return;
        var label = (text && text.trim()) ? text : '';
        mqUnreg(el); el.innerHTML = '';
        if (!label) return;
        var cw = el.offsetWidth;
        var tw = measureText(el, label);
        if (tw <= cw) { el.textContent = label; return; }
        buildMarquee(el, label, tw + MQ_GAP);
    }

    // ─── PKCE HELPERS ─────────────────────────────────────────────────────────
    function generateVerifier() {
        var arr = new Uint8Array(64);
        crypto.getRandomValues(arr);
        return btoa(String.fromCharCode.apply(null, arr))
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function sha256(plain) {
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
    }
    function b64url(buf) {
        var s = '';
        new Uint8Array(buf).forEach(function (b) { s += String.fromCharCode(b); });
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    // ─── AUTH ─────────────────────────────────────────────────────────────────
    function startAuth() {
        if (!CLIENT_ID) { showSetup(); return; }
        var verifier = generateVerifier();
        localStorage.setItem('spotify_verifier', verifier);
        sha256(verifier).then(function (hashed) {
            var url = 'https://accounts.spotify.com/authorize'
                + '?client_id='            + encodeURIComponent(CLIENT_ID)
                + '&response_type=code'
                + '&redirect_uri='         + encodeURIComponent(REDIRECT_URI)
                + '&scope='                + encodeURIComponent(SCOPES)
                + '&code_challenge_method=S256'
                + '&code_challenge='       + b64url(hashed);
            window.__spotifyBridge.openAuth(url);
        });
    }

    function exchangeCode(code) {
        var verifier = localStorage.getItem('spotify_verifier');
        if (!verifier) { showErr('Error: missing verifier'); return; }
        fetch('https://accounts.spotify.com/api/token', {
            method:  'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body:    new URLSearchParams({
                grant_type:    'authorization_code',
                code:          code,
                redirect_uri:  REDIRECT_URI,
                client_id:     CLIENT_ID,
                code_verifier: verifier,
            }).toString(),
        })
        .then(function (r) { return r.json(); })
        .then(function (d) {
            if (d.access_token) {
                saveToken(d);
                localStorage.removeItem('spotify_verifier');
                showPlayer(); startPolling();
            } else {
                showErr('Token error: ' + (d.error_description || d.error || 'unknown'));
            }
        })
        .catch(function () { showErr('Network error'); });
    }

    function saveToken(d) {
        token = d.access_token;
        var exp = Date.now() + (d.expires_in - 60) * 1000;
        localStorage.setItem('spotify_token',      token);
        localStorage.setItem('spotify_expires_at', exp);
        if (d.refresh_token) localStorage.setItem('spotify_refresh', d.refresh_token);
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(doRefresh, (d.expires_in - 70) * 1000);
    }

    function doRefresh() {
        var rt = localStorage.getItem('spotify_refresh');
        if (!rt) { showConnect(); return; }
        fetch('https://accounts.spotify.com/api/token', {
            method:  'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body:    new URLSearchParams({
                grant_type:    'refresh_token',
                refresh_token: rt,
                client_id:     CLIENT_ID,
            }).toString(),
        })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d.access_token) saveToken(d); else showConnect(); })
        .catch(function () { showConnect(); });
    }

    function loadSavedToken() {
        var saved = localStorage.getItem('spotify_token');
        var exp   = parseInt(localStorage.getItem('spotify_expires_at') || '0', 10);
        if (!saved) return false;
        if (Date.now() < exp) {
            token = saved;
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(doRefresh, exp - Date.now());
            return true;
        }
        if (localStorage.getItem('spotify_refresh')) { doRefresh(); return true; }
        return false;
    }

    // ─── SPOTIFY API ──────────────────────────────────────────────────────────
    function apiGet(path, cb) {
        if (!token) return;
        fetch('https://api.spotify.com/v1' + path, { headers: { Authorization: 'Bearer ' + token } })
        .then(function (r) {
            if (r.status === 204) { cb(null); return; }
            if (r.status === 401) { doRefresh(); return; }
            if (!r.ok) return;
            return r.json().then(cb);
        }).catch(function () {});
    }
    function apiPut(path, body) {
        if (!token) return;
        fetch('https://api.spotify.com/v1' + path, {
            method:  'PUT',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body:    body ? JSON.stringify(body) : undefined,
        }).then(function (r) { if (r.status === 401) doRefresh(); }).catch(function () {});
    }
    function apiPost(path) {
        if (!token) return;
        fetch('https://api.spotify.com/v1' + path, {
            method:  'POST',
            headers: { Authorization: 'Bearer ' + token },
        }).then(function (r) { if (r.status === 401) doRefresh(); }).catch(function () {});
    }

    // ─── PLAYBACK ─────────────────────────────────────────────────────────────
    function fetchTrack() {
        apiGet('/me/player?market=from_token', function (data) {
            if (!data || !data.item) { setNoTrack(); return; }
            isPlaying  = data.is_playing;
            progressMs = data.progress_ms || 0;
            durationMs = data.item.duration_ms || 1;
            var newId  = data.item.id;
            if (newId !== lastTrackId) { lastTrackId = newId; mqResetTimer(); }
            trackName  = data.item.name;
            artistName = data.item.artists.map(function (a) { return a.name; }).join(', ');
            albumArt   = (data.item.album.images[0] || {}).url || '';
            updatePlayerUI();
            if (isPlaying) startProgressAnim(); else stopProgressAnim();
        });
    }

    function play()   { apiPut('/me/player/play');        isPlaying = true;  updatePlayBtn(); startProgressAnim(); }
    function pause()  { apiPut('/me/player/pause');       isPlaying = false; updatePlayBtn(); stopProgressAnim(); }
    function next()   { apiPost('/me/player/next');       setTimeout(fetchTrack, 400); }
    function prev()   { apiPost('/me/player/previous');   setTimeout(fetchTrack, 400); }
    function toggle() { if (isPlaying) pause(); else play(); }
    function seekTo(pct) {
        var ms = Math.round(pct * durationMs);
        apiPut('/me/player/seek?position_ms=' + ms);
        progressMs = ms; lastPct = -1; updateProgress();
    }

    // ─── POLLING ──────────────────────────────────────────────────────────────
    function startPolling() {
        clearInterval(pollTimer); fetchTrack();
        pollTimer = setInterval(function () { if (!document.hidden) fetchTrack(); }, POLL_MS);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.addEventListener('visibilitychange', onVisibilityChange);
    }
    function stopPolling() {
        clearInterval(pollTimer); pollTimer = null;
        document.removeEventListener('visibilitychange', onVisibilityChange);
        stopProgressAnim();
    }
    function onVisibilityChange() { if (!document.hidden && token) fetchTrack(); }

    // ─── PROGRESS ANIMATION ───────────────────────────────────────────────────
    function startProgressAnim() {
        if (progressAnim !== null) return;
        lastRAFTime = null;
        function tick(ts) {
            if (!isPlaying) { progressAnim = null; lastRAFTime = null; return; }
            if (lastRAFTime !== null) { progressMs = Math.min(progressMs + (ts - lastRAFTime), durationMs); }
            lastRAFTime  = ts;
            updateProgress();
            progressAnim = requestAnimationFrame(tick);
        }
        progressAnim = requestAnimationFrame(tick);
    }
    function stopProgressAnim() {
        if (progressAnim !== null) { cancelAnimationFrame(progressAnim); progressAnim = null; }
        lastRAFTime = null;
    }

    // ─── CSS ──────────────────────────────────────────────────────────────────
    var CSS = [
        '#hxlite-spotify{display:flex;align-items:center;flex:1 1 0;min-width:0;height:36px;',
        'background:#0a0a0c;overflow:hidden;',
        'font-family:"Circular","Helvetica Neue",Helvetica,Arial,sans-serif}',

        '#sp-setup-wrap{display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:hidden}',
        '#sp-setup-wrap.hidden{display:none}',
        '#sp-setup-inner{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:0 12px;min-width:0}',
        '#sp-setup-label{font-size:11px;color:rgba(255,255,255,.4);white-space:nowrap;flex-shrink:0;letter-spacing:.2px}',
        '#sp-setup-input{flex:1 1 0;min-width:0;max-width:260px;background:rgba(255,255,255,.06);',
        'border:1px solid rgba(255,255,255,.1);border-radius:5px;color:#fff;',
        'padding:5px 9px;font-size:11px;font-family:monospace;outline:none;transition:border-color .15s,background .15s}',
        '#sp-setup-input:focus{border-color:rgba(29,185,84,.5);background:rgba(255,255,255,.08)}',
        '#sp-setup-input::placeholder{color:rgba(255,255,255,.18)}',
        '#sp-setup-save{flex-shrink:0;background:#1db954;border:none;border-radius:5px;color:#000;',
        'font-size:11px;font-weight:700;padding:5px 12px;cursor:pointer;transition:background .15s;white-space:nowrap}',
        '#sp-setup-save:hover{background:#1ed760}',
        '#sp-setup-help{flex-shrink:0;background:none;border:none;color:rgba(255,255,255,.22);',
        'font-size:10px;cursor:pointer;padding:3px 5px;border-radius:4px;transition:color .12s;white-space:nowrap}',
        '#sp-setup-help:hover{color:rgba(255,255,255,.65)}',

        '#sp-guide{display:none;position:fixed;top:0;left:0;width:100%;height:100%;',
        'background:rgba(0,0,0,.88);z-index:200000;align-items:center;justify-content:center}',
        '#sp-guide.open{display:flex}',
        '#sp-guide-box{background:#0e0e11;border:1px solid rgba(255,255,255,.09);border-radius:12px;',
        'padding:26px 28px;width:430px;max-width:92vw;max-height:88vh;overflow-y:auto;',
        'box-shadow:0 16px 56px rgba(0,0,0,.9);font-family:inherit}',
        '#sp-guide-title{margin:0 0 7px;font-size:15px;font-weight:700;color:#fff;letter-spacing:-.1px}',
        '#sp-guide-sub{font-size:11px;color:rgba(255,255,255,.32);margin:0 0 20px;line-height:1.55}',
        '#sp-guide-box ol{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:11px}',
        '#sp-guide-box li{font-size:12px;color:rgba(255,255,255,.6);line-height:1.65}',
        '#sp-guide-box li strong{color:rgba(255,255,255,.88);font-weight:600}',
        '#sp-guide-box code{background:rgba(255,255,255,.07);padding:2px 6px;border-radius:4px;',
        'font-size:10.5px;color:#1db954;font-family:monospace;user-select:all}',
        '#sp-guide-box .sp-link{color:#1db954;cursor:pointer;text-decoration:none;background:none;border:none;',
        'font-size:12px;padding:0;font-family:inherit;border-bottom:1px solid rgba(29,185,84,.3);transition:border-color .12s}',
        '#sp-guide-box .sp-link:hover{border-color:#1db954}',
        '#sp-guide-close{display:block;margin:22px auto 0;background:#1db954;border:none;border-radius:6px;',
        'color:#000;font-size:12px;font-weight:700;padding:8px 28px;cursor:pointer;transition:background .15s}',
        '#sp-guide-close:hover{background:#1ed760}',

        '#sp-connect-wrap{display:flex;align-items:center;justify-content:center;width:100%;height:100%}',
        '#sp-connect-wrap.hidden{display:none}',
        '#sp-connect-btn{display:flex;align-items:center;justify-content:center;gap:7px;',
        'height:100%;background:transparent;border:none;color:#1db954;cursor:pointer;',
        'font-size:12px;font-weight:700;letter-spacing:.2px;white-space:nowrap;padding:0 16px;transition:background .15s}',
        '#sp-connect-btn:hover{background:rgba(29,185,84,.07)}',
        '#sp-connect-btn svg{flex-shrink:0}',
        '#sp-change-id{display:none}',

        '#sp-player{display:none}',
        '#sp-player.visible{display:contents}',
        '#sp-art{width:36px;height:36px;flex-shrink:0;object-fit:cover;',
        'background:rgba(255,255,255,.05);margin:0 4px 0 6px;border-radius:3px}',
        '#sp-info{display:flex;flex-direction:column;justify-content:center;flex:1 1 0;min-width:80px;',
        'padding:0 8px;overflow:hidden}',
        '#sp-track{font-size:12px;font-weight:700;color:#fff;line-height:1.25;overflow:hidden;white-space:nowrap}',
        '#sp-artist{font-size:10px;color:rgba(255,255,255,.4);line-height:1.25;overflow:hidden;white-space:nowrap}',
        '#sp-controls{display:flex;align-items:center;flex-shrink:0;padding:0 2px}',
        '.sp-btn{background:none;border:none;color:rgba(255,255,255,.38);cursor:pointer;padding:5px 6px;',
        'display:flex;align-items:center;border-radius:6px;transition:color .12s,background .12s}',
        '.sp-btn:hover{color:#fff;background:rgba(255,255,255,.07)}',
        '.sp-btn.play{color:#1db954}.sp-btn.play:hover{color:#1ed760;background:rgba(29,185,84,.09)}',
        '#sp-prog-wrap{width:120px;height:3px;background:rgba(255,255,255,.09);border-radius:2px;cursor:pointer;',
        'flex-shrink:0;margin:0 6px;transition:height .15s}',
        '#sp-prog-wrap:hover{height:5px}',
        '#sp-prog-bar{height:100%;width:0%;background:#1db954;border-radius:2px;pointer-events:none}',
        '#sp-prog-wrap:hover #sp-prog-bar{background:#1ed760}',
        '#sp-status{font-size:10px;color:rgba(255,255,255,.22);white-space:nowrap;padding-right:6px;flex-shrink:0}',
        '#sp-disconnect{display:none}',
    ].join('');

    // ─── HTML ─────────────────────────────────────────────────────────────────
    var HTML = [
        '<div id="hxlite-spotify">',

        '<div id="sp-setup-wrap">',
        '  <div id="sp-setup-inner">',
        '    <span id="sp-setup-label">Spotify — Client ID:</span>',
        '    <input id="sp-setup-input" type="text" placeholder="Paste Client ID" spellcheck="false" autocomplete="off">',
        '    <button id="sp-setup-save">Save</button>',
        '    <button id="sp-setup-help">How to create</button>',
        '  </div>',
        '</div>',

        '<div id="sp-guide">',
        '  <div id="sp-guide-box">',
        '    <p id="sp-guide-title">How to create your Spotify Client ID</p>',
        '    <p id="sp-guide-sub">Spotify requires each user to have their own app. It\'s free and takes under 2 minutes.</p>',
        '    <ol>',
        '      <li>Open <button class="sp-link" id="sp-link-dashboard">developer.spotify.com/dashboard</button> and log in with your Spotify account.</li>',
        '      <li>Click <strong>Create app</strong>.</li>',
        '      <li>Fill in the fields:<br><br>',
        '          <strong>App name:</strong> anything (e.g. My Haxball)<br>',
        '          <strong>App description:</strong> anything<br>',
        '          <strong>Redirect URIs:</strong> paste exactly:<br>',
        '          <code>http://127.0.0.1:8888/callback</code><br><br>',
        '          Then click <strong>Add</strong>.</li>',
        '      <li>Select <strong>Web API</strong> under "Which API/SDKs are you planning to use?".</li>',
        '      <li>Accept the terms and click <strong>Save</strong>.</li>',
        '      <li>Inside your app\'s dashboard, click <strong>Settings</strong> and copy the <strong>Client ID</strong> shown at the top.</li>',
        '      <li>Close this guide, paste the Client ID in the field, and click <strong>Save</strong>.</li>',
        '    </ol>',
        '    <button id="sp-guide-close">Got it</button>',
        '  </div>',
        '</div>',

        '<div id="sp-connect-wrap" class="hidden">',
        '  <button id="sp-connect-btn">',
        '    <svg width="16" height="16" viewBox="0 0 24 24">',
        '      <circle cx="12" cy="12" r="12" fill="#1db954"/>',
        '      <path fill="#000" d="M17.52 17.317c-.213.346-.664.456-1.009.244-2.764-1.688-6.245-2.07-10.342-1.134-.394.09-.788-.154-.878-.548-.09-.394.153-.788.548-.878 4.482-1.024 8.327-.583 11.437 1.307.346.213.456.664.244 1.009zm1.473-3.278c-.268.435-.839.573-1.273.305-3.165-1.944-7.987-2.507-11.731-1.372-.487.147-.999-.129-1.146-.615-.146-.487.129-.999.615-1.146 4.276-1.298 9.587-.67 13.23 1.564.435.268.573.839.305 1.264zm.127-3.41c-3.795-2.254-10.057-2.462-13.684-1.362-.582.177-1.196-.151-1.373-.733-.177-.582.151-1.196.733-1.373 4.162-1.264 11.083-1.02 15.458 1.574.523.311.695.99.385 1.514-.311.523-.99.695-1.519.38z"/>',
        '    </svg>',
        '    Connect Spotify',
        '  </button>',
        '  <button id="sp-change-id">Change ID</button>',
        '</div>',

        '<div id="sp-player">',
        '  <img id="sp-art" src="" alt="">',
        '  <div id="sp-info">',
        '    <div id="sp-track">\u2014</div>',
        '    <div id="sp-artist"></div>',
        '  </div>',
        '  <div id="sp-controls">',
        '    <button class="sp-btn" id="sp-prev" title="Previous">',
        '      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6V6zm3.5 6l8.5 6V6L9.5 12z"/></svg>',
        '    </button>',
        '    <button class="sp-btn play" id="sp-play" title="Play/Pause">',
        '      <svg id="sp-play-icon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
        '    </button>',
        '    <button class="sp-btn" id="sp-next" title="Next">',
        '      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
        '    </button>',
        '  </div>',
        '  <div id="sp-prog-wrap"><div id="sp-prog-bar"></div></div>',
        '  <span id="sp-status"></span>',
        '</div>',

        '</div>',
    ].join('');

    // ─── MOUNT ────────────────────────────────────────────────────────────────
    Injector.waitForHead().then(function (head) {
        var style = document.createElement('style');
        style.textContent = CSS;
        head.appendChild(style);
    });

    function mount() {
        Injector.waitForElement('#hxlite-header').then(function (header) {
            var tmp = document.createElement('div');
            tmp.innerHTML = HTML;
            var widget  = tmp.firstChild;
            var hideBtn = document.getElementById('hxlite-hide-btn');
            if (hideBtn) header.insertBefore(widget, hideBtn);
            else         header.appendChild(widget);
            bindEvents();
            initApp();
        });
    }

    // ─── EVENTS ───────────────────────────────────────────────────────────────
    function bindEvents() {
        document.getElementById('sp-setup-save').addEventListener('click', onSaveClientId);
        document.getElementById('sp-setup-input').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') onSaveClientId();
        });
        document.getElementById('sp-setup-help').addEventListener('click', function () {
            document.getElementById('sp-guide').classList.add('open');
        });

        document.getElementById('sp-guide-close').addEventListener('click', function () {
            document.getElementById('sp-guide').classList.remove('open');
        });
        document.getElementById('sp-guide').addEventListener('click', function (e) {
            if (e.target === this) this.classList.remove('open');
        });
        document.getElementById('sp-link-dashboard').addEventListener('click', function () {
            window.__spotifyBridge.openExternal('https://developer.spotify.com/dashboard');
        });

        document.getElementById('sp-connect-btn').addEventListener('click', startAuth);
        document.getElementById('sp-change-id').addEventListener('click', resetToSetup);

        document.getElementById('sp-prev').addEventListener('click', prev);
        document.getElementById('sp-next').addEventListener('click', next);
        document.getElementById('sp-play').addEventListener('click', toggle);
        document.getElementById('sp-prog-wrap').addEventListener('click', function (e) {
            var rect = this.getBoundingClientRect();
            seekTo(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
        });

        var spDisc = document.getElementById('sp-disconnect');
        if (spDisc) spDisc.addEventListener('click', resetToSetup);

        window.__spotifyBridge.onCallback(function (code) { exchangeCode(code); });
    }

    // ─── CLIENT ID ────────────────────────────────────────────────────────────
    function onSaveClientId() {
        var input = document.getElementById('sp-setup-input');
        var val   = input ? input.value.trim() : '';
        if (!val) {
            if (input) {
                input.style.borderColor = '#ff5555';
                setTimeout(function () { input.style.borderColor = ''; }, 1500);
            }
            return;
        }
        CLIENT_ID = val;
        localStorage.setItem('spotify_client_id', val);
        showConnect();
    }

    function resetToSetup() {
        stopPolling();
        token = null; CLIENT_ID = null;
        localStorage.removeItem('spotify_client_id');
        localStorage.removeItem('spotify_token');
        localStorage.removeItem('spotify_expires_at');
        localStorage.removeItem('spotify_refresh');
        clearTimeout(refreshTimer);
        showSetup();
    }

    // ─── SCREENS ──────────────────────────────────────────────────────────────
    function showSetup() {
        document.getElementById('sp-setup-wrap').classList.remove('hidden');
        document.getElementById('sp-connect-wrap').classList.add('hidden');
        var pl = document.getElementById('sp-player');
        if (pl) pl.classList.remove('visible');
        var input = document.getElementById('sp-setup-input');
        if (input) { input.value = ''; input.focus(); }
    }

    function showConnect() {
        document.getElementById('sp-setup-wrap').classList.add('hidden');
        document.getElementById('sp-connect-wrap').classList.remove('hidden');
        var pl = document.getElementById('sp-player');
        if (pl) pl.classList.remove('visible');
    }

    function showPlayer() {
        document.getElementById('sp-setup-wrap').classList.add('hidden');
        document.getElementById('sp-connect-wrap').classList.add('hidden');
        var pl = document.getElementById('sp-player');
        if (pl) pl.classList.add('visible');
    }

    function showErr(msg) {
        var el = document.getElementById('sp-status');
        if (el) el.textContent = msg;
    }

    // ─── PLAYER UI ────────────────────────────────────────────────────────────
    var PAUSE_SVG = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>';
    var PLAY_SVG  = '<path d="M8 5v14l11-7z"/>';

    function setNoTrack() {
        setMarqueeText(document.getElementById('sp-track'),  'Sin reproducir');
        setMarqueeText(document.getElementById('sp-artist'), '');
        var art = document.getElementById('sp-art');
        if (art) art.src = '';
        showErr(''); stopProgressAnim();
    }

    function updatePlayBtn() {
        var icon = document.getElementById('sp-play-icon');
        if (icon) icon.innerHTML = isPlaying ? PAUSE_SVG : PLAY_SVG;
    }

    function updateProgress() {
        var bar = document.getElementById('sp-prog-bar');
        if (!bar) return;
        var pct = Math.min(100, durationMs > 0 ? (progressMs / durationMs * 100) : 0);
        if (Math.abs(pct - lastPct) < 0.1) return;
        lastPct = pct;
        bar.style.width = pct + '%';
    }

    function updatePlayerUI() {
        setMarqueePair(
            document.getElementById('sp-track'),
            document.getElementById('sp-artist'),
            trackName, artistName
        );
        var art = document.getElementById('sp-art');
        if (art && albumArt && art.src !== albumArt) art.src = albumArt;
        updatePlayBtn(); updateProgress(); showErr('');
    }

    // ─── INIT ─────────────────────────────────────────────────────────────────
    function initApp() {
        if (!CLIENT_ID)          { showSetup(); }
        else if (loadSavedToken()) { showPlayer(); startPolling(); }
        else                     { showConnect(); }
    }

    mount();
})();
