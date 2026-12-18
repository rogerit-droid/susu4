FROM nvidia/cuda:12.6.0-runtime-ubuntu22.04

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DEBIAN_FRONTEND=noninteractive \
    PORT=7860 \
    HF_HUB_ENABLE_HF_TRANSFER=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    HF_HOME=/app/.cache/huggingface \
    HF_HUB_CACHE=/app/.cache/huggingface/hub \
    ACE_CHECKPOINT_DIR=/app/checkpoints \
    ACE_OUTPUT_DIR=/app/outputs

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3.10 python3-pip python3-venv python3-dev build-essential \
    git curl wget ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

RUN pip install --upgrade pip \
    && pip install hf_transfer peft fastapi uvicorn pydantic \
    && pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu126

WORKDIR /opt/ACE-Step
ARG ACE_STEP_REF=main
RUN git clone https://github.com/ACE-Music/ACE-Step.git . \
    && git checkout "${ACE_STEP_REF}" \
    && pip install -r requirements.txt \
    && pip install --no-deps .

WORKDIR /app
COPY server.py ./

RUN mkdir -p /app/outputs /app/checkpoints /app/.cache/huggingface \
    && useradd -m -u 1001 appuser \
    && chown -R appuser:appuser /app /opt/venv

USER appuser
EXPOSE 7860

HEALTHCHECK --interval=60s --timeout=10s --start-period=10s --retries=5 \
  CMD curl -fsS http://localhost:${PORT}/health || exit 1

CMD uvicorn server:app --host 0.0.0.0 --port ${PORT}
