"use client";

import { Fragment, useState } from "react";

const ANSWER = ["Your HbA1c was 7.4% on 12 Mar", "and 6.9% on 18 Sep.", "Metformin is recorded as active across both dates."];
const RECORDS = [["Lab result", "HbA1c 7.4%, 12 Mar"], ["Lab result", "HbA1c 6.9%, 18 Sep"], ["Medicine", "Metformin, active"]];

/** An example answer. Each number points at the record it came from. */
export function AskDemo() {
  const [on, setOn] = useState(0);
  return (
    <div className="chat">
      <p className="q">Has my HbA1c changed since the spring?</p>
      <p className="a">
        {ANSWER.map((text, i) => (
          <Fragment key={text}>
            {text} <button type="button" aria-label={`Show record ${i + 1}`} aria-pressed={on === i} onClick={() => setOn(i)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOn(i); }}>{i + 1}</button>{" "}
          </Fragment>
        ))}
      </p>
      <ul className="ev">{RECORDS.map(([kind, text], i) => <li key={text} data-on={on === i || undefined}><b>{kind}</b>{text}</li>)}</ul>
      <p className="tiny">Example. This shows what happened together, not what caused it.</p>
    </div>
  );
}
