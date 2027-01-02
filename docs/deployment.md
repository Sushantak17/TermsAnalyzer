# Deploying and monitoring TermsAnalyzer

[Back to the README](../README.md) · [Development guide](development.md)

## Check what’s live

| Service | Open the app | Check the version |
| --- | --- | --- |
| GitHub Pages | [Primary demo](https://sushantak17.github.io/TermsAnalyzer/) | [Deployed commit](https://sushantak17.github.io/TermsAnalyzer/revision.txt) |
| Hugging Face | [Backup demo](https://sushantak17-termsanalyzer.static.hf.space/) | [Deployed commit](https://sushantak17-termsanalyzer.static.hf.space/revision.txt) |
| Chrome | [Download the extension](https://github.com/Sushantak17/TermsAnalyzer/releases/latest/download/TermsAnalyzer-Chrome.zip) | [Latest release and checksum](https://github.com/Sushantak17/TermsAnalyzer/releases/latest) |

The two websites should show the same commit after a successful deployment. Chrome has its own release number.

## Publish the web app

[**Test and deploy**](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/pages.yml) runs on pull requests and pushes to `main`. The [workflow](../.github/workflows/pages.yml) follows three steps.

1. **Verify the build.** Run lint, unit tests, uptime tests and Python syntax checks. Download the versioned models, check the SHA-256 digest and build the static site. Test inference and PDF handling in Chromium, Firefox and WebKit.
2. **Publish to GitHub Pages.** A passing build on `main` can deploy the tested artifact. The job checks that the live site serves the expected revision.
3. **Mirror to Hugging Face.** The same job copies the tested artifact to the [static Space](https://huggingface.co/spaces/Sushantak17/TermsAnalyzer). Both hosts use `/TermsAnalyzer/` for assets and models. The job verifies both revisions and compares the Space’s entry script and reference data with the build.

Keep the repository public, select GitHub Actions as the Pages source and retain the pinned model release. The Space uses [Hugging Face Trusted Publishing](https://huggingface.co/docs/hub/en/repositories-github-actions#trusted-publishing) with short-lived credentials. Scope the trust to this repository’s ID and name, `refs/heads/main`, the `.github/workflows/pages.yml` workflow on `main` and the `github-pages` environment. Edit the source in GitHub. The next sync removes obsolete files from the Space.

### Recover from a failed deployment

- **Different revisions.** Pages can be ahead if the mirror step fails. Fix the failing step and run **Actions → Test and deploy → Run workflow** on the current `main` branch. Check both revisions again.
- **Busy runners.** A manual run can use another hosted runner pool.
- **Rollback.** Revert the affected commits on `main`. The usual checks run again before the previous code goes live.

<details>
<summary>Manual fallback with isolated runners</summary>

The `isolated` option on `main` uses two disposable runners. Give one the label `terms-<run_id>-<attempt>-verify` and the other `terms-<run_id>-<attempt>-deploy`. Use a reviewed commit and keep host mounts and the Docker socket out of both runners. Install Playwright’s system dependencies in the verification image. The same checks and artifact apply. Ordinary pushes and pull requests use GitHub-hosted Ubuntu runners.

</details>

## Release the Chrome extension

The [extension workflow](../.github/workflows/extension.yml) checks pull requests. Relevant pushes to `main` and manual runs on `main` build a versioned ZIP, test the unpacked files offline in Chromium and publish the tested ZIP with its checksum. The job downloads both release assets again and compares them byte for byte.

The [manifest](../extension/manifest.json) sets the major and minor versions. The [workflow run number](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/extension.yml) sets the patch version. People using unpacked installations need to [update Chrome’s local copy](../README.md#browser-extension) themselves.

## Update the models

1. [Export and evaluate](development.md#compare-a-new-export) the trained model and reference index.
2. Package the six original classifier, encoder and reference files from `frontend/public/models/` into a versioned tarball. Put the files at the archive root.
3. Publish a model release. Leave it marked as **non-latest** so the stable Chrome download link still points to an extension release.
4. Update the release URL and SHA-256 digest in [fetch-models.sh](../scripts/fetch-models.sh). Regenerate the [sample report](../frontend/src/browser/sample.json) and test the web app and extension with the new assets.

### Update the answer reader

The [export script](../scripts/export_reader.py) uses the pinned deepset checkpoint with the same ONNX export dependencies as the classifier. Run `python scripts/export_reader.py` and package `reader.json`, `reader.onnx` and [reader-NOTICE.txt](../frontend/public/reader-NOTICE.txt) at the archive root. Keep the attribution with every distribution.

For local verification, put the candidate archive at `output/reader/terms-reader-v1.tar.gz`. Pin its SHA-256 in the fetch script and test both builds. Before pushing the code to main, publish the checked archive as a **non-latest** GitHub release under `browser-reader-v1`. Use a new version and digest for subsequent releases.

## Uptime and notifications

[**Site uptime**](https://github.com/Sushantak17/TermsAnalyzer/actions/workflows/uptime.yml) is scheduled at minutes 07, 22, 37 and 52 of each hour in UTC. The [monitor](../scripts/uptime.py) checks each site’s app shell, entry script, reference examples and revision. Full model inference runs in the release tests. These uptime checks do not contact Jina Reader.

After three failed attempts 15 seconds apart, the monitor opens a public issue for the affected site, assigns it to the repository owner and mentions them. Continued failures reuse the same issue. The next healthy check mentions the owner and closes it.

- **Test notifications.** Run the workflow manually with `test_alert` selected. It creates and closes a separate test issue. GitHub notification preferences control web and email delivery.
- **If checks stop.** [Scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) may be delayed or skipped, including during a GitHub Actions outage. After 60 days of repository inactivity, GitHub can disable the schedule. Choose **Actions → Site uptime → Enable workflow**, then run it manually to verify both sites.
