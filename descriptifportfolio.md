# SubSense — speech analysis of short videos

## Tagline
Web app that transcribes a short video and has an LLM describe what it says and how.

## Description
A web application that takes a local video or audio file (or an Instagram link), extracts its audio, transcribes it with faster-whisper on CPU or OpenAI's API, and asks an OpenAI or Gemini model for a structured analysis: summary, themes, tone, communication style, traits perceived in the speech, and target audience. The FastAPI backend streams one NDJSON line per stage; the React frontend shows each stage as it completes.

## Motivation
Short social media videos pack a lot into a few seconds. SubSense turns one into text and a structured reading of the message — a study project in chaining media processing, speech-to-text and an LLM behind a streaming API.

## Tech Stack
- **Backend**: Python, FastAPI (NDJSON streaming)
- **Frontend**: React, Vite
- **Media**: yt-dlp, FFmpeg
- **AI/ML**: faster-whisper or OpenAI API (speech-to-text), Silero (speech filter), OpenAI or Gemini in JSON mode (analysis)
- **Quality**: pytest (72 tests), Vitest (22 tests), Ruff, ESLint, GitHub Actions

## Key Features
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
Ran end to end on three clips free of rights (22 December 2026). Instagram download not validated on a real link; quality not measured.

## Complexity
⭐⭐⭐ Intermediate

## Links
- Demo (recorded results): https://subsense-six.vercel.app
- GitHub: https://github.com/yanimohellebi26/instagram-video
