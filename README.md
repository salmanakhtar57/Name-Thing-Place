# Name, Place, Animal, Thing & Tech

An editorial minimalist two-player word duel inspired by classic **Name, Place, Animal, Thing** and **Scattergories**—built for **Pass & Play** on one device or **Same Time** live play across two devices.

**Live App:** [Play Name, Place, Animal, Thing & Tech](https://ais-pre-2gmeapm56xxcc2dzrxeq3v-1024751580127.asia-southeast1.run.app)

---

## About the Workshop

This project was created as part of **Khel Khel Mein: From Prompt to Playable with Google AI Studio** — a hands-on game-building workshop held on **11 December 2026**, organized by:

- **GDG on Campus – IIUI**
- **GDG Islamabad**
- **Women Techmakers**

Designed and built using **Google AI Studio** and **Gemini**, and hosted on **Google Cloud Run**.

---

## Features

- **Two Ways to Play**
  - **Pass & Play (1 Device):** Player 1 races the clock, locks in their answers behind a privacy handoff screen (keeping both answers and the round letter hidden), and passes the device to Player 2 for the exact same letter.
  - **Same Time (2 Devices):** Host creates a 4-letter live room code or shareable invite link so both players race simultaneously in real time over WebSockets.
- **Customizable Categories:** Start immediately with the classic 5 (**Name, Place, Animal, Thing, Tech**) or click **Customize** to toggle additional categories (**Songs, Movies, Food & Drink, Brands, Sports, Books, Professions**) and add your own custom categories.
- **Balanced Timer & Letter Options:** Choose `45s`, `60s`, or `90s` rounds and switch between **Standard** letters (excluding Q, X, Z) or **Full A–Z**.
- **Row-by-Row Dramatic Reveal & Poster Result Card:**
  - Answers flip into view one category at a time while scores tally live.
  - Highlights **Same Brain** moments when both players independently write the same valid answer.
  - Awards playful, round-based duel titles (such as *Speed Demon*, *Untouched*, *Mind Reader*, *Clean Sweep*, and *Clutch Finisher*).
- **Player-First Scoring + Optional AI Referee:** Automatically checks starting letters and duplicate matches (`Unique +10`, `Shared +5`, `Invalid 0`). Players can tap any answer cell to override scores together—or optionally click **Ask AI Referee** on the scorecard for a server-side Gemini check.
- **Export & Share:** Download the tight editorial poster result card as a crisp PNG image or copy a formatted text summary.

---

## How to Play

1. Open the live app: [https://ais-pre-2gmeapm56xxcc2dzrxeq3v-1024751580127.asia-southeast1.run.app](https://ais-pre-2gmeapm56xxcc2dzrxeq3v-1024751580127.asia-southeast1.run.app)
2. Pick **Pass & Play (1 Device)** or **Same Time (2 Devices)** and enter player names.
3. *(Optional)* Click **Customize** to select/deselect categories or add your own, and set your timer (`45s` / `60s` / `90s`).
4. Click **Start Round** (or **Create Live Room** and share the 4-letter room code or invite link with Player 2).
5. Fill in answers starting with the oversized round letter before the timer hits `00:00` (press `Enter` to jump quickly to the next card).
6. Watch the row-by-row reveal, tap any disputed cell to adjust its score, optionally consult **Ask AI Referee**, or save your poster scorecard image.

---

## Local Development

### Prerequisites

- Node.js `v22+`
- *(Optional, only for the "Ask AI Referee" button)* A `GEMINI_API_KEY` configured in your environment

### Run Locally

```bash
npm install
npm run dev
```

The Express + WebSocket + Vite server starts on `http://localhost:3000`.

### Build & Production Start

```bash
npm run build
npm start
```

---

## Deploying to Netlify

The repository includes [`netlify.toml`](./netlify.toml) and Netlify Functions ([`netlify/functions/health.ts`](./netlify/functions/health.ts), [`netlify/functions/room.ts`](./netlify/functions/room.ts), and [`netlify/functions/judge.ts`](./netlify/functions/judge.ts)) so **all game modes** work on Netlify:

- **Works out of the box:** **Pass & Play (1 Device)**, **Same Time (2 Devices)** (synced via Netlify Blobs and `/api/room`), custom categories, row-by-row reveal, PNG export, and **Ask AI Referee** (`/api/judge`).
- **Optional AI Referee setup:** Add `GEMINI_API_KEY` in **Netlify Site settings → Environment variables**.
- **Optional external WebSocket backend:** Set `VITE_LIVE_SERVER_URL` in Netlify if you prefer routing live 2-device rooms to a persistent Node `server.ts` instance (e.g., on Google Cloud Run) instead of Netlify Blobs polling.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Motion, Lucide Icons
- **Backend & Real-Time:** Express, WebSockets (`ws`)
- **Serverless (Netlify):** Netlify Functions & Netlify Blobs (`/api/health`, `/api/room`, `/api/judge`)
- **Optional AI Referee:** `@google/genai` (`gemini-4-hydrogen`) via server-side `/api/judge`
