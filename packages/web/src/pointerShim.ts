/** iOS 12 (Safari 12) has no Pointer Events. The UI is written against them, so turn touches into pointer events there. A no-op wherever PointerEvent exists. */
if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  const targets = new Map<number, EventTarget>(); // touch id -> the element it started on (like pointer capture)
  const fire = (type: string, t: Touch, target: EventTarget, buttons: number): void => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(ev, { clientX: t.clientX, clientY: t.clientY, pageX: t.pageX, pageY: t.pageY, screenX: t.screenX, screenY: t.screenY,
      pointerId: t.identifier + 1, pointerType: "touch", isPrimary: true, button: 0, buttons, width: 1, height: 1, pressure: buttons ? 0.5 : 0 });
    target.dispatchEvent(ev);
  };
  const run = (type: string, down: boolean) => (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      const target = type === "pointerdown" ? e.target : targets.get(t.identifier);
      if (!target) continue;
      if (type === "pointerdown") targets.set(t.identifier, target);
      fire(type, t, target, down ? 1 : 0);
      if (type === "pointerup" || type === "pointercancel") targets.delete(t.identifier);
    }
  };
  const opt = { capture: true, passive: true };
  const onCard = new Set<number>(); // touches that began on a card: Safari 12 ignores `touch-action: none`, so stop the page scrolling under a drag ourselves
  const down = run("pointerdown", true), move = run("pointermove", true);
  document.addEventListener("touchstart", (e) => {
    down(e);
    for (const t of Array.from(e.changedTouches)) if ((e.target as Element | null)?.closest?.(".card")) onCard.add(t.identifier);
  }, opt);
  document.addEventListener("touchmove", (e) => {
    move(e);
    if (e.cancelable && Array.from(e.changedTouches).some((t) => onCard.has(t.identifier))) e.preventDefault();
  }, { capture: true, passive: false });
  const forget = (e: TouchEvent): void => { for (const t of Array.from(e.changedTouches)) onCard.delete(t.identifier); };
  document.addEventListener("touchend", forget, opt);
  document.addEventListener("touchcancel", forget, opt);
  document.addEventListener("touchend", run("pointerup", false), opt);
  document.addEventListener("touchcancel", run("pointercancel", false), opt);
}
