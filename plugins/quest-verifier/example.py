"""Offline Python 3 example. Everything lives under a disposable temporary root."""
import json
from pathlib import Path
import subprocess
import tempfile

CLI = Path(__file__).resolve().with_name("cli.js")
TASK = {"schemaVersion": 1, "task": "fit-01"}


def demo(base):
    workspace, state = base / "work", base / "control"
    workspace.mkdir()
    state.mkdir(mode=0o700)

    def call(action, request, status, code):
        proc = subprocess.run(
            ["node", str(CLI), action, "--state-dir", str(state)],
            input=json.dumps(request).encode("utf-8"),
            cwd=workspace, capture_output=True, timeout=10, check=False,
        )
        result = json.loads(proc.stdout)
        if (proc.returncode != code or result.get("schemaVersion") != 1
                or result.get("status") != status or result.get("ready") is not (status == "passed")):
            raise RuntimeError("Unexpected verification result")
        return result

    previous = None
    for label, loss, produce, status, code in (
        ("missing output", 0.04, False, "failed", 1),
        ("missing measurement", None, True, "unverified", 2),
        ("equal to limit", 0.10, True, "failed", 1),
        ("repaired", 0.04, True, "passed", 0),
    ):
        started = call("begin", {**TASK, "artifact": "out.json", "metrics": ["val_loss < 0.1"]}, "begun", 0)
        if previous:
            call("verify", previous, "error", 3)
        out = workspace / started["folder"]
        out.mkdir(parents=True)
        # Synthetic producer. A real host captures its own job's output here.
        if produce:
            (out / "out.json").write_text(json.dumps({"loss": loss}), encoding="utf-8")
        if loss is not None:
            (out / "metrics.log").write_text(f"INFO: val_loss={loss}", encoding="utf-8")
        previous = {**TASK, "run": started["run"]}
        result = call("verify", previous, status, code)
        if result != call("verify", previous, status, code):
            raise RuntimeError("Inconsistent repeat check")
        print(label, result["status"], "exit", code)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="quest-verify-") as temp:
        demo(Path(temp).resolve())
