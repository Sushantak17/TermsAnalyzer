# TermsAnalyzer

**AI-powered Terms of Service & Privacy Policy Analyzer**

TermsAnalyzer automatically reads ToS/Privacy Policy documents, identifies potentially unfair or risky clauses, and explains *why* they're problematic using real-world examples from the [ToS;DR](https://tosdr.org) project.

![Python 3.13](https://img.shields.io/badge/Python-3.13-blue)
![Legal-BERT](https://img.shields.io/badge/Model-Legal--BERT-green)
![React](https://img.shields.io/badge/Frontend-React-61DAFB)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688)

---

[**Download the Chrome extension**](https://github.com/Sushantak17/TermsAnalyzer/releases/latest/download/TermsAnalyzer-Chrome.zip) · [**Try the live demo**](https://sushantak17.github.io/TermsAnalyzer/) · [CI/CD runs](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml) · [Browser models](https://github.com/Sushantak17/TermsAnalyzer/releases/tag/browser-models-v1)

[![Test and deploy](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml/badge.svg)](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml) [![Site uptime](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml/badge.svg)](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml)

## Public demo

Choose **View sample report** for an instant, saved five-clause example. Edit the text and click **Analyze Document** to run fresh predictions. Text and PDFs stay on your device.

**URL privacy.** Use public HTTPS links only. Clicking **Analyze Document** tries the original page first. When the browser cannot read it, the app automatically sends eligible URLs to [Jina Reader](https://jina.ai/reader/) for text extraction. If the HTML response is empty or temporarily unavailable, the app tries Jina Reader’s formatted text once. Explicit access denials and rate limits stop the import. Formatting can affect the clause count and score. Check **Document** for the exact text used. Typing alone sends nothing. Fragments are removed. The fallback skips query strings, IP addresses, local hostnames, nonstandard ports, common sensitive paths and visible authentication denials. These checks cannot identify every private link. Use **Paste Text** for private or signed documents, or if both imports fail.

GitHub Pages hosts the static React build. A Web Worker runs the quantized Legal-BERT classifier and MiniLM encoder with ONNX Runtime Web. The worker compares normalized embeddings against the exported FAISS vectors using dot products. There is no server to wake or API key to configure. The first analysis can download about 150 MB. Use a current browser with WebAssembly SIMD and Intl.Segmenter. Devices with limited memory may struggle.

The demo handles English text up to 100,000 characters and text PDFs up to 20 MB. It filters short fragments and evaluates up to 256 tokens per clause. Browser sentence splitting and estimated Flesch scores differ from spaCy and textstat. Reference matches are illustrative and may be outdated. Always check the source document.

### Ask your document

Open **Ask AI** after analyzing a document or viewing the sample report. Try “Can they close my account without warning?” or “What are the biggest risks?” Select any quoted clause to see its original wording in **Document** on the web or **Analyzed text** in the extension. Clause numbers follow the analysis order in this report, even if the list is sorted by risk.

- MiniLM indexes the analyzed clauses on demand on your device. The first semantic question may take longer on a large policy. Later questions reuse the index until the search worker has been idle for two minutes. No additional service, API key or paid model is required.
- Search ranks passages using embedding similarity and word overlap. Results show up to three excerpts with Legal-BERT risk labels. Requests for the biggest risks use the report’s actual flags. Enter “Clause 3” to look up a specific number.
- Answers are quotations from the current report. They can miss relevant clauses or surface related text that does not answer the question. A missing match does not establish that a right, restriction or exception is absent. Review the full document.
- Questions and history stay in memory. **Clear chat** removes the current conversation. A fresh report starts a new chat, and Chrome keeps each analyzed tab separate. The public URL import disclosure above still applies.

### Model validation

The local comparison uses the same tokenized clauses for the original PyTorch classifier and its 8-bit ONNX export.

| Evaluation set | PyTorch accuracy / macro F1 | ONNX accuracy / macro F1 | Label agreement |
|---|---|---|---|
| Original test split (980 rows) | 84.08% / 0.822 | 85.10% / 0.833 | 95.10% |
| Unique test texts absent from training and validation (929 rows) | 83.96% / 0.820 | 85.25% / 0.834 | 95.05% |

The original split contains 50 rows whose exact text appears in training or validation. Removing those and one further duplicate leaves 929 clauses. Similar wording or clauses from the same company may still cross splits. These scores exclude extraction, segmentation and retrieval. To reproduce locally, run `python scripts/evaluate_browser.py` with the processed splits, trained checkpoint, exported classifier, project dependencies and ONNX Runtime available.

### Deployment and rollback

The [GitHub Pages site](https://sushantak17.github.io/TermsAnalyzer/) publishes the [tested commit](https://sushantak17.github.io/TermsAnalyzer/revision.txt). The [Hugging Face backup](https://sushantak17-termsanalyzer.static.hf.space/) serves the same tested files. Its [revision](https://sushantak17-termsanalyzer.static.hf.space/revision.txt) should match Pages after each successful deployment.

[GitHub Actions](.github/workflows/pages.yml) runs on pull requests and pushes to main. It checks lint, unit tests and Python syntax, downloads the versioned model archive, verifies its SHA-256, builds the Pages site and exercises real inference and PDF handling in Chromium, Firefox and WebKit. Only successful main builds can publish. After checking the live Pages revision, the deployment job downloads that run’s Pages artifact and mirrors it to the static Space. The root index uses the same /TermsAnalyzer/ asset and model paths on both hosts. The job checks both revisions and compares the Space’s entry script and reference data to the build. If the second publish fails, Pages can be ahead. Fix the error and dispatch the workflow on the current main branch to restore both sites. Manual runs under Actions can select a different hosted runner if a pool is busy.

For a manual fallback, the `isolated` option on main requires two disposable runners with labels `terms-<run_id>-<attempt>-verify` and `terms-<run_id>-<attempt>-deploy`. Provision them only for a reviewed commit, with no host mounts or Docker socket. Install Playwright system dependencies in the verification image. The isolated path uses the same checks and artifact as the hosted path. Normal pushes and pull requests use GitHub-hosted Ubuntu runners.

To roll back, revert the affected commits on main and let the same checks redeploy the previous code.

Keep the repository public, Pages enabled with GitHub Actions as its source, and the pinned model release available. The [Space](https://huggingface.co/spaces/Sushantak17/TermsAnalyzer) uses [Hugging Face Trusted Publishing](https://huggingface.co/docs/hub/en/repositories-github-actions#trusted-publishing) with short-lived GitHub Actions credentials. Keep the trust restricted to this repository ID and name, refs/heads/main, .github/workflows/pages.yml on main and the github-pages environment. The Space is a generated mirror. Make changes in GitHub because the next sync removes obsolete files.

To replace the model, use [the export script](scripts/export_browser.py) with the trained checkpoint, FAISS index, ONNX and ONNX Runtime installed. Package the six output files, create a new release and update the URL and digest in [fetch-models.sh](scripts/fetch-models.sh). Regenerate the sample report when changing models.

### Uptime and notifications

[Site uptime](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml) checks both public sites independently at minutes 07, 22, 37 and 52 of each hour (UTC). It checks the app shell, JavaScript entry, reference examples and revision. It avoids downloading the full models or calling Jina Reader on each check. The release pipeline separately tests real inference and matching revisions.

After three failed attempts 15 seconds apart, the monitor opens a public issue for the affected site and assigns and mentions the repository owner. Repeat failures keep the same issue open. The next healthy check mentions the owner and closes it. GitHub notification preferences control web and email delivery. A manual run with **test_alert** selected creates and closes a separate notification test. Running the workflow normally has no test notification.

[GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or skipped. After 60 days without repository activity GitHub can disable scheduled workflows. If disabled, open **Actions → Site uptime → Enable workflow**, then run it manually to verify both sites. A GitHub Actions outage can also delay notifications.

### Preview the public build locally

```bash
./scripts/fetch-models.sh
cd frontend
npm ci
npm test
npm run build:pages
npx playwright install chromium
npm run test:e2e -- --project=chromium
npm run preview -- --base=/TermsAnalyzer/
```

## Local FastAPI pipeline

```
Input (URL / Text / PDF)
    ↓
Text Extraction (trafilatura / PyPDF2)
    ↓
Clause Segmentation (spaCy)
    ↓
Risk Classification (Fine-tuned Legal-BERT)
    ↓
RAG Explanations (FAISS + ToS;DR knowledge base)
    ↓
Color-Coded Results + Export
```

### Key Components

1. **Clause Segmentation** — spaCy-based sentence splitting with a merging heuristic that combines short fragments into meaningful clauses
2. **Risk Classification** — Legal-BERT (`nlpaueb/legal-bert-base-uncased`) fine-tuned on the [TOS_Dataset](https://huggingface.co/datasets/CodeHima/TOS_Dataset) for 3-class fairness classification
3. **RAG Explanations** — When a clause is flagged, we retrieve the most similar previously-annotated clause from the ToS;DR knowledge base and show its explanation. This uses sentence-transformers + FAISS for fast similarity search.

---

## Setup

```bash
# clone and enter project
git clone https://github.com/Sushantak17/TermsAnalyzer.git
cd TermsAnalyzer
(cd frontend && npm ci)

# create virtual environment
python3 -m venv venv
source venv/bin/activate

# install dependencies
pip install -r requirements.txt
python -m spacy download en_core_web_sm
```

## Training the Model

```bash
# step 1: download datasets
python backend/data/download_data.py

# step 2: preprocess (clean, split, balance)
python backend/data/preprocess.py

# step 3: fine-tune Legal-BERT (~15-25 min on Apple Silicon)
python backend/model/train.py

# step 4: evaluate
python backend/model/evaluate.py

# step 5: build RAG index
python backend/data/build_rag_index.py
```

## Running the App

```bash
# option 1: use the run script (starts both backend + frontend)
./run.sh

# option 2: start manually
# terminal 1 — backend
uvicorn --app-dir backend server:app --reload --port 8000

# terminal 2 — frontend
cd frontend && npm run dev
```

Open `http://localhost:5173` — paste a ToS URL, upload a PDF, or paste text directly.

## Browser Extension

[Download TermsAnalyzer-Chrome.zip](https://github.com/Sushantak17/TermsAnalyzer/releases/latest/download/TermsAnalyzer-Chrome.zip) · [Release notes and SHA-256](https://github.com/Sushantak17/TermsAnalyzer/releases/latest) · [Build history](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/extension.yml)

This Manifest V3 extension runs Legal-BERT and MiniLM on your device. The ZIP is about 90 MB and expands to about 150 MB. The models, tokenizer files, reference cases and WebAssembly runtime are bundled, so you can analyze a loaded page without a server or network connection.

1. Extract **TermsAnalyzer-Chrome.zip** into a permanent folder. Use the release asset, not GitHub’s source code archive.
2. In Chrome 120 or newer, open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Open the policy you want to review. Click the purple TermsAnalyzer icon in Chrome’s toolbar or select TermsAnalyzer from the Extensions menu (the puzzle piece).
5. Select **Analyze This Page**. Use **Overview** for risk and reading level, **Document** for the analyzed text, **Clauses** for the full list and **Ask AI** to search the clauses. Review the risk breakdown, filter the clauses and expand similar cases. **Highlight in Page** marks flags, **Clear** removes them and **New** resets the panel.

If you select **Analyze This Page** before granting access, the panel shows **Allow access to this tab**. Click the TermsAnalyzer icon on that tab to start the requested analysis automatically. Choose **Cancel** to clear the request.

**Privacy and limits.** The toolbar action grants temporary access to the active tab. The extension reads text from the rendered page and runs inference locally. It does not send the page or its address to Jina Reader or a backend. Invoke the icon again on a new tab. Chrome restricts internal pages, the Web Store and some viewers. Text inside frames or collapsed sections may be missed. For PDFs or sections of very long pages, use the web app. Always review predictions against the source.

**Switching tabs.** The panel follows the active tab by default. A new tab gets its own screen. **Reports in other tabs** takes you back to an open analysis. Switching back restores the report, selected section, filter, expanded examples, chat and highlights. Analysis continues in the background, one tab at a time.

**Pin report** keeps the current report and its chat visible while you browse other tabs in the same window. The panel names the source page. Select **Return to source tab** to work with that page, or **Use current tab** to unpin and follow the active page. Highlighting and **New** are available only on the source tab. **New** clears just that report. Reports stay in memory while the panel and original tabs are open. Reloading, navigating away, discarding or closing a source tab clears its report and pin. Closing the panel clears all reports in that panel.

**Comparing results.** The extension reads the rendered page. The web app imports public HTML directly or through Jina Reader and uses the same text extraction and scoring code. Personalized content, collapsed sections, client-side changes, region, older snapshots or a formatted text fallback can change the input. Check **Analyzed text** in the panel and **Document** in the app. To score exactly the same input, copy the panel text to **Paste Text**.

**Updates.** Watch this repository for releases, or use **Releases and updates** in the panel. Extract the latest ZIP, replace the contents of the same folder and click **Reload** on its card in `chrome://extensions`. Refresh the policy page. Chrome does not silently update unpacked extensions.

**CI/CD.** The [extension workflow](.github/workflows/extension.yml) checks pull requests and publishes on relevant pushes to main or manual runs on main. It builds a versioned ZIP, tests the extracted artifact in Chromium offline, publishes the tested ZIP and checksum, then downloads both for byte comparison. The manifest supplies major and minor versions. The workflow run number supplies the patch version. Keep model-only releases marked as non-latest to preserve the stable Chrome download link.

For a local build, run `./scripts/fetch-models.sh` from the repository root. In `frontend`, run `npm ci`, `npm run package:extension`, `npx playwright install chromium` and `npm run test:extension`. Load `frontend/dist-extension/` for development. The release files are in `frontend/dist-chrome/`.

---

## Evaluation

### Model Comparison (3-epoch, validation set)

| Metric | Legal-BERT | BERT-base | DistilBERT |
|--------|-----------|-----------|------------|
| Macro F1 | **0.8153** | 0.8213 | 0.8313 |
| Precision | **0.8265** | 0.8244 | 0.8370 |
| Recall | **0.8096** | 0.8184 | 0.8265 |
| Training Time | **45.8 min** | 108.6 min | 25.7 min |

> **Note:** Models were compared using **validation set** metrics for model selection. DistilBERT achieves the highest validation F1 (0.831) while being 2× faster than Legal-BERT and 4× faster than BERT-base. The production model uses Legal-BERT (fine-tuned for 5 epochs) for its domain robustness on complex legal text.

### Production Model (Legal-BERT, 5 epochs)

| Class | Precision | Recall | F1-Score | Support |
|-------|-----------|--------|----------|---------|
| Fair | 0.893 | 0.901 | 0.897 | 493 |
| Potentially Unfair | 0.737 | 0.826 | 0.779 | 247 |
| Unfair | 0.854 | 0.733 | 0.789 | 240 |
| **Macro Avg** | **0.828** | **0.820** | **0.822** | **980** |

**Overall Accuracy:** 84.1% on the original 980-row test split. See [model validation](#model-validation) for the exact-text overlap check.

---

## Datasets

| Dataset | Purpose | Source |
|---------|---------|--------|
| TOS_Dataset | Model training (clause fairness) | [HuggingFace](https://huggingface.co/datasets/CodeHima/TOS_Dataset) |
| ToS;DR Cases | RAG knowledge base | [tosdr.org](https://tosdr.org) |
| CUAD | Benchmark comparison | [Atticus Project](https://www.atticusprojectai.org/cuad) |

---

## Project Structure

```
TermsAnalyzer/
├── run.sh                  # Launch script (backend + frontend)
├── requirements.txt        # Python dependencies
├── backend/                # Python backend
│   ├── server.py           # FastAPI REST API
│   ├── pipeline.py         # End-to-end analysis orchestration
│   ├── segmentation.py     # Clause segmentation (spaCy)
│   ├── report_gen.py       # PDF report generator
│   ├── model/
│   │   ├── train.py        # Legal-BERT fine-tuning
│   │   ├── evaluate.py     # Per-class metrics + confusion matrix
│   │   └── predict.py      # Inference module
│   ├── rag/
│   │   └── explainer.py    # RAG retrieval for explanations
│   ├── data/
│   │   ├── download_data.py    # Dataset fetching
│   │   ├── preprocess.py       # Data cleaning and splitting
│   │   └── build_rag_index.py  # FAISS index construction
│   └── evaluation/
│       ├── human_eval.py   # 50-clause agreement study
│       └── ablation.py     # Model comparison study
├── frontend/               # React + Vite UI
│   ├── src/
│   │   ├── App.jsx         # Main app component
│   │   ├── components/     # UI components
│   │   └── api/            # API client
│   └── package.json
└── extension/              # Chrome Extension (Manifest V3)
    ├── manifest.json       # Extension config
    ├── service-worker.js   # Background script
    ├── content-script.js   # In-page highlighting logic
    └── sidepanel/          # Side panel UI
```

---

## Tech Stack

- **Model**: Legal-BERT (fine-tuned) — domain-specific transformer pretrained on legal text
- **RAG**: sentence-transformers (`all-MiniLM-L6-v2`) + FAISS for similarity search
- **NLP**: spaCy for clause segmentation
- **Backend**: FastAPI with uvicorn
- **Frontend**: React + Vite
- **Training**: HuggingFace Transformers + Trainer API, MPS acceleration on Apple Silicon

---

## Limitations

- Trained on English ToS/Privacy Policies only
- Clause segmentation uses heuristics — complex legal formatting may cause splitting errors
- RAG explanations are limited to the ToS;DR knowledge base coverage
- Model confidence scores should not be interpreted as legal advice

## Future Work

- Support for CUAD-style commercial contract analysis
- Multi-language support
- Fine-grained subcategory classification (data-sharing, arbitration, tracking, etc.)

---

## License

MIT

## Acknowledgments

- [ToS;DR Project](https://tosdr.org) for their crowdsourced annotations
- [LEGAL-BERT](https://huggingface.co/nlpaueb/legal-bert-base-uncased) by NLP@AUEB
- [TOS_Dataset](https://huggingface.co/datasets/CodeHima/TOS_Dataset) on HuggingFace
