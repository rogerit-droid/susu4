from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parent
SPACE_DIR = ROOT
VENDOR_DIR = SPACE_DIR / "vendor" / "ACE-Step-1.5"
UPSTREAM_URL = "https://github.com/ACE-Music/ACE-Step-1.5.git"
UPSTREAM_COMMIT = "2e59c9d00d62c86ddb3d3b779203a20663f001f7"
SPACE_NAME = "suno-like-studio-acestep"


def run(command: list[str], cwd: Path | None = None) -> None:
    print("+", " ".join(command), flush=True)
    subprocess.run(command, cwd=str(cwd) if cwd else None, check=True)


def main() -> int:
    api = HfApi()
    identity = api.whoami()
    username = identity.get("name") or identity.get("fullname") or identity.get("user")
    if not username:
        raise RuntimeError("Could not determine the Hugging Face account name.")
    repo_id = f"{username}/{SPACE_NAME}"

    print(f"Creating or updating private Gradio Space: {repo_id}")
    api.create_repo(
        repo_id=repo_id,
        repo_type="space",
        space_sdk="gradio",
        private=True,
        space_hardware="zero-a10g",
        exist_ok=True,
    )
    # If a Space with this name already existed, enforce private visibility
    # rather than assuming create_repo(private=True) changed its visibility.
    api.update_repo_settings(
        repo_id=repo_id,
        repo_type="space",
        private=True,
    )
    space_info = api.repo_info(repo_id=repo_id, repo_type="space")
    if not getattr(space_info, "private", False):
        raise RuntimeError("Could not enforce private visibility for the ACE-Step Space.")

    with tempfile.TemporaryDirectory(prefix="acestep-source-") as temp:
        source = Path(temp) / "ACE-Step-1.5"
        run(["git", "clone", "--filter=blob:none", UPSTREAM_URL, str(source)])
        run(["git", "checkout", UPSTREAM_COMMIT], cwd=source)
        if VENDOR_DIR.exists():
            shutil.rmtree(VENDOR_DIR)
        VENDOR_DIR.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(
            source,
            VENDOR_DIR,
            ignore=shutil.ignore_patterns(
                ".git", ".github", ".venv", "venv", "__pycache__", "*.pyc",
                "checkpoints", ".cache", "outputs", "runs", "tensorboard",
            ),
        )

    print("Uploading Space source. Model checkpoints are not included in this upload.")
    api.upload_folder(
        folder_path=str(SPACE_DIR),
        repo_id=repo_id,
        repo_type="space",
        ignore_patterns=["deploy-space.ps1", "deploy_space.py", "**/__pycache__/**", "**/*.pyc", "**/.DS_Store", "**/.env*"],
        commit_message=f"Deploy pinned ACE-Step 1.5 source {UPSTREAM_COMMIT[:12]}",
    )

    print("Requesting private Space ZeroGPU hardware (zero-a10g).")
    try:
        api.request_space_hardware(repo_id=repo_id, hardware="zero-a10g")
    except Exception as exc:
        raise RuntimeError(
            "The private Space source was uploaded, but this Hugging Face account "
            "could not request ZeroGPU hardware. No paid hardware was selected. "
            "Check account eligibility / ZeroGPU access in Space Settings > Hardware. "
            f"Original error: {exc}"
        ) from exc

    host = f"https://{username.lower().replace('_', '-')}-{SPACE_NAME}.hf.space"
    print("")
    print("SPACE_DEPLOYMENT_SUBMITTED")
    print(f"SPACE_ID={repo_id}")
    print(f"ACESTEP_API_URL={host}")
    print("ACESTEP_API_PROTOCOL=gradio")
    print("HF_TOKEN=<create a read-only token for this private Space; do not paste it into chat>")
    print("Wait until the Space build is Running before configuring Vercel Preview.")
    print("The Space is private and ZeroGPU quota is limited; this is not a guaranteed free SLA.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
