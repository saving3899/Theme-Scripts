// 설정 창: 사용자 설정 패널의 테마 고르는 줄에 단추를 달고, 누르면 스크립트 목록 창을 연다.
// 창은 열 때만 만들고, 닫으면 지운다. 열려 있지 않을 때는 아무 일도 하지 않는다.

import { runs, status, isRaw, hooks } from './runner.js';
import { initPicker, openPicker, drawFavs, themeNames } from './picker.js';

const ICON = {
    code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13 5l-2 14',
    x: 'M6 6l12 12M18 6L6 18',
    gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    pencil: 'M4 20h4L19 9l-4-4L4 16z',
    plus: 'M12 5v14M5 12h14',
    imp: 'M12 3v11M8 10l4 4 4-4M5 19h14',
    exp: 'M12 14V3M8 7l4-4 4 4M5 19h14',
    check: 'M5 12l5 5 9-10',
    redo: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
    trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
    expand: 'M4 10V4h6M20 14v6h-6M4 4l7 7M20 20l-7-7',
    find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3L20 20',
    star: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
    shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
};
export const svg = (k, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 받침이 있으면 a, 없으면 b (이름 뒤 조사) */
export const josa = (word, a, b) => {
    const c = String(word).trim().slice(-1).charCodeAt(0);
    return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? a : b) : b;
};
const STATE = { run: '실행 중', error: '오류', wait: '대기', off: '꺼 둠', ask: '허락 필요' };
const ON_RAW_OFF = [['ask', '새로고침할지 물어보기'], ['reload', '바로 새로고침'], ['none', '아무것도 하지 않기']];
const newId = () => 'ts-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let api = null;          // { cfg, sync, restart, save, theme }
let win = null;          // 목록 창
let edit = null;         // 편집 창 { dlg, s, draft, tab }

export function initUI(a) {
    api = a;
    hooks.change = () => { if (win) drawList(); if (edit) drawStatus(); updateButton(); drawFavs(); };
    placeButton();
    initPicker(a);
}

// ---------- 테마 줄의 단추 ----------
function placeButton() {
    const row = document.getElementById('themes')?.parentElement;
    if (!row || document.getElementById('ths-open')) return;
    const b = document.createElement('div');
    b.id = 'ths-open';
    b.className = 'menu_button margin0';
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.title = '테마 스크립트';
    b.innerHTML = `${svg('code', 14)}<span>테마 스크립트</span><b class="ths-open-n"></b>`;
    b.addEventListener('click', openList);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    row.append(b);
    updateButton();
}
function updateButton() {
    const n = document.querySelector('#ths-open .ths-open-n');
    if (n) n.textContent = runs.size ? String(runs.size) : '';
}

// ---------- 공통 ----------
export function dialog(cls, label) {
    const d = document.createElement('dialog');
    d.className = 'ths-win ' + cls;
    d.setAttribute('aria-label', label);
    document.body.append(d);
    // 실리태번은 패널 바깥을 누르면 열려 있던 패널을 닫는다. 이 창을 누른 것은 바깥을 누른 것이 아니므로 알리지 않는다
    for (const t of ['mousedown', 'touchstart']) d.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    // 바깥(배경막)을 누르면 닫는다. 누른 곳과 뗀 곳이 모두 바깥일 때만.
    let down = null;
    d.addEventListener('pointerdown', (e) => { down = e.target; });
    d.addEventListener('click', (e) => { if (e.target === d && down === d) d.dispatchEvent(new Event('cancel', { cancelable: true })); });
    return d;
}
export const head = (icon, title, sub = '') => `<div class="ths-hd"><span class="ths-hd-ic">${svg(icon)}</span><b>${title}</b><small>${sub}</small><button type="button" class="ths-ib ths-x" aria-label="닫기" title="닫기">${svg('x', 13)}</button></div>`;

