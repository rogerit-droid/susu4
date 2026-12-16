# V2 deployment checklist

- [ ] Push project files to a private or public GitHub repository.
- [ ] Import repository into Vercel (Framework: Other; output directory `.`).
- [ ] Deploy with no provider variables first; verify `/api/health` returns `ok: true` and both providers are unconfigured.
- [ ] Verify music/video generation returns a clear HTTP 503 rather than fake media.
- [ ] Only after checking the provider's license, privacy policy, free quota and output format, add the relevant server-side environment variables.
- [ ] Verify the provider wrapper returns `{audio_url}` / `{video_url}` or `{job_id}` and supports the documented status endpoint contract.
- [ ] Test generation with a short sample before allowing long jobs. Confirm provider response includes a supported media URL or a job ID.
- [ ] If using async jobs, configure the matching `*_STATUS_URL`; otherwise polling cannot complete.
- [ ] Test MV Editor with local audio + images, WebM fallback and MP4 conversion on Chrome/Edge desktop.
- [ ] Before public multi-user use, implement login, rate limits, job ownership, storage lifecycle and abuse prevention.
