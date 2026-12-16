"""Private ACE-Step 1.5 ZeroGPU endpoint for Suno Like Studio.

Import order matters on ZeroGPU: load the spaces package before torch or model modules.
"""
import os
import sys
import tempfile
from pathlib import Path

import spaces
import gradio as gr

ROOT = Path(__file__).resolve().parent
UPSTREAM_ROOT = ROOT / "vendor" / "ACE-Step-1.5"
if not (UPSTREAM_ROOT / "acestep" / "handler.py").is_file():
    raise RuntimeError(
        "Pinned ACE-Step source is missing. Deploy this Space with deploy-space.ps1."
    )
sys.path.insert(0, str(UPSTREAM_ROOT))

os.environ.setdefault("ACESTEP_CONFIG_PATH", "acestep-v15-turbo")
os.environ.setdefault("ACESTEP_DEVICE", "cuda")
os.environ.setdefault("ACESTEP_USE_FLASH_ATTENTION", "false")
os.environ.setdefault("ACESTEP_COMPILE_MODEL", "false")
os.environ.setdefault("ACESTEP_INIT_LLM", "false")
os.environ.setdefault("ACESTEP_DOWNLOAD_SOURCE", "huggingface")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

from acestep.handler import AceStepHandler  # noqa: E402

# The Gradio callback below is the single ZeroGPU entry point. Temporarily hide
# SPACE_ID while importing inference.py so its internal generate_music decorator
# is an identity wrapper; otherwise the Space would request GPU twice.
_space_id = os.environ.pop("SPACE_ID", None)
try:
    from acestep.inference import (  # noqa: E402
        GenerationConfig,
        GenerationParams,
        generate_music as _generate_music,
    )
finally:
    if _space_id is not None:
        os.environ["SPACE_ID"] = _space_id

try:
    from mutagen import File as MutagenFile
except ImportError:  # pragma: no cover - guarded by requirements.txt
    MutagenFile = None

MODEL_NAME = os.getenv("ACESTEP_CONFIG_PATH", "acestep-v15-turbo")
OUTPUT_ROOT = Path(tempfile.gettempdir()) / "suno-like-studio-audio"
OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)

print("[Suno Like Studio] Loading ACE-Step 1.5 model at Space startup...")
handler = AceStepHandler()
init_status, initialized = handler.initialize_service(
    project_root=str(UPSTREAM_ROOT),
    config_path=MODEL_NAME,
    device="cuda",
    use_flash_attention=False,
    compile_model=False,
    offload_to_cpu=False,
    offload_dit_to_cpu=False,
    quantization=None,
    prefer_source="huggingface",
    use_mlx_dit=False,
)
if not initialized:
    raise RuntimeError("ACE-Step model initialization failed: " + str(init_status))
print("[Suno Like Studio] ACE-Step model ready: " + MODEL_NAME)


def _measure_duration(audio_path: Path):
    if MutagenFile is None:
        return None
    try:
        parsed = MutagenFile(str(audio_path))
        return round(float(parsed.info.length), 3) if parsed and parsed.info else None
    except Exception:
        return None


def _prepare_caption_and_lyrics(prompt, style, lyrics):
    prompt = (prompt or "").strip()
    style = (style or "").strip()
    lyrics = (lyrics or "").strip()
    if not prompt:
        raise gr.Error("Vui lòng nhập prompt mô tả bài hát.")

    # The official ACE-Step caption limit is below 512 chars and lyrics below
    # 4096 chars. The Studio sometimes receives full lyrics in its prompt field.
    # Preserve long multiline text as lyrics instead of truncating it.
    moved_prompt_to_lyrics = False
    if not lyrics and len(prompt) > 500:
        lyrics = prompt
        prompt = style or "Vietnamese vocal pop song with expressive melodic arrangement"
        style = ""
        moved_prompt_to_lyrics = True

    caption = ", ".join(part for part in (prompt, style) if part)
    if len(caption) > 500:
        raise gr.Error(
            "Mô tả và phong cách vượt giới hạn 500 ký tự của ACE-Step. "
            "Hãy rút gọn phần Prompt / Tags."
        )
    if len(lyrics) > 4096:
        raise gr.Error(
            "Lời bài hát vượt giới hạn 4096 ký tự của ACE-Step. "
            "Hãy chia bài hát thành các phần ngắn hơn."
        )
    return caption, lyrics, moved_prompt_to_lyrics


