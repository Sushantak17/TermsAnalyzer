import { useEffect, useRef } from "react";
import { createChat } from "../ask/chat";
import "../ask/chat.css";

export default function AskDocument({ clauses, showSource, active }) {
  const container = useRef(null);
  useEffect(() => {
    const chat = createChat(clauses, () =>
      new Worker(new URL("../browser/inference.worker.js", import.meta.url), { type: "module" }), showSource);
    container.current.replaceChildren(chat.root);
    return chat.stop;
  }, [clauses, showSource]);
  return <div ref={container} className="card" hidden={!active} />;
}
