'use strict';

// Silence the game's internal console output — it generates irrelevant noise
// in DevTools and has a measurable (if small) CPU cost.
(function () {
    var noop = function () {};
    console.log = console.warn = console.error = console.info = console.debug = noop;
})();

// =============================================================================
// Injector — shared DOM utilities consumed by every other extension.
// Loaded first; all other extensions depend on window.Injector being available.
// =============================================================================
var Injector = {

    // ── DOM helpers ───────────────────────────────────────────────────────────

    /** Resolves once document.head exists. */
    waitForHead: function () {
        return new Promise(function (resolve) {
            if (document.head) { resolve(document.head); return; }
            var obs = new MutationObserver(function (_, o) {
                if (document.head) { o.disconnect(); resolve(document.head); }
            });
            obs.observe(document.documentElement || document, { childList: true, subtree: true });
        });
    },

    /**
     * Resolves when the given CSS selector matches an element in the DOM.
     * @param {string} selector
     * @param {number} [timeout=10000]
     * @returns {Promise<Element>}
     */
    waitForElement: function (selector, timeout) {
        timeout = timeout || 10000;
        return new Promise(function (resolve, reject) {
            var el = document.querySelector(selector);
            if (el) { resolve(el); return; }

            function watch() {
                if (!document.body) { setTimeout(watch, 10); return; }
                var obs = new MutationObserver(function (_, o) {
                    var found = document.querySelector(selector);
                    if (found) { o.disconnect(); resolve(found); }
                });
                obs.observe(document.body, { childList: true, subtree: true });
                setTimeout(function () {
                    obs.disconnect();
                    reject(new Error('Timeout waiting for: ' + selector));
                }, timeout);
            }
            watch();
        });
    },

    /**
     * Injects a <style> block into <head>. Idempotent: a second call with the
     * same id is a no-op.
     * @param {string} id   Unique id for the <style> element.
     * @param {string} css
     * @returns {Promise<void>}
     */
    injectCSS: function (id, css) {
        if (document.getElementById(id)) return Promise.resolve();
        return this.waitForHead().then(function (head) {
            if (document.getElementById(id)) return;
            var style = document.createElement('style');
            style.id          = id;
            style.textContent = css;
            head.appendChild(style);
        });
    },

    // ── Frame detection ───────────────────────────────────────────────────────

    /** Returns true when this script is running in the top-level frame. */
    isMainFrame: function () {
        return window.self === window.top;
    },

    /** Returns true when this script is running inside the HaxBall game iframe. */
    isGameFrame: function () {
        try {
            if (this.isMainFrame()) return false;
            var url = (window.location.href || '').toLowerCase();
            return url.indexOf('html5.haxball.com') !== -1 ||
                   url.indexOf('game.html')         !== -1 ||
                   url.indexOf('localhost')         !== -1 ||
                   url.indexOf('127.0.0.1')         !== -1;
        } catch (_) { return false; }
    },

    // ── View system ───────────────────────────────────────────────────────────
    // HaxBall mounts and unmounts views (game-view, room-view, etc.) dynamically.
    // Extensions subscribe here instead of polling the DOM themselves.

    /** @type {Object.<string, Function[]>} */
    _viewListeners: {},
    /** @type {string|null} */
    _lastView: null,

    /**
     * Register a callback for when a view becomes active.
     * @param {string}   viewClass  Class name (or fragment) of the view element.
     * @param {Function} callback
     */
    onView: function (viewClass, callback) {
        if (!this._viewListeners[viewClass]) this._viewListeners[viewClass] = [];
        this._viewListeners[viewClass].push(callback);
    },

    /**
     * Register a callback for when a view is removed.
     * @param {string}   viewClass
     * @param {Function} callback
     */
    onViewLeave: function (viewClass, callback) {
        var key = '_leave_' + viewClass;
        if (!this._viewListeners[key]) this._viewListeners[key] = [];
        this._viewListeners[key].push(callback);
    },

    /** Start the MutationObserver that detects view transitions. Call once, from the game frame. */
    _initViewObserver: function () {
        var self = this;
        var ROOT_VIEW_REGEX = /(^|\s)(game-view|room-view|create-room-view|choose-nickname-view|roomlist-view|leave-room-view)(\s|$)/;

        function isRootView(node) {
            if (!node || node.nodeType !== 1) return false;
            var c = node.className;
            if (typeof c !== 'string' || !c)          return false;
            if (c.indexOf('player-list-item') !== -1) return false;
            if (c.indexOf('chat-row')         !== -1) return false;
            return ROOT_VIEW_REGEX.test(c);
        }

        function notifyListeners(viewClass, node) {
            if (self._lastView && self._lastView !== viewClass) {
                for (var k in self._viewListeners) {
                    if (!self._viewListeners.hasOwnProperty(k) || k.indexOf('_leave_') !== 0) continue;
                    var leaveTarget = k.replace('_leave_', '');
                    if (self._lastView.indexOf(leaveTarget) !== -1) {
                        var leaveCbs = self._viewListeners[k];
                        for (var i = 0; i < leaveCbs.length; i++) {
                            try { leaveCbs[i](); } catch (_) {}
                        }
                    }
                }
            }

            self._lastView = viewClass;

            for (var key in self._viewListeners) {
                if (!self._viewListeners.hasOwnProperty(key) || key.indexOf('_leave_') === 0) continue;
                if (viewClass === key || viewClass.indexOf(key) !== -1) {
                    var cbs = self._viewListeners[key];
                    for (var j = 0; j < cbs.length; j++) {
                        try { cbs[j](node, viewClass); } catch (_) {}
                    }
                }
            }
        }

        this.waitForElement('.view-wrapper, div.room-view, div.game-view').then(function (el) {
            var root = el;
            if (root.classList && !root.classList.contains('view-wrapper')) {
                if (root.parentNode) root = root.parentNode;
            }

            var obs = new MutationObserver(function (mutations) {
                for (var mi = 0; mi < mutations.length; mi++) {
                    var added = mutations[mi].addedNodes;
                    for (var ni = 0; ni < added.length; ni++) {
                        if (isRootView(added[ni])) {
                            notifyListeners(added[ni].className, added[ni]);
                        }
                    }
                }
            });

            obs.observe(root, { childList: true, subtree: true });
        }).catch(function () {});
    },
};

