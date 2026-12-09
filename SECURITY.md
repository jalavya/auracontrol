# Security Policy & Architecture Trade-Offs

## Secret Management

- `GEMINI_API_KEY` is **server-only** and read exclusively inside `api/_lib/handler.ts`.
- Never prefix server secrets with `VITE_`. Vite client bundles never reference `GEMINI_API_KEY`.
- `.env` and `.env.*` are gitignored (except `.env.example`, which contains empty placeholders and the recommended `GEMINI_MODEL`).
- `/api/health` returns configuration booleans only (`ok`, `geminiConfigured`, `modelConfigured`, `appOriginConfigured`) and never reflects environment variable values.

## Key Rotation Procedure

If you suspect `GEMINI_API_KEY` has been exposed or need routine rotation:

1. Generate a new API key in Google AI Studio.
2. Update `GEMINI_API_KEY` in your Vercel project environment variables (Production and Preview) and in any local `.env.local`.
3. Redeploy or restart the server so active functions load the new key.
4. Revoke/delete the compromised key in Google AI Studio immediately.
5. Check Google Cloud / AI Studio quota and billing logs for unexpected usage spikes.

## Content Security Policy & MediaPipe Model URL Trade-Off

- `vercel.json` sets a strict Content Security Policy:
  - `script-src 'self' 'wasm-unsafe-eval'` allows self-hosted MediaPipe WebAssembly execution without enabling JavaScript `eval`.
  - `connect-src 'self' https://storage.googleapis.com` permits fetching **only** the official MediaPipe `gesture_recognizer.task` model from `https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`.
  - `frame-ancestors 'none'` and `X-Frame-Options: DENY` block clickjacking.
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=()` restricts camera and microphone access to first-party origin only.
- **Trade-off:** Self-hosting WASM binaries in `public/wasm` eliminates third-party CDN script execution, while loading the `.task` model file from `https://storage.googleapis.com` avoids committing or serving an additional multi-megabyte binary asset from the app bundle at the cost of requiring `https://storage.googleapis.com` in `connect-src`. If strict air-gapped hosting is required, download the `.task` file into `public/models/` and change `connect-src` to `'self'`.

## Reporting a Vulnerability

Please report security issues privately to the repository maintainer before public disclosure. Include reproduction steps and affected endpoint or file paths.
