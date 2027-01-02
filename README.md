# TermsAnalyzer

Before you click “I agree,” you might want to know who can use your data or what happens if you cancel. TermsAnalyzer flags clauses worth a second look in terms of service and privacy policies. Ask a question and jump straight to the original wording.

## [Try the live demo ↗](https://sushantak17.github.io/TermsAnalyzer/)

**No sign-up or installation needed.** Select **View sample report**, open **Ask AI** and ask *“Can they close my account without warning?”* Click **Clause 3** to see the answer in context.

[![The sample report finds clause 3, which lets the service terminate an account without prior notice or explanation.](docs/sample-answer.png)](https://sushantak17.github.io/TermsAnalyzer/)

[Open the backup demo](https://sushantak17-termsanalyzer.static.hf.space/) · [Install the Chrome extension](#browser-extension) · [Run locally](#run-locally)

## Review your own policy

1. **Bring a document.** Paste English text, upload a PDF with selectable text or enter a public HTTPS link. Select **Analyze Document**.
2. **Start with the flags.** The overview shows the risk breakdown and reading level. Open **Clauses** to filter the list, or **Document** to read a clause alongside the surrounding text.
3. **Ask a question.** Try *“Can I get a copy of my data?”* or *“What are the biggest risks?”* For a specific detail, ask *“Where are disputes resolved?”* The sample highlights **California** in the original sentence. Check the full passage for exceptions. If the reader is unsure, you may see related text or no match.
4. **Keep a copy.** Select **Export → Download PDF Report** to save the summary, scores, clauses and reference examples. Once the analysis is ready, you can export it offline.

The sample opens immediately. The first time you analyze your own document, your browser may download about 150 MB of models and supporting files. The first detailed question can add about 34 MB for the on-device reader. The app accepts up to 100,000 characters of text and PDFs up to 20 MB. Scanned pages need OCR first.

> [!IMPORTANT]
> **Use Paste Text for private documents.** On the public demo, pasted text, uploaded PDFs and questions stay on your device. For public links, the app tries the website first. If that fails, it automatically sends eligible URLs to [Jina Reader](https://jina.ai/reader/) to retrieve the text. Never enter a private or signed link. [How URL import works](docs/development.md#public-url-import)

## What do the scores mean?

| Example | How to read it |
| --- | --- |
| **89% model confidence** | The model strongly favors the label it chose for this clause. It can still be wrong. |
| **26% similarity** | The clause has little in common with that particular reference example. The example may cover a different topic. |
| **1.62 out of 5** | The document score averages the clause ratings. Fair counts as 1, Potentially Unfair as 3 and Clearly Unfair as 5. |

The two percentages answer different questions. Neither tells you the chance of a legal outcome. A single clause can matter even when the average score is low. Always read the source before making a decision.

## Browser extension

[**Download the Chrome extension**](https://github.com/Sushantak17/TermsAnalyzer/releases/latest/download/TermsAnalyzer-Chrome.zip) · [Release notes and checksum](https://github.com/Sushantak17/TermsAnalyzer/releases/latest)

1. Unzip `TermsAnalyzer-Chrome.zip` into a folder you’ll keep.
2. In Chrome 120 or newer, open `chrome://extensions`, enable **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`.
3. Open a policy, click the purple **TermsAnalyzer** icon in the toolbar or Extensions menu, then select **Analyze This Page**. Use **Highlight in Page** to see flagged clauses as you read.

The extension reads the page you grant access to and runs the models locally. It works offline on a loaded page. The download is about 114 MB and uses about 185 MB once unpacked.

<details>
<summary><strong>Switching tabs, comparing results and updating the extension</strong></summary>

- **Tab access.** If you see **Allow access to this tab**, click the extension icon on that tab. The analysis starts automatically. Choose **Cancel** to clear the request. Chrome restricts internal pages, the Web Store and some document viewers.
- **Keeping a report open.** Each tab has its own report and chat. Choose **Pin report** to keep one visible across tabs. **Return to source tab** takes you back to the original page. **Use current tab** unpins the report. Closing the panel clears all reports. Reloading or leaving a source page clears its report.
- **Comparing results.** The extension reads the page on screen. The web app may receive different text because of formatting, region or hidden sections. Compare **Analyzed text** in Chrome with **Document** on the web. For a direct comparison, copy the extension’s text into **Paste Text** in the web app.
- **Updates.** Replace the contents of the original folder with the latest release, click **Reload** in `chrome://extensions` and refresh the policy page. Unpacked extensions need this manual update.

</details>

## How it works

The [React app](frontend/src/) and [Chrome extension](extension/) share the same [analysis code](frontend/src/browser/). A background worker runs the models on your device using ONNX Runtime Web.

- **Legal-BERT** classifies each clause as Fair, Potentially Unfair or Clearly Unfair.
- **MiniLM** finds reference examples for flagged clauses. **Ask AI** uses it to search the document you’re reading and link you to the relevant passages.
- **[deepset’s MiniLM reader](https://huggingface.co/deepset/minilm-uncased-squad2)** selects possible answers from the text. The [model notice](frontend/public/reader-NOTICE.txt) covers the quantized ONNX conversion.
- **GitHub Actions** tests the app in Chromium, Firefox and WebKit, then publishes the same build to GitHub Pages and Hugging Face. A separate workflow tests and releases the Chrome extension.

### Model validation

The browser classifier correctly labeled **85.25% of 929 unique test clauses** after excluding exact matches from training and validation. Its macro F1 was **0.834**. This measures classification alone. Importing a document, splitting clauses and finding relevant answers can introduce other errors.

[See the full evaluation and its limits](docs/development.md#model-evaluation) · [Explore the training code](backend/model/) · [Download the browser models](https://github.com/Sushantak17/TermsAnalyzer/releases/tag/browser-models-v1)

## Run locally

For the same experience as the public demo, use Node.js 24 and a Bash shell. You can use the published models without training them.

```bash
git clone https://github.com/Sushantak17/TermsAnalyzer.git
cd TermsAnalyzer
./scripts/fetch-models.sh
cd frontend
npm ci
npm run build:pages
npm run preview -- --base=/TermsAnalyzer/
```

Open [the local preview](http://localhost:4173/TermsAnalyzer/) or follow the address Vite prints if that port is busy.

- [Development guide](docs/development.md) · Run tests, build the extension, train Legal-BERT or start the Python API.
- [Deployment guide](docs/deployment.md) · Follow a release, check uptime alerts or roll back a deployment.

[![Test and deploy](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml/badge.svg)](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml)
[![Chrome extension](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/extension.yml/badge.svg)](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/extension.yml)
[![Site uptime](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml/badge.svg)](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml)

## Credits and license

Built with [Legal-BERT](https://huggingface.co/nlpaueb/legal-bert-base-uncased), [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), [CodeHima’s clause dataset](https://huggingface.co/datasets/CodeHima/TOS_DatasetV3) and reference examples from [ToS;DR](https://tosdr.org/) and the project’s curated collection.

The project code uses the MIT license.
