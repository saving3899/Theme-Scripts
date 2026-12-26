// 테마에 스크립트를 묶어 두고, 테마가 바뀌면 알아서 켜고 끈다.
// 주기적으로 확인하는 타이머는 없다. 테마 이름이 바뀌는 순간에만 움직인다.

import { runs, start, stop, status, themeChanged, isRaw, hooks } from './runner.js';
import { initUI, josa, svg } from './ui.js';

// 이름을 바꿀 때 손댈 곳은 두 군데뿐이다.
//  1. manifest.json의 display_name — 확장 목록에 보이는 이름
//  2. 아래 KEY — 설정 저장 이름. 바꿀 때는 예전 값을 OLD_KEYS에 옮겨 적는다. 그러면 저장해 둔 스크립트가 새 이름으로 넘어온다.
// 폴더(저장소) 이름은 코드 어디에도 쓰지 않으므로 자유롭게 바꿔도 된다.
const KEY = 'themeScripts';
const OLD_KEYS = [];

const ctx = SillyTavern.getContext();
const pu = ctx.powerUserSettings;

for (const k of OLD_KEYS) {
    if (!(k in ctx.extensionSettings)) continue;
    ctx.extensionSettings[KEY] ??= ctx.extensionSettings[k];
    delete ctx.extensionSettings[k];
    ctx.saveSettingsDebounced();
}

/**
 * @typedef {object} Script
 * @property {string} id
 * @property {string} name
 * @property {boolean} on
 * @property {string[]} themes 묶을 테마 파일(실리태번에서는 테마 이름이 곧 파일 이름)
 * @property {string} [js]
 * @property {string} [css]
 * @property {boolean} [raw] 되돌릴 수 없는 스크립트인지 직접 정할 때
 * @property {object} [data] 스크립트가 저장한 설정값
 */

/** @type {{ on: boolean, onRawOff: 'ask'|'reload'|'none', scripts: Script[] }} */
export const cfg = ctx.extensionSettings[KEY] = Object.assign({ on: true, onRawOff: 'ask', scripts: [] }, ctx.extensionSettings[KEY]);

// 예전 저장값: '이름이 ○○로 시작하는 테마' 규칙을 지금 있는 테마 파일 목록으로 바꿔 둔다.
{
    const files = [...document.querySelectorAll('#themes option')].map(o => o.value).filter(Boolean);
    for (const s of cfg.scripts) {
        if (!s.prefix || !files.length) continue;
        s.themes = [...new Set([...(s.themes || []), ...files.filter(f => f.startsWith(s.prefix))])];
        delete s.prefix;
        ctx.saveSettingsDebounced();
    }
}

let theme = pu.theme;
let queued = false;

export const bound = (s, name) => !!name && !!s.themes?.includes(name);

/** 지금 테마와 설정에 맞게 스크립트를 켜고 끈다. 설정을 바꾼 뒤에도 부른다. */
export function sync() {
    const now = pu.theme, moved = now !== theme;
    theme = now;
    const want = new Set();
    if (cfg.on) for (const s of cfg.scripts) if (s.on && s.approved !== false && bound(s, now)) want.add(s.id);

    const left = [];
    const ids = [...runs.keys()];
    for (let i = ids.length; i--;) {
        if (want.has(ids[i])) continue;
        const name = runs.get(ids[i]).s.name;
        if (stop(ids[i])) left.push(name);
    }
    for (const s of cfg.scripts) {
        if (!want.has(s.id)) continue;
        if (runs.has(s.id)) moved && themeChanged(s.id, now);
        else start(s);
    }
    if (left.length) rawOff(left);
    hooks.change?.();
}

/** 코드나 CSS를 고친 뒤 다시 실행한다. */
export function restart(...ids) {
    const left = [];
    for (const id of ids) {
        const name = runs.get(id)?.s.name;
        if (stop(id)) left.push(name);
    }
    sync();
    if (left.length) rawOff(left, '다시 불러왔습니다.');
}

export { status, isRaw, runs, stop };

function queue() {
    if (queued) return;
    queued = true;
    // 실리태번이 테마를 다 적용한 직후, 화면을 그리기 전에 한 번만 실행한다.
    queueMicrotask(() => { queued = false; sync(); });
}

// 테마가 바뀌는 길(목록 선택, /theme 명령, 저장, 삭제)은 모두 power_user.theme에 값을 넣는다. 그 순간을 잡는다.
const d = Object.getOwnPropertyDescriptor(pu, 'theme');
if (!d || (d.configurable && 'value' in d)) {
    let v = pu.theme;
    Object.defineProperty(pu, 'theme', {
        enumerable: true, configurable: true,
        get: () => v,
        set(x) { const same = x === v; v = x; same || queue(); },
    });
}
// 위 방법을 못 쓰는 환경을 위한 대비. 테마 목록을 직접 바꿀 때만 불린다.
$('#themes').on('change', queue);

// 되돌릴 수 없는 스크립트가 꺼졌을 때
async function reload() {
    const { saveSettings } = await import('../../../../script.js');
    await saveSettings();
    location.reload();
}

function rawOff(names, did = '껐습니다.') {
    if (cfg.onRawOff === 'none') return;
    if (cfg.onRawOff === 'reload') return void reload();
    document.querySelector('.ths-note')?.remove();
    const note = document.createElement('div');
    note.className = 'ths-note';
    note.setAttribute('role', 'status');
    const who = `‘${names.join(', ')}’`;
    note.innerHTML = `<span class="ths-note-ic">${svg('redo', 15)}</span><div class="ths-note-t"><b></b><span>이 스크립트가 바꾼 화면은 새로고침해야 완전히 돌아옵니다.</span></div><div class="ths-note-b"><button type="button" class="ths-mb ths-pri">새로고침</button><button type="button" class="ths-mb">나중에</button></div>`;
    note.querySelector('b').textContent = `${who}${josa(names.at(-1), '을', '를')} ${did}`;
    const [yes, no] = note.querySelectorAll('button');
    yes.onclick = reload;
    no.onclick = () => note.remove();
    document.body.append(note);
}

sync();

initUI({ cfg, sync, restart, save: () => ctx.saveSettingsDebounced(), theme: () => pu.theme });
