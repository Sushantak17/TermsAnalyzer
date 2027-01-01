import { passages, rank } from "../ask/search.js";
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { Tokenizer } from "@huggingface/tokenizers";
import { segment, classify, matches, report } from "./analysis.js";

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.origin).href };
ort.env.wasm.numThreads = 1;
const progress = message => self.postMessage({ message });
const loaded = new Map();

async function asset(name, label) {
  const response = await fetch(`${import.meta.env.BASE_URL}models/${name}`);
  if (!response.ok) throw new Error("Could not load the model files. Check your connection and retry.");
  if (name.endsWith(".json")) return response.json();
  const length = Number(response.headers.get("content-length"));
  if (!label || !length || response.headers.has("content-encoding") || !response.body) {
    return response.arrayBuffer();
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(length);
  let offset = 0;
  let percent = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, offset);
    offset += value.length;
    const next = Math.floor(offset * 100 / length);
    if (next > percent) {
      percent = next;
      progress(`Loading ${label} · ${percent}%`);
    }
  }
  if (offset !== length) throw new Error("The model download was interrupted. Retry to load it again.");
  return bytes.buffer;
}

async function load(name) {
  if (loaded.has(name)) return loaded.get(name);
  progress(name === "classifier" ? "Loading Legal-BERT (110 MB on first use)" : "Loading reference examples and MiniLM (23 MB)");
  const label = name === "classifier" ? "Legal-BERT" : "MiniLM";
  const [config, bytes] = await Promise.all([asset(name + ".json"), asset(name + ".onnx", label)]);
  progress(`Starting ${label}`);
  const tokenizer = new Tokenizer(config, {});
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ["wasm"] });
  const run = async clause => {
    const { ids } = tokenizer.encode(clause);
    if (ids.length > 256) ids.splice(255, ids.length - 256);
    const input = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const result = await session.run({ ids: input });
    return result.output.data;
  };
  loaded.set(name, run);
  return run;
}

async function analyze(text) {
  if (text.length > 100000) throw new Error("Please analyze the document in sections of up to 100,000 characters.");
  const { sentences, clauses } = segment(text);
  if (!clauses.length) throw new Error("Please enter at least one complete clause of eight or more words.");
  const predict = await load("classifier");
  const results = [];
  for (const clause of clauses) {
    progress(`Classifying clause ${results.length + 1} of ${clauses.length}`);
    results.push({ clause, ...classify(await predict(clause)), category: "General", explanations: [] });
  }
  const flagged = results.filter(item => item.label !== "fair");
  if (flagged.length) {
    const encode = await load("encoder");
    const [cases, bytes] = await Promise.all([asset("cases.json"), asset("vectors.bin")]);
    const vectors = new Float32Array(bytes);
    for (const [i, item] of flagged.entries()) {
      progress(`Finding similar clauses for flag ${i + 1} of ${flagged.length}`);
      item.explanations = matches(await encode(item.clause), vectors, cases);
      item.category = item.explanations[0].category;
    }
  }
  return report(text, results, sentences.length);
}

// Each question worker belongs to just one report and never searches the reference cases.
let index;
async function ask({ documents, question, previous }) {
  const encode = await load("encoder");
  if (documents) {
    const vectors = [];
    for (const [i, text] of documents.entries()) {
      if (i % 5 === 0) progress(`Indexing clause ${i + 1} of ${documents.length}…`);
      const windows = [];
      for (const part of passages(text)) windows.push(await encode(part));
      vectors.push(windows);
    }
    index = { documents, vectors };
  }
  progress("Finding relevant clauses…");
  return rank(question, await encode(question), index.documents, index.vectors, previous);
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ result: data?.type === "ask" ? await ask(data) : await analyze(data) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
