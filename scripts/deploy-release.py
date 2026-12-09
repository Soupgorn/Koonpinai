"""Promote a verified web release against an already provisioned database."""

from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import tempfile

# Isolated mode ignores ambient Python paths. Import from the reviewed checkout.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from release_provenance import ProvenanceError, verified_bundle


PROJECT = "koonpinai"
MANIFEST = "koonpinai-runtime-manifest.json"
RUNTIME_FILES = {MANIFEST, "database", "auth", "oidc", "ca.crt"}
SERVICES = ("compose.yaml", "postgresql.conf", "pg_hba.conf")
DIRECTORIES = {
    "KOONPINAI_POSTGRES_TLS_DIR", "KOONPINAI_POSTGRES_ADMIN_DIR",
    "KOONPINAI_WEB_SECRET_DIR", "KOONPINAI_OPERATOR_SECRET_DIR",
    "KOONPINAI_BACKUP_DIR", "KOONPINAI_BACKUP_REPLICA_DIR",
    "KOONPINAI_RELEASE_STATE_DIR", "KOONPINAI_MANIFEST_STAGING_DIR",
}
SETTINGS = DIRECTORIES | {
    "KOONPINAI_BACKUP_REPLICA_SOURCE", "KOONPINAI_BACKUP_REPLICA_FSTYPE",
    "KOONPINAI_WEB_PORT", "KOONPINAI_HEALTH_TIMEOUT",
}
REQUIRED = SETTINGS - {"KOONPINAI_WEB_PORT", "KOONPINAI_HEALTH_TIMEOUT"}
HEX = r"[0-9a-f]{64}"


class DeploymentError(Exception):
    pass


class Interrupted(DeploymentError):
    def __init__(self, signum):
        super().__init__("Promotion interrupted")
        self.signum = signum


def require(condition, message):
    if not condition:
        raise DeploymentError(message)


def interrupt(signum, _frame):
    raise Interrupted(signum)


def command(*args, capture=False, env=None, trim=True):
    # A cancelled runner must stop its Compose client before attempting rollback.
    with subprocess.Popen(
        args, env=env, start_new_session=True, text=True,
        stdout=subprocess.PIPE if capture else None,
    ) as process:
        try:
            output, _ = process.communicate()
        except BaseException:
            try:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            except ProcessLookupError:
                pass
            raise
        require(process.returncode == 0, f"{args[0]} failed ({process.returncode})")
    return output.strip() if capture and trim else output


def private_path(path, owner, mode, *, directory=False):
    info = path.lstat()
    expected_type = stat.S_ISDIR if directory else stat.S_ISREG
    require(path.is_absolute() and path.resolve() == path and expected_type(info.st_mode)
            and info.st_uid == owner and info.st_gid == owner and stat.S_IMODE(info.st_mode) == mode
            and (directory or info.st_nlink == 1), "Invalid protected file or directory")


def protected_config(path, root):
    # Parse literal KEY=value records. This file is never executed as shell.
    require(path.is_absolute() and path.resolve() == path and not path.is_relative_to(root),
            "Use an external canonical deployment config")
    for parent in path.parents:
        info = parent.stat()
        require(info.st_uid == 0 and info.st_mode & 0o022 == 0, "Untrusted configuration parent")
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and info.st_mode & 0o027 == 0,
            "Deployment config must be root-controlled")
    result = {}
    for line in path.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        key, separator, value = line.partition("=")
        require(separator and key in SETTINGS and key not in result
                and re.fullmatch(r"[A-Za-z0-9_./:\[\]@+-]+", value), "Invalid deployment setting")
        result[key] = value
    require(REQUIRED <= result.keys(), "Missing deployment settings")
    for key in DIRECTORIES:
        location = Path(result[key])
        require(location.is_absolute() and location.resolve() == location and location.is_dir()
                and not location.is_relative_to(root), "Invalid external directory")
    paths = [Path(result[key]) for key in DIRECTORIES]
    require(all(a != b and not a.is_relative_to(b) and not b.is_relative_to(a)
                for index, a in enumerate(paths) for b in paths[index+1:]), "Deployment directories overlap")
    for key, default, low, high in [
        ("KOONPINAI_WEB_PORT", "3000", 1024, 65535),
        ("KOONPINAI_HEALTH_TIMEOUT", "180", 10, 300),
    ]:
        value = result.setdefault(key, default)
        require(value.isascii() and value.isdecimal() and low <= int(value) <= high, "Invalid numeric setting")
    return result


