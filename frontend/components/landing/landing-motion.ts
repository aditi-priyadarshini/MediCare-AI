import { animate, inView, stagger } from "motion";
import { isCalm } from "@/components/landing/calm";
import { startPills } from "@/components/landing/pills";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Adds the motion to the finished page. Without it, or with reduced motion, the page is complete and still. */
export function startMotion(root: HTMLElement) {
  const one = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const all = (s: string) => [...root.querySelectorAll<HTMLElement>(s)];
  const calm = isCalm();
  const stop = new AbortController();
  const { signal } = stop;
  const undo: (() => void)[] = [() => stop.abort()];
  const end = () => undo.forEach((f) => f());

  startPills(one<HTMLCanvasElement>("[data-pills]"), calm, signal);
  if (calm) return end;

  // Headings: words spring in one after another.
  for (const h of all("[data-words]")) {
    const words = [...h.querySelectorAll<HTMLElement>(".w")];
    words.forEach((w) => { w.style.opacity = "0"; });
    undo.push(inView(h, () => { animate(words, { opacity: [0, 1], y: [46, 0], rotate: [4, 0] }, { type: "spring", stiffness: 170, damping: 19, delay: stagger(0.045) }); }, { amount: 0.4 }));
  }
  // Tiles and rows rise.
  for (const el of all("[data-rise]")) {
    el.style.opacity = "0";
    undo.push(inView(el, () => { animate(el, { opacity: [0, 1], y: [60, 0], scale: [0.96, 1] }, { type: "spring", stiffness: 150, damping: 20 }); }, { amount: 0.15 }));
  }
  // Pictures in the tiles only move while they are on screen.
  const playing = new IntersectionObserver((seen) => seen.forEach((e) => e.target.classList.toggle("play", e.isIntersecting)), { threshold: 0.2 });
  all("[data-play]").forEach((el) => playing.observe(el));
  undo.push(() => playing.disconnect());

  // One day: the scroll position picks the hour, the sky and the phone screen.
  const day = one("#day"), steps = all(".steps li"), phone = one(".phone"), stand = one(".phone-wrap"), sun = one(".sun"), moon = one(".moon");
  const film = one("[data-tilt]"), saying = one("[data-say]"), say = all("[data-say] .w");
  let hour = -1, turn = 0, swap = 0, eased = 0, queued = 0;

  function setHour(n: number) {
    if (n === hour) return;
    const first = hour < 0;
    turn += n > hour ? 1 : -1;
    hour = n;
    day.dataset.step = String(n);
    steps.forEach((li, i) => { li.classList.toggle("on", i === n); li.classList.toggle("past", i < n); });
    if (first) {
      turn = 0;
      day.dataset.show = String(n);
      return;
    }
    phone.style.transform = `rotateY(${turn * 360}deg)`;
    window.clearTimeout(swap);
    swap = window.setTimeout(() => { day.dataset.show = String(hour); }, 420); // change the screen while the back is showing
  }

  function frame() {
    queued = 0;
    const vh = window.innerHeight, w = window.innerWidth, wide = w > 860;
    const r = day.getBoundingClientRect(), p = clamp(-r.top / (r.height - vh));
    setHour(Math.min(4, Math.floor(p * 5)));
    if (r.bottom > 0 && r.top < vh) {
      eased += (p - eased) * 0.12;
      const q = clamp(eased / 0.8), highest = wide ? -Infinity : stand.offsetTop - 40; // on phones, stay below the text
      const x = (wide ? 0.44 + q * 0.5 : q - 0.12) * w;
      const y = Math.max(highest, (0.72 - Math.sin(q * Math.PI) * (wide ? 0.62 : 0.36)) * vh + (q > 0.86 ? (q - 0.86) * 4 * vh : 0));
      sun.style.transform = `translate3d(${x}px,${y}px,0)`;
      moon.style.transform = `translate3d(${(wide ? 0.5 : 0.7) * w}px,${Math.max(highest, (1.1 - clamp((eased - 0.74) / 0.12) * (wide ? 0.98 : 0.66)) * vh)}px,0)`;
      if (Math.abs(p - eased) > 0.0005) ask();
    }
    // The video tilts up into place, and the statement lights up as it is read.
    const k = clamp((vh - film.parentElement!.getBoundingClientRect().top) / (vh * 0.75));
    film.style.transform = k < 1 ? `rotateX(${(1 - k) * 32}deg) scale(${0.8 + k * 0.2})` : "";
    const s = saying.getBoundingClientRect(), read = clamp((vh * 0.82 - s.top) / (s.height + vh * 0.28)) * say.length;
    say.forEach((word, i) => { word.style.opacity = String(0.28 + clamp(read - i) * 0.72); });
  }
  function ask() {
    if (!queued) queued = requestAnimationFrame(frame);
  }
  day.classList.add("live");
  window.addEventListener("scroll", ask, { passive: true, signal });
  window.addEventListener("resize", ask, { signal });
  frame();
  undo.push(() => {
    cancelAnimationFrame(queued);
    window.clearTimeout(swap);
    day.classList.remove("live");
  });

  // The main button leans towards the mouse. Listening on the page, because the button changes after signing in.
  if (window.matchMedia("(hover: hover)").matches) {
    const button = (e: Event) => (e.target as Element).closest<HTMLElement>("[data-magnet]");
    root.addEventListener("pointermove", (e) => {
      const b = button(e);
      if (!b) return;
      const r = b.getBoundingClientRect();
      animate(b, { x: (e.clientX - r.left - r.width / 2) * 0.22, y: (e.clientY - r.top - r.height / 2) * 0.35 }, { type: "spring", stiffness: 260, damping: 18 });
    }, { signal });
    root.addEventListener("pointerout", (e) => {
      const b = button(e);
      if (b && !b.contains(e.relatedTarget as Node | null)) animate(b, { x: 0, y: 0 }, { type: "spring", stiffness: 260, damping: 12 });
    }, { signal });
  }
  return end;
}
