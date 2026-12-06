# KK12 Laundry Board 🧺

Live washer & dryer status board for Kolej Kediaman 12 (KK12), Universiti Malaya.
Rooms: Block A, B, C, D — each with 3 washers and 3 dryers.

Zero dependencies — just Node.js. State is stored in `data.json`.

## Run it

```bash
node server.js
```

Then open http://localhost:3000. The console also prints your PC's WiFi IP
(e.g. `http://192.168.x.x:3000`) — that's the URL hostel mates on the same WiFi
should use, and the one to encode in your QR codes.

## How to demo / deploy

1. Run the server on your laptop in the laundry room (or any always-on device).
2. Generate one QR code per room pointing to `http://<wifi-ip>:3000/?room=block-c`
   (the board currently shows all rooms; QR codes per machine can point to the
   same link — students just tap their machine).
3. Tape the laminated QR code next to the machines, drop the link in the block
   WhatsApp group.
4. Admin panel at `/admin.html` to force-free a machine someone abandoned.

## Config

Edit the top of `server.js`:
- `ROOMS` — room names and machine counts.
- `CYCLE_MINUTES` — washer (45) and dryer (60) durations.

Cycles auto-expire when their timer ends, so the board self-corrects even if
nobody cancels.
