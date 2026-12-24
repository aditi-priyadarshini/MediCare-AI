import { Fragment } from "react";

/** Text whose words can move one by one. The spaces stay between them, so it reads and copies as normal text. */
export function Words({ text }: { text: string }) {
  return text.split(" ").map((word, i) => (
    <Fragment key={i}>{i > 0 && " "}<span className="w" style={{ animationDelay: `${i * 90}ms` }}>{word}</span></Fragment>
  ));
}
