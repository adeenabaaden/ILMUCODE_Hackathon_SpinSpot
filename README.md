# SpinSpot 🫧 — KK12 Laundry Board

Community-reported washer & dryer status board for Kolej Kediaman 12 (KK12),
Universiti Malaya. Laundry rooms in **Block C** and **Block D**, each with
3 washers and 3 dryers.

**"Laundry day, without the guesswork."** — check a machine before you make the trip.

## Features

- 4 machine states: **Available / In use (live timer) / Awaiting collection / Not checked**
- Residents start cycles with a shared timer; finished cycles become "Awaiting collection"
  and only become Available after someone confirms the drum is empty
- Room updates feed, type/status filters, "Saved you a trip?" community check-in counter
- Per-machine QR codes to print and tape beside the machines
- **Installable PWA** — on your phone: open the site in Chrome → ⋮ → *Install app*
- Zero dependencies — plain Node.js, state persisted to `data.json`

## Run

```bash
node server.js
```

- On this PC: http://localhost:3000
- On your phone (same WiFi): the console prints your LAN IP — open that URL, then
  "Install app" for the fullscreen app experience.

## Machine lifecycle

1. **Not checked** — nobody has confirmed status; anyone at the machine can report it.
2. **In use** — a resident starts a cycle (washer 45 min / dryer 60 min); a live
   countdown is shared with everyone.
3. **Awaiting collection** — the timer ended, but clothes may still be inside.
4. **Available** — someone physically confirmed the drum is empty.

Cycles auto-advance when their timer ends, so the board self-corrects.

## Notes

- Statuses are community-reported, not sensor data — the board doesn't reserve
  machines or take payment.
- Admin panel at `/admin.html` to force-correct a machine someone abandoned.
- Deploy for 24/7 access on any Node host (Render/Railway/fly.io); set `PORT` as needed.

Built for the ILMUcode Jom Bina hackathon.
