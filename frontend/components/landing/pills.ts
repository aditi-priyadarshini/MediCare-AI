// Falling capsules. Each one is two circles held a fixed distance apart, so it tumbles and stacks by itself.
type Point = { x: number; y: number; px: number; py: number };
type Art = { r: number; half: number; img: HTMLCanvasElement };
type Pill = { a: Art; p: [Point, Point] };

const ROOM = 190; // the empty space .hero-in keeps below its text
const COLORS = ["#f28b82", "#38bfa7", "#e9b04d", "#9b8cf0", "#157873"];

function sprite(color: string, r: number, half: number, dpr: number) {
  const w = (half + r) * 2, h = r * 2, c = document.createElement("canvas");
  c.width = Math.ceil((w + 4) * dpr);
  c.height = Math.ceil((h + 4) * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  g.translate(2, 2);
  g.beginPath(); g.roundRect(0, 0, w, h, r); g.clip();
  g.fillStyle = "#fff"; g.fillRect(0, 0, w / 2, h);
  g.fillStyle = color; g.fillRect(w / 2, 0, w / 2, h);
  g.fillStyle = "rgba(4,24,27,.17)"; g.fillRect(0, h * 0.68, w, h);
  g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.roundRect(w * 0.16, h * 0.17, w * 0.68, h * 0.13, 9); g.fill();
  return c;
}

/** Fills the hero with pills that can be poked. `signal` stops it. When calm, it draws one settled pile. */
export function startPills(canvas: HTMLCanvasElement, calm: boolean, signal: AbortSignal) {
  const ctx = canvas.getContext("2d"), hero = canvas.parentElement!;
  if (!ctx) return;
  let W = 0, H = 0, dpr = 1, count = 0, born = 0, still = 0, last = 0, frame = 0, seen = true;
  let list: Pill[] = [], art: Art[] = [];
  const mouse = { x: -999, y: -999, vx: 0, vy: 0 };

  /** True when the pile has to be made again. */
  function measure() {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (w === W && Math.abs(h - H) < 120) return false; // ignore phone toolbars sliding away
    W = w; H = h;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const r = W < 700 ? 15 : 24;
    // Only as many as fit under the text, so the pile never covers it.
    const room = Math.max(90, H - canvas.nextElementSibling!.getBoundingClientRect().bottom + hero.getBoundingClientRect().top + ROOM);
    count = Math.round(Math.min(64, Math.max(12, (room * W * 0.6) / (9 * r * r))));
    art = COLORS.flatMap((c) => [0.8, 1, 1.25].map((k) => ({ r: r * k, half: r * k * 1.15, img: sprite(c, r * k, r * k * 1.15, dpr) })));
    list = [];
    born = 0;
    return true;
  }

  function drop() {
    const a = art[(born * 7) % art.length]!, t = Math.random() * 6.28, x = W * (0.06 + Math.random() * 0.88), y = -60 - Math.random() * 120;
    const c = Math.cos(t) * a.half, s = Math.sin(t) * a.half, v = Math.random() * 3 - 1.5;
    list.push({ a, p: [{ x: x - c, y: y - s, px: x - c - v, py: y - s }, { x: x + c, y: y + s, px: x + c + v, py: y + s }] });
    born++;
  }

  /** Moves everything one step and returns how much is still moving. */
  function step() {
    let energy = 0;
    for (const b of list) for (const q of b.p) {
      let vx = (q.x - q.px) * 0.992, vy = (q.y - q.py) * 0.992;
      const dx = q.x - mouse.x, dy = q.y - mouse.y, d = Math.hypot(dx, dy), reach = 74;
      if (d < reach && d > 0) {
        const f = (1 - d / reach) * 2.6;
        vx += (dx / d) * f + mouse.vx * 0.07;
        vy += (dy / d) * f + mouse.vy * 0.07;
      }
      const speed = Math.hypot(vx, vy);
      if (speed > 22) { vx *= 22 / speed; vy *= 22 / speed; }
      energy += speed;
      q.px = q.x; q.py = q.y;
      q.x += vx; q.y += vy + 0.42;
    }
    for (let k = 0; k < 4; k++) {
      for (const { a, p: [m, n] } of list) {
        const dx = n.x - m.x, dy = n.y - m.y, d = Math.hypot(dx, dy) || 1, f = (d - a.half * 2) / d / 2;
        m.x += dx * f; m.y += dy * f; n.x -= dx * f; n.y -= dy * f;
        for (const q of [m, n]) {
          if (q.y > H - a.r) { q.y = H - a.r; q.px += (q.x - q.px) * 0.12; }
          if (q.x < a.r) q.x = a.r; else if (q.x > W - a.r) q.x = W - a.r;
        }
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const A = list[i]!, B = list[j]!, R = A.a.r + B.a.r, far = R + A.a.half * 2 + B.a.half * 2;
        if (Math.abs(A.p[0].x - B.p[0].x) > far || Math.abs(A.p[0].y - B.p[0].y) > far) continue;
        for (const m of A.p) for (const n of B.p) {
          const dx = n.x - m.x, dy = n.y - m.y, d2 = dx * dx + dy * dy;
          if (d2 >= R * R || !d2) continue;
          const d = Math.sqrt(d2), f = ((R - d) / d) * 0.48;
          m.x -= dx * f; m.y -= dy * f; n.x += dx * f; n.y += dy * f;
          m.px += (m.x - m.px) * 0.05; n.px += (n.x - n.px) * 0.05;
        }
      }
    }
    mouse.vx *= 0.8;
    mouse.vy *= 0.8;
    return energy / Math.max(1, list.length);
  }

  function draw(g: CanvasRenderingContext2D) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    for (const { a, p: [m, n] } of list) {
      g.setTransform(dpr, 0, 0, dpr, ((m.x + n.x) / 2) * dpr, ((m.y + n.y) / 2) * dpr);
      g.rotate(Math.atan2(n.y - m.y, n.x - m.x));
      g.drawImage(a.img, -a.half - a.r - 2, -a.r - 2, a.img.width / dpr, a.img.height / dpr);
    }
  }

  function loop(now: number) {
    frame = 0;
    // Fixed steps, so it falls at the same speed on 60 and 120 Hz screens.
    let n = last ? Math.min(3, Math.round((now - last) / 16.7)) : 1;
    if (n > 0) {
      last = now;
      while (n--) {
        if (list.length < count && Math.random() < 0.3) drop();
        still = step() < 0.55 && list.length >= count ? still + 1 : 0;
      }
      draw(ctx!);
    }
    if (seen && still < 50) frame = requestAnimationFrame(loop); // rest when the pile has settled
  }

  function wake() {
    still = 0;
    if (frame || !seen) return;
    last = 0;
    frame = requestAnimationFrame(loop);
  }

  function pile() {
    if (!calm) return wake();
    while (list.length < count) { drop(); for (let i = 0; i < 9; i++) step(); }
    for (let i = 0; i < 260; i++) step();
    draw(ctx!);
  }

  measure();
  pile();
  window.addEventListener("resize", () => { if (measure()) pile(); }, { signal });
  if (calm) return;

  const view = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; if (seen) wake(); });
  view.observe(hero);
  signal.addEventListener("abort", () => { seen = false; cancelAnimationFrame(frame); view.disconnect(); });

  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const away = () => { mouse.x = mouse.y = -999; };
  hero.addEventListener("pointermove", (e) => {
    const { x, y } = at(e);
    if (mouse.x > -900) { mouse.vx = x - mouse.x; mouse.vy = y - mouse.y; }
    mouse.x = x; mouse.y = y;
    wake();
  }, { passive: true, signal });
  hero.addEventListener("pointerdown", (e) => {
    const { x, y } = at(e);
    for (const b of list) for (const q of b.p) {
      const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy) || 1;
      if (d > 230) continue;
      const f = (1 - d / 230) * 19;
      q.px -= (dx / d) * f;
      q.py -= (dy / d) * f - f * 0.8; // mostly upwards
    }
    wake();
  }, { passive: true, signal });
  hero.addEventListener("pointerleave", away, { signal });
  hero.addEventListener("pointercancel", away, { signal });
  hero.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") away(); }, { signal });
}
