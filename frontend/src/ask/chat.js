import { quickAnswer } from "./search.js";

const labels = { fair: "Fair", potentially_unfair: "Potentially unfair", unfair: "Unfair" };
function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

// Shared UI for the website and extension. All user and policy strings are text nodes.
export function createChat(clauses, makeWorker, showSource) {
  const root = document.createElement("section");
  root.className = "ask";
  root.innerHTML = `
    <div class="ask-head"><h2>Ask your document</h2><button class="ask-clear" hidden>Clear chat</button></div>
    <p class="ask-info">Find answers in the original clauses. Questions stay on this device.</p>
    <div class="ask-log" role="log" aria-label="Questions and answers"></div>
    <div class="ask-prompts"></div>
    <form class="ask-form">
      <input type="text" autocomplete="off" maxlength="400" aria-label="Ask a question" placeholder="Ask a question about these terms…" required>
      <button aria-label="Send question" disabled><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button>
    </form>
    <p class="ask-foot">MiniLM searches the analyzed clauses. Check the source before relying on a match.</p>`;
  const log = root.querySelector(".ask-log");
  const prompts = root.querySelector(".ask-prompts");
  const form = root.querySelector("form");
  const field = form.querySelector("input");
  const submit = form.querySelector("button");
  const clear = root.querySelector(".ask-clear");
  let worker, timer, previous;
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
  }
  function update() {
    submit.disabled = field.disabled || !field.value.trim();
  }
  function send(value) {
    const question = value.trim();
    if (field.disabled || !question) return;
    field.value = "";
    field.disabled = true;
    update();
    prompts.hidden = true;
    clear.hidden = false;
    const turn = element("div", "ask-turn", "");
    const response = element("p", "ask-response", "Searching this document…");
    turn.append(element("p", "ask-question", question), response);
    log.append(turn);
    log.scrollTop = log.scrollHeight;
    function finish({ message, indices }) {
      response.textContent = message;
      previous = indices[0];
      for (const index of indices) {
        const item = clauses[index];
        const citation = element("button", "ask-cite", "");
        const meta = element("span", "ask-meta", `Clause ${index + 1} ↗`);
        meta.append(element("span", "ask-risk " + item.label, labels[item.label]));
        citation.append(meta, element("q", "ask-quote", item.clause));
        citation.title = "Show clause " + (index + 1) + " in the document";
        citation.onclick = () => showSource(index);
        turn.append(citation);
      }
      log.scrollTop = turn.offsetTop;
      field.disabled = false;
      update();
      if (root.isConnected && root.getClientRects().length && document.hasFocus()) field.focus({ preventScroll: true });
    }
    const quick = quickAnswer(question, clauses);
    if (quick) return finish(quick);
    clearTimeout(timer);
    function failed() {
      stop();
      finish({ message: "Search couldn’t start. Try again or open the clause list.", indices: [] });
      field.value = question;
      update();
    }
    try {
      const documents = worker ? undefined : clauses.map(c => c.clause);
      worker ??= makeWorker();
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (data.error) return failed();
        if (data.message) {
          response.textContent = data.message.replace("reference examples and ", "");
          return;
        }
        finish(data.result);
        // Release the runtime and document index when the conversation is idle.
        timer = setTimeout(stop, 120000);
      };
      worker.postMessage({ type: "ask", documents, question, previous });
    } catch {
      failed();
    }
  }
  field.oninput = update;
  form.onsubmit = event => {
    event.preventDefault();
    send(field.value);
  };
  clear.onclick = () => {
    stop();
    previous = undefined;
    log.replaceChildren();
    prompts.hidden = false;
    clear.hidden = true;
    field.value = "";
    field.disabled = false;
    update();
    field.focus();
  };
  const suggestions = [
    "What are the biggest risks?",
    "Can they terminate my account?",
    "Can I get a copy of my data?",
  ];
  for (const question of suggestions) {
    const button = element("button", "ask-prompt", question);
    button.onclick = () => send(question);
    prompts.append(button);
  }
  return { root, stop };
}
