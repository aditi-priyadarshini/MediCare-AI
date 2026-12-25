"use client";

import { useState } from "react";

const LINKS = [["#day", "A day"], ["#video", "Video"], ["#features", "Features"], ["#feedback", "Feedback"], ["#launch", "Launch"]] as const;

/** Links to the parts of the page. One highlight glides between them. */
export function NavLinks() {
  const [at, setAt] = useState({ left: 0, width: 0, on: false });
  const move = (e: React.SyntheticEvent<HTMLAnchorElement>) => setAt({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth, on: true });
  const leave = () => setAt((a) => ({ ...a, on: false }));
  return (
    <nav aria-label="On this page" className="links" onPointerLeave={leave} onBlur={leave}>
      <i aria-hidden="true" className="glide" style={{ transform: `translateX(${at.left}px)`, width: at.width, opacity: at.on ? 1 : 0 }} />
      {LINKS.map(([href, text]) => <a key={href} href={href} onPointerEnter={move} onFocus={move}>{text}</a>)}
    </nav>
  );
}
