# SubSense — speech analysis of short videos

Live demo: https://subsense-six.vercel.app

## Description

A study project that transcribes a short video, lines the text up with the sound and asks an LLM to describe what is said and how. The result reads like a dubbing studio's rythmo band: waveform and handwritten words scroll under a fixed bar, with the analysis noted beside each sentence. Below, every sentence keeps its slice of waveform and its speech rate.

It comes in two versions sharing one React interface.

## Online version

Drop a video or audio file, or speak into the microphone (2 minutes at most). The browser extracts the audio, so the video itself is never uploaded. A Vercel function (`frontend/api/analyser.js`) then:

1. looks for speech with the Silero detector and stops there if nobody speaks, because Gemini invented whole sentences on music;
2. has Gemini transcribe the audio into timed sentences;
3. realigns them on the pauses of the sound (`frontend/src/calage.js`), since the model's timestamps can be off by a second;
4. has Gemini return a summary, themes, tone, style and target audience, each tied to a sentence. It returns no perceived traits.

Limits: 6 runs per hour per IP address and 150 per day, counted in memory per instance, with a 45-second timeout. Three recorded clips remain available without a key.

## Installed version

| Step | Module |
|---|---|
| Local file import: accepted types, 200 MB cap | `backend/import_fichier.py` |
| Or Instagram download with `yt-dlp` | `backend/telechargement_video.py` |
| Audio extraction with FFmpeg, speech filter (Silero), transcription with faster-whisper on CPU or OpenAI's API | `backend/transcription_audio.py` |
| Analysis by OpenAI or Gemini (Vertex AI) in JSON mode, reduced to six fixed fields | `backend/analyse_contenu.py` |
| Engine selection from the environment | `backend/moteurs.py` |
| NDJSON stream, one line per stage change | `backend/main.py` |
| React + Vite interface, shared with the online version | `frontend/src/` |

## Status and limits

- The online version ran on 23 December 2026 in Chrome, page and function served locally, with an MP4, an MP3 and a simulated microphone recording; a music clip gave no text.
- The installed pipeline ran end to end on 22 December 2026 on three clips free of rights (two synthetic voices, one piece of music), with faster-whisper `small` and Gemini 3.5 Flash. The first transcript contains two errors, kept in `demo/flux-local/`.
- Downloading from a real Instagram link has not been validated. Instagram often requires a login, in which case the download fails; the tool deliberately handles neither cookies nor credentials.
- Online transcription was measured on 25 December 2026 on every distinct sentence of the FLEURS test set: word error rate 3.9% in French (332 sentences) and 3.8% in English (350). These are calm, read sentences; real videos will be harder. The installed version's error rate is not published yet, and the quality of the analysis has not been measured. Details in [`evaluation/`](evaluation/README.md).
- The perceived traits describe the impression left by a few seconds of speech, not who the speaker is.
- In the installed version, one request occupies a worker for the whole run; there is no queue or quota.

## Compliance

Automated downloading may breach Instagram's terms of use. Only analyse videos you own or have permission to use. The voice and words of an identifiable person are personal data, and inferring traits from them is profiling under the GDPR. With the local engine, audio stays on the machine; the transcript is still sent to the analysis provider. The online version sends the audio and the transcript to Google and stores neither. Working files are deleted after each run. Details in the [README](README.md#conformité-et-usage-responsable) (in French).

## Tech stack

`Python` · `FastAPI` · `faster-whisper` · `FFmpeg` · `yt-dlp` · `OpenAI API` · `Gemini (Vertex AI)` · `Vercel Functions` · `ONNX Runtime Web` · `React` · `Vite`
