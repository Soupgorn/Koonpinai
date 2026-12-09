"""Deployment regression tests use synthetic files and mock all Docker operations."""

from io import BytesIO
import importlib.util
import json
from pathlib import Path
import signal
import stat
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from zipfile import ZipFile, ZipInfo

SPEC = importlib.util.spec_from_file_location(
    "deploy_release", Path(__file__).resolve().parents[1] / "scripts/deploy-release.py",
)
deploy = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(deploy)
import release_provenance as provenance

CANDIDATE = {
    "commit": "a" * 40, "web": "sha256:" + "b" * 64, "tools": "sha256:" + "c" * 64,
    "postgres": "sha256:" + "d" * 64, "artifactSha256": "e" * 64, "archiveSha256": "f" * 64,
    "verificationRun": "123", "verificationAttempt": "1",
}
PREVIOUS = {**CANDIDATE, "commit": "1" * 40, "web": "sha256:" + "2" * 64, "artifactSha256": "3" * 64}
MANIFEST = {
    "databaseEndpoint": {"kind": "self-hosted", "host": "postgres", "port": 5432, "database": "koonpinai"},
    "database": {"file": "/run/secrets/database", "format": "text"},
    "authSecret": {"file": "/run/secrets/auth", "format": "text"},
    "clientSecret": {"file": "/run/secrets/oidc", "format": "text"},
    "caFile": "/run/secrets/ca.crt", "port": 3000, "host": "0.0.0.0",
    "artifactSha256": PREVIOUS["artifactSha256"],
}


class PromotionTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        config = {
            "KOONPINAI_RELEASE_STATE_DIR": str(self.root / "state"),
            "KOONPINAI_MANIFEST_STAGING_DIR": str(self.root / "staging"),
            "KOONPINAI_WEB_SECRET_DIR": str(self.root / "runtime"),
            "KOONPINAI_HEALTH_TIMEOUT": "15",
        }
        for name in ("state", "staging", "runtime"):
            (self.root / name).mkdir(mode=0o700)
        self.promotion = deploy.Promotion(config)
        self.promotion.manifest.write_text(json.dumps(MANIFEST))
        (self.root / "release.json").write_text(json.dumps(CANDIDATE))
        self.events = []
        self.web = None
        self.state = {"active": None, "previous": None, "pending": None}
        self.postgres = (CANDIDATE["postgres"], "running", "healthy")

    def run_promotion(self, *, fail=None, ledger_failure=False, commit=CANDIDATE["commit"], restore_failure=False):
        def save(active, previous=None, pending=None):
            self.state = {"active": active, "previous": previous, "pending": pending}
            self.events.append(("save", active, previous, pending))

        def service(_release, name):
            return self.web if name == "web" else self.postgres

        def compose(release, *args):
            self.events.append(("compose", release["commit"], args))
            if args[0] == "stop":
                self.web = (release["web"], "exited")
            if ledger_failure and "check-migrations" in args:
                raise deploy.DeploymentError("ledger differs")

        def switch(release):
            self.events.append(("switch", release["commit"]))
            self.web = (release["web"], "running", "healthy")
            if release == CANDIDATE and fail:
                raise fail
            if release == PREVIOUS and restore_failure:
                raise deploy.DeploymentError("rollback health failed")

        with (
            patch.object(deploy, "validate_replica"),
            patch.object(self.promotion, "preflight"),
            patch.object(self.promotion, "state", side_effect=lambda: self.state.copy()),
            patch.object(self.promotion, "save", side_effect=save),
            patch.object(self.promotion, "store_compose"),
            patch.object(self.promotion, "load_bundle"),
            patch.object(self.promotion, "compose", side_effect=compose),
            patch.object(self.promotion, "service", side_effect=service),
            patch.object(self.promotion, "switch_web", side_effect=switch),
        ):
            self.promotion.promote(self.root, commit, self.root)

    def test_accepts_first_release_only_after_switch(self):
        self.run_promotion()
        self.assertEqual(self.state, {"active": CANDIDATE, "previous": None, "pending": None})
        self.assertEqual(json.loads(self.promotion.manifest.read_text())["artifactSha256"], CANDIDATE["artifactSha256"])
        self.assertEqual(self.promotion.manifest.stat().st_mode & 0o777, 0o400)
        names = [event[0] for event in self.events]
        self.assertEqual(names, ["compose", "compose", "save", "switch", "save"])

    def test_subsequent_success_preserves_previous_image_identity(self):
        self.state["active"] = PREVIOUS
        self.web = (PREVIOUS["web"], "running", "healthy")
        self.run_promotion()
        self.assertEqual(self.state["previous"], PREVIOUS)

    def test_first_failure_stops_web_and_restores_manifest_without_touching_database(self):
        with self.assertRaises(deploy.DeploymentError):
            self.run_promotion(fail=deploy.DeploymentError("health failed"))
        self.assertEqual(json.loads(self.promotion.manifest.read_text()), MANIFEST)
        self.assertIsNone(self.state["active"])
        self.assertEqual(self.web, (CANDIDATE["web"], "exited"))
        self.assertFalse(any("postgres" in event[-1] for event in self.events if event[0] == "compose"))

    def test_term_restores_distinct_previous_image_and_propagates_signal(self):
        self.state["active"] = PREVIOUS
        self.web = (PREVIOUS["web"], "running", "healthy")
        with self.assertRaises(deploy.Interrupted) as error:
            self.run_promotion(fail=deploy.Interrupted(signal.SIGTERM))
        self.assertEqual(error.exception.signum, signal.SIGTERM)
        self.assertEqual(self.web, (PREVIOUS["web"], "running", "healthy"))
        self.assertIsNone(self.state["pending"])
        self.assertEqual(json.loads(self.promotion.manifest.read_text()), MANIFEST)

    def test_recovery_runs_before_any_new_candidate(self):
        self.state["pending"] = {"release": CANDIDATE, "manifest": MANIFEST}
        self.web = (CANDIDATE["web"], "running", "healthy")
        with self.assertRaisesRegex(deploy.DeploymentError, "Recovered interrupted"):
            self.run_promotion()
        self.assertIsNone(self.state["pending"])
        self.assertFalse(any(event[0] == "switch" for event in self.events))
        self.assertFalse(any("check-migrations" in event[-1] for event in self.events if event[0] == "compose"))

    def test_failed_rollback_keeps_recoverable_journal(self):
        self.state["active"] = PREVIOUS
        self.web = (PREVIOUS["web"], "running", "healthy")
        with self.assertRaisesRegex(deploy.DeploymentError, "rollback health failed"):
            self.run_promotion(fail=deploy.DeploymentError("health failed"), restore_failure=True)
        self.assertEqual(self.state["pending"]["release"], CANDIDATE)
        self.assertEqual(self.state["active"], PREVIOUS)

    def test_wrong_commit_bad_ledger_and_wrong_database_fail_before_switch(self):
        with self.assertRaisesRegex(deploy.DeploymentError, "another commit"):
            self.run_promotion(commit=PREVIOUS["commit"])
        with self.assertRaisesRegex(deploy.DeploymentError, "ledger differs"):
            self.run_promotion(ledger_failure=True)
        self.postgres = ("sha256:" + "0" * 64, "running", "healthy")
        with self.assertRaisesRegex(deploy.DeploymentError, "scanned image"):
            self.run_promotion()
        self.assertFalse(any(event[0] in ("switch", "save") for event in self.events))

    def test_archive_digest_rejected_before_loading(self):
        archive = self.root / "images.tar.gz"
        archive.write_bytes(b"modified archive")
        with patch.object(self.promotion, "docker") as docker:
            with self.assertRaisesRegex(deploy.DeploymentError, "digest mismatch"):
                self.promotion.load_bundle(self.root, CANDIDATE, archive)
        docker.assert_not_called()

    def test_lock_refuses_overlapping_promotions(self):
        with deploy.deployment_lock(self.root):
            with self.assertRaisesRegex(deploy.DeploymentError, "Another promotion"):
                with deploy.deployment_lock(self.root):
                    self.fail("Unexpected second lock")

    def test_replica_must_be_exact_approved_remote_mount(self):
        config = {"KOONPINAI_BACKUP_REPLICA_DIR": "/replica",
                  "KOONPINAI_BACKUP_REPLICA_SOURCE": "backup.example:/koonpinai",
                  "KOONPINAI_BACKUP_REPLICA_FSTYPE": "nfs4"}
        with patch.object(deploy, "command") as findmnt:
            findmnt.return_value = json.dumps({"filesystems": [
                {"target": "/replica", "source": "backup.example:/koonpinai", "fstype": "nfs4"},
            ]})
            deploy.validate_replica(config)
            findmnt.return_value = json.dumps({"filesystems": [
                {"target": "/replica", "source": "/dev/vda1", "fstype": "ext4"},
            ]})
            with self.assertRaises(deploy.DeploymentError):
                deploy.validate_replica(config)

    def test_journal_persists_both_accepted_identities_and_pending_manifest(self):
        self.promotion.save(PREVIOUS, None, {"release": CANDIDATE, "manifest": MANIFEST})
        self.assertEqual(self.promotion.journal.stat().st_mode & 0o777, 0o600)
        with patch.object(deploy, "private_path"):
            reloaded = deploy.Promotion(self.promotion.config).state()
            self.assertEqual(reloaded["active"], PREVIOUS)
            self.assertEqual(reloaded["pending"]["manifest"], MANIFEST)
            self.promotion.save(CANDIDATE, PREVIOUS)
            accepted = deploy.Promotion(self.promotion.config).state()
        self.assertEqual(accepted["active"], CANDIDATE)
        self.assertEqual(accepted["previous"], PREVIOUS)
        self.assertIsNone(accepted["pending"])

    def test_runtime_manifest_and_fs_reject_unsafe_secret_targets(self):
        deploy.validate_manifest(MANIFEST)
        with self.assertRaises(deploy.DeploymentError):
            deploy.validate_manifest({**MANIFEST, "database": {"file": "/tmp/other", "format": "text"}})
        with self.assertRaises(deploy.DeploymentError):
            deploy.private_path(self.promotion.manifest, self.promotion.manifest.stat().st_uid, 0o400)


class ProvenanceTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name)
        self.archive = self.path / "artifact.zip"
        self.destination = self.path / "out"
        self.destination.mkdir()

    def write_archive(self, entries):
        with ZipFile(self.archive, "w") as archive:
            for name, mode in entries:
                info = ZipInfo(name)
                info.create_system = 3
                info.external_attr = mode << 16
                archive.writestr(info, b"fixture")

    def test_extracts_only_expected_regular_files(self):
        self.write_archive([("release.json", stat.S_IFREG), ("images.tar.gz", stat.S_IFREG)])
        provenance.extract(self.archive, self.destination)
        self.assertEqual({p.name for p in self.destination.iterdir()}, {"release.json", "images.tar.gz"})

    def test_rejects_traversal_and_symlinks_before_extracting(self):
        for name, mode in [("../escape", stat.S_IFREG), ("/escape", stat.S_IFREG),
                           ("images.tar.gz", stat.S_IFLNK), ("images.tar.gz", stat.S_IFIFO)]:
            with self.subTest(name=name, mode=mode):
                self.write_archive([("release.json", stat.S_IFREG), (name, mode)])
                with self.assertRaises(provenance.ProvenanceError):
                    provenance.extract(self.archive, self.destination)
                self.assertEqual(list(self.destination.iterdir()), [])

    def test_download_checks_raw_digest_and_uses_a_separate_tokenless_request(self):
        artifact = {"id": 11, "digest": "sha256:" + "0" * 64}
        url = "https://artifacts.example.invalid/signed"
        redirect = HTTPError("https://api.github.com/artifacts/11/zip", 302, "redirect",
                             {"Location": url}, BytesIO())
        with patch.object(provenance, "api", side_effect=redirect), patch.object(provenance, "build_opener") as opener:
            opener.return_value.open.return_value = BytesIO(b"unexpected ZIP data")
            with self.assertRaisesRegex(provenance.ProvenanceError, "digest mismatch"):
                provenance.download(artifact, self.archive)
        opener.return_value.open.assert_called_once_with(url, timeout=60)
        self.assertEqual(list(self.destination.iterdir()), [])

    def test_rejects_artifact_id_mismatch_and_expiration(self):
        commit = CANDIDATE["commit"]
        run = {"workflow_id": 10, "event": "push", "head_branch": "main", "head_sha": commit,
               "head_repository": {"full_name": provenance.REPO}, "status": "completed",
               "conclusion": "success", "run_attempt": 2}
        item = {"id": 11, "digest": "sha256:" + "a" * 64, "expired": False, "name": f"koonpinai-{commit}-2"}

        def api(path):
            responses = {"/actions/workflows/verify.yml": {"id": 10}, "/actions/runs/123": run,
                         "/actions/runs/123/artifacts?per_page=100": {"total_count": 1, "artifacts": [item]}}
            return BytesIO(json.dumps(responses[path]).encode())

        with patch.object(provenance, "api", side_effect=api):
            self.assertEqual(provenance.resolve_artifact(commit, "123", "11"), (item, "2"))
            with self.assertRaises(provenance.ProvenanceError):
                provenance.resolve_artifact(commit, "123", "99")
            item["expired"] = True
            with self.assertRaises(provenance.ProvenanceError):
                provenance.resolve_artifact(commit, "123", "11")
            item["expired"] = False
            run["event"] = "pull_request"
            with self.assertRaises(provenance.ProvenanceError):
                provenance.resolve_artifact(commit, "123", "11")


if __name__ == "__main__":
    unittest.main()
