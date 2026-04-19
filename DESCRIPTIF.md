# SUBSENSE — Intelligent Instagram Video Analysis

## Description

A web application that turns any Instagram video link into a rich intelligence report. Paste a URL, choose the spoken language, and the system downloads the video, extracts and transcribes its audio, then uses an LLM to analyse the speaker's communication style, personality traits, and content themes.

## What it brings

Social media video contains a density of information that is slow and tedious to process manually. SUBSENSE makes that content instantly searchable and analysable — useful for researchers, marketers, content creators, and anyone who wants to understand what a video really communicates beyond its surface message.

## How it works

The Python backend chains four processing steps: `yt-dlp` fetches the video, `FFmpeg` strips the audio track, `Whisper` produces a multilingual transcript, and `OpenAI GPT` runs structured personality and content analysis on the transcript. The React + Vite frontend displays results in real time as each stage completes.

## Status

✅ Core pipeline complete — language selection and multi-format support operational.

## Tech Stack

`Python` · `React` · `Vite` · `Whisper` · `FFmpeg` · `yt-dlp` · `OpenAI API`
