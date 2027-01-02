import { useEffect, useRef } from "react";
import { createChat } from "../ask/chat";
import "../ask/chat.css";

export default function AskDocument({ report, showSource, active }) {
  const container = useRef(null);
  useEffect(() => {
    const chat = createChat(report, () =>
      new Worker(new URL("../browser/inference.worker.js", import.meta.url), { type: "module" }), showSource);
    container.current.replaceChildren(chat.root);
    return chat.stop;
  }, [report, showSource]);
  return <div ref={container} className="card" hidden={!active} />;
}
