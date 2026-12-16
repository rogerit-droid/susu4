---
title: Suno Like Studio — ACE-Step 1.5 Private Music API
emoji: 🎵
colorFrom: purple
colorTo: pink
sdk: gradio
sdk_version: 6.2.0
python_version: "3.12"
app_file: app.py
short_description: Private Vietnamese music API using ACE-Step 1.5
startup_duration_timeout: 30m
license: mit
---

# Suno Like Studio — private ACE-Step 1.5 backend

This Space runs the MIT-licensed ACE-Step 1.5 source pinned to commit 2e59c9d00d62c86ddb3d3b779203a20663f001f7.

It exposes one private Gradio API endpoint, /generate, with inputs: prompt/caption, style, lyrics, duration in seconds, vocal language (Vietnamese by default), and instrumental mode. It returns an MP3 file plus metadata containing the measured audio duration.

## Deployment

On Windows, run deploy-space.ps1 from this folder after signing in with the Hugging Face CLI:

    hf auth login
    .\deploy-space.ps1

The script creates a private Gradio Space, uploads the pinned ACE-Step source, and requests ZeroGPU hardware (zero-a10g). It never stores your HF token in this repository.

ZeroGPU is a shared quota service, not an unlimited free GPU. Current Hugging Face documentation states that an eligible Free personal account (verified email, account in good standing, older than 30 days) can host up to two ZeroGPU Spaces and receives 5 minutes of GPU quota per 24-hour window. PRO receives 40 minutes; prepaid credits may be billed after included quota is exhausted. The Vercel gateway uses one server-side READ token, so all generations routed through this Space consume the daily quota of the Hugging Face account that owns that token; quota is not per Suno Like Studio user. To keep this project no-cost, use a Free personal Hugging Face account, do not buy or attach prepaid credits, and stop testing when the daily quota is exhausted. If the account cannot request ZeroGPU, the script stops; it does not silently choose paid hardware. See https://huggingface.co/docs/hub/spaces-zerogpu.

## Connect Vercel Preview

After the Space is Running, configure these variables for Preview only:

- ACESTEP_API_URL=https://<owner>-suno-like-studio-acestep.hf.space
- ACESTEP_API_PROTOCOL=gradio
- HF_TOKEN=<Hugging Face read token for this private Space>

Use a read-only token that can access the private Space. Store it only in Vercel server-side Environment Variables. Never put it in frontend code or commit it to Git.

## Model/runtime

- ACE-Step model: acestep-v15-turbo
- 5Hz LM: disabled to keep initial inference simpler and reduce GPU usage
- Audio format: MP3
- Default language: vi
- Single generation queue worker
- No NVIDIA GPU is required on the user's Windows computer; inference runs in the Space.
