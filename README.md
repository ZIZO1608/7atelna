# Hattelna (حطلنا)

Guests scan a QR and ask for a song. The DJ sees one live list, most wanted on top, and keeps using his own DJ program. النسخة العربية: [README-ar.md](README-ar.md)

There are four pages:

| Page | Who it is for |
| --- | --- |
| `/CODE` | Guests. They search for a song, paste a link, send the file, write a greeting card, or vote in a song battle. No account, nothing to install, though it can go on the home screen. |
| `/dj/CODE#k=KEY` | The DJ. Copy a name with one press, line songs up, get the files guests send. |
| `/screen/CODE` | A TV or projector. What is playing, what is wanted, the QR, the countdown, song battles, sponsors, and the cards and messages the DJ picked. |
| `/admin` | You. Create the party, print the QR poster, send the DJ his link. |

## Try it on your laptop

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
npm run try
```

It prints four links to a sample party. Open Admin (password `try`) and scan the QR with a phone on the same Wi-Fi. If Windows asks about network access, allow both private and public networks: a venue's Wi-Fi often counts as public. Nothing is kept after you close it.

## Put it online

The easy way is Coolify, with the `Dockerfile` in this folder:

1. Push this folder to a private Git repository and add it in Coolify. Build pack: Dockerfile. Port: 3000.
2. Give it a domain with https, for example `https://dj.example.com`.
3. Under Environment Variables set `ADMIN_PASSWORD` (a long one) and `PUBLIC_URL` (the full address from step 2).
4. Under Persistent Storage add a volume mounted at `/data`. Without it, every deploy starts from zero.
5. Deploy, then open `/admin`.

Run one copy only. The live list is kept by one server.

Any other server works too: `npm install`, then `npm start`, with the same settings in a `.env` file (copy `.env.example`). Behind nginx, set `TRUST_PROXY=1`, `client_max_body_size 25m`, `proxy_buffering off`, turn on HTTP/2 (`listen 443 ssl http2`), and pass the `Host`, `X-Forwarded-For` and `X-Forwarded-Proto` headers.

It also runs from a laptop on the venue's Wi-Fi with `npm start`. Guests then have to be on that Wi-Fi. A Windows or Mac laptop stays awake by itself while the server runs. Keep it plugged in and leave the lid open: closing the lid puts it to sleep, and the party stops with it. The address can change from one Wi-Fi to the next, so print the poster at the venue.

**Backup:** stop the server, then copy the whole data folder (`data/`, or the `/data` volume), not only `7atelna.db`. The newest songs may still be in the files next to it.

## Before the party

Take five minutes on the real address:

- [ ] Create the party in `/admin` and check when it ends. At that time the QR stops and uploaded files are deleted.
- [ ] For 31 December, leave “Countdown to midnight” ticked. For any other party the DJ starts it under **Screen**.
- [ ] Scan the QR with a phone that uses mobile data, and press “Tell me when my song is coming”. On an iPhone, put the page on the home screen first.
- [ ] Search for a song, paste a YouTube link, and send a file.
- [ ] Open the DJ link on the laptop. Press Copy and paste into the DJ program's search.
- [ ] In Chrome or Edge, press "Choose a folder for files". Songs guests send land there by themselves.
- [ ] Open the big screen link and press Full screen. That press also lets the cards and the countdown play their sound. The sound button next to it turns it off.
- [ ] Turn off sleep on the computer behind the TV.
- [ ] Print the poster.

The DJ needs no explanation from you. A one-minute tour opens the first time he opens his link, and the **?** button brings it back.

## Good to know

- **YouTube, Spotify, Anghami, SoundCloud, Deezer and Apple Music links** tell the DJ which song it is. A YouTube or SoundCloud link the search does not know is seen by the DJ only, until he picks it. The music itself is not downloaded from them, because those sites do not allow it. If the DJ does not have a song he presses "Don't have it", and the guest is asked to send the file.
- **Files:** mp3, m4a, aac, wav, flac, aiff and ogg, up to 20 MB each. Videos and other files are refused.
- **Saving into a folder by itself** needs Chrome or Edge on a computer, and https or `localhost`. Elsewhere the DJ gets a Download button on the request.
- **Song search** uses Deezer, then the iTunes store. Neither needs a key. If both are down, guests can still type a song and send it.
- **Words guests type** are seen by the DJ only, until he picks the song. The DJ can mute a phone.
- **Greeting cards:** a guest picks an occasion, writes up to 90 characters and can watch the card first. The DJ finds it under **Screen** and presses “Show it”, and the cassette opens on the big screen. The DJ can take it off again at any moment. Each guest can have one card waiting. The share button next to a card turns it into a story picture, also after the party.
- **Countdown:** the last 60 seconds fill the big screen and the last 10 every phone that has the page open, then fireworks. The DJ sets it under **Screen**, for midnight or from this second, and can stop it. It follows the server's clock, so all screens change together.
- **Messages:** “Last requests!”, “Cake time!” or the DJ's own words, on the big screen with one press.
- **Song battle** (a tick when you make the party): the DJ picks two songs, everybody votes for one minute, and the big screen shows who is winning.
- **The night on tape** (a tick too): after the party the same link shows what played and the most wanted song, with a picture to share.
- **DJ break** (a tick, on unless you take it off): the DJ stops new requests for 5 to 30 minutes with the cup button, and they open again by themselves. Guests see the time left. Voting and cards go on.
- **Sponsors:** up to 8 for a party. They take turns on the big screen and are listed on the guests' page. Each can have a logo (PNG, JPG or WebP) and, if you like, an Instagram name or a link. The party's card in `/admin` shows how many guests, requests and votes there were.
- **Your own code:** 3 to 24 English letters and numbers, such as `NYE2027`. Leave it empty and one is made for you.
- **Notifications** reach a guest whose page is closed: the DJ accepted the song, is playing it, needs the file, or shows the card. They need https. Android can use them in the browser. An iPhone (iOS 16.4 or newer) allows them only after “Add to Home Screen”, and the page shows the steps. The keys are made on the first start and live in `push.json` in the data folder. If that file is lost, guests have to open the page again.
- **Limits:** one new request every 10 minutes per phone (change it in the DJ's settings), voting is always open.

## Change things

| What | Where |
| --- | --- |
| Every word, Arabic and English, the app's name included | `web/src/lib/words.ts` |
| The guided tours | `web/src/guest/tours.ts`, `web/src/dj/tours.ts`, `web/src/admin/tours.ts` |
| Greeting card pictures and animation | `web/src/ui/CardArt.tsx`, `web/src/ui/CardShow.tsx`, `web/src/styles/card.css` |
| The countdown, the DJ's messages, the battle | `web/src/ui/CountdownShow.tsx`, `web/src/ui/SayShow.tsx`, `web/src/screen/BattleWall.tsx` |
| Sounds | `web/src/ui/sound.ts` |
| Colours and fonts | `web/src/styles/base.css` |
| The picture shown when the link is shared | `web/public/share.png` |
| Rules: who may ask, what merges, what the DJ can do | `server/party.ts` |

The first start builds the pages by itself. Run `npm run build` after changing anything in `web/`. While working on it, run `npm run dev` and `npm run dev:web` side by side. `npm test` checks the rules, `npm run typecheck` checks the types.

All settings are listed in `.env.example`.

Fonts: Alexandria, Readex Pro, Aref Ruqaa and Caveat Brush, all under the SIL Open Font License.
