# Developing TermsAnalyzer

[Back to the README](../README.md) · [Deployment and monitoring](deployment.md)

For UI work, start with the [browser preview](../README.md#run-locally). It downloads the trained models and runs the same code as the public demo. Use the Python pipeline below if you want to change the training data, retrain the classifier or work on the API.

## Where to start

| If you want to change… | Start here |
| --- | --- |
| What counts as document text | [HTML extraction](../frontend/src/browser/document.js) and [URL import](../frontend/src/browser/urls.js) |
| How the app scores clauses | [Segmentation, classification and scoring](../frontend/src/browser/analysis.js) |
| How models run in the browser | [Inference worker](../frontend/src/browser/inference.worker.js) |
| Which passages answer a question | [Search and ranking](../frontend/src/ask/search.js) |
| How people read the results | [React components](../frontend/src/components/), [PDF export](../frontend/src/browser/pdf.js) and [Chrome side panel](../extension/sidepanel/) |
| How the Python API processes documents | [FastAPI routes](../backend/server.py) and [analysis pipeline](../backend/pipeline.py) |

## Test the browser app

After building the [local preview](../README.md#run-locally), run these commands in `frontend/`. The browser tests start a preview server if needed.

```bash
npm run lint -- --deny-warnings
npm test
npx playwright install chromium
npm run test:e2e -- --project=chromium
```

For the full browser suite, install Firefox and WebKit with `npx playwright install firefox webkit` and run `npm run test:e2e`.

### Build the Chrome extension

With the browser models in place, run these commands in `frontend/`. Packaging also requires Python 3.

```bash
npm run package:extension
npx playwright install chromium
npm run test:extension
```

Load `frontend/dist-extension/` in Chrome for development. The ZIP and checksum are in `frontend/dist-chrome/`. The [extension test](../frontend/tests/extension.mjs) unpacks the ZIP and checks tab access, offline analysis, highlights, citations and report isolation.

### Public URL import

Typing a URL sends nothing. When you select **Analyze Document**, the browser removes the fragment and requests the HTTPS page without credentials. If the page is unreadable, the app can send an eligible link to [Jina Reader](https://jina.ai/reader/). It asks for HTML first and can retry once with formatted text after an empty response or a temporary failure. Visible access denials and rate limits stop the import.

The fallback excludes query strings, IP addresses, local hostnames, nonstandard ports and common account or token paths. These checks can miss sensitive links. Use **Paste Text** for private material.

Chrome reads the rendered page after a toolbar click and never sends the URL to Jina Reader. Both paths share the HTML extractor, but a personalized page, collapsed section or older snapshot can change the text. Check **Document** in the web app and **Analyzed text** in Chrome before comparing scores.

### How analysis and search work

The browser uses `Intl.Segmenter` to split English text, merges short fragments and removes clauses shorter than eight words. Legal-BERT processes up to 256 tokens per clause. Browser readability scores use estimated syllable counts. The Python API uses spaCy and textstat, so the two pipelines may produce different results.

The browser runs quantized ONNX models in a web worker. For each flag, MiniLM compares the clause with normalized vectors exported from a FAISS index. The three nearest examples appear with their cosine similarity scores. The top example supplies the topic label, so a weak match can also produce a misleading topic.

**Ask AI** searches the current document. It compares your wording with the clauses and can also search a version with common policy terms. For example, “kick me off” can match “terminate your account.” It checks the topic, ranks passages by similarity and word overlap and returns up to three quotations. Asking for “Clause 3” looks up the original clause number. General questions like “Any clauses that are risky?” use the report’s flags directly. Questions about a particular subject, such as refunds, search for that subject. The first semantic question builds an index, which the worker releases after two idle minutes. **Clear chat** or starting a fresh report clears the conversation.

For factual questions, the [reader](../frontend/src/ask/reader.js) checks up to six matching windows. It compares the best answer span with the no-answer score, then maps the selected tokens back to the source. These scores are heuristics. They do not measure correctness. The answer is highlighted inside its passage so you can read conditions and exceptions. Yes/no questions keep the full quotation. If the reader is unavailable, semantic search still works.

Unscored text between or after clauses is searchable as **Unrated**. This preserves short lines without changing the classifier’s counts. Simple follow-ups such as “How long?” stay within the previous top citation. Search cannot reliably combine multiple clauses, reason through every exception or recover text that never made it into the import.

Use a recent browser with WebAssembly SIMD and `Intl.Segmenter`. Available memory can limit the size of a document a device can process.

## Train and run the Python pipeline

From the repository root, install the frontend and Python dependencies. The requirements include the English spaCy model.

```bash
(cd frontend && npm ci)
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
```

The API expects a PyTorch checkpoint in `backend/model/checkpoints/best/` and a FAISS index in `backend/data/rag_index/`. To build them from scratch, run the following steps in order.

```bash
python backend/data/download_data.py
python backend/data/preprocess.py
python backend/model/train.py
python backend/model/evaluate.py
python backend/data/build_rag_index.py
```

The [data script](../backend/data/download_data.py) loads [TOS_DatasetV3](https://huggingface.co/datasets/CodeHima/TOS_DatasetV3) for training. It also collects ToS;DR cases and supplements small results with curated examples. Reference examples can age, so check a company’s current terms before relying on them.

Run `./run.sh` from the project root to start both services. For separate logs, run `uvicorn --app-dir backend server:app --reload --port 8000` in the activated environment and `cd frontend && npm run dev` in another terminal. The development UI at [localhost:5173](http://localhost:5173) sends documents to the local API. The public build performs analysis in the browser.

## Model evaluation

The same pre-segmented clauses went through the five-epoch PyTorch classifier and its 8-bit ONNX export. Agreement measures how often both versions chose the same label.

| Test set | PyTorch accuracy / macro F1 | ONNX accuracy / macro F1 | Agreement |
| --- | --- | --- | --- |
| Original split, 980 rows | 84.08% / 0.822 | 85.10% / 0.833 | 95.10% |
| Unique texts absent from training and validation, 929 rows | 83.96% / 0.820 | 85.25% / 0.834 | 95.05% |

The original split included 50 rows with exact matches in training or validation. Removing them and one more duplicate left 929 rows. Similar wording and examples from the same company may still appear across splits. These figures exclude text extraction, clause segmentation and retrieval.

### Legal-BERT on the original test split

| Class | Precision | Recall | F1 | Clauses |
| --- | --- | --- | --- | --- |
| Fair | 0.893 | 0.901 | 0.897 | 493 |
| Potentially Unfair | 0.737 | 0.826 | 0.779 | 247 |
| Clearly Unfair | 0.854 | 0.733 | 0.789 | 240 |
| **Macro average** | **0.828** | **0.820** | **0.822** | **980** |

### Earlier three-epoch comparison

These figures come from the validation set. DistilBERT had the highest macro F1 and shortest training time in this experiment. The deployed model uses Legal-BERT trained for five epochs.

| Metric | Legal-BERT | BERT-base | DistilBERT |
| --- | --- | --- | --- |
| Macro F1 | 0.8153 | 0.8213 | 0.8313 |
| Precision | 0.8265 | 0.8244 | 0.8370 |
| Recall | 0.8096 | 0.8184 | 0.8265 |
| Training time | 45.8 min | 108.6 min | 25.7 min |

### Compare a new export

With the processed splits, trained checkpoint and FAISS index available, run these commands from the repository root. Exporting replaces the runtime assets in `frontend/public/models/`.

```bash
python -m pip install onnx onnxruntime
python scripts/export_browser.py
python scripts/evaluate_browser.py
```

The [evaluation script](../scripts/evaluate_browser.py) reports both the original and deduplicated results. Follow the [model release steps](deployment.md#update-the-models) to publish a new set of assets.
