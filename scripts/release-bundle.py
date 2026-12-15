"""Package scanned images and bind the archive and artifact to the CI commit."""

import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def image_id(reference):
    value = docker("image", "inspect", "--format", "{{.Id}}", reference)
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", value):
        raise ValueError("Invalid image identity")
    return value


def artifact_pin(image, commit):
    program = Path(__file__).with_name("check-release-artifact.mjs").read_text()
    return docker(
        "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges", "--entrypoint", "node", image,
        "--input-type=module", "-e", program, commit,
    )


def main(commit, destination):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Invalid release commit")
    run = os.environ["GITHUB_RUN_ID"]
    attempt = os.environ["GITHUB_RUN_ATTEMPT"]
    if not all(re.fullmatch(r"[1-9][0-9]*", value) for value in (run, attempt)):
        raise ValueError("Invalid CI run identity")
    web = image_id("koonpinai-web:ci")
    tools = image_id("koonpinai-tools:ci")
    compose = Path("operations/selfhost/compose.yaml").read_text()
    (postgres_digest,) = re.findall(r"^    image: postgres:[^\s]+@(sha256:[0-9a-f]{64})$", compose, re.M)
    archive = destination / "images.tar.gz"
    with subprocess.Popen(["docker", "save", web, tools], stdout=subprocess.PIPE) as process:
        with gzip.open(archive, "xb", compresslevel=3) as output:
            shutil.copyfileobj(process.stdout, output)
        if process.wait():
            raise RuntimeError("Image export failed")
    with archive.open("rb") as source:
        archive_digest = hashlib.file_digest(source, "sha256").hexdigest()
    release = {
        "commit": commit, "web": web, "tools": tools, "postgres": image_id("postgres@" + postgres_digest),
        "artifactSha256": artifact_pin(web, commit), "archiveSha256": archive_digest,
        "verificationRun": run, "verificationAttempt": attempt,
    }
    (destination / "release.json").write_text(json.dumps(release) + "\n")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
