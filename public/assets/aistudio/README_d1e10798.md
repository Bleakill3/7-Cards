# Seven Cards Online (Multiplayer + iOS App Store Starter)

Real-time multiplayer **Seven Cards Poker** with **server-authoritative hidden hands**, private 5-character room codes (2–5 players), **no money/betting**, and **first to 11 points** scoring:
- **Round 1 (7-Card):** Every player gets 7 cards and declares their hand category. Calls stay hidden until everyone locks in. At showdown, only winning cards are revealed.
- **Discard 3 → Omaha:** Full 5-card Omaha board deals once everyone discards. Evaluated using **exact 2 hole + 3 board cards**. Losing hands stay hidden.
- **Discard 2 → Texas Hold'em:** Fresh 5-card board deals once everyone discards. Best 5 of 7 wins. Losing hands stay hidden.
- **Scoring:** +1 pt per solo round win · **Tie = 0 pts** · **Win all 3 rounds in one hand = 4 pts total!**

---

## 1. Run Locally (Test with Friends on Wi-Fi)

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser (or multiple tabs) to create a room, copy the 5-character code, and join!

---

## 2. Deploy the Server Online (Render / Railway / Fly.io)

1. Push this folder to a GitHub repository.
2. Create a new **Web Service** on [Render](https://render.com) or [Railway](https://railway.app) connected to that repo (or deploy using the included `Dockerfile`).
   - Build command: `npm install`
   - Start command: `npm start`
3. Copy your deployed **HTTPS URL** (e.g., `https://seven-cards-online.onrender.com`).

---

## 3. Package for the Apple App Store (Capacitor iOS)

Requires a **Mac with Xcode** and an **Apple Developer Program** account ($99/year).

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap add ios
npx cap sync ios
npx cap open ios
```

Inside the app:
- On the home screen, tap **Server URL** and paste your deployed HTTPS server URL (e.g., `https://seven-cards-online.onrender.com`). You can also hardcode it in `public/index.html` as `DEFAULT_SERVER_URL`.
- In Xcode: set your **Signing & Capabilities** Team, add app icons & launch screen, archive, and upload to **TestFlight** first so friends can test live multiplayer before public App Store submission.
- **App Store Review Tip:** Clearly note in App Review notes that the app has **no real money, no in-app gambling, and no betting/chips**—just pure point scoring to 11.
