// BridgeSketch 3D · 0.10.0: options of a project (options.mjs): the bar above the parameters, the curtain between two
// options in the 3D view and the table of their differences. The rendering of both sides is in app.mjs (paintSides).
import { clearance, isTruss, totalLength } from './geometry.mjs';
import { MAX_OPTIONS, activeOption, addOption, differences, optionConfig, optionIds, optionName, removeOption, switchOption } from './options.mjs';
import { rolesOf } from './twin.mjs';

const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const number = (v, digits) => v.toLocaleString('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Quantities worked out from the configuration (the volumes come from the 3D model).
export const quantities = c => ({
  spans: c.spans.map(s => s.length).join(' + ') + ' m',
  length: totalLength(c),
  longest: Math.max(...c.spans.map(s => s.length)),
  area: totalLength(c) * c.width,
  depth: isTruss(c) ? c.trussHeight : c.material === 'slab' ? c.slabDepth : c.depth,
  clearance: Math.min(...c.spans.map((_, i) => clearance(c, i))),
});

// comparing: () => { id, split } or null; setComparing(id or null); setSplit(0–1); volumes: () => [left, right].
export function createOptions({ $, getConfig, update, notify, comparing, setComparing, setSplit, volumes }) {
  const form = $('parameters'),
    line = $('compare-line'),
    label = (c, id) => optionName(c, id);

  // Name and value of a setting, as written in the form.
  const field = key => form.elements[key],
    textOf = el => {
      const copy = el.closest('label')?.cloneNode(true);
      if (copy?.dataset.title) return copy.dataset.title; // 0.11.0: tower and pier fields share their short labels
      if (!copy) return el.getAttribute('aria-label');
      copy.querySelectorAll('input, select, small, output').forEach(o => o.remove());
      return copy.textContent.replace(/\s+/g, ' ').trim();
    },
    titleOf = key => {
      const el = field(key),
        text = el?.nodeType ? textOf(el) : '';
      return text || key.replace(/([A-Z])/g, ' $1').replace(/^./, ch => ch.toUpperCase()).toLowerCase().replace(/^./, ch => ch.toUpperCase());
    },
    valueOf = (key, v) => {
      if (typeof v === 'boolean') return v ? 'Yes' : 'No';
      const el = field(key);
      if (el?.nodeType && el.options) return [...el.options].find(o => o.value === String(v))?.textContent.trim() ?? String(v);
      return typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : v && typeof v === 'object' ? 'Yes' : String(v ?? '–');
    };

  /* ---- option bar ---- */
  function refresh() {
    const c = getConfig(),
      ids = optionIds(c),
      active = activeOption(c),
      many = ids.length > 1,
      focused = $('option-chips').contains(document.activeElement);
    $('option-chips').innerHTML = ids
      .map(id => `<button type="button" role="radio" data-option="${id}" aria-checked="${id === active}" tabindex="${id === active ? 0 : -1}" title="${esc(`Edit option ${id}: ${label(c, id)}`)}"><b>${id}</b><span>${esc(label(c, id))}</span></button>`)
      .join('');
    $('option-add').disabled = ids.length >= MAX_OPTIONS;
    $('option-add').title = ids.length >= MAX_OPTIONS ? 'Four options at most' : 'Add an option: a copy of the one being edited, on the same site';
    $('option-add').textContent = many ? '+' : '+ Option';
    $('option-add').setAttribute('aria-label', 'Add an option');
    $('option-remove').hidden = $('option-compare').hidden = !many;
    if (focused) $('option-chips').querySelector(`[data-option="${active}"]`)?.focus();
    refreshComparison();
  }
  const run = async (next, message) => {
    try {
      await update(next, { refresh: true });
      if (message) notify(message);
    } catch (e) {
      notify(e.message, true);
    }
  };
  const edit = id => id !== activeOption(getConfig()) && run(switchOption(getConfig(), id));
  $('option-chips').addEventListener('click', e => {
    const b = e.target.closest('[data-option]');
    if (b) edit(Number(b.dataset.option));
  });
  $('option-chips').addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key],
      chips = [...$('option-chips').querySelectorAll('[data-option]')],
      k = chips.indexOf(document.activeElement);
    if (!step || k < 0) return;
    e.preventDefault();
    const next = chips[(k + step + chips.length) % chips.length];
    next.focus();
    edit(Number(next.dataset.option));
  });
  $('option-add').onclick = () => {
    const c = getConfig(),
      next = addOption(c);
    if (next) run(next, `Option ${activeOption(next)} added: a copy of option ${activeOption(c)}. The parameters now change option ${activeOption(next)} only.`);
  };
  $('option-remove').onclick = () => {
    const c = getConfig();
    run(removeOption(c, activeOption(c)), `Option ${activeOption(c)} deleted. Undo brings it back.`);
  };
  $('option-compare').onclick = () => {
    const c = getConfig();
    setComparing(comparing() ? null : optionIds(c).find(id => id !== activeOption(c)));
  };

  /* ---- comparison ---- */
  function table() {
    const c = getConfig(),
      other = comparing().id,
      pair = [optionConfig(c, activeOption(c)), optionConfig(c, other)],
      q = pair.map(quantities),
      rows = [],
      row = (name, a, b) => rows.push(`<tr${a !== b ? ' class="differs"' : ''}><th scope="row">${esc(name)}</th><td>${esc(a)}</td><td>${esc(b)}</td></tr>`),
      group = name => rows.push(`<tr class="group"><th colspan="3" scope="colgroup">${name}</th></tr>`),
      numbers = (name, key, digits, unit) => row(name, ...q.map(o => `${number(o[key], digits)} ${unit}`));
    group('Quantities');
    row('Spans', q[0].spans, q[1].spans);
    numbers('Length', 'length', 1, 'm');
    numbers('Longest span', 'longest', 1, 'm');
    numbers('Deck area', 'area', 0, 'm²');
    numbers('Structural depth', 'depth', 2, 'm');
    numbers('Lowest clearance', 'clearance', 2, 'm');
    row('Concrete', '…', '…');
    row('Structural steel', '…', '…');
    if (pair.some(p => p.twin)) row('Bridges', ...pair.map(p => String(rolesOf(p).length)));
    const keys = differences(...pair);
    if (keys.length) group('Settings that differ');
    for (const key of keys) row(titleOf(key), ...pair.map(p => valueOf(key, p[key])));
    $('compare-table').innerHTML = `<table><thead><tr><th scope="col">${keys.length ? '' : 'Same settings'}</th><th scope="col">${activeOption(c)} · ${esc(label(c, activeOption(c)))}</th><th scope="col">${other} · ${esc(label(c, other))}</th></tr></thead><tbody>${rows.join('')}</tbody></table><p>Volumes measured on the 3D model (deck, girders, abutments, piers and footings${pair.some(p => p.twin) ? ', all bridges' : ''}): no reinforcement, piles, connections or steel towers.</p>`;
    clearTimeout(measuring);
    measuring = setTimeout(measure, 250);
  }
  // The volumes follow a moment later: each bridge is built once more to measure them.
  let measuring = 0;
  function measure() {
    if (!comparing()?.guest || $('compare-table').hidden) return;
    const v = volumes();
    for (const tr of $('compare-table').querySelectorAll('tbody tr')) {
      const text = { Concrete: o => `${number(o.concrete, 0)} m³`, 'Structural steel': o => `${number(o.steel * 7.85, 1)} t` }[tr.cells[0].textContent];
      if (!text || tr.cells[1]?.textContent !== '…') continue;
      v.forEach((o, i) => (tr.cells[i + 1].textContent = text(o)));
      tr.classList.toggle('differs', tr.cells[1].textContent !== tr.cells[2].textContent);
    }
  }
  function refreshComparison() {
    const c = getConfig(),
      on = comparing();
    $('compare').hidden = !on;
    $('option-compare').setAttribute('aria-pressed', !!on);
    if (!on) return;
    const active = activeOption(c);
    $('compare-left').textContent = `${active} · ${label(c, active)}`;
    line.querySelector('.left').textContent = active;
    line.querySelector('.right').textContent = on.id;
    $('compare-right').innerHTML = optionIds(c).filter(id => id !== active).map(id => `<option value="${id}"${id === on.id ? ' selected' : ''}>${id} · ${esc(label(c, id))}</option>`).join('');
    moveLine(on.split);
    if (!$('compare-table').hidden) table();
  }
  function moveLine(split) {
    line.style.left = `${split * 100}%`;
    line.setAttribute('aria-valuenow', Math.round(split * 100));
  }
  const slide = split => {
    const s = Math.min(1, Math.max(0, split));
    setSplit(s);
    moveLine(s);
  };
  line.addEventListener('pointerdown', e => {
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
    line.focus({ preventScroll: true });
  });
  line.addEventListener('pointermove', e => {
    if (!line.hasPointerCapture(e.pointerId)) return;
    const box = $('compare').getBoundingClientRect();
    slide((e.clientX - box.left) / box.width);
  });
  line.addEventListener('keydown', e => {
    const step = { ArrowLeft: -0.02, ArrowRight: 0.02, PageDown: -0.1, PageUp: 0.1 }[e.key],
      to = { Home: 0, End: 1 }[e.key];
    if (step === undefined && to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    slide(to ?? comparing().split + step);
  });
  $('compare-right').onchange = () => setComparing(Number($('compare-right').value));
  $('compare-close').onclick = () => setComparing(null);
  $('compare-table-button').onclick = () => {
    const open = $('compare-table').hidden;
    $('compare-table').hidden = !open;
    $('compare-table-button').setAttribute('aria-expanded', open);
    if (open) table();
  };
  return { refresh };
}