window.Injector = Injector;

// =============================================================================
// Toast — non-blocking notification system.
// Replaces alert/confirm/prompt so the game loop is never interrupted.
// =============================================================================
(function () {
    var container = null;

    function getContainer() {
        if (container && document.body && document.body.contains(container)) return container;
        container = document.createElement('div');
        container.id = 'hxlite-toast-container';
        container.style.cssText =
            'position:fixed;top:20px;right:20px;z-index:999999;' +
            'display:flex;flex-direction:column;gap:8px;pointer-events:none;';
        document.body.appendChild(container);
        return container;
    }

    /**
     * @param {string} message
     * @param {'info'|'success'|'error'} [type='info']
     * @param {number} [duration=4000]
     */
    function showToast(message, type, duration) {
        type     = type     || 'info';
        duration = duration || 4000;

        var bg = type === 'error'   ? '#dc2626'
               : type === 'success' ? '#22c55e'
               : '#333';

        var toast = document.createElement('div');
        toast.style.cssText =
            'background:' + bg + ';color:#fff;padding:10px 18px;border-radius:6px;' +
            'font-size:13px;max-width:320px;box-shadow:0 4px 12px rgba(0,0,0,.35);' +
            'pointer-events:auto;opacity:0;transform:translateX(100%);' +
            'transition:all .25s ease;';
        toast.textContent = message;
        getContainer().appendChild(toast);

        setTimeout(function () {
            toast.style.opacity   = '1';
            toast.style.transform = 'translateX(0)';
        }, 10);

        setTimeout(function () {
            toast.style.opacity   = '0';
            toast.style.transform = 'translateX(100%)';
            setTimeout(function () {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 280);
        }, duration);
    }

    window.showToast = showToast;
    window.alert     = function (m)    { showToast(m, 'info', 5000); };
    window.confirm   = function (m)    { showToast(m, 'info', 5000); return true; };
    window.prompt    = function (m, d) { showToast(m, 'info', 5000); return d || null; };
})();

// =============================================================================
// Frame-specific initialization
// =============================================================================
if (Injector.isGameFrame()) {
    Injector._initViewObserver();

    // Forward ' keypress from the game frame to the parent so header.js can
    // toggle the header bar regardless of which frame has focus.
    document.addEventListener('keydown', function (e) {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === "'") {
            e.preventDefault();
            e.stopPropagation();
            window.parent.postMessage({ type: 'toggleHeader' }, '*');
        }
    }, true);
}
