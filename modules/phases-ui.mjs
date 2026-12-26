// BridgeSketch 3D · 0.10.0: construction phases (phases.mjs): their settings, in the Model tab, and the bar that steps
// through the works in the 3D view. The step is a matter of view: it is not saved with the project.
import { NO_PHASES, activeOption, defaultPhases, optionIds, optionName, phaseLimit } from './options.mjs';
import { numValue } from './ui.mjs';

export function createPhases({ $, getConfig, update, notify, works, setWorks, setStep }) {
  const group = $('phases-group');
  // The form handler reads named fields only and rebuilds at every change: these fields have their own.
  for (const type of ['input', 'change']) group.addEventListener(type, e => e.stopPropagation());
  const edit = async (patch, open = false) => {
    const c = getConfig(),
      phases = patch && { ...defaultPhases(), ...c.phases, ...patch };
    try {
      if (open && phases && !works()) await setWorks(true, { ...c, phases });
      else await update({ ...c, phases }, { editKey: patch && 'joint' in patch ? 'phases' : null });
    } catch (e) {
      notify(e.message, true);
      refresh();
    }
  };
  $('phases-count').onchange = () => {
    const count = Number($('phases-count').value);
    edit(count ? { count } : null, true);
  };
  $('phases-first').onchange = () => edit({ first: $('phases-first').value });
  $('phases-existing').onchange = () => edit({ existing: Number($('phases-existing').value) });
  $('phases-joint').onchange = () => {
    const v = numValue($('phases-joint'));
    if (Number.isFinite(v)) edit({ joint: v });
    else refresh();
  };
  $('phases-show').onclick = () => setWorks(!works());
  $('works-close').onclick = () => setWorks(false);
  const step = n => {
    setStep(n);
    refresh();
  };
  $('works-previous').onclick = () => step(works().step - 1);
  $('works-next').onclick = () => step(works().step + 1);
  $('works-step').oninput = () => step(Number($('works-step').value));

  function refresh() {
    const c = getConfig(),
      p = c.phases,
      limit = phaseLimit(c),
      active = activeOption(c),
      w = works();
    $('phases-count').value = String(p ? Math.min(p.count, Math.max(2, limit)) : 0);
    for (const o of $('phases-count').options) o.disabled = Number(o.value) > limit;
    const kind = NO_PHASES[c.structureSystem];
    $('phases-note').textContent =
      limit < 2
        ? kind
          ? `${kind} cannot stand on a part of its width.`
          : 'Too narrow for phases: at least 8 m wide and two girders (or one box) in each phase.'
        : `Up to ${limit} phases for this width. The existing bridge carries the traffic beside the works, then the parts already built do.`;
    $('phases-fields').hidden = !p || limit < 2;
    if (p) {
      if (document.activeElement !== $('phases-joint')) $('phases-joint').value = String(p.joint);
      $('phases-first').value = p.first;
      $('phases-existing').replaceChildren(
        new Option('Same as this bridge', 0),
        ...optionIds(c).filter(id => id !== active).map(id => new Option(`Option ${id}${optionName(c, id) === `Option ${id}` ? '' : ' · ' + optionName(c, id)}`, id)),
      );
      $('phases-existing').value = String(optionIds(c).includes(p.existing) && p.existing !== active ? p.existing : 0);
    }
    $('phases-show').setAttribute('aria-pressed', !!w);
    $('phases-show').textContent = w ? 'Close the phases' : 'Show the phases in 3D';
    $('works').hidden = !w?.kit;
    if (!w?.kit) return;
    const { plan, last } = w.kit,
      text = w.kit.text(w.step);
    $('works-title').textContent = text.title;
    $('works-traffic').textContent = text.traffic ? `Traffic · ${text.traffic.text}` : plan.joint < plan.wanted - 0.005 ? `Joint kept to ${plan.joint.toFixed(2)} m between the girders` : '';
    $('works-traffic').classList.toggle('closed', !!text.traffic?.closed);
    $('works-step').max = last;
    $('works-step').value = w.step;
    $('works-step').setAttribute('aria-valuetext', text.title);
    $('works-ticks').replaceChildren(...Array.from({ length: last + 1 }, (_, i) => new Option('', i)));
    $('works-previous').disabled = w.step === 0;
    $('works-next').disabled = w.step === last;
  }
  return { refresh };
}
