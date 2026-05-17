(function () {
    if (!Injector.isMainFrame())        return;
    if (window.__hxliteHeaderInjected) return;
    window.__hxliteHeaderInjected = true;

    var HEADER_H = 48;

    var CSS = [
        '.header { display:none !important; }',

        '#hxlite-header {',
        '  position:fixed; top:0; left:0; right:0; height:' + HEADER_H + 'px;',
        '  background:#0a0a0c;',
        '  border-bottom:1px solid rgba(255,255,255,0.08);',
        '  display:flex; align-items:center;',
        '  padding:0 14px; box-sizing:border-box; z-index:99999; gap:10px;',
        '  font-family:"SF Pro Display","Segoe UI",system-ui,sans-serif;',
        '}',
        '#hxlite-header.hx-hidden { display:none; }',

        '#hxlite-logo {',
        '  display:flex; align-items:center;',
        '  flex-shrink:0; user-select:none;',
        '}',
        '#hxlite-logo-text {',
        '  font-size:13px; font-weight:700; letter-spacing:0.15em;',
        '  text-transform:uppercase; color:rgba(255,255,255,0.5);',
        '}',

        '.hx-sep { width:1px; height:18px; background:rgba(255,255,255,0.09); flex-shrink:0; }',

        '#hxlite-room-input {',
        '  background:rgba(255,255,255,0.05);',
        '  border:1px solid rgba(255,255,255,0.1);',
        '  border-radius:8px; color:#e0e0e0;',
        '  padding:6px 12px; font-size:12px;',
        '  font-family:inherit; outline:none;',
        '  width:min(250px,36vw);',
        '  transition:border-color 0.15s, box-shadow 0.15s;',
        '}',
        '#hxlite-room-input::placeholder { color:rgba(255,255,255,0.25); }',
        '#hxlite-room-input:focus {',
        '  border-color:rgba(74,222,128,0.45);',
        '  box-shadow:0 0 0 3px rgba(74,222,128,0.07);',
        '}',
        '#hxlite-room-input.hx-error {',
        '  border-color:rgba(248,113,113,0.65);',
        '  box-shadow:0 0 0 3px rgba(248,113,113,0.1);',
        '}',

        '#hxlite-room-go {',
        '  background:rgba(74,222,128,0.1);',
        '  border:1px solid rgba(74,222,128,0.22);',
        '  border-radius:8px; color:rgba(74,222,128,0.85);',
        '  cursor:pointer; padding:6px 14px;',
        '  font-size:12px; font-family:inherit; font-weight:600;',
        '  display:flex; align-items:center; gap:5px;',
        '  white-space:nowrap; flex-shrink:0;',
        '  transition:background 0.15s, border-color 0.15s, color 0.15s;',
        '}',
        '#hxlite-room-go:hover {',
        '  background:rgba(74,222,128,0.18);',
        '  border-color:rgba(74,222,128,0.4);',
        '  color:#4ade80;',
        '}',

        '#hxlite-spacer { flex:1 1 0; min-width:0; }',

        '#hxlite-hide-btn {',
        '  background:rgba(255,255,255,0.04);',
        '  border:1px solid rgba(255,255,255,0.09);',
        '  border-radius:6px; color:rgba(255,255,255,0.3);',
        '  cursor:pointer; padding:3px 8px;',
        '  font-size:10px; font-family:inherit;',
        '  display:flex; align-items:center; gap:5px;',
        '  white-space:nowrap; flex-shrink:0;',
        '  transition:background 0.15s, color 0.15s;',
        '}',
        '#hxlite-hide-btn:hover { background:rgba(255,255,255,0.09); color:rgba(255,255,255,0.7); }',

        'iframe[src*="html5.haxball"] {',
        '  position:fixed !important;',
        '  top:' + HEADER_H + 'px !important;',
        '  left:0 !important; right:0 !important; bottom:0 !important;',
        '  width:100% !important;',
        '  height:calc(100vh - ' + HEADER_H + 'px) !important;',
        '  border:none !important; z-index:0 !important;',
        '}',

        '.view-wrapper { padding-top:' + HEADER_H + 'px !important; }',
        'html, body { margin:0 !important; padding:0 !important; height:100% !important; overflow:hidden !important; }',
    ].join('\n');

    // Regexes for parsing room codes and URLs pasted into the input.
    var RE_CODE  = /^[a-zA-Z0-9_-]{8,15}$/;
    var RE_MAIN  = /^(https?:\/\/)?(www\.)?haxball\.com\/play\/?(?:\?(?:c=([a-zA-Z0-9_-]{8,15})([^#]*))?)?/i;
    var RE_HTML5 = /^(https?:\/\/)?html5\.haxball\.com\/play\/?(?:\?(?:c=([a-zA-Z0-9_-]{8,15})([^#]*))?)?/i;

    function goToRoom(input) {
        var val = (input.value || '').trim().replace(/[\u200B-\u200D\uFEFF]/g, '');
        if (!val) return;

        var code = '', tail = '', html5 = false;
        var m5  = val.match(RE_HTML5);
        var mww = val.match(RE_MAIN);

        if (m5)                     { html5 = true; code = m5[2]  || ''; tail = m5[3]  || ''; }
        else if (mww)               {               code = mww[3] || ''; tail = mww[4] || ''; }
        else if (RE_CODE.test(val)) { code = val; }

        if (code) {
            var base = html5 ? 'https://html5.haxball.com/play' : 'https://www.haxball.com/play';
            window.location.href = base + '?c=' + code + tail;
        } else {
            input.classList.add('hx-error');
            setTimeout(function () { input.classList.remove('hx-error'); }, 700);
        }
    }

    // Keep a reference to the game iframe so updateIframeTop avoids repeated
    // querySelector calls on a hot path.
    var cachedIframe = null;

    function updateIframeTop(topPx) {
        if (!cachedIframe || !cachedIframe.isConnected) {
            cachedIframe = document.querySelector('iframe[src*="html5.haxball"]');
        }
        if (cachedIframe) {
            var s =
                'position:fixed !important; top:' + topPx + 'px !important;' +
                'left:0 !important; right:0 !important; bottom:0 !important;' +
                'width:100% !important; height:calc(100vh - ' + topPx + 'px) !important;' +
                'border:none !important; z-index:0 !important;';
            if (cachedIframe.style.cssText !== s) cachedIframe.style.cssText = s;
        }
        var vw = document.querySelector('.view-wrapper');
        if (vw) vw.style.paddingTop = topPx + 'px';
    }

    Injector.injectCSS('hxlite-header-css', CSS).catch(function () {});

    Injector.waitForElement('body').then(function (body) {
        if (document.getElementById('hxlite-header')) return;

        var bar = document.createElement('div');
        bar.id = 'hxlite-header';
        bar.innerHTML =
            '<div id="hxlite-logo">' +
            '  <span id="hxlite-logo-text">LITE</span>' +
            '</div>' +
            '<div class="hx-sep"></div>' +
            '<input id="hxlite-room-input" type="text"' +
            '  placeholder="Pegar link o código de sala\u2026"' +
            '  autocomplete="off" spellcheck="false" />' +
            '<button id="hxlite-room-go" type="button">Ir</button>' +
            '<div id="hxlite-spacer"></div>' +
            '<button id="hxlite-hide-btn" type="button" title="Ocultar barra">' +
            '  <svg width="10" height="10" viewBox="0 0 24 24" fill="none"' +
            '       stroke="currentColor" stroke-width="2.2">' +
            '    <path d="M18 15l-6-6-6 6"/>' +
            '  </svg>' +
            '</button>';
        body.insertBefore(bar, body.firstChild);

        var roomInput  = document.getElementById('hxlite-room-input');
        var barVisible = true;

        function hideHeader() { bar.classList.add('hx-hidden');    barVisible = false; updateIframeTop(0); }
        function showHeader() { bar.classList.remove('hx-hidden'); barVisible = true;  updateIframeTop(HEADER_H); }
        function toggleHeader() { barVisible ? hideHeader() : showHeader(); }

        document.getElementById('hxlite-hide-btn').addEventListener('click', hideHeader);

        document.getElementById('hxlite-room-go').addEventListener('click', function () {
            goToRoom(roomInput);
        });

        roomInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') goToRoom(roomInput);
            if (e.key === "'")     e.stopPropagation();
        });

        // ' in capture phase toggles the header from anywhere on the page.
        document.addEventListener('keydown', function (e) {
            if (e.key !== "'") return;
            if (document.activeElement === roomInput) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (document.activeElement && document.activeElement !== document.body) {
                document.activeElement.blur();
            }
            toggleHeader();
        }, true);

        updateIframeTop(HEADER_H);

        // Detect when the game iframe is added to the DOM and apply layout immediately.
        var iframeObs = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                var added = mutations[i].addedNodes;
                for (var j = 0; j < added.length; j++) {
                    if (added[j].tagName === 'IFRAME') {
                        cachedIframe = added[j];
                        iframeObs.disconnect();
                        updateIframeTop(barVisible ? HEADER_H : 0);
                        return;
                    }
                }
            }
        });
        iframeObs.observe(body, { childList: true, subtree: true });

        // Receive toggle requests forwarded from the game frame (core.js).
        window.addEventListener('message', function (e) {
            if (!e.data || e.data.type !== 'toggleHeader') return;
            toggleHeader();
        });

    }).catch(function () {});
})();
