# SubSense — speech analysis of short videos

## Tagline
Web app that transcribes a short video and has an LLM describe what it says and how.

## Description
Online, the visitor drops a short video or speaks into the microphone. The browser extracts the audio, a Vercel function checks that someone speaks (Silero), Gemini transcribes, a dynamic-programming alignment places the words on the pauses of the sound, and Gemini notes themes, tone, style and audience beside the matching sentences. The installed version takes a local file or an Instagram link and transcribes with faster-whisper on CPU or OpenAI's API behind a FastAPI backend. Both stream NDJSON to the same React page, drawn as a dubbing studio's rythmo band.

## Motivation
Short social media videos pack a lot into a few seconds. SubSense turns one into text and a structured reading of the message — a study project in chaining media processing, speech-to-text and an LLM behind a streaming API.

## Tech Stack
- **Backend**: Python, FastAPI (NDJSON streaming)
- **Frontend**: React, Vite
- **Media**: yt-dlp, FFmpeg
- **AI/ML**: faster-whisper or OpenAI API (speech-to-text), Silero (speech filter), OpenAI or Gemini in JSON mode (analysis)
- **Online version**: Vercel Functions, Gemini (Vertex AI), Silero with ONNX Runtime Web
- **Quality**: pytest (86 tests), Vitest (62 tests), Ruff, ESLint, GitHub Actions

## Key Features
- Rythmo band: real waveform and words scrolling under a fixed bar, analysis noted beside each sentence
- Microphone or file input, audio extracted in the browser
- Text aligned on the pauses of the sound
- Public demo limits: per-IP and daily quotas, timeout, recorded fallback
- Local file import (type and size checks)
- Instagram URL validation, then download via yt-dlp into a per-request temporary folder (deleted afterwards)
- Audio extraction with FFmpeg (AAC mono 16 kHz)
- Transcription with a chosen language or automatic detection
- Speech filter: a clip without speech gives an empty transcript instead of invented text
- LLM analysis validated against a fixed six-field schema
- Step-by-step progress in the React frontend
- Runs without an API key (local transcription), with only the analysis reported as skipped

## Skills Demonstrated
- Media processing pipeline (video → audio → text)
- Speech-to-text integration (faster-whisper, OpenAI API)
- LLM-based content analysis with structured JSON output
- Full-stack development (React + FastAPI)
- Streaming progress updates (NDJSON over fetch)
- Testing a pipeline without network access (mocked download and models, real FFmpeg and speech detector)

## Category
`AI/ML` · `Media Processing` · `Full-Stack` · `NLP`

## Status
Both versions ran on clips free of rights (22 and 23 December 2026). Online transcription: 3.9% word error rate in French, 3.8% in English, on 682 read sentences (FLEURS). Instagram download not validated on a real link; analysis quality not measured.

## Complexity
⭐⭐⭐ Intermediate

## Links
- Demo: https://subsense-six.vercel.app
- GitHub: https://github.com/yanimohellebi26/instagram-video
