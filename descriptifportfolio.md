# SUBSENSE — Instagram Video Intelligence

## Tagline
Web app that transcribes an Instagram video and has an LLM describe what it says and how.

## Description
A web application that downloads an Instagram video, extracts its audio, transcribes it with OpenAI's Whisper API, and asks an OpenAI chat model for a structured analysis: summary, themes, tone, communication style, traits perceived in the speech, and target audience. The FastAPI backend streams one NDJSON line per stage; the React frontend shows each stage as it completes.

## Motivation
Short social media videos pack a lot into a few seconds. SubSense turns one into text and a structured reading of the message — a study project in chaining media processing, speech-to-text and an LLM behind a streaming API.

## Tech Stack
- **Backend**: Python, FastAPI (NDJSON streaming)
- **Frontend**: React, Vite
- **Media**: yt-dlp, FFmpeg
- **AI/ML**: OpenAI Whisper API (speech-to-text), OpenAI chat model in JSON mode (analysis)
- **Quality**: pytest (46 tests), Vitest (8 tests), Ruff, ESLint, GitHub Actions

## Key Features
- Instagram URL validation, then download via yt-dlp into a per-request temporary folder (deleted afterwards)
- Audio extraction with FFmpeg (AAC mono 16 kHz)
- Transcription with a chosen language or automatic detection
- LLM analysis validated against a fixed six-field schema
- Step-by-step progress in the React frontend
- Runs without an API key (download + audio only), with transcription and analysis reported as skipped

## Skills Demonstrated
- Media processing pipeline (video → audio → text)
- Speech-to-text integration (Whisper API)
- LLM-based content analysis with structured JSON output
- Full-stack development (React + FastAPI)
- Streaming progress updates (NDJSON over fetch)
- Testing a pipeline without network access (mocked download and API, real FFmpeg)

## Category
`AI/ML` · `Media Processing` · `Full-Stack` · `NLP`

## Status
Pipeline implemented and tested; not yet validated end-to-end on a real video with an API key.

## Complexity
⭐⭐⭐ Intermediate

## Links
- GitHub: https://github.com/yanimohellebi26/instagram-video
