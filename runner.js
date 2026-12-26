// 스크립트 실행기: 스크립트에 도구(tools)를 주고, 도구로 한 일을 기록했다가 끌 때 거꾸로 되돌린다.
// 꺼진 뒤에는 타이머·감시·이벤트가 하나도 남지 않는다.

const AsyncFunction = (async () => { }).constructor;
const NODE = 0, CSS = 1, MOVE = 2, ATTR = 3, CLS = 4, STYLE = 5, EVT = 6, ST = 7, OBS = 8, FN = 9;

/** 실행 중인 스크립트. id -> run (시작한 순서대로) */
export const runs = new Map();
/** 컴파일한 함수. 코드가 그대로면 다시 컴파일하지 않는다. id -> { src, fn } */
const compiled = new Map();
/** 도구 없이 화면을 바꾼 스크립트. 새로고침 전에는 다시 실행하지 않는다. id -> src */
const dirty = new Map();
/** 상태가 바뀌면(켜짐·꺼짐·오류) 부른다. 설정 창이 다시 그릴 때 쓴다. */
export const hooks = { change: null };
const changed = () => { try { hooks.change?.(); } catch (e) { console.warn(e); } };

/** 코드에 tools가 한 번도 안 나오면 되돌릴 수 없는 스크립트로 본다. CSS만 있으면 언제나 되돌릴 수 있다. */
export const isRaw = (s) => !!s.js?.trim() && (s.raw ?? !/\btools\b/.test(s.js));

const ref = (x) => new WeakRef(x);
const q = (x) => {
    const el = typeof x === 'string' ? document.querySelector(x) : x;
    if (!el) throw new Error(`대상을 찾지 못했습니다: ${x}`);
    return el;
};

// 원래 없던 class·style 속성이 빈 채로 남지 않게 한다.
const bare = (el, name, had) => { if (!had && !el.getAttribute(name)) el.removeAttribute(name); };

function undo(r) {
    const el = r.w?.deref();
    switch (r.k) {
        case NODE: case CSS: el?.remove(); break;
        case MOVE: {
            if (!el) break;
            const p = r.p?.deref(), n = r.n?.deref();
            p ? p.insertBefore(el, n && n.parentNode === p ? n : null) : el.remove();
            break;
        }
        case ATTR: if (el) r.v == null ? el.removeAttribute(r.a) : el.setAttribute(r.a, r.v); break;
        case CLS: if (el) { el.classList.remove(...r.a); bare(el, 'class', r.h); } break;
        case STYLE: if (el) { r.v ? el.style.setProperty(r.a, r.v, r.p) : el.style.removeProperty(r.a); bare(el, 'style', r.h); } break;
        case EVT: { const f = r.f.deref(); if (f) el?.removeEventListener(r.a, f, r.o); break; }
        case ST: SillyTavern.getContext().eventSource.removeListener(r.a, r.f); break;
        case OBS: r.o.deref()?.disconnect(); break;
        case FN: r.f(); break;
    }
}

