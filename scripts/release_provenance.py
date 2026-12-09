"""Resolve successful trusted CI evidence and read the exact GitHub ZIP safely."""

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile


REPO = "Soupgorn/Koonpinai"
API = f"https://api.github.com/repos/{REPO}"
LIMITS = {"release.json": 16 * 1024, "images.tar.gz": 2 * 1024**3}
ARCHIVE_LIMIT = sum(LIMITS.values()) + 1024**2


class ProvenanceError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def api(path):
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    token = os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return build_opener(NoRedirect()).open(Request(API + path, headers=headers), timeout=30)


def resolve_artifact(commit, run_id, expected_artifact=""):
    if not re.fullmatch(r"[1-9][0-9]*", run_id):
        raise ProvenanceError("A successful verification run ID is required")
    with api("/actions/workflows/verify.yml") as response:
        workflow = json.load(response)
    with api(f"/actions/runs/{run_id}") as response:
        run = json.load(response)
    if (run.get("workflow_id") != workflow["id"] or run.get("event") != "push"
            or run.get("head_branch") != "main" or run.get("head_sha") != commit
            or (run.get("head_repository") or {}).get("full_name") != REPO
            or run.get("status") != "completed" or run.get("conclusion") != "success"):
        raise ProvenanceError("Verification run is not a successful main push for the approved commit")
    attempt = str(run["run_attempt"])
    if not re.fullmatch(r"[1-9][0-9]*", attempt):
        raise ProvenanceError("Invalid verification attempt")
    with api(f"/actions/runs/{run_id}/artifacts?per_page=100") as response:
        listing = json.load(response)
    matches = [item for item in listing["artifacts"]
               if item.get("name") == f"koonpinai-{commit}-{attempt}" and item.get("expired") is False]
    if listing["total_count"] != len(listing["artifacts"]) or len(matches) != 1:
        raise ProvenanceError("A unique, current release artifact is required")
    artifact = matches[0]
    if not (re.fullmatch(r"[1-9][0-9]*", str(artifact["id"]))
            and re.fullmatch(r"sha256:[0-9a-f]{64}", artifact.get("digest") or "")
            and (not expected_artifact or str(artifact["id"]) == expected_artifact)):
        raise ProvenanceError("Release artifact identity differs from approval")
    return artifact, attempt


def download(artifact, destination):
    # GitHub returns a short-lived signed URL. Start a separate request without
    # the API token and refuse further redirects.
    try:
        with api(f"/actions/artifacts/{artifact['id']}/zip"):
            raise ProvenanceError("Expected GitHub artifact redirect")
    except HTTPError as error:
        if error.code != 302:
            raise
        location = error.headers.get("Location", "")
        error.close()
    url = urlsplit(location)
    if url.scheme != "https" or not url.hostname or url.username or url.password:
        raise ProvenanceError("Invalid artifact download URL")
    digest = hashlib.sha256()
    remaining = ARCHIVE_LIMIT
    with build_opener(NoRedirect()).open(location, timeout=60) as source, destination.open("xb") as output:
        while block := source.read(1024**2):
            remaining -= len(block)
            if remaining < 0:
                raise ProvenanceError("Artifact exceeds the download size limit")
            digest.update(block)
            output.write(block)
    if f"sha256:{digest.hexdigest()}" != artifact["digest"]:
        raise ProvenanceError("GitHub artifact digest mismatch")


def extract(archive, destination):
    # The outer ZIP has a flat, fixed schema. Never use extractall.
    with ZipFile(archive) as bundle:
        entries = bundle.infolist()
        if len(entries) != len(LIMITS) or {entry.filename for entry in entries} != LIMITS.keys():
            raise ProvenanceError("Unexpected artifact members")
        for entry in entries:
            if (stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                    or entry.external_attr & 0x10 or entry.flag_bits & 1
                    or entry.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
                    or not 0 < entry.file_size <= LIMITS[entry.filename]):
                raise ProvenanceError("Unsafe artifact member")
        for entry in entries:
            with bundle.open(entry) as source, (destination / entry.filename).open("xb") as output:
                shutil.copyfileobj(source, output, length=1024**2)


@contextmanager
def verified_bundle(commit, run_id, expected_artifact):
    with tempfile.TemporaryDirectory(prefix="koonpinai-verified-") as temporary:
        directory = Path(temporary)
        try:
            artifact, attempt = resolve_artifact(commit, run_id, expected_artifact)
            archive = directory / "artifact.zip"
            download(artifact, archive)
            extract(archive, directory)
            release = json.loads((directory / "release.json").read_text())
            if (release.get("commit"), release.get("verificationRun"),
                    release.get("verificationAttempt")) != (commit, run_id, attempt):
                raise ProvenanceError("Release descriptor does not match the verified CI run")
            archive.unlink()
        except (URLError, OSError, ValueError, KeyError, AttributeError, TypeError, BadZipFile):
            # Signed URLs, credentials and server response bodies stay out of logs.
            raise ProvenanceError("Could not retrieve a valid, unexpired GitHub artifact") from None
        yield directory
