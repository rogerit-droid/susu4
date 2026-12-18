"""REST bridge for susu4's free ACE-Step tier.

Implements the contract in docs/HYBRID_FREE_TIER.md:
  POST /v1/music/generate -> { job_id, status }
  GET  /v1/jobs/{job_id}  -> { status, result: { first_audio_path }, error? }
  GET  /v1/audio?path=... -> MP3 bytes

The ACE-Step model is loaded lazily by a single-worker queue so POST returns
immediately even when model download/loading takes several minutes.
"""

import asyncio
import hashlib
import json
import os
import secrets
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import quote

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

PORT = int(os.getenv("PORT", "7860"))
CHECKPOINT_DIR = Path(os.getenv("ACE_CHECKPOINT_DIR", "/app/checkpoints")).resolve()
OUTPUT_DIR = Path(os.getenv("ACE_OUTPUT_DIR", "/app/outputs")).resolve()
API_TOKEN = os.getenv("FREE_MUSIC_API_TOKEN", "").strip()
BF16 = os.getenv("ACE_BF16", "1").lower() not in ("0", "false", "no")
TORCH_COMPILE = os.getenv("ACE_TORCH_COMPILE", "0").lower() in ("1", "true", "yes")
CPU_OFFLOAD = os.getenv("ACE_CPU_OFFLOAD", "0").lower() in ("1", "true", "yes")
OVERLAPPED_DECODE = os.getenv("ACE_OVERLAPPED_DECODE", "0").lower() in ("1", "true", "yes")
MAX_CACHE_FILES = max(1, int(os.getenv("ACE_MAX_CACHE_FILES", "50")))
MIN_DURATION = 10
MAX_DURATION = 180
MAX_STEPS = 60

CHECKPOINT_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="susu4 ACE-Step free provider", version="1.0.0")

_pipeline = None
_pipeline_lock = threading.Lock()
_jobs: Dict[str, Dict[str, Any]] = {}
_cache: Dict[str, str] = {}
_queue: asyncio.Queue = asyncio.Queue()
_worker_started = False


class GenerateRequest(BaseModel):
    caption: str = Field(..., min_length=1, max_length=2000)
    lyrics: str = Field(default="", max_length=8000)
    thinking: bool = True
    vocal_language: str = "vi"
    audio_format: str = "mp3"
    audio_duration: float = 30
    batch_size: int = 1
    inference_steps: int = 8
    use_random_seed: bool = True
    model: Optional[str] = None
    bpm: Optional[float] = None