@spaces.GPU(duration=120)
def generate_track(
    prompt: str,
    style: str,
    lyrics: str,
    duration: float,
    vocal_language: str = "vi",
    instrumental: bool = False,
):
    """Create one MP3 with ACE-Step 1.5 and return verified metadata."""
    caption, final_lyrics, moved_prompt_to_lyrics = _prepare_caption_and_lyrics(
        prompt, style, lyrics
    )
    duration = max(10, min(180, int(float(duration or 20))))
    language = (vocal_language or "vi").strip().lower()
    if language not in {"vi", "en", "zh", "ja", "ko", "fr", "es", "pt", "de", "unknown"}:
        language = "vi"

    if instrumental:
        final_lyrics = "[Instrumental]"

    params = GenerationParams(
        task_type="text2music",
        caption=caption,
        lyrics=final_lyrics,
        instrumental=bool(instrumental),
        vocal_language=language,
        duration=float(duration),
        thinking=False,
        use_cot_metas=False,
        use_cot_caption=False,
        use_cot_language=False,
        inference_steps=8,
        seed=-1,
    )
    config = GenerationConfig(
        batch_size=1,
        allow_lm_batch=False,
        use_random_seed=True,
        audio_format="mp3",
    )

    result = _generate_music(
        dit_handler=handler,
        llm_handler=None,
        params=params,
        config=config,
        save_dir=str(OUTPUT_ROOT),
        progress=None,
    )
    if not getattr(result, "success", False):
        raise gr.Error(
            "ACE-Step không tạo được nhạc: "
            + str(getattr(result, "error", None) or getattr(result, "status_message", "Lỗi không rõ"))
        )

    audios = getattr(result, "audios", None) or []
    if not audios:
        raise gr.Error("ACE-Step báo thành công nhưng không trả file audio.")
    first = audios[0]
    audio_path = Path(first.get("path", "")) if isinstance(first, dict) else Path(str(first))
    if not audio_path.is_file() or audio_path.stat().st_size == 0:
        raise gr.Error("Không tìm thấy file MP3 đầu ra.")
    if audio_path.suffix.lower() != ".mp3":
        raise gr.Error("Provider không trả MP3 như yêu cầu: " + audio_path.suffix)

    actual_duration = _measure_duration(audio_path)
    metadata = {
        "provider": "ACE-Step 1.5",
        "model": MODEL_NAME,
        "format": "mp3",
        "requested_duration_seconds": duration,
        "actual_duration_seconds": actual_duration,
        "vocal_language": language,
        "instrumental": bool(instrumental),
        "lyrics_characters": len(final_lyrics),
        "prompt_routed_to_lyrics": moved_prompt_to_lyrics,
        "generation_info": getattr(result, "status_message", ""),
        "seed_value": first.get("params", {}).get("seed") if isinstance(first, dict) else None,
    }
    return str(audio_path), metadata


with gr.Blocks(title="Suno Like Studio — ACE-Step 1.5") as demo:
    gr.Markdown(
        "# Suno Like Studio · ACE-Step 1.5\n"
        "Private backend. Vietnamese lyrics · MP3 · queue API."
    )
    prompt = gr.Textbox(label="Prompt / caption", lines=3, max_lines=5)
    style = gr.Textbox(label="Style / tags", placeholder="acoustic, ballad, piano pop")
    lyrics = gr.Textbox(label="Lyrics", lines=8, max_lines=16)
    with gr.Row():
        duration = gr.Number(label="Duration (seconds)", value=20, minimum=10, maximum=180, precision=0)
        language = gr.Dropdown(
            label="Vocal language",
            choices=["vi", "en", "zh", "ja", "ko", "fr", "es", "pt", "de"],
            value="vi",
        )
        instrumental = gr.Checkbox(label="Instrumental", value=False)
    generate_button = gr.Button("Generate MP3", variant="primary")
    audio_output = gr.Audio(label="Generated MP3", type="filepath", format="mp3")
    metadata_output = gr.JSON(label="Verified generation metadata")
    generate_button.click(
        fn=generate_track,
        inputs=[prompt, style, lyrics, duration, language, instrumental],
        outputs=[audio_output, metadata_output],
        api_name="generate",
    )

demo.queue(default_concurrency_limit=1, max_size=8)
demo.launch(server_name="0.0.0.0", server_port=7860, show_api=True)
