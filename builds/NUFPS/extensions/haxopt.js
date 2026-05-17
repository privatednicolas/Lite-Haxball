(function () {
    'use strict';

    if (window.__haxoptLoaded) return;
    window.__haxoptLoaded = true;

    // ─── ANTI-LAG ─────────────────────────────────────────────────────────────
    // Drops duplicate keydown events fired within 6 ms of each other.
    // Fixes a HaxBall issue where latency spikes cause a single physical keypress
    // to be registered multiple times by the game engine.
    const nativeNow     = window.performance.now.bind(window.performance);
    const lastInputTime = {};
    const DEDUP_WINDOW  = 6; // ms

    window.addEventListener('keydown', (e) => {
        const now = nativeNow();
        const key = e.code;
        if (lastInputTime[key] !== undefined && (now - lastInputTime[key]) < DEDUP_WINDOW) {
            e.stopImmediatePropagation();
            return;
        }
        lastInputTime[key] = now;
    }, true);

    window.addEventListener('keyup',  (e) => { delete lastInputTime[e.code]; }, true);
    window.addEventListener('blur',   ()  => { Object.keys(lastInputTime).forEach(k => delete lastInputTime[k]); });

    // ─── CSS ──────────────────────────────────────────────────────────────────
    const CSS = `
        #hxopt-btn {
            display: flex; align-items: center; gap: 6px;
            padding: 6px 12px;
            background: rgba(74,222,128,0.07);
            border: 1px solid rgba(74,222,128,0.2);
            border-radius: 8px;
            color: rgba(74,222,128,0.75);
            font-size: 11px;
            font-family: "SF Pro Display","Segoe UI",system-ui,sans-serif;
            font-weight: 600; letter-spacing: 0.04em;
            cursor: pointer; user-select: none; white-space: nowrap; flex-shrink: 0;
            transition: background 0.15s, border-color 0.15s, color 0.15s;
        }
        #hxopt-btn:hover {
            background: rgba(74,222,128,0.12);
            border-color: rgba(74,222,128,0.32);
            color: rgba(74,222,128,0.9);
        }
        #hxopt-chevron { opacity: 0.35; transition: transform 0.18s; flex-shrink: 0; }

        #hxopt-dropdown {
            position: fixed; top: 56px;
            background: #0a0a0c;
            border: 1px solid rgba(255,255,255,0.08);
            border-radius: 10px;
            box-shadow: 0 12px 40px rgba(0,0,0,0.65);
            width: 260px; z-index: 99998;
            font-family: "SF Pro Display","Segoe UI",system-ui,sans-serif;
            display: none; flex-direction: column; overflow: hidden;
        }
        #hxopt-dropdown.hxopt-open { display: flex; }

        .hxopt-info-block {
            padding: 12px 14px;
            display: flex; flex-direction: column; gap: 4px;
            border-bottom: 1px solid rgba(255,255,255,0.05);
        }
        .hxopt-info-block:last-child { border-bottom: none; }
        .hxopt-info-title {
            font-size: 10px; font-weight: 700;
            color: rgba(255,255,255,0.5);
            letter-spacing: 0.06em; text-transform: uppercase;
        }
        .hxopt-info-text {
            font-size: 10.5px; color: rgba(255,255,255,0.32);
            line-height: 1.6; white-space: pre-wrap;
        }
    `;

    // ─── INFO DATA ────────────────────────────────────────────────────────────
    const INFO = [
        {
            title: 'Anti-lag',
            text:  'Siempre activo en segundo plano. Descarta las entradas duplicadas causadas por picos de latencia: si se pulsa la misma tecla más de una vez en 6ms, el evento adicional se descarta automáticamente.',
        },
        {
            title: 'Input tolerance — /input 0, 1 o 2',
            text:  'Escribe en el chat mientras estás dentro de una sala.\n0 Preciso: sin corrección, máxima fidelidad. Mejor con una conexión estable.\n1 Normal: equilibrio entre precisión y estabilidad.\n2 Tolerante: el servidor acepta entradas con más margen. Útil con lag.',
        },
    ];

    // ─── UI ───────────────────────────────────────────────────────────────────
    let dropdown, btn;
    let dropOpen = false;

    function positionDropdown() {
        if (!btn || !dropdown) return;
        const rect = btn.getBoundingClientRect();
        const ddW  = 260;
        let left   = rect.left;
        if (left + ddW > window.innerWidth - 8) left = rect.right - ddW;
        if (left < 8) left = 8;
        dropdown.style.left = left + 'px';
    }

    function openDropdown() {
        dropOpen = true;
        dropdown.classList.add('hxopt-open');
        positionDropdown();
        const chev = document.getElementById('hxopt-chevron');
        if (chev) chev.style.transform = 'rotate(180deg)';
    }

    function closeDropdown() {
        dropOpen = false;
        dropdown.classList.remove('hxopt-open');
        const chev = document.getElementById('hxopt-chevron');
        if (chev) chev.style.transform = '';
    }

    function buildUI() {
        const style = document.createElement('style');
        style.id = 'hxopt-css';
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);

        btn = document.createElement('button');
        btn.id        = 'hxopt-btn';
        btn.innerHTML =
            '<span>OPT</span>' +
            '<svg id="hxopt-chevron" width="9" height="9" viewBox="0 0 24 24" fill="none" ' +
            'stroke="currentColor" stroke-width="2.5"><path d="M6 9l6 6 6-6"/></svg>';

        // Insert after the "Go" button; wait for it if the header isn't ready yet.
        function tryInsert() {
            const goBtn = document.getElementById('hxlite-room-go');
            if (!goBtn) return false;
            goBtn.parentNode.insertBefore(btn, goBtn.nextSibling);
            return true;
        }
        if (!tryInsert()) {
            const obs = new MutationObserver(() => { if (tryInsert()) obs.disconnect(); });
            obs.observe(document.body, { childList: true, subtree: true });
        }

        dropdown = document.createElement('div');
        dropdown.id = 'hxopt-dropdown';

        INFO.forEach(({ title, text }) => {
            const block = document.createElement('div');
            block.className = 'hxopt-info-block';

            const titleEl = document.createElement('div');
            titleEl.className   = 'hxopt-info-title';
            titleEl.textContent = title;

            const textEl = document.createElement('div');
            textEl.className   = 'hxopt-info-text';
            textEl.textContent = text;

            block.appendChild(titleEl);
            block.appendChild(textEl);
            dropdown.appendChild(block);
        });

        document.body.appendChild(dropdown);

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            dropOpen ? closeDropdown() : openDropdown();
        });

        document.addEventListener('click', (e) => {
            if (!dropOpen) return;
            if (!dropdown.contains(e.target) && !btn.contains(e.target)) closeDropdown();
        });

        window.addEventListener('resize', () => { if (dropOpen) positionDropdown(); });

        // Close the dropdown automatically when the header bar is hidden.
        function watchHeader(header) {
            const obs = new MutationObserver(() => {
                if (header.classList.contains('hx-hidden')) closeDropdown();
            });
            obs.observe(header, { attributes: true, attributeFilter: ['class'] });
        }

        const existingHeader = document.getElementById('hxlite-header');
        if (existingHeader) {
            watchHeader(existingHeader);
        } else {
            const obs = new MutationObserver(() => {
                const h = document.getElementById('hxlite-header');
                if (h) { obs.disconnect(); watchHeader(h); }
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }
    }

    window.showHaxOpt = () => openDropdown();

    if (document.body) buildUI();
    else document.addEventListener('DOMContentLoaded', buildUI);
})();
