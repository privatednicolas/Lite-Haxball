(function () {
    if (!Injector.isMainFrame()) return;

    var CSS_ID      = 'hxlite-ads-kill';
    var SIDEBAR_SEL = '.leftbar, .rightbar, .sidebar-left, .sidebar-right';

    var SIDEBAR_STYLE =
        'display:none !important; width:0 !important; min-width:0 !important;' +
        'max-width:0 !important; height:0 !important; flex:0 0 0 !important;' +
        'overflow:hidden !important; visibility:hidden !important;' +
        'pointer-events:none !important; opacity:0 !important;' +
        'border:none !important; margin:0 !important; padding:0 !important;';

    var AD_IFRAME_STYLE =
        'display:none !important; width:0 !important; height:0 !important;' +
        'visibility:hidden !important; pointer-events:none !important;' +
        'opacity:0 !important; border:0 !important;' +
        'position:absolute !important; left:-9999px !important;';

    // Applied immediately via CSS so sidebars never paint; JS sweep handles
    // any that slip through after load.
    var CSS =
        '.leftbar, .rightbar, .sidebar-left, .sidebar-right {' +
        '  display:none !important; width:0 !important; min-width:0 !important;' +
        '  max-width:0 !important; flex:0 0 0 !important;' +
        '  overflow:hidden !important; pointer-events:none !important;' +
        '  visibility:hidden !important; opacity:0 !important;' +
        '}' +
        '.view-wrapper, .game-view { pointer-events:auto !important; }' +
        'iframe[src*="html5.haxball"] { pointer-events:auto !important; z-index:10 !important; }';

    // Whitelist: iframes required for the game, reCAPTCHA, and Google APIs.
    function isAllowedIframe(el) {
        if (!el || el.tagName !== 'IFRAME') return true;
        var src = String(el.getAttribute('src') || '').toLowerCase();
        if (!src) return true;
        return src.indexOf('game.html')            !== -1 ||
               src.indexOf('html5.haxball')        !== -1 ||
               src.indexOf('/play/game')           !== -1 ||
               src.indexOf('recaptcha')            !== -1 ||
               src.indexOf('google.com/recaptcha') !== -1 ||
               src.indexOf('gstatic.com')          !== -1 ||
               src.indexOf('apis.google.com')      !== -1;
    }

    function sweep() {
        var bars = document.querySelectorAll(SIDEBAR_SEL);
        for (var i = 0; i < bars.length; i++) {
            bars[i].style.cssText = SIDEBAR_STYLE;
        }
        var iframes = document.querySelectorAll('iframe');
        for (var j = 0; j < iframes.length; j++) {
            if (!isAllowedIframe(iframes[j])) {
                iframes[j].style.cssText = AD_IFRAME_STYLE;
            }
        }
    }

    // Throttle DOM-mutation sweeps to at most one per 300 ms.
    var sweepScheduled = false;
    function scheduleSweep() {
        if (sweepScheduled) return;
        sweepScheduled = true;
        setTimeout(function () { sweepScheduled = false; sweep(); }, 300);
    }

    function start() {
        Injector.injectCSS(CSS_ID, CSS).catch(function () {});
        sweep();
        if (!document.body) return;

        var obs = new MutationObserver(scheduleSweep);
        obs.observe(document.body, { childList: true, subtree: true });

        // HaxBall only injects sidebars during page load, never mid-game.
        // Disconnecting after 5 s eliminates the ongoing CPU cost.
        setTimeout(function () { obs.disconnect(); }, 5000);
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