function stateOf(s) {
    if (s.on && s.approved === false) return 'ask';
    if (!s.on) return 'off';
    const st = status(s);
    if (st.state === 'error') return 'error';
    return runs.has(s.id) ? 'run' : 'wait';
}
function revertChip(s) {
    return isRaw(s)
        ? `<span class="ths-st ths-out">${svg('redo', 11)}되돌리려면 새로고침</span>`
        : `<span class="ths-st ths-out">${svg('check', 11)}끄면 모두 되돌림</span>`;
}
function themeChips(s) {
    const have = new Set(themeNames());
    const c = (s.themes || []).map(t => have.has(t) ? `<span class="ths-chp">${esc(t)}</span>` : `<span class="ths-chp ths-miss" title="이 테마 파일이 없습니다">${esc(t)}</span>`);
    if (!c.length) c.push('<span class="ths-chp ths-none">묶은 테마 없음</span>');
    return c.join('');
}
function download(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const exportable = (s) => ({ id: s.id, name: s.name, themes: s.themes || [], js: s.js || '', css: s.css || '', ...(s.raw != null ? { raw: s.raw } : {}) });
// 실리태번 확인 창은 받은 글을 HTML로 넣는다. 가져온 파일의 이름이 태그로 실행되지 않게 글자로 바꿔 넘긴다.
async function confirm(text) {
    const { callGenericPopup, POPUP_TYPE, POPUP_RESULT } = SillyTavern.getContext();
    return (await callGenericPopup(esc(text).replace(/\n/g, '<br>'), POPUP_TYPE.CONFIRM)) === POPUP_RESULT.AFFIRMATIVE;
}

// ---------- 목록 창 ----------
function openList() {
    if (win) return win.focus();
    win = dialog('ths-list', '테마 스크립트');
    win.addEventListener('cancel', (e) => { e.preventDefault(); closeList(); });
    win.addEventListener('close', closeList);
    win.addEventListener('click', onListClick);
    win.addEventListener('change', onListChange);
    drawList();
    win.showModal();
    win.querySelector('.ths-x').focus();
}
function closeList() {
    win?.remove();
    win = null;
    document.getElementById('ths-open')?.focus();
}
function drawList() {
    const { cfg } = api, now = api.theme();
    const n = runs.size, focus = document.activeElement?.closest?.('[data-act]'), top = win.querySelector('.ths-bd')?.scrollTop;
    const key = focus && win.contains(focus) ? `[data-act="${focus.dataset.act}"]${focus.dataset.id ? `[data-id="${CSS.escape(focus.dataset.id)}"]` : ''}` : null;
    const cards = cfg.scripts.map((s) => {
        const st = stateOf(s), st2 = status(s), sid = esc(s.id);
        return `<div class="ths-card ths-${st}">
<div class="ths-card-top"><button type="button" class="ths-sw" role="switch" aria-checked="${!!s.on}" aria-label="${esc(s.name)} 켜기" data-act="on" data-id="${sid}"></button><b title="${esc(s.name)}">${esc(s.name || '이름 없음')}</b><span class="ths-st ths-${st}"${st === 'error' ? ` title="${esc(st2.error)}"` : ''}>${STATE[st]}</span>${st === 'run' && st2.settings ? `<button type="button" class="ths-ib" data-act="cfg" data-id="${sid}" aria-label="${esc(s.name)} 설정" title="설정">${svg('gear', 14)}</button>` : ''}<button type="button" class="ths-ib" data-act="edit" data-id="${sid}" aria-label="${esc(s.name)} 편집" title="편집">${svg('pencil', 14)}</button></div>
<div class="ths-card-tags">${themeChips(s)}${revertChip(s)}</div></div>`;
    }).join('');
    win.innerHTML = `${head('code', '테마 스크립트', `스크립트 ${cfg.scripts.length}`)}
<div class="ths-bd">
<label class="ths-ck"><input type="checkbox" data-act="auto"${cfg.on ? ' checked' : ''}><span>테마에 맞춰 스크립트를 자동으로 켜고 끄기</span></label>
<div class="ths-now"><span class="ths-lbl">지금 테마</span><span class="ths-chp" title="${esc(now)}"><span>${esc(now || '없음')}</span></span><span class="ths-st${n ? ' ths-run' : ''}">${n ? `스크립트 ${n}개 실행 중` : '실행 중인 스크립트 없음'}</span></div>
<div class="ths-cap">스크립트 ${cfg.scripts.length}</div>
${cards || '<p class="ths-hlp ths-empty">아직 스크립트가 없습니다. 테마와 함께 받은 스크립트 파일을 가져오기로 넣으세요.</p>'}
<div class="ths-btns"><button type="button" class="ths-mb ths-pri" data-act="new">${svg('plus', 13)}새 스크립트</button><button type="button" class="ths-mb" data-act="import">${svg('imp', 13)}가져오기</button><button type="button" class="ths-mb" data-act="exportAll"${cfg.scripts.length ? '' : ' disabled'}>${svg('exp', 13)}모두 내보내기</button></div>
<label class="ths-fldc"><span class="ths-lbl">되돌릴 수 없는 스크립트가 꺼질 때</span><select class="ths-sel" data-act="rawOff">${ON_RAW_OFF.map(([v, t]) => `<option value="${v}"${cfg.onRawOff === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<p class="ths-hlp">스크립트는 실리태번 안에서 무엇이든 할 수 있습니다. 믿을 수 있는 곳에서 받은 것만 가져오세요. 가져온 스크립트는 처음 한 번 허락해야 실행됩니다.</p>
</div>`;
    if (top) win.querySelector('.ths-bd').scrollTop = top;   // 다시 그려도 보던 자리 그대로
    (key && win.querySelector(key))?.focus({ preventScroll: true });
}
const byId = (id) => api.cfg.scripts.find(s => s.id === id);
async function onListClick(e) {
    if (e.target.closest('.ths-x')) return closeList();
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const s = byId(b.dataset.id);
    switch (b.dataset.act) {
        case 'on': {
            if (!s.on && s.approved === false && !await confirm(`‘${s.name}’ 스크립트를 실행할까요?\n스크립트는 실리태번 안에서 무엇이든 할 수 있습니다. 믿을 수 있는 곳에서 받은 것만 켜세요.`)) return;
            s.on = !s.on;
            if (s.on) delete s.approved;
            api.save();
            api.sync();
            drawList();
            return;
        }
        case 'cfg': return void status(s).settings?.();
        case 'edit': return openEdit(s);
        case 'new': {
            const t = api.theme();
            const n = { id: newId(), name: '새 스크립트', on: true, themes: t ? [t] : [], js: '', css: '' };
            api.cfg.scripts.push(n);
            api.save();
            drawList();
            return openEdit(n, true);
        }
        case 'import': return pickFile();
        case 'exportAll': return download('theme-scripts', { scripts: api.cfg.scripts.map(exportable) });
    }
}
function onListChange(e) {
    const t = e.target;
    if (t.dataset.act === 'auto') { api.cfg.on = t.checked; api.save(); api.sync(); }
    if (t.dataset.act === 'rawOff') { api.cfg.onRawOff = t.value; api.save(); }
}

// ---------- 가져오기 ----------
function pickFile() {
    const f = document.createElement('input');
    f.type = 'file';
    f.accept = '.json,application/json';
    f.multiple = true;
    f.addEventListener('change', async () => {
        for (const file of f.files) {
            try { await importData(JSON.parse(await file.text()), file.name); }
            catch (err) { toastr.error(`${file.name}: ${err.message}`, '가져오지 못했습니다'); }
        }
    });
    f.click();
}
export async function importData(data, fileName) {
    const list = Array.isArray(data) ? data : Array.isArray(data?.scripts) ? data.scripts : [data];
    const ok = list.filter(x => x && typeof x === 'object' && (typeof x.js === 'string' || typeof x.css === 'string'));
    if (!ok.length) throw new Error('스크립트가 들어 있지 않은 파일입니다.');
    let added = 0;
    const replaced = [];
    for (const x of ok) {
        const item = { name: String(x.name || fileName.replace(/\.json$/i, '')), themes: Array.isArray(x.themes) ? x.themes.map(String) : [], js: String(x.js || ''), css: String(x.css || ''), ...(typeof x.raw === 'boolean' ? { raw: x.raw } : {}) };
        const old = x.id && byId(x.id);
        if (old) {
            if (!await confirm(`이미 있는 ‘${old.name}’ 스크립트를 이 파일의 내용으로 바꿀까요?\n켜고 끈 상태와 저장된 설정값은 그대로 둡니다.`)) continue;
            Object.assign(old, item);
            delete old.prefix;
            if (!item.raw && 'raw' in old && !('raw' in x)) delete old.raw;
            replaced.push(old.id);
        } else {
            api.cfg.scripts.push({ id: x.id ? String(x.id) : newId(), on: false, approved: false, ...item });
            added++;
        }
    }
    api.save();
    api.restart(...replaced);
    if (win) drawList();
    if (added) toastr.success(`${added}개를 가져왔습니다. 켜면 실행할지 한 번 묻습니다.`);
    if (replaced.length) toastr.success(`${replaced.length}개를 새 내용으로 바꿨습니다.`);
}

// ---------- 편집 창 ----------
function openEdit(s, fresh = false) {
    if (edit) return;
    const dlg = dialog('ths-edit', '스크립트 편집');
    edit = { dlg, s, tab: 'js', draft: { name: s.name, themes: [...(s.themes || [])], js: s.js || '', css: s.css || '' } };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeEdit(); });
    // Esc를 거듭 누르면 브라우저가 묻지 않고 창을 닫는다. 저장하지 않은 내용이 있으면 다시 열어 둔다.
    dlg.addEventListener('close', () => { if (edit?.dlg === dlg) dirty() ? dlg.showModal() : closeEdit(true); });
    dlg.addEventListener('click', onEditClick);
    dlg.addEventListener('input', onEditInput);
    dlg.addEventListener('change', onEditInput);
    drawEdit();
    dlg.showModal();
    (fresh ? dlg.querySelector('[data-f="name"]') : dlg.querySelector('.ths-x')).focus();
    if (fresh) dlg.querySelector('[data-f="name"]').select();
}
const dirty = () => {
    const { s, draft: d } = edit;
    return d.name !== s.name || d.js !== (s.js || '') || d.css !== (s.css || '') || d.themes.join('\n') !== (s.themes || []).join('\n');
};
async function closeEdit(force = false) {
    if (!edit) return;
    if (!force && dirty() && !await confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 닫을까요?')) return;
    const from = edit.s.id;
    edit.dlg.remove();
    edit = null;
    win?.querySelector(`[data-act="edit"][data-id="${CSS.escape(from)}"]`)?.focus();
}
function drawThemes() {
    const box = edit.dlg.querySelector('.ths-themes');
    const have = new Set(themeNames());
    box.innerHTML = `${edit.draft.themes.map((t, i) => `<span class="ths-chp ths-tag${have.has(t) ? '' : ' ths-miss'}"${have.has(t) ? '' : ' title="이 테마 파일이 없습니다"'}>${esc(t)}<button type="button" data-act="untheme" data-i="${i}" aria-label="${esc(t)} 빼기" title="빼기">${svg('x', 10)}</button></span>`).join('')}<button type="button" class="ths-mb" data-act="addTheme">${svg('plus', 13)}테마 추가</button>`;
}
function drawEdit() {
    const { dlg, draft: d, tab } = edit;
    dlg.innerHTML = `${head('code', '스크립트 편집')}
<div class="ths-bd">
<label class="ths-fldc"><span class="ths-lbl">이름</span><input class="ths-in" data-f="name" value="${esc(d.name)}" autocomplete="off"></label>
<div class="ths-cap">묶을 테마</div>
<div class="ths-themes"></div>
<p class="ths-hlp">묶은 테마를 고르면 켜지고, 다른 테마로 바꾸면 꺼집니다.</p>
<div class="ths-codebar"><span class="ths-cap">코드</span><div class="ths-seg" role="tablist" aria-label="코드 종류"><button type="button" role="tab" data-act="tab" data-t="js" aria-selected="${tab === 'js'}">JS</button><button type="button" role="tab" data-act="tab" data-t="css" aria-selected="${tab === 'css'}">CSS</button></div><button type="button" class="ths-ib ths-s" data-act="max" aria-label="코드 칸 크게 보기" title="크게 보기">${svg(dlg.classList.contains('ths-max') ? 'shrink' : 'expand', 13)}</button></div>
<textarea class="ths-code" data-f="code" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${tab === 'js' ? 'JS' : 'CSS'} 코드"></textarea>
<div class="ths-stat"></div>
<div class="ths-btns"><button type="button" class="ths-mb ths-pri" data-act="save">저장</button><button type="button" class="ths-mb" data-act="rerun">${svg('redo', 13)}다시 실행</button><button type="button" class="ths-mb" data-act="export">${svg('exp', 13)}내보내기</button><button type="button" class="ths-ib ths-del" data-act="del" aria-label="스크립트 지우기" title="지우기">${svg('trash', 14)}</button></div>
</div>`;
    dlg.querySelector('.ths-code').value = d[tab];
    drawThemes();
    drawStatus();
}
function drawStatus() {
    const box = edit?.dlg.querySelector('.ths-stat');
    if (!box) return;
    const s = edit.s, st = stateOf(s), x = status(s), c = x.counts;
    const nums = st === 'run' && c ? `요소 ${c.node} · 스타일 ${c.css} · 이벤트 ${c.event} · 감시 ${c.watch} · 타이머 ${c.timer}`
        : st === 'error' ? esc(x.error) : st === 'wait' ? '묶은 테마를 고르면 실행됩니다' : st === 'ask' ? '켜면 실행할지 한 번 묻습니다' : '꺼 두었습니다';
    box.innerHTML = `<span class="ths-st ths-${st}">${STATE[st]}</span><span class="ths-num">${nums}</span>${revertChip(s)}`;
}
function onEditInput(e) {
    const t = e.target, d = edit.draft;
    switch (t.dataset.f) {
        case 'name': d.name = t.value; break;
        case 'code': d[edit.tab] = t.value; break;
    }
}
async function onEditClick(e) {
    if (e.target.closest('.ths-x')) return closeEdit();
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const { s, draft: d } = edit;
    switch (b.dataset.act) {
        case 'untheme':
            d.themes.splice(+b.dataset.i, 1);
            drawThemes();
            edit.dlg.querySelector('[data-act="addTheme"]').focus();
            return;
        case 'addTheme':
            return openPicker({
                title: '묶을 테마 고르기',
                on: (n) => d.themes.includes(n),
                first: new Set(d.themes),
                pick: (n) => { const i = d.themes.indexOf(n); i < 0 ? d.themes.push(n) : d.themes.splice(i, 1); drawThemes(); },
                back: () => edit?.dlg.querySelector('[data-act="addTheme"]'),
            });
        case 'tab':
            edit.tab = b.dataset.t;
            for (const x of edit.dlg.querySelectorAll('[data-act="tab"]')) x.setAttribute('aria-selected', String(x === b));
            Object.assign(edit.dlg.querySelector('.ths-code'), { value: d[edit.tab] }).setAttribute('aria-label', edit.tab === 'js' ? 'JS 코드' : 'CSS 코드');
            return;
        case 'max': {
            const on = edit.dlg.classList.toggle('ths-max');
            b.innerHTML = svg(on ? 'shrink' : 'expand', 13);
            b.title = b.ariaLabel = on ? '코드 칸 원래대로' : '코드 칸 크게 보기';
            return;
        }
        case 'save': {
            Object.assign(s, { name: d.name.trim() || '이름 없음', themes: [...d.themes], js: d.js, css: d.css });
            delete s.prefix;
            d.name = s.name;
            api.save();
            api.restart(s.id);
            if (win) drawList();
            drawStatus();
            toastr.success('저장했습니다.');
            return;
        }
        case 'rerun': api.restart(s.id); drawStatus(); return;
        case 'export': return download(s.name || 'theme-script', exportable(s));
        case 'del': {
            if (!await confirm(`‘${s.name}’ 스크립트를 지울까요? 지운 뒤에는 되살릴 수 없습니다.`)) return;
            const i = api.cfg.scripts.indexOf(s);
            if (i >= 0) api.cfg.scripts.splice(i, 1);
            api.save();
            api.sync();
            await closeEdit(true);
            if (win) drawList();
        }
    }
}
