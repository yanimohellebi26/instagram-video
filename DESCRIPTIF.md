# SUBSENSE — Intelligent Instagram Video Analysis

## Description

A web application that turns any Instagram video link into a rich intelligence report. Paste a URL, choose the spoken language, and the system downloads the video, extracts and transcribes its audio, then uses an LLM to analyse the speaker's communication style, personality traits, and content themes.

## What it brings

Social media video contains a density of information that is slow and tedious to process manually. SUBSENSE makes that content instantly searchable and analysable — useful for researchers, marketers, content creators, and anyone who wants to understand what a video really communicates beyond its surface message.

## How it works

The FastAPI backend chains four processing steps: `yt-dlp` fetches the video, `FFmpeg` extracts the audio track, OpenAI's transcription API (`whisper-1` by default) produces a transcript in the chosen language, and an OpenAI chat model returns a structured analysis of the transcript (summary, themes, tone, communication style, perceived traits, target audience). The API streams one NDJSON line per stage, and the React + Vite frontend updates each stage as it completes.

## Status

Pipeline implemented and covered by automated tests (46 pytest, 8 Vitest; download and OpenAI mocked, real FFmpeg). Not yet validated end-to-end on a real Instagram video with an API key.

## Tech Stack

`Python` · `React` · `Vite` · `Whisper` · `FFmpeg` · `yt-dlp` · `OpenAI API`