function makeTools(run, s) {
    const led = run.led;
    const rec = (r) => {
        if (!run.live) throw new Error('꺼진 스크립트입니다.');
        led.add(r);
        // 사라진 요소(채팅을 바꿔 지워진 메시지 등)의 기록은 쌓이지 않게 가끔 걸러 낸다.
        if (led.size > run.cap) {
            for (const x of led) if (x.w && !x.w.deref()) led.delete(x);
            run.cap = Math.max(256, led.size * 2);
        }
        return r;
    };
    const off = (r) => () => { if (led.delete(r)) undo(r); };
    // 같은 요소의 같은 속성은 처음 값만 기억한다. 여러 번 바꿔도 기록은 하나.
    const once = (el, key, make) => {
        let m = run.keyed.get(el);
        if (!m) run.keyed.set(el, m = new Map());
        if (!m.has(key)) m.set(key, rec(make()));
        else if (!run.live) throw new Error('꺼진 스크립트입니다.');
    };
    const flush = () => {
        run.raf = 0;
        const fns = [...run.frames];
        run.frames.clear();
        // 하나가 오류를 내도 나머지는 그대로 실행한다
        for (const f of fns) { try { f(); } catch (e) { console.error(`[테마 스크립트] ${s.name}`, e); } }
    };

    return {
        /** 지금 테마 이름 */
        get theme() { return SillyTavern.getContext().powerUserSettings.theme; },
        /** 실리태번 컨텍스트 */
        get st() { return SillyTavern.getContext(); },

        /** 스타일을 넣는다. */
        css(text) {
            const el = document.createElement('style');
            el.textContent = text;
            rec({ k: CSS, w: ref(el) });
            document.head.append(el);
            return el;
        },
        /** 요소를 만들어(또는 받아서) 넣는다. */
        add(what, props, parent = document.body, before = null) {
            const el = typeof what === 'string' ? document.createElement(what) : what;
            if (props) for (const k in props) {
                const v = props[k];
                if (k === 'text') el.textContent = v;
                else if (k === 'html') el.innerHTML = v;
                else if (k === 'class') el.className = v;
                else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
                else if (k in el) el[k] = v;
                else el.setAttribute(k, v);
            }
            const p = q(parent);
            rec({ k: NODE, w: ref(el) });
            p.insertBefore(el, before);
            return el;
        },
        /** 이미 있는 요소를 다른 곳으로 옮긴다. 끌 때 원래 자리로 돌아간다. */
        move(target, parent, before = null) {
            const el = q(target), p = q(parent);
            rec({ k: MOVE, w: ref(el), p: el.parentNode && ref(el.parentNode), n: el.nextSibling && ref(el.nextSibling) });
            p.insertBefore(el, before);
            return el;
        },
        /** 속성을 바꾼다. value가 null이면 지운다. */
        attr(target, name, value) {
            const el = q(target);
            once(el, 'a' + name, () => ({ k: ATTR, w: ref(el), a: name, v: el.getAttribute(name) }));
            value == null ? el.removeAttribute(name) : el.setAttribute(name, value);
        },
        /** 클래스를 붙인다. 원래 있던 클래스는 건드리지 않는다. */
        cls(target, ...names) {
            const el = q(target);
            for (const n of names) {
                if (el.classList.contains(n)) continue;
                once(el, 'c' + n, () => ({ k: CLS, w: ref(el), a: [n], h: el.hasAttribute('class') }));
                el.classList.add(n);
            }
        },
        /** 인라인 스타일(또는 CSS 변수)을 바꾼다. value가 null이면 지운다. */
        style(target, prop, value, priority = '') {
            const el = q(target);
            once(el, 's' + prop, () => ({ k: STYLE, w: ref(el), a: prop, v: el.style.getPropertyValue(prop), p: el.style.getPropertyPriority(prop), h: el.hasAttribute('style') }));
            value == null ? el.style.removeProperty(prop) : el.style.setProperty(prop, value, priority);
        },
        /**
         * 이벤트를 듣는다. 돌려주는 함수를 부르면 먼저 끊을 수 있다.
         * on(요소, 'click', fn, 옵션) — 화면 이벤트
         * on('CHAT_CHANGED', fn) — 실리태번 이벤트
         */
        on(target, type, fn, opts) {
            if (typeof type === 'function') {
                const { eventSource, eventTypes } = SillyTavern.getContext();
                const ev = eventTypes[target] ?? target;
                const r = rec({ k: ST, a: ev, f: type });
                eventSource.on(ev, type);
                return off(r);
            }
            const el = q(target);
            // 함수는 요소가 붙잡고 있다. 여기서는 약하게만 기억해서, 사라진 요소가 기록 때문에 메모리에 남지 않게 한다.
            const r = rec({ k: EVT, w: ref(el), a: type, f: ref(fn), o: opts });
            el.addEventListener(type, fn, opts);
            return off(r);
        },
        /** 요소가 바뀌는지 지켜본다(MutationObserver). */
        watch(target, opts, fn) {
            const el = q(target), o = new MutationObserver(fn);
            const r = rec({ k: OBS, w: ref(el), o: ref(o) });
            o.observe(el, opts);
            return off(r);
        },
        /** 요소 크기가 바뀌는지 지켜본다(ResizeObserver). */
        resize(target, fn) {
            const el = q(target), o = new ResizeObserver(fn);
            const r = rec({ k: OBS, w: ref(el), o: ref(o) });
            o.observe(el);
            return off(r);
        },
        /** 타이머. repeat가 true면 되풀이한다. 돌려주는 함수로 취소한다. */
        timer(fn, ms, repeat = false) {
            if (!run.live) return () => { };   // 꺼진 뒤에 늦게 도착한 요청은 무시한다
            const t = { repeat, id: 0 };
            t.id = repeat ? setInterval(fn, ms) : setTimeout(() => { run.timers.delete(t); fn(); }, ms);
            run.timers.add(t);
            return () => { if (run.timers.delete(t)) repeat ? clearInterval(t.id) : clearTimeout(t.id); };
        },
        /** 다음 화면 갱신 때 한 번만 실행한다. 같은 함수를 여러 번 넘겨도 한 번만 돈다. */
        frame(fn) {
            if (!run.live) return;
            run.frames.add(fn);
            run.raf ||= requestAnimationFrame(flush);
        },
        /** 도구로 할 수 없는 일을 했을 때, 되돌리는 방법을 직접 등록한다. */
        undo(fn) { return off(rec({ k: FN, f: fn })); },
        /** 같은 스크립트에 묶인 다른 테마로 바뀔 때(라이트 ↔ 다크) 부른다. 스크립트는 다시 시작하지 않는다. */
        onTheme(fn) { run.themeFns.push(fn); },
        /** 실리태번 모듈을 불러온다. 경로는 실리태번 주소 기준. 예: load('scripts/personas.js') */
        load(path) { return import(new URL(path, document.baseURI).href); },
        /** 이 스크립트를 끄고(한 일을 모두 되돌리고) 처음부터 다시 실행한다. 시작할 때만 읽는 설정을 바꾼 뒤 쓴다. */
        restart() {
            if (!run.live) return;
            setTimeout(() => { if (runs.get(s.id) === run) { stop(s.id); start(s); } });
        },
        /** 스크립트의 설정 화면을 여는 함수를 알린다. 확장 창의 스크립트 카드에 톱니바퀴가 생긴다. */
        settings(fn) {
            run.settingsFn = fn;
            rec({ k: FN, f: () => { if (run.settingsFn === fn) run.settingsFn = null; } });
            changed();
        },
        /** 스크립트 설정값 읽기 */
        get(key, fallback) { return s.data?.[key] ?? fallback; },
        /** 스크립트 설정값 저장 */
        set(key, value) {
            (s.data ??= {})[key] = value;
            SillyTavern.getContext().saveSettingsDebounced();
        },
    };
}