def require_token(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_TOKEN:
        return
    expected = "Bearer " + API_TOKEN
    if not authorization or not secrets.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing bearer token")


def cache_key(req: GenerateRequest) -> str:
    raw = json.dumps(
        {
            "caption": req.caption.strip(),
            "lyrics": req.lyrics.strip(),
            "vocal_language": req.vocal_language,
            "audio_duration": round(float(req.audio_duration), 1),
            "inference_steps": int(req.inference_steps),
            "model": req.model,
            "bpm": req.bpm,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_pipeline():
    global _pipeline
    if _pipeline is None:
        with _pipeline_lock:
            if _pipeline is None:
                from acestep.pipeline_ace_step import ACEStepPipeline

                _pipeline = ACEStepPipeline(
                    checkpoint_dir=str(CHECKPOINT_DIR),
                    device_id=0,
                    dtype="bfloat16" if BF16 else "float32",
                    torch_compile=TORCH_COMPILE,
                    cpu_offload=CPU_OFFLOAD,
                    overlapped_decode=OVERLAPPED_DECODE,
                )
    return _pipeline


def generate_sync(job_id: str, req: GenerateRequest) -> Path:
    wav_path = OUTPUT_DIR / (job_id + ".wav")
    mp3_path = OUTPUT_DIR / (job_id + ".mp3")
    duration = max(MIN_DURATION, min(MAX_DURATION, float(req.audio_duration)))
    steps = max(8, min(MAX_STEPS, int(req.inference_steps)))
    seed = secrets.randbelow(2_147_483_646) if req.use_random_seed else 0

    pipeline = get_pipeline()
    pipeline(
        format="wav",
        audio_duration=duration,
        prompt=req.caption.strip(),
        lyrics=req.lyrics,
        infer_step=steps,
        guidance_scale=15.0,
        scheduler_type="euler",
        cfg_type="apg",
        omega_scale=10.0,
        manual_seeds=[seed],
        guidance_interval=0.5,
        guidance_interval_decay=0.0,
        min_guidance_scale=3.0,
        use_erg_tag=True,
        use_erg_lyric=True,
        use_erg_diffusion=True,
        oss_steps=None,
        guidance_scale_text=0.0,
        guidance_scale_lyric=0.0,
        task="text2music",
        save_path=str(wav_path),
        batch_size=1,
    )
    if not wav_path.is_file():
        raise RuntimeError("ACE-Step không ghi file WAV đầu ra.")

    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-i", str(wav_path),
            "-codec:a", "libmp3lame", "-qscale:a", "3",
            str(mp3_path),
        ],
        check=True,
        timeout=180,
    )
    if not mp3_path.is_file() or mp3_path.stat().st_size < 1024:
        raise RuntimeError("Không convert được audio kết quả sang MP3.")
    wav_path.unlink(missing_ok=True)
    return mp3_path


def prune_cache() -> None:
    files = sorted(
        [p for p in OUTPUT_DIR.glob("*.mp3") if p.is_file()],
        key=lambda p: p.stat().st_mtime,
    )
    for old in files[:-MAX_CACHE_FILES]:
        old.unlink(missing_ok=True)
        for key, value in list(_cache.items()):
            if value == str(old):
                _cache.pop(key, None)


async def worker() -> None:
    while True:
        job_id = await _queue.get()
        job = _jobs.get(job_id)
        if job is None:
            _queue.task_done()
            continue
        job["status"] = "processing"
        job["started_at"] = time.time()
        try:
            cached = job.get("cached_path")
            mp3_path = Path(cached) if cached else await asyncio.to_thread(generate_sync, job_id, job["request"])
            if not mp3_path.is_file():
                raise RuntimeError("File MP3 kết quả không tồn tại.")
            _cache[job["cache_key"]] = str(mp3_path)
            prune_cache()
            job["status"] = "succeeded"
            job["audio_path"] = str(mp3_path)
        except Exception as exc:  # noqa: BLE001 - surface provider errors to Vercel
            job["status"] = "failed"
            job["error"] = str(exc)[:500]
        finally:
            job["finished_at"] = time.time()
            _queue.task_done()


@app.on_event("startup")
async def on_startup() -> None:
    global _worker_started
    if not _worker_started:
        asyncio.create_task(worker())
        _worker_started = True


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "model_loaded": _pipeline is not None,
        "queued": _queue.qsize(),
        "cache_entries": len(_cache),
        "output_dir": str(OUTPUT_DIR),
    }


@app.post("/v1/music/generate", status_code=202, dependencies=[Depends(require_token)])
async def generate(req: GenerateRequest) -> Dict[str, Any]:
    if not req.caption.strip():
        raise HTTPException(status_code=400, detail="caption is required")

    key = cache_key(req)
    cached = _cache.get(key)
    cached_path = cached if cached and Path(cached).is_file() else None
    job_id = uuid.uuid4().hex
    job: Dict[str, Any] = {
        "id": job_id,
        "request": req,
        "cache_key": key,
        "status": "succeeded" if cached_path else "queued",
        "audio_path": cached_path,
        "cached_path": cached_path,
        "created_at": time.time(),
    }
    _jobs[job_id] = job
    if not cached_path:
        await _queue.put(job_id)
    if len(_jobs) > 500:
        for old_id in list(_jobs)[: len(_jobs) - 500]:
            _jobs.pop(old_id, None)
    return {"job_id": job_id, "status": job["status"], "cached": bool(cached_path)}


@app.get("/v1/jobs/{job_id}", dependencies=[Depends(require_token)])
async def job_status(job_id: str) -> Any:
    job = _jobs.get(job_id)
    if job is None:
        return JSONResponse(status_code=404, content={"error": "job not found"})

    status = job["status"]
    if status == "succeeded":
        audio_path = job.get("audio_path")
        if not audio_path or not Path(audio_path).is_file():
            return JSONResponse(status_code=502, content={"status": "failed", "error": "audio file missing"})
        audio_url = "/v1/audio?path=" + quote(str(audio_path), safe="")
        return {
            "status": "succeeded",
            "result": {"first_audio_path": audio_url, "audio_paths": [audio_url]},
        }
    if status == "failed":
        return {"status": "failed", "error": {"message": job.get("error", "generation failed")}}
    return {"status": status, "queue_position": 0, "model_loaded": _pipeline is not None}


@app.get("/v1/audio", dependencies=[Depends(require_token)])
async def audio(path: str = Query(..., min_length=1)) -> FileResponse:
    try:
        resolved = Path(path).resolve()
        resolved.relative_to(OUTPUT_DIR)
    except (ValueError, OSError):
        raise HTTPException(status_code=400, detail="invalid audio path")
    if not resolved.is_file():
        raise HTTPException(status_code=404, detail="audio not found")
    return FileResponse(resolved, media_type="audio/mpeg", filename=resolved.name)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=PORT)