def validate_replica(config):
    target = config["KOONPINAI_BACKUP_REPLICA_DIR"]
    expected_type = config["KOONPINAI_BACKUP_REPLICA_FSTYPE"]
    require(expected_type in {"nfs", "nfs4", "cifs"}, "Expected a separately mounted network filesystem")
    response = command("findmnt", "--json", "--mountpoint", target, "--output",
                       "TARGET,SOURCE,FSTYPE", capture=True)
    require(json.loads(response).get("filesystems") == [{
        "target": target, "source": config["KOONPINAI_BACKUP_REPLICA_SOURCE"], "fstype": expected_type,
    }], "Backup replica mount differs from approved identity")


def sync_dir(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic_text(path, content, *, staging=None, mode=0o600):
    staging = staging or path.parent
    fd, temporary = tempfile.mkstemp(dir=staging)
    try:
        with os.fdopen(fd, "w") as output:
            os.fchmod(output.fileno(), mode)
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        sync_dir(path.parent)
        if staging != path.parent:
            sync_dir(staging)
    finally:
        Path(temporary).unlink(missing_ok=True)


def atomic_write(path, value, **kwargs):
    atomic_text(path, json.dumps(value) + "\n", **kwargs)


@contextmanager
def deployment_lock(directory):
    lock = os.open(directory / "deploy.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock, "w"):
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise DeploymentError("Another promotion is running") from error
        yield


def validate_manifest(manifest):
    require(isinstance(manifest, dict) and manifest.get("databaseEndpoint") == {
        "kind": "self-hosted", "host": "postgres", "port": 5432, "database": "koonpinai",
    } and manifest.get("port") == 3000 and manifest.get("host") == "0.0.0.0",
        "Unexpected runtime endpoint or bind address")
    for field, filename in [("database", "database"), ("authSecret", "auth"), ("clientSecret", "oidc")]:
        require(manifest.get(field) == {"file": f"/run/secrets/{filename}", "format": "text"},
                "Unexpected runtime secret reference")
    require(manifest.get("caFile") == "/run/secrets/ca.crt", "Unexpected runtime CA reference")


def validate_release(release):
    require(isinstance(release, dict)
            and set(release) == {"commit", "web", "tools", "postgres", "artifactSha256", "archiveSha256",
                                 "verificationRun", "verificationAttempt"}
            and all(isinstance(value, str) for value in release.values())
            and re.fullmatch(r"[0-9a-f]{40}", release["commit"])
            and all(re.fullmatch(r"[1-9][0-9]*", release[key]) for key in ("verificationRun", "verificationAttempt"))
            and all(re.fullmatch(f"sha256:{HEX}", release[key]) for key in ("web", "tools", "postgres"))
            and all(re.fullmatch(HEX, release[key]) for key in ("artifactSha256", "archiveSha256")),
            "Invalid verified release descriptor")
    return release


class Promotion:
    def __init__(self, config):
        self.config = config
        self.directory = Path(config["KOONPINAI_RELEASE_STATE_DIR"])
        self.journal = self.directory / "release.json"
        self.staging = Path(config["KOONPINAI_MANIFEST_STAGING_DIR"])
        self.runtime = Path(config["KOONPINAI_WEB_SECRET_DIR"])
        self.manifest = self.runtime / MANIFEST
        self.timeout = config["KOONPINAI_HEALTH_TIMEOUT"]
        self.config_id = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()

    def preflight(self):
        require(os.geteuid() == 1001 and os.getegid() == 1001, "Dedicated UID/GID 1001 required")
        for directory in (self.directory, self.staging, self.runtime):
            private_path(directory, 1001, 0o700, directory=True)
        require(self.staging.stat().st_dev == self.runtime.stat().st_dev,
                "Manifest staging must be on the runtime filesystem")
        require({p.name for p in self.runtime.iterdir()} == RUNTIME_FILES, "Unexpected runtime files")
        for filename in RUNTIME_FILES:
            private_path(self.runtime / filename, 1001, 0o400)
        validate_manifest(json.loads(self.manifest.read_text()))

    def save(self, active, previous=None, pending=None):
        atomic_write(self.journal, {
            "version": 1, "config": self.config_id, "active": active, "previous": previous, "pending": pending,
        })

    def state(self):
        if not self.journal.exists() and not self.journal.is_symlink():
            return {"active": None, "previous": None, "pending": None}
        private_path(self.journal, 1001, 0o600)
        state = json.loads(self.journal.read_text())
        require(state.get("version") == 1 and state.get("config") == self.config_id,
                "Release state and deployment config disagree")
        for release in (state["active"], state["previous"], state["pending"] and state["pending"]["release"]):
            if release is not None:
                validate_release(release)
        if state["pending"]:
            validate_manifest(state["pending"]["manifest"])
        return state

    def compose(self, release, *args, capture=False):
        # No ambient Compose variables or Docker remote endpoint overrides.
        env = {"PATH": os.defpath, **{key: value for key, value in self.config.items() if key in SETTINGS},
               "KOONPINAI_WEB_IMAGE": release["web"], "KOONPINAI_TOOLS_IMAGE": release["tools"]}
        return command("docker", "--host", "unix:///var/run/docker.sock", "compose",
                       "--env-file", "/dev/null", "--project-name", PROJECT,
                       "-f", str(self.directory / release["commit"] / "compose.yaml"),
                       *args, capture=capture, env=env)

    def docker(self, *args, capture=False):
        return command("docker", "--host", "unix:///var/run/docker.sock", *args,
                       capture=capture, env={"PATH": os.defpath})

    def service(self, release, name):
        container = self.compose(release, "ps", "--all", "--quiet", name, capture=True)
        if not container:
            return None
        require(re.fullmatch(r"[0-9a-f]{12,64}", container), "Unexpected number or identity of containers")
        result = self.docker("inspect", "--format", "{{.Image}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}",
                             container, capture=True)
        return tuple(result.split())

    def switch_web(self, release):
        self.compose(release, "up", "-d", "--no-build", "--pull", "never",
                     "--no-deps", "--wait", "--wait-timeout", self.timeout, "web")
        require(self.service(release, "web") == (release["web"], "running", "healthy"),
                "Web did not reach healthy on the approved image")

    def restore(self, active, previous, pending):
        if self.service(pending["release"], "web"):
            self.compose(pending["release"], "stop", "web")
        atomic_write(self.manifest, pending["manifest"], staging=self.staging, mode=0o400)
        if active:
            self.switch_web(active)
        self.save(active, previous)

    def store_compose(self, root, commit):
        destination = self.directory / commit
        destination.mkdir(mode=0o700, exist_ok=True)
        private_path(destination, 1001, 0o700, directory=True)
        for filename in SERVICES:
            content = command("git", "-C", str(root), "show",
                              f"{commit}:operations/selfhost/{filename}", capture=True, trim=False)
            path = destination / filename
            if path.exists() or path.is_symlink():
                private_path(path, 1001, 0o600)
                require(path.read_text() == content, "Stored Compose configuration differs")
            else:
                atomic_text(path, content)
        sync_dir(destination)
        sync_dir(self.directory)

    def load_bundle(self, root, release, archive):
        with archive.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        require(digest == release["archiveSha256"], "Verified image archive digest mismatch")
        self.docker("load", "--input", str(archive))
        for role, expected_user in [("web", "nodeapp"), ("tools", "1002:1002")]:
            identity = self.docker("image", "inspect", "--format", "{{.Id}} {{.Config.User}}",
                                   release[role], capture=True)
            require(identity == f"{release[role]} {expected_user}", "Loaded image identity or user differs")

        program = (root / "scripts/check-release-artifact.mjs").read_text()
        pin = self.docker(
            "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges", "--memory", "128m", "--pids-limit", "32",
            "--user", "1001:1001",
            "--mount", f"type=bind,src={self.runtime},dst=/run/secrets,readonly",
            "--entrypoint", "node", release["web"], "--input-type=module", "-e", program,
            release["commit"], release["artifactSha256"], "runtime", capture=True,
        )
        require(pin == release["artifactSha256"], "Loaded artifact identity differs")

    def promote(self, root, commit, bundle):
        self.preflight()
        with deployment_lock(self.directory):
            state = self.state()
            active = state["active"]
            previous = state["previous"]
            if state["pending"]:
                self.recover_if_pending()
                raise DeploymentError("Recovered interrupted transaction; review state and dispatch again")
            release = validate_release(json.loads((bundle / "release.json").read_text()))
            require(release["commit"] == commit, "Release descriptor is for another commit")
            validate_replica(self.config)
            self.store_compose(root, commit)
            self.compose(release, "config", "--quiet")
            require(self.service(release, "postgres") == (release["postgres"], "running", "healthy"),
                    "Provisioned PostgreSQL must be healthy on the scanned image")
            web = self.service(release, "web")
            manifest = json.loads(self.manifest.read_text())
            if active:
                require(web == (active["web"], "running", "healthy")
                        and manifest.get("artifactSha256") == active["artifactSha256"],
                        "Existing deployment does not match the accepted release")
            else:
                require(web is None or web[1:2] in {("created",), ("exited",)},
                        "Existing web instance needs an operator-approved baseline")

            self.load_bundle(root, release, bundle / "images.tar.gz")
            # Read-only ledger check. Promotion never starts or alters PostgreSQL.
            self.compose(release, "--profile", "operations", "run", "--rm", "--no-deps", "--pull", "never",
                         "tools", "check-migrations", "--config=/run/operator/migration.json")
            pending = {"release": release, "manifest": manifest}
            try:
                self.save(active, previous, pending)
                atomic_write(self.manifest, {**manifest, "artifactSha256": release["artifactSha256"]},
                             staging=self.staging, mode=0o400)
                self.switch_web(release)
                self.save(release, active if active and active["web"] != release["web"] else previous)
            except (DeploymentError, OSError):
                # If the interrupted atomic write already committed the release,
                # its verified healthy state is authoritative.
                self.recover_if_pending()
                raise

    def recover_if_pending(self):
        handlers = {sig: signal.signal(sig, signal.SIG_IGN) for sig in (signal.SIGINT, signal.SIGTERM)}
        try:
            state = self.state()
            if state["pending"]:
                self.restore(state["active"], state["previous"], state["pending"])
        finally:
            for sig, handler in handlers.items():
                signal.signal(sig, handler)


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "--scheduled-backup":
        root, config_path = map(Path, sys.argv[2:])
        config = protected_config(config_path, root)
        promotion = Promotion(config)
        with deployment_lock(promotion.directory):
            state = promotion.state()
            release = state["active"]
            require(release and not state["pending"], "A stable accepted release is required for backup")
            validate_replica(config)
            promotion.compose(release, "--profile", "operations", "run", "--rm", "--no-deps",
                              "--pull", "never", "tools", "backup",
                              "--config=/run/operator/config.json", "--reason=scheduled",
                              "--require-network-replica")
        return
    root, commit, run_id, config_path = sys.argv[1:]
    root = Path(root)
    require(re.fullmatch(r"[0-9a-f]{40}", commit)
            and command("git", "-C", str(root), "rev-parse", "HEAD", capture=True) == commit
            and not command("git", "-C", str(root), "status", "--porcelain", "--untracked-files=normal", capture=True),
            "Deployment checkout must be clean and match the approved commit")
    config = protected_config(Path(config_path), root)
    promotion = Promotion(config)
    promotion.preflight()
    with deployment_lock(promotion.directory):
        if promotion.state()["pending"]:
            promotion.recover_if_pending()
            raise DeploymentError("Recovered interrupted transaction; review state and dispatch again")
    with verified_bundle(commit, run_id, os.environ.get("EXPECTED_ARTIFACT", "")) as verified:
        promotion.promote(root, commit, verified)
    print(f"Accepted verified release {commit}")


if __name__ == "__main__":
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, interrupt)
    try:
        main()
    except Interrupted as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(128 + error.signum)
    except (DeploymentError, ProvenanceError) as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        print("Promotion I/O or configuration error. Check protected state before retrying.", file=sys.stderr)
        raise SystemExit(1)
