import unittest
from unittest.mock import patch

from scripts import uptime

HOME = b'<div id="root"></div><script src="/TermsAnalyzer/assets/index-build.js"></script>'
HEALTHY = [HOME, b"let a = 1;" * 20, b'[{"clause_text":"Example"}]', b"b" * 40 + b"\n"]


class UptimeTests(unittest.TestCase):
    def test_distinct_roots_and_shared_asset_paths(self):
        for url in uptime.SITES.values():
            with self.subTest(url=url), patch.object(uptime, "read", side_effect=HEALTHY) as fetch:
                self.assertEqual(uptime.check(url), "b" * 40)
                paths = [call.args[0] for call in fetch.call_args_list]
                self.assertEqual(paths[0], url)
                self.assertTrue(paths[1].endswith("/TermsAnalyzer/assets/index-build.js"))
                self.assertTrue(paths[2].endswith("/TermsAnalyzer/models/cases.json"))
                self.assertEqual(paths[3], url + "revision.txt")

    def test_error_pages_and_missing_assets_are_not_healthy(self):
        for i, bad in enumerate([b"Maintenance", b"<html>" * 50, b"[]", b"404"]):
            with self.subTest(i=i), patch.object(uptime, "read", side_effect=HEALTHY[:i] + [bad]):
                with self.assertRaises(ValueError):
                    uptime.check("https://example.org/")

    @patch.object(uptime.time, "sleep")
    def test_transient_error_recovers(self, sleep):
        with patch.object(uptime, "check", side_effect=[TimeoutError("slow"), "ok"]):
            self.assertEqual(uptime.probe("example"), {"revision": "ok"})
        sleep.assert_called_once_with(15)

    @patch.object(uptime.time, "sleep")
    def test_failed_host_does_not_mask_healthy_host(self, sleep):
        def simulate(url):
            if url == uptime.SITES["Hugging Face"]:
                raise OSError("offline")
            return "ok"

        with patch.object(uptime, "check", side_effect=simulate) as check:
            results = uptime.monitor()
        self.assertEqual(check.call_count, 4)
        self.assertEqual(sleep.call_count, 2)
        self.assertEqual(results["Hugging Face"], {"error": "offline"})
        self.assertEqual(results["GitHub Pages"], {"revision": "ok"})


@patch.dict(uptime.os.environ, GITHUB_REPOSITORY_OWNER="owner", GITHUB_REPOSITORY="owner/repo",
            GITHUB_RUN_ID="123")
class NotificationTests(unittest.TestCase):
    @patch.object(uptime, "github")
    def test_one_incident_per_host_and_recovery(self, api):
        api.return_value = {"number": 5}
        opened = {}
        uptime.notify("GitHub Pages", True, opened)
        uptime.notify("GitHub Pages", True, opened)
        uptime.notify("Hugging Face", False, opened)
        api.assert_called_once()
        self.assertIn("@owner", api.call_args.args[1]["body"])
        self.assertEqual(api.call_args.args[1]["assignees"], ["owner"])
        uptime.notify("GitHub Pages", False, opened)
        self.assertEqual(api.call_count, 3)
        self.assertEqual(api.call_args_list[1].args[0], "issues/5/comments")
        self.assertEqual(api.call_args.args[1]["state"], "closed")
        self.assertEqual(opened, {})

    @patch.object(uptime, "github")
    def test_filter_unrelated_issues_and_pull_requests(self, api):
        bot = {"title": "t", "number": 3, "user": {"login": "github-actions[bot]"},
               "body": "<!-- terms-uptime -->\nmessage"}
        api.return_value = [[bot], [dict(bot, number=4, user={"login": "human"}),
                                    dict(bot, number=5, body=None), dict(bot, number=6, pull_request={})]]
        self.assertEqual(uptime.open_incidents(), {"t": 3})

    @patch.object(uptime, "github")
    def test_manual_test_does_not_close_a_real_outage(self, api):
        api.return_value = {"number": 6}
        opened = {"[Uptime] Hugging Face unavailable": 5}
        uptime.notify("test", True, opened, test=True)
        uptime.notify("test", False, opened, test=True)
        self.assertEqual(opened, {"[Uptime] Hugging Face unavailable": 5})
        self.assertIn("No outage", api.call_args_list[0].args[1]["body"])
