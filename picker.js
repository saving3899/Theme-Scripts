// 테마 고르는 창: 검색과 즐겨찾기. 테마 줄의 돋보기와 스크립트 편집의 '테마 추가'가 함께 쓴다.
// 창은 열 때만 만들고, 글자를 칠 때는 이미 만든 줄을 보이거나 숨기기만 한다.

import { svg, esc, dialog, head } from './ui.js';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const flat = (t) => t.normalize('NFC').toLowerCase().replace(/\s+/g, '');
const cho = (t) => t.replace(/[가-힣]/g, (c) => CHO[Math.floor((c.charCodeAt(0) - 0xac00) / 588)]);

export const themeNames = () => [...document.querySelectorAll('#themes option')].map((o) => o.value).filter(Boolean);

let api = null;     // { cfg, save, theme }
let box = null;     // 즐겨찾기 단추를 담는 칸

export function initPicker(a) {
    api = a;
    api.cfg.fav ??= [];
    const sel = document.getElementById('themes');
    if (!sel || document.getElementById('ths-find')) return;
    const b = document.createElement('div');
    b.id = 'ths-find';
    b.className = 'menu_button margin0';
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.title = b.ariaLabel = '테마 검색';
    b.innerHTML = svg('find', 15);
    b.addEventListener('click', openThemes);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openThemes(); } });
    sel.after(b);
    box = document.createElement('div');
    box.id = 'ths-favs';
    box.addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) applyTheme(t.dataset.name); });
    sel.parentElement.after(box);
    // 테마를 새로 넣거나 지우면 단추도 맞춘다
    new MutationObserver(drawFavs).observe(sel, { childList: true });
    drawFavs();
}

/** 즐겨찾기 단추. 없는 테마는 빼고 그린다(다시 넣으면 돌아온다). */
export function drawFavs() {
    if (!box) return;
    const have = new Set(themeNames()), now = api.theme();
    const html = api.cfg.fav.filter((n) => have.has(n)).map((n) => `<button type="button" class="ths-fav" data-name="${esc(n)}" title="${esc(n)}" aria-pressed="${n === now}">${esc(n)}</button>`).join('');
    box.hidden = !html;
    if (box.dataset.now === now && box.innerHTML === html) return;
    const back = box.contains(document.activeElement) ? document.activeElement.dataset.name : null;
    box.innerHTML = html;
    box.dataset.now = now;
    if (back != null) box.querySelector(`[data-name="${CSS.escape(back)}"]`)?.focus({ preventScroll: true });
}

// 실리태번의 목록에서 직접 고른 것과 똑같이 처리되게 한다
function applyTheme(name) {
    const sel = document.getElementById('themes');
    if (!sel || name === api.theme()) return;
    sel.value = name;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function openThemes() {
    const { cfg } = api;
    openPicker({
        title: '테마 고르기',
        on: (n) => n === api.theme(),
        first: new Set(cfg.fav),
        star: (n) => {
            const i = cfg.fav.indexOf(n);
            i < 0 ? cfg.fav.push(n) : cfg.fav.splice(i, 1);
            api.save();
            drawFavs();
        },
        pick: applyTheme,
        back: document.getElementById('ths-find'),
    });
}

/**
 * @param {object} o
 * @param {string} o.title
 * @param {(name: string) => boolean} o.on 고른 테마인지
 * @param {Set<string>} [o.first] 맨 위에 둘 테마(즐겨찾기)
 * @param {(name: string) => void} [o.star] 별을 눌렀을 때. 없으면 별을 그리지 않고 여러 개를 고르는 창이 된다
 * @param {(name: string) => void} o.pick
 * @param {HTMLElement} [o.back] 닫은 뒤 돌아갈 곳
 */
export function openPicker({ title, on, first = new Set(), star, pick, back }) {
    const all = themeNames(), names = [...all.filter((n) => first.has(n)), ...all.filter((n) => !first.has(n))];
    const d = dialog('ths-pick', title);
    d.innerHTML = `${head('find', title, `테마 ${all.length}`)}
<div class="ths-find"><span>${svg('find', 15)}</span><input type="text" class="ths-in" placeholder="테마 이름 검색" aria-label="테마 이름 검색" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="${star ? 'go' : 'done'}"></div>
<div class="ths-rows">${names.map((n, i) => `<div class="ths-row"><button type="button" class="ths-row-b" data-i="${i}" aria-pressed="${on(n)}"><span>${esc(n)}</span>${svg('check', 15)}</button>${star ? `<button type="button" class="ths-ib ths-star" data-i="${i}" aria-pressed="${first.has(n)}" aria-label="${esc(n)} 즐겨찾기" title="즐겨찾기">${svg('star', 16)}</button>` : ''}</div>`).join('')}<p class="ths-hlp" hidden>맞는 테마가 없습니다.</p></div>
${star ? '' : '<div class="ths-btns"><button type="button" class="ths-mb ths-pri" data-done>완료</button></div>'}`;
    const input = d.querySelector('input'), rows = [...d.querySelectorAll('.ths-row')], none = d.querySelector('.ths-rows > p');
    const keys = names.map((n) => { const f = flat(n); return [f, cho(f)]; });
    const shown = () => rows.filter((r) => !r.hidden).map((r) => r.firstElementChild);
    const close = () => { d.remove(); (typeof back === 'function' ? back() : back)?.focus(); };
    const choose = (b) => {
        pick(names[b.dataset.i]);
        if (star) return close();
        b.setAttribute('aria-pressed', String(on(names[b.dataset.i])));
    };
    input.addEventListener('input', () => {
        const words = input.value.split(/\s+/).map(flat).filter(Boolean);
        let n = 0;
        keys.forEach(([f, c], i) => { const ok = words.every((w) => f.includes(w) || c.includes(w)); rows[i].hidden = !ok; n += ok; });
        none.hidden = n > 0;
        none.parentElement.scrollTop = 0;
    });
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.addEventListener('close', close);
    d.addEventListener('click', (e) => {
        if (e.target.closest('.ths-x, [data-done]')) return close();
        const s = e.target.closest('.ths-star'), b = e.target.closest('.ths-row-b');
        if (s) { star(names[s.dataset.i]); s.setAttribute('aria-pressed', String(s.getAttribute('aria-pressed') !== 'true')); }
        else if (b) choose(b);
    });
    // 위아래 화살표로 옮겨 다니고, 검색칸에서 엔터를 누르면 맨 위의 것을 고른다
    d.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        const list = shown(), at = list.indexOf(e.target);
        if (e.key === 'ArrowDown') (list[at + 1] ?? list.at(-1))?.focus();
        else if (e.key === 'ArrowUp') (at > 0 ? list[at - 1] : input).focus();
        else if (e.key === 'Enter' && e.target === input) { if (input.value.trim() && list[0]) choose(list[0]); }
        else return;
        e.preventDefault();
        e.stopPropagation();
    });
    d.showModal();
    input.focus();
    d.querySelector('.ths-row-b[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
}
