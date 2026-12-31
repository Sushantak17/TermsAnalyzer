"""Lightweight availability checks for the two public TermsAnalyzer deployments."""

import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPException
from urllib.parse import urljoin
from urllib.request import Request, urlopen

SITES = {
    "GitHub Pages": "https://sushantak17.github.io/TermsAnalyzer/",
    "Hugging Face": "https://sushantak17-termsanalyzer.static.hf.space/",
}


def read(url, limit):
    request = Request(url, headers={"User-Agent": "TermsAnalyzer-uptime/1.0"})
    with urlopen(request, timeout=10) as response:
        if response.status != 200:
            raise ValueError(f"HTTP {response.status}")
        return response.read(limit)


def check(site):
    html = read(site, 64_000)
    entry = re.search(rb'src="(/TermsAnalyzer/assets/index-[\w-]+\.js)"', html)
    if b'id="root"' not in html or not entry:
        raise ValueError("Missing app root or JavaScript entry")
    script = read(urljoin(site, entry[1].decode()), 1024)
    if len(script) < 100 or script.lstrip().startswith(b"<"):
        raise ValueError("Invalid JavaScript response")
    cases = json.loads(read(urljoin(site, "/TermsAnalyzer/models/cases.json"), 1_000_000))
    if not isinstance(cases, list) or not cases or "clause_text" not in cases[0]:
        raise ValueError("Missing reference cases")
    revision = read(urljoin(site, "revision.txt"), 128).strip()
    if not re.fullmatch(rb"[a-f0-9]{40}", revision):
        raise ValueError("Invalid release revision")
    return revision.decode()


def probe(site):
    for attempt in range(1, 4):
        try:
            return {"revision": check(site)}
        except (HTTPException, OSError, ValueError, TypeError) as error:
            print(f"{site} attempt {attempt} failed: {error}", flush=True)
            if attempt == 3:
                return {"error": str(error)}
            time.sleep(15)


def monitor():
    with ThreadPoolExecutor(max_workers=len(SITES)) as pool:
        return dict(zip(SITES, pool.map(probe, SITES.values())))


def github(endpoint, data=None, method="POST"):
    args = ["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{endpoint}"]
    if data is not None:
        args += ["--method", method, "--input", "-"]
    else:
        args += ["--paginate", "--slurp"]
    result = subprocess.run(args, input=json.dumps(data) if data else None, text=True,
                            stdout=subprocess.PIPE, check=True, timeout=45)
    return json.loads(result.stdout)


def open_incidents():
    # Never close a human-authored issue, even if it copies a monitor title.
    pages = github("issues?state=open&creator=github-actions%5Bbot%5D&per_page=100")
    return {issue["title"]: issue["number"] for page in pages for issue in page
            if issue["user"]["login"] == "github-actions[bot]" and "pull_request" not in issue
            and (issue["body"] or "").startswith("<!-- terms-uptime -->")}


def notify(name, down, incidents, test=False):
    owner = os.environ["GITHUB_REPOSITORY_OWNER"]
    run = f"https://github.com/{os.environ['GITHUB_REPOSITORY']}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    title = "[Uptime test] TermsAnalyzer notification check" if test else f"[Uptime] {name} unavailable"
    number = incidents.get(title)
    if down and number is None:
        if test:
            text = "This is a notification test. No outage is being reported."
        else:
            other = next(label for label in SITES if label != name)
            text = (f"[{name}]({SITES[name]}) failed three consecutive checks. "
                    f"Check the [other deployment]({SITES[other]}) while investigating.")
        body = f"<!-- terms-uptime -->\n@{owner} {text}\n\n[Check details]({run}) at {now}."
        created = github("issues", {"title": title, "body": body, "assignees": [owner]})
        number = incidents[title] = created["number"]
        print(f"Opened #{number} for {name}")
    elif not down and number is not None:
        text = "The notification test is complete." if test else f"[{name}]({SITES[name]}) is responding again."
        github(f"issues/{number}/comments", {"body": f"@{owner} {text} [Check details]({run}) at {now}."})
        github(f"issues/{number}", {"state": "closed", "state_reason": "completed"}, "PATCH")
        del incidents[title]
        print(f"Closed #{number} for {name}")
    return number


def main():
    results = monitor()
    incidents = open_incidents()
    failed = []
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        for name, result in results.items():
            down = "error" in result
            if down:
                failed.append(name)
            status = "Failed three checks" if down else "Available at " + result["revision"][:7]
            print(f"[{name}]({SITES[name]}) – {status}\n", file=summary)
            print(name, status)
            try:
                notify(name, down, incidents)
            except (subprocess.SubprocessError, ValueError, KeyError) as error:
                print(f"Unable to update {name} incident: {error}", file=sys.stderr)
                failed.append(f"{name} notification")
        if os.getenv("TEST_ALERT") == "true":
            notify("test", True, incidents, test=True)
            notify("test", False, incidents, test=True)
    if failed:
        sys.exit("Uptime check failed for " + ", ".join(failed))


if __name__ == "__main__":
    main()
