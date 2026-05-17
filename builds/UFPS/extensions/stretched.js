(function () {
    if (Injector.isMainFrame()) return;

    var STORAGE_KEY = 'stretched_resolution';

    var RESOLUTIONS = [
        { label: 'Native',           width: 0,    height: 0    },
        { label: '800x600 (4:3)',    width: 800,  height: 600  },
        { label: '1024x768 (4:3)',   width: 1024, height: 768  },
        { label: '1280x960 (4:3)',   width: 1280, height: 960  },
        { label: '1440x1080 (4:3)',  width: 1440, height: 1080 },
        { label: '1280x1024 (5:4)',  width: 1280, height: 1024 },
        { label: '1280x720 (16:9)',  width: 1280, height: 720  },
        { label: '1920x1080 (16:9)', width: 1920, height: 1080 },
    ];

    // ─── CSS ──────────────────────────────────────────────────────────────────
    Injector.injectCSS('hl-video-extras-css',
        // Hide the settings panel scrollbar — it causes visual artifacts on scroll.
        '.tabcontents { scrollbar-width: none !important; overflow-y: auto !important; }' +
        '.tabcontents::-webkit-scrollbar { display: none !important; width: 0 !important; }' +
        // Prevent the settings dialog from resizing when content is injected.
        '.dialog.settings-view { min-height: 0 !important; }' +
        '#hl-str-wi, #hl-str-hi {' +
        '  width: 72px; padding: 3px 6px;' +
        '  background: rgba(255,255,255,.08);' +
        '  border: 1px solid rgba(255,255,255,.18);' +
        '  border-radius: 3px;' +
        '  color: #fff; font-size: 13px; font-family: inherit;' +
        '  -moz-appearance: textfield;' +
        '}' +
        '#hl-str-wi::-webkit-inner-spin-button,' +
        '#hl-str-hi::-webkit-inner-spin-button { -webkit-appearance: none; }' +
        '#hl-str-apply, #hl-str-native {' +
        '  padding: 3px 10px;' +
        '  background: rgba(255,255,255,.1);' +
        '  border: 1px solid rgba(255,255,255,.2);' +
        '  border-radius: 3px;' +
        '  color: #fff; font-size: 13px; font-family: inherit; cursor: pointer;' +
        '}' +
        '#hl-str-apply:hover, #hl-str-native:hover { background: rgba(255,255,255,.18); }'
    );

    // ─── localStorage helpers ─────────────────────────────────────────────────
    function lsGet(key, def) {
        try { var v = localStorage.getItem(key); return v !== null ? v : def; } catch (e) { return def; }
    }
    function lsSet(key, val) {
        try { localStorage.setItem(key, val); } catch (e) {}
    }

    // ─── Quality mode ─────────────────────────────────────────────────────────
    // Index 0 = Performance (0.9× resolution multiplier), 1 = HD (1.0×).
    function applyQualityMode(idx) {
        lsSet('quality_mode', String(idx));
        window._hxlQualityMult = (idx === 0) ? 0.9 : 1.0;
        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }

    // ─── Stretched resolution ─────────────────────────────────────────────────
    function getSavedRes() {
        try { var s = localStorage.getItem(STORAGE_KEY); if (s) return JSON.parse(s); } catch (e) {}
        return { width: 0, height: 0 };
    }
    function applyRes(w, h) {
        lsSet(STORAGE_KEY, JSON.stringify({ width: w, height: h }));
        window.dispatchEvent(new Event('resize'));
    }

    // ─── UI helpers ───────────────────────────────────────────────────────────
    // Block game key handlers while the user types in settings inputs.
    function blockKeys(e) {
        e.stopPropagation();
        e.stopImmediatePropagation();
    }

    function makeNumberInput(id, placeholder) {
        var inp = document.createElement('input');
        inp.type        = 'number';
        inp.id          = id;
        inp.placeholder = placeholder;
        inp.min         = '0';
        inp.addEventListener('keydown',  blockKeys, true);
        inp.addEventListener('keyup',    blockKeys, true);
        inp.addEventListener('keypress', blockKeys, true);
        inp.addEventListener('focus', function () { inp.select(); });
        return inp;
    }

    function makeSeparator() {
        var hr = document.createElement('hr');
        hr.style.cssText = 'border:none;border-top:1px solid rgba(255,255,255,.1);margin:8px 0;';
        return hr;
    }

    // Creates a toggle styled like a native HaxBall control (icon-ok / icon-cancel).
    function makeToggle(labelText, lsKey, defaultOn, onChange) {
        var row  = document.createElement('div');
        var icon = document.createElement('i');
        var isOn = lsGet(lsKey, defaultOn ? 'true' : 'false') !== 'false';

        row.className  = 'toggle';
        icon.className = isOn ? 'icon-ok' : 'icon-cancel';

        row.appendChild(icon);
        row.appendChild(document.createTextNode(labelText));

        row.onclick = function () {
            isOn           = !isOn;
            icon.className = isOn ? 'icon-ok' : 'icon-cancel';
            lsSet(lsKey, isOn ? 'true' : 'false');
            if (onChange) onChange(isOn);
        };
        return row;
    }

    // ─── Settings panel injection ─────────────────────────────────────────────
    function inject() {
        var videoSec = document.querySelector('.dialog.settings-view [data-hook="videosec"]');
        if (!videoSec) return;

        // Idempotent: refresh values if the block already exists.
        if (videoSec.querySelector('#hl-video-extras-block')) {
            refreshBlock(videoSec);
            return;
        }

        // Quality mode row
        var qmNative = document.querySelector('[data-hook="qualitymode"]');
        var savedQm  = parseInt(lsGet('quality_mode', '1'), 10);
        if (isNaN(savedQm) || savedQm < 0) savedQm = 1;

        var qmRow   = document.createElement('div');
        var qmLabel = document.createElement('span');
        var qmSel   = document.createElement('select');

        qmRow.style.cssText = 'display:flex;align-items:center;gap:6px;';
        qmLabel.textContent = 'Calidad:';
        qmSel.id = 'hl-qualitymode-sel';

        ['Rendimiento', 'HD'].forEach(function (text, i) {
            var o = document.createElement('option');
            o.value = String(i);
            o.textContent = text;
            qmSel.appendChild(o);
        });

        qmSel.selectedIndex = savedQm;
        applyQualityMode(savedQm);

        qmSel.onchange = function () {
            var idx = parseInt(qmSel.value, 10);
            applyQualityMode(idx);
            if (qmNative) {
                qmNative.selectedIndex = idx;
                if (typeof qmNative.onchange === 'function') qmNative.onchange();
            }
        };

        qmRow.appendChild(qmLabel);
        qmRow.appendChild(qmSel);

        // Render toggles
        var toggleShowNames   = makeToggle('Mostrar nombres',    'show_names',          true);
        var toggleChatInd     = makeToggle('Indicador de chat',  'show_chat_indicator', true, function (on) {
            var natEl = document.querySelector('[data-hook="tvideo-showindicators"]');
            if (!natEl) return;
            var icons  = natEl.getElementsByTagName('i');
            var curOn  = false;
            for (var i = 0; i < icons.length; i++) {
                if (icons[i].classList.contains('icon-ok')) { curOn = true; break; }
            }
            if (curOn !== on) natEl.click();
        });
        var toggleAnimations  = makeToggle('Animaciones de gol', 'show_animations',  true);
        var toggleSimpleField = makeToggle('Campo simplificado',  'simple_field',     false);
        var toggleCulling     = makeToggle('Culling de viewport', 'culling_viewport', false);

        // Preset resolution selector
        var cur = getSavedRes();

        var rowPreset = document.createElement('div');
        rowPreset.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:4px;';

        var resSel = document.createElement('select');
        resSel.id = 'hl-str-sel';

        RESOLUTIONS.forEach(function (r) {
            var o = document.createElement('option');
            o.value = r.width + 'x' + r.height;
            o.textContent = r.label;
            if (r.width === cur.width && r.height === cur.height) o.selected = true;
            resSel.appendChild(o);
        });

        resSel.onchange = function () {
            var parts = resSel.value.split('x');
            var w = parseInt(parts[0]) || 0;
            var h = parseInt(parts[1]) || 0;
            applyRes(w, h);
            wi.value = w > 0 ? String(w) : '';
            hi.value = h > 0 ? String(h) : '';
        };

        rowPreset.appendChild(document.createTextNode('Resolucion estirada:'));
        rowPreset.appendChild(resSel);

        // Custom resolution inputs
        var rowCustom = document.createElement('div');
        rowCustom.style.cssText = 'display:flex;align-items:center;gap:5px;';

        var wi       = makeNumberInput('hl-str-wi', 'Width');
        var hi       = makeNumberInput('hl-str-hi', 'Height');
        var xSep     = document.createElement('span');
        var applyBtn = document.createElement('button');
        var nativeBtn = document.createElement('button');

        wi.value = cur.width  > 0 ? String(cur.width)  : '';
        hi.value = cur.height > 0 ? String(cur.height) : '';

        xSep.style.cssText = 'color:rgba(255,255,255,.5);font-size:13px;';
        xSep.textContent   = '×';

        applyBtn.type = 'button';
        applyBtn.id   = 'hl-str-apply';
        applyBtn.textContent = 'Aplicar';
        applyBtn.onclick = function () {
            var w = parseInt(wi.value) || 0;
            var h = parseInt(hi.value) || 0;
            if (w < 320 || h < 240) return;
            applyRes(w, h);
            var matched = false;
            for (var i = 0; i < resSel.options.length; i++) {
                var p = resSel.options[i].value.split('x');
                if (parseInt(p[0]) === w && parseInt(p[1]) === h) {
                    resSel.selectedIndex = i;
                    matched = true;
                    break;
                }
            }
            if (!matched) resSel.selectedIndex = 0;
        };

        nativeBtn.type = 'button';
        nativeBtn.id   = 'hl-str-native';
        nativeBtn.textContent = 'Nativo';
        nativeBtn.onclick = function () {
            applyRes(0, 0);
            wi.value = '';
            hi.value = '';
            resSel.value = '0x0';
        };

        rowCustom.appendChild(document.createTextNode('Custom:'));
        rowCustom.appendChild(wi);
        rowCustom.appendChild(xSep);
        rowCustom.appendChild(hi);
        rowCustom.appendChild(applyBtn);
        rowCustom.appendChild(nativeBtn);

        // Assemble via DocumentFragment — one insertion, no intermediate reflows.
        var frag  = document.createDocumentFragment();
        var block = document.createElement('div');
        block.id = 'hl-video-extras-block';
        block.appendChild(makeSeparator());
        block.appendChild(qmRow);
        block.appendChild(toggleShowNames);
        block.appendChild(toggleChatInd);
        block.appendChild(toggleAnimations);
        block.appendChild(toggleSimpleField);
        block.appendChild(toggleCulling);
        block.appendChild(makeSeparator());
        block.appendChild(rowPreset);
        block.appendChild(rowCustom);
        frag.appendChild(block);

        videoSec.insertBefore(frag, videoSec.firstChild);
    }

    // Update values in the already-injected block without recreating elements.
    function refreshBlock(videoSec) {
        var qmSel = videoSec.querySelector('#hl-qualitymode-sel');
        if (qmSel) {
            var savedQm = parseInt(lsGet('quality_mode', '1'), 10);
            if (!isNaN(savedQm)) qmSel.selectedIndex = savedQm;
        }
        var cur = getSavedRes();
        var wi  = videoSec.querySelector('#hl-str-wi');
        var hi  = videoSec.querySelector('#hl-str-hi');
        if (wi) wi.value = cur.width  > 0 ? String(cur.width)  : '';
        if (hi) hi.value = cur.height > 0 ? String(cur.height) : '';
    }

    // ─── Settings panel observer ──────────────────────────────────────────────
    // Persistent observer — detects both the initial opening and tab changes.
    function startObserver() {
        if (!document.body) { setTimeout(startObserver, 50); return; }

        var injecting = false;

        var obs = new MutationObserver(function (mutations) {
            if (injecting) return;
            for (var i = 0; i < mutations.length; i++) {
                var nodes = mutations[i].addedNodes;
                for (var j = 0; j < nodes.length; j++) {
                    var node = nodes[j];
                    if (node.nodeType !== 1) continue;
                    var isSettings =
                        (node.classList && node.classList.contains('settings-view')) ||
                        (node.querySelector && node.querySelector('.dialog.settings-view'));
                    var isVideoSec =
                        node.getAttribute && node.getAttribute('data-hook') === 'videosec';

                    if (isSettings || isVideoSec) {
                        injecting = true;
                        // Double rAF ensures injection happens after the browser paints,
                        // preventing the flicker that setTimeout caused.
                        requestAnimationFrame(function () {
                            requestAnimationFrame(function () {
                                inject();
                                injecting = false;
                            });
                        });
                        return;
                    }
                }
            }
        });

        obs.observe(document.body, { childList: true, subtree: true });
    }

    // Apply the saved quality multiplier before the settings panel is opened.
    (function () {
        var qm = parseInt(localStorage.getItem('quality_mode'), 10);
        window._hxlQualityMult = (!isNaN(qm) && qm === 0) ? 0.9 : 1.0;
    })();

    Injector.waitForHead().then(startObserver);
})();
