# SubSense — speech analysis of short videos

Live demo (recorded results): https://subsense-six.vercel.app

## Description

A study project that transcribes a short video and asks an LLM to describe what is said and how. Give it a local video or audio file, or the link of an Instagram post; it extracts the audio, transcribes the speech, then returns a summary, themes, tone, communication style, traits perceived in the speech and target audience.

## How it works

| Step | Module |
|---|---|
| Local file import: accepted types, 200 MB cap | `backend/import_fichier.py` |
| Or Instagram download with `yt-dlp` | `backend/telechargement_video.py` |
| Audio extraction with FFmpeg, speech filter (Silero), transcription with faster-whisper on CPU or OpenAI's API | `backend/transcription_audio.py` |
| Analysis by OpenAI or Gemini (Vertex AI) in JSON mode, reduced to six fixed fields | `backend/analyse_contenu.py` |
| Engine selection from the environment | `backend/moteurs.py` |
| NDJSON stream, one line per stage change | `backend/main.py` |
| React + Vite interface, and the recorded demo | `frontend/src/` |

## Status and limits

- The local-file pipeline ran end to end on 22 December 2026 on three clips free of rights (two synthetic voices, one piece of music), with faster-whisper `small` and Gemini 3.5 Flash. The first transcript contains two errors, shown in the demo.
- Downloading from a real Instagram link has not been validated. Instagram often requires a login, in which case the download fails; the tool deliberately handles neither cookies nor credentials.
- Transcription and analysis quality has not been measured: no accuracy figure is claimed.
- The perceived traits describe the impression left by a few seconds of speech, not who the speaker is.
- One request occupies a worker for the whole run; there is no queue or quota.

## Compliance

Automated downloading may breach Instagram's terms of use. Only analyse videos you own or have permission to use. The voice and words of an identifiable person are personal data, and inferring traits from them is profiling under the GDPR. With the local engine, audio stays on the machine; the transcript is still sent to the analysis provider. Working files are deleted after each run. Details in the [README](README.md#conformité-et-usage-responsable) (in French).

## Tech stack

`Python` · `FastAPI` · `faster-whisper` · `FFmpeg` · `yt-dlp` · `OpenAI API` · `Gemini (Vertex AI)` · `React` · `Vite`