/** 스크립트를 켠다. 첫 await 전까지는 바로 실행되므로 화면이 깜빡이지 않는다. */
export function start(s) {
    if (runs.has(s.id)) return;
    const run = { s, live: true, raw: isRaw(s), error: null, led: new Set(), keyed: new WeakMap(), timers: new Set(), frames: new Set(), raf: 0, themeFns: [], cap: 256 };
    runs.set(s.id, run);
    const fail = (e) => {
        if (!run.live) return;
        console.error(`[테마 스크립트] ${s.name}`, e);
        revert(run);    // 목록에는 '오류'로 남기고, 늦게 끝난 작업이 화면을 다시 바꾸지 못하게 꺼진 채로 둔다.
        run.error = String(e?.message ?? e);
        changed();
    };
    try {
        const tools = makeTools(run, s);
        if (s.css) tools.css(s.css);
        if (!s.js || dirty.get(s.id) === s.js) return;
        let c = compiled.get(s.id);
        if (c?.src !== s.js) compiled.set(s.id, c = { src: s.js, fn: new AsyncFunction('tools', `${s.js}\n//# sourceURL=theme-script/${encodeURIComponent(s.name || s.id)}.js`) });
        if (run.raw) dirty.set(s.id, s.js);
        c.fn(tools).catch(fail);
    } catch (e) {
        fail(e);
    }
}

function revert(run) {
    run.live = false;
    for (const t of run.timers) t.repeat ? clearInterval(t.id) : clearTimeout(t.id);
    run.timers.clear();
    if (run.raf) cancelAnimationFrame(run.raf);
    run.raf = 0;
    run.frames.clear();
    run.themeFns.length = 0;
    const a = [...run.led];
    run.led.clear();
    for (let i = a.length; i--;) {
        try { undo(a[i]); } catch (e) { console.warn('[테마 스크립트] 되돌리기 실패', e); }
    }
}

/** 스크립트를 끄고, 도구로 한 일을 모두 되돌린다. 되돌릴 수 없는 일을 한 스크립트였으면 true. */
export function stop(id) {
    const run = runs.get(id);
    if (!run) return false;
    runs.delete(id);
    revert(run);
    return dirty.has(id);
}

/** 테마만 바뀌고 스크립트는 그대로일 때 알린다. */
export function themeChanged(id, theme) {
    const run = runs.get(id);
    if (!run) return;
    // 하나가 오류를 내도 나머지 스크립트는 그대로 켜고 끈다
    for (const f of run.themeFns) { try { f(theme); } catch (e) { console.error(`[테마 스크립트] ${run.s.name}`, e); } }
}

/** 설정 화면에 보여 줄 상태 */
export function status(s) {
    const run = runs.get(s.id);
    if (!run) return { state: 'off', raw: isRaw(s) };
    if (run.error) return { state: 'error', error: run.error, raw: run.raw };
    const n = { node: 0, css: 0, change: 0, event: 0, watch: 0, timer: run.timers.size + (run.raf ? 1 : 0) };
    for (const r of run.led) {
        if (r.w && !r.w.deref()) continue;
        if (r.k === NODE || r.k === MOVE) n.node++;
        else if (r.k === CSS) n.css++;
        else if (r.k === EVT || r.k === ST) n.event++;
        else if (r.k === OBS) n.watch++;
        else n.change++;
    }
    return { state: 'run', raw: run.raw, counts: n, settings: run.settingsFn };
}
