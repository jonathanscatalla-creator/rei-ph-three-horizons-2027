# Three Horizons Visioning: REI PH SteerComm 2027

Real-time hybrid strategic foresight workshop web app built for **Responsible Energy Initiative Philippines** (*90-Minute Hybrid Run of Show — One Room, One Shared Board*).

Designed for **zero external dependencies** (pure Node.js 18+ HTTP/SSE server + Vanilla CSS/JS + built-in offline SVG QR code generator) so it starts instantly and runs reliably even on constrained conference Wi-Fi.

## Key Capabilities

- **Participant View vs. Facilitator / Plenary Board**:
  - **Participants** (In-Room phones/laptops & Online Zoom attendees) join via room code or QR scan (`/?room=REI2027`), pick their organisation and Room/Online mode, and follow the facilitator's live segment pacing.
  - **Facilitators** unlock plenary pacing (pushing all connected screens to the active segment), synchronized 90-minute countdown timer controls, live **Share / QR Code** projector modal, collapsible **Facilitator Cues** per segment, editable timings & organisations, and a rehearsal dry-run/reset toggle.
- **All 5 Workshop Segments + Framework**:
  1. **Framework & Brief**: Interactive Three Horizons SVG diagram, *Shared 2030 Ambition* aim, *Stay Out of Tactics* guardrail, 90-minute run of show, and hybrid norms.
  2. **Segment 1 — Check-In (10 min)**: Mobile-friendly Three Horizon Voices ranking (`Primarily / Second / Least`), live SteerComm Voice Log for all 7 organisations, real-time **Voice Balance Check** with blind-spot alerts, and 1-click **Cross-Voice & Cross-Org Pair Generator** (splitting In-Room table pairs and Online breakouts).
  3. **Segment 2 — H1 Context (10 min)**: Clean 2026 MEL Baseline Scan board (*H1 Keep*, *H1 Friction*, *H3 Seeds*) with live upvoting and 1-click **Park** to the Tactics Lot.
  4. **Segment 3 — 2030 News (30 min)**: Cross-org pair front-page headline publisher and live **2030 Transition Chronicle** broadsheet wall with `★ Resonates` voting.
  5. **Segment 4 — Org Puzzle (30 min)**: Interactive SVG **2030 Coalition Constellation** to capture each organisation's unique 2030 role and draw labeled cross-org links in real time.
  6. **Segment 5 — Jan 2027 Handoff (10 min)**: Auto-consolidated brief with **Copy Markdown**, **Download `.md`**, **Export JSON**, and **Print / PDF**.
- **Guardrail — January 2027 Tactics Parking Lot**: Always-accessible slide-over drawer to park operational/budget questions without derailing 2030 visioning.
- **Live Real-Time Sync & Persistence**: Server-Sent Events (`/api/rooms/:code/events`) broadcast updates immediately to every connected device and persist room snapshots to `data/rooms.json`.

## Quick Start (Local)

Requires Node.js 18+ (no `npm install` needed):

```bash
npm start
# Opens on http://localhost:3000
```

Run automated integration tests:

```bash
npm test
```

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port to bind |
| `FACILITATOR_PIN` | `2027` | Passcode to unlock the Facilitator / Plenary Board |

## One-Click Cloud Deployment

### Render (Blueprint included)
1. Push this repo to GitHub (already done!).
2. In [Render](https://render.com), click **New + → Blueprint**, select `rei-ph-three-horizons-2027`, and click **Apply**.
3. Set `FACILITATOR_PIN` in Render environment variables if you want a custom passcode.

### Railway
1. In [Railway](https://railway.app), click **New Project → Deploy from GitHub repo** and select `rei-ph-three-horizons-2027`.
2. Railway automatically runs `npm start` and exposes `$PORT`.

### Fly.io / Cloud Run (Dockerfile included)
```bash
fly launch --copy-config
# or build locally with:
docker build -t rei-ph-three-horizons .
docker run -p 3000:3000 -e FACILITATOR_PIN=2027 rei-ph-three-horizons
```

## Live Session Runbook

1. Open the deployed URL → select **Facilitator / Plenary Board** → enter Room Code (e.g., `REI2027`) and passcode (default `2027`).
2. Click **Share / QR** in the top bar: project the QR code for In-Room attendees and paste the participant join link into Zoom chat.
3. Click **Settings** anytime before or during the session to tweak segment durations or add guest organisations.
4. Before the real meeting, you can test using **Settings → Load Generic Dry-Run Sample**, then click **Reset Room to Blank** when ready to go live.
5. At the end of Segment 5, click **Download .md** or **Copy Markdown Brief** to carry the full session record into January 2027 strategy planning.
