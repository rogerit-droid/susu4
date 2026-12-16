from __future__ import annotations

import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi, snapshot_download
from huggingface_hub.errors import RepositoryNotFoundError

SOURCE_REPO = "ACE-Music/Ace-Step-v1.5"
TARGET_SPACE_NAME = "suno-like-studio-acestep"
ZERO_GPU_HARDWARE = "zero-a10g"


def replace_front_matter(readme: Path) -> None:
    if not readme.is_file():
        raise RuntimeError("The official ACE-Step Space README.md is missing.")
    content = readme.read_text(encoding="utf-8")
    if not content.startswith("---\n"):
        raise RuntimeError("The official Space README has no Hugging Face metadata block.")
    match = re.match(r"(?s)^---\n(.*?)\n---\n?", content)
    if not match:
        raise RuntimeError("Could not parse the official Space README front matter.")
    metadata = match.group(1)
    if not re.search(r"(?m)^sdk:\s*gradio\s*$", metadata):
        raise RuntimeError("The upstream ACE-Step Space is no longer configured for Gradio.")
    if not re.search(r"(?m)^app_file:\s*app\.py\s*$", metadata):
        raise RuntimeError("The upstream ACE-Step entry point changed; refusing an unsafe clone.")

    def set_field(text: str, key: str, value: str) -> str:
        line = f"{key}: {value}"
        pattern = rf"(?m)^{re.escape(key)}:.*$"
        if re.search(pattern, text):
            return re.sub(pattern, lambda _: line, text, count=1)
        return text + "\n" + line

    metadata = set_field(metadata, "title", '"Suno Like Studio — ACE-Step 1.5 (Private)"')
    metadata = set_field(metadata, "short_description", '"Private Vietnamese music generation backend"')
    readme.write_text("---\n" + metadata + "\n---\n" + content[match.end():], encoding="utf-8")


def main() -> int:
    api = HfApi()
    identity = api.whoami()
    username = identity.get("name")
    if not username:
        raise RuntimeError("Could not identify the authenticated Hugging Face user.")
    target_repo = f"{username}/{TARGET_SPACE_NAME}"

    print(f"Signed in to Hugging Face as: {username}")
    print("Reading the official ACE-Step Space revision...")
    source_info = api.repo_info(repo_id=SOURCE_REPO, repo_type="space")
    source_revision = getattr(source_info, "sha", None)
    if not source_revision or not re.fullmatch(r"[0-9a-f]{40}", source_revision):
        raise RuntimeError("Hugging Face did not return a full source commit SHA.")

    print(f"Official source revision: {source_revision}")
    try:
        existing = api.repo_info(repo_id=target_repo, repo_type="space")
        if not getattr(existing, "private", False):
            raise RuntimeError(
                f"{target_repo} already exists and is not private. "
                "The script will not change a public Space's visibility automatically."
            )
        print(f"An existing private Space will be updated: {target_repo}")
    except RepositoryNotFoundError:
        print(f"Creating a new private ZeroGPU Space: {target_repo}")
        api.create_repo(
            repo_id=target_repo,
            repo_type="space",
            space_sdk="gradio",
            private=True,
            space_hardware=ZERO_GPU_HARDWARE,
            exist_ok=False,
        )

    target_info = api.repo_info(repo_id=target_repo, repo_type="space")
    if not getattr(target_info, "private", False):
        raise RuntimeError("The target Space is not private. Stopping before uploading any source.")
    try:
        api.request_space_hardware(repo_id=target_repo, hardware=ZERO_GPU_HARDWARE)
    except Exception as exc:
        raise RuntimeError(
            "The private Space exists, but Hugging Face did not grant ZeroGPU hardware. "
            "No paid GPU fallback was selected. Check account eligibility and the Space's "
            f"Hardware settings. Original message: {exc}"
        ) from exc

    with tempfile.TemporaryDirectory(prefix="suno-like-studio-ace-step-") as temp_dir:
        source_dir = Path(temp_dir) / "official-space"
        print("Downloading the official Space source at the pinned commit...")
        downloaded = Path(snapshot_download(
            repo_id=SOURCE_REPO,
            repo_type="space",
            revision=source_revision,
            local_dir=str(source_dir),
            ignore_patterns=[
                ".git/**",
                "**/.cache/**",
                "**/__pycache__/**",
                "**/*.pyc",
                "**/.DS_Store",
            ],
        ))
        replace_front_matter(downloaded / "README.md")
        (downloaded / "SPACE_SOURCE_REVISION.txt").write_text(
            f"source_repo={SOURCE_REPO}\nsource_revision={source_revision}\n",
            encoding="utf-8",
        )

        print("Uploading the pinned official Gradio application to the private Space...")
        api.upload_folder(
            folder_path=str(downloaded),
            repo_id=target_repo,
            repo_type="space",
            ignore_patterns=[
                ".git/**",
                "**/.cache/**",
                "**/__pycache__/**",
                "**/*.pyc",
                "**/.DS_Store",
            ],
            commit_message=f"Mirror official ACE-Step Space at {source_revision[:12]}",
        )

    final_info = api.repo_info(repo_id=target_repo, repo_type="space")
    if not getattr(final_info, "private", False):
        raise RuntimeError("Final verification failed: target Space is not private.")

    normalized_username = username.lower().replace("_", "-")
    space_url = f"https://{normalized_username}-{TARGET_SPACE_NAME}.hf.space"

    print("")
    print("PRIVATE_ACE_STEP_SPACE_DEPLOYMENT_SUBMITTED")
    print(f"SPACE_ID={target_repo}")
    print(f"ACESTEP_API_URL={space_url}")
    print("ACESTEP_API_PROTOCOL=gradio")
    print("HF_TOKEN=<create a READ token with access to this private Space>")
    print(f"SPACE_SOURCE_REVISION={source_revision}")
    print("")
    print("Wait for the Space to finish building and show Running.")
    print("A Space build is not proof of a working generation; first run a short Vietnamese test.")
    print("No model weights are bundled in the upload; the upstream app downloads its model at runtime.")
    print("ZeroGPU has a shared daily quota. This script never purchases credits or selects paid hardware.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
