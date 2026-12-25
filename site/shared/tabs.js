// The tabs beside the screen. `changed` is called after one is chosen.
export function tabs(changed) {
  const all = [...document.querySelectorAll("[role=tab]")];
  const choose = (tab) => {
    for (const t of all) {
      const on = t === tab;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    }
    changed?.();
  };
  for (const [i, t] of all.entries()) {
    t.onclick = () => choose(t);
    t.onkeydown = (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); const n = all.at(to % all.length); choose(n); n.focus();
    };
  }
}
