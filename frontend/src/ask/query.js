// Limit spelling repair to distinctive policy words. Never edit the cited text.
const vocabulary = ("account accounts agreement arbitration cancellation clause clauses risky unfair flagged " +
  "delete disputes information payment personal policy privacy refund refunds sharing subscription " +
  "suspend suspension terminate termination training").split(" ");

function oneEdit(word, candidate) {
  if (Math.abs(word.length - candidate.length) > 1) return false;
  if (word === candidate) return true;
  let i = 0;
  while (i < word.length && word[i] === candidate[i]) i++;
  if (word.length !== candidate.length) {
    const [short, long] = word.length < candidate.length ? [word, candidate] : [candidate, word];
    return short.slice(i) === long.slice(i + 1);
  }
  return word.slice(i + 1) === candidate.slice(i + 1) ||
    (word[i] === candidate[i + 1] && word[i + 1] === candidate[i] && word.slice(i + 2) === candidate.slice(i + 2));
}

export function normalize(question) {
  return question.toLowerCase().replace(/[’‘]/g, "'").replace(/[-_]/g, " ")
    .replace(/\b[a-z]{5,}\b/g, word => {
      if (vocabulary.includes(word) || vocabulary.includes(word.replace(/s$/, ""))) return word;
      const candidates = vocabulary.filter(term => oneEdit(word, term));
      return candidates.length === 1 ? candidates[0] : word;
    })
    .replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "")
    .replace(/^(?:hey |hi |please |(?:can|could|would) you |i(?:'d like| want) to know )+/, "")
    .replace(/,? please$/, "").trim();
}

// Search once with the user's wording and once with common policy terminology.
// Keep actions separate where mixing them would change the answer.
const data = /\b(?:data|info(?:rmation)?|records?|personal|identifiers?|email|phone number|location|(?:my|your|our|their) details)\b/;
const account = /\b(?:accounts?|log ?in|access|profiles?)\b/;
const plan = /\b(?:subscriptions?|memberships?|paid plans?|renewals?|billing|recurring|unsubscribe|stop paying)\b/;
const removal = /\b(?:delet\w*|eras\w*|remov\w*|purg\w*|wipe\w*)\b/;
const termination = /\b(?:cancel\w*|terminat\w*|clos(?:e|ed|ing|ure)|suspend\w*|suspension|deactivat\w*|disabl\w*|ban(?:s|ned|ning)?|block\w*|shut down|kick\w* (?:me|us|you) (?:off|out)|lock\w* (?:me|us|you) out|lose (?:my |our )?(?:account|access))\b/;
const changes = /\b(?:chang\w*|updat\w*|revis\w*|modif\w*|amend\w*|alter\w*)\b/;
const terms = /\b(?:terms|polic(?:y|ies)|agreement|rules|conditions|contract)\b/;
const correction = /\b(?:correct\w*|rectif\w*|fix\w*|inaccurate|incorrect|wrong|mistakes?)\b/;

const refund = /\b(?:refund\w*|reimburs\w*|money back|paid back)\b/;
const training = /\b(?:train(?:ing|ed|s)?|fine.tun\w*)\b/;
const sharing = /\b(?:shar(?:e|es|ing|ed)|disclos\w*|third[ -]part(?:y|ies)|transfer\w*|pass on|give away|(?:give|send) .*? (?:to others|to someone else))\b/;
const ownership = /\b(?:own(?:s|ership)?|copyright|licen[sc]\w*|intellectual property)\b/;
const retention = /\b(?:retain\w*|retention|stor(?:e|ed|age|ing)|keep\w*)\b/;
const copy = /\b(?:download\w*|export\w*|portability|(?:get|request|obtain) a copy)\b/;
const actions = [
  [refund, "refund payments refundable"],
  [training, "use content to train models"],
  [sharing, "share information with third parties"],
  [/\b(?:sell\w*|sales?|sold|resell\w*|monetiz\w*)\b/, "sell or disclose for payment"],
  [/\b(?:arbitrat\w*|disput\w*|courts?|lawsuits?|su(?:e|ed|ing)|disagreement|legal action|class action)\b/, "resolve disputes through arbitration or court"],
  [/\b(?:track\w*|cookies?|monitor\w*)\b/, "tracking cookies"],
  [/\b(?:advertis\w*|ad networks?|targeted ads)\b/, "advertising partners"],
];

export function prepareQuery(question) {
  const text = normalize(question);
  const hints = [];
  const required = [];
  function add(hint, check) {
    hints.push(hint);
    if (check) required.push(check);
  }
  const requested = actions.filter(([pattern]) => pattern.test(text));
  for (const [, hint] of requested) hints.push(hint);
  if (/\bwhere\b/.test(text) && /\b(?:arbitrat\w*|disput\w*|court\w*)\b/.test(text)) {
    hints.push("hearing location court venue county");
  }
  if (requested.length) {
    // "Sell or share" may be addressed in separate parts of the policy.
    const alternatives = /\bor\b/.test(text);
    required.push(clause => alternatives
      ? requested.some(([pattern]) => pattern.test(clause))
      : requested.every(([pattern]) => pattern.test(clause)));
  }
  if (ownership.test(text) && !/\b(?:my|your|their|our) own\b/.test(text)) {
    add("ownership rights", clause => ownership.test(clause));
  }
  // Avoid turning "sell my information" into permission to sell a service.
  if (data.test(text) && !training.test(text)) {
    if (requested.length || removal.test(text) || retention.test(text)) {
      required.push(clause => data.test(clause));
    }
    if (retention.test(text)) add("retain personal data", clause => retention.test(clause));
    if (copy.test(text)) add("download a copy of personal data", clause => copy.test(clause) || /\baccess\b/.test(clause));
    if (correction.test(text) || (changes.test(text) && !terms.test(text))) {
      add("correct inaccurate personal information", clause => correction.test(clause) || changes.test(clause));
    }
  }
  if (terms.test(text) && changes.test(text)) {
    add("changes to these terms", clause => changes.test(clause) && terms.test(clause));
  }

  // Cancellation and refunds are often in separate clauses.
  if (!refund.test(text)) {
    if (plan.test(text)) {
      const cancel = termination.test(text) || /\b(?:end|stop paying|unsubscribe)\b/.test(text);
      add(cancel ? "cancel paid subscription" : "paid subscription", clause =>
        plan.test(clause) || (cancel && /\bcancel\w*\b/.test(clause) && !account.test(clause)));
    } else if (removal.test(text) && !account.test(text)) {
      add(data.test(text) ? "delete personal information" : "delete or remove", clause => removal.test(clause));
    } else if (termination.test(text) || (account.test(text) && (removal.test(text) || /\bend\b/.test(text)))) {
      add("suspend or terminate your account", clause => termination.test(clause) || (account.test(clause) && removal.test(clause)));
    }
  }
  return { text, expanded: [text, ...hints].join(" "), accepts: clause => required.every(check => check(clause)) };
}
