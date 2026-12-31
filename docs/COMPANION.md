# Gasket Companion

Gasket Companion is an app for your Umbrel. It keeps a Chrome window signed in to Google Maps on the Gmail you choose, and it reads fuel prices the same way the phone always did. That includes diesel and the other grades when Maps shows them for that account. The phone sends the search it was already going to run and waits for the same price result.

Your Google password is typed only in that browser. Gasket does not store it and does not try to get around a check. If Google asks you to confirm you are human, the companion says so and leaves the page up. Finish the check there, then run the search again from the phone.

Walmart, Murphy, and the other site readers still run on the phone. This version only moves the Google Maps gas search.

## Install on Umbrel

1. On the Umbrel, open the app store and add a community store:
   `https://gasket.sanzone.net/umbrel.git`
2. Install **Gasket Companion**. Umbrel downloads the published image; the first download can take several minutes.
3. Open the app. It is behind your Umbrel login. Copy the address it shows and the token.
4. If the page says the address is not https, use Umbrel's remote https address or a Tailscale https name. The phone checks the certificate. Do not turn that check off.
   Over Tailscale, plain http on the companion's port also works: `http://<tailscale-ip>:8421` (the Umbrel's 100.x address, from the Tailscale app → Machines) or `http://<umbrel-name>.<your-tailnet>.ts.net:8421`. Tailscale encrypts the connection. Gasket sends plain http only to those: to a 100.x address only while Tailscale is on (the phone's network is Tailscale's VPN); otherwise it says "Turn on Tailscale to reach the companion at a 100.x address" and sends nothing, since 100.x addresses are also used by mobile carriers.
5. In Gasket, open Settings → Connections → Home companion. Paste the address with nothing after the host, and paste the token.

The phone calls `https://that-address/v1/read`. Umbrel only lets the phone through on the `/v1` paths listed in `docker-compose.yml` (prices, status, keys, truck routes). The sign-in page and the browser stay behind your Umbrel login.

## Sign in

Open the sign-in browser in the companion and sign in to Google yourself. The session stays in the app's data, the same way a browser keeps you signed in. An Umbrel backup of this app includes that session. Treat the backup like a signed-in browser.

If the companion's Google sign-in ends (signed out, the session expired, or Maps shows Sign in), Gasket asks you to sign in again before a scan uses it, the same way it asks for Google's check: a banner and a notification, a scan paused with its progress kept. Open shows the companion page: open the sign-in browser there and sign in, then tap Done. Gasket asks the companion again; still signed out, it asks again. × cancels the scan.

Sign out in the companion deletes that browser profile and starts a fresh window. New token replaces the token. Update the phone after you rotate it.

The companion reads as fast as the phone would. It keeps one warm Maps tab for each of the phone's readers (Settings → Website workers), so a search reuses a page that is already open instead of loading a new one. Regular prices are read many areas per page, at the same searches-per-second cap as on the phone. Each tab uses about 400 MB. The companion opens at most as many tabs as fit in three quarters of the memory free when it starts, from 2 to 50; set `GASKET_MAX_TABS` in the app's environment to choose the number yourself. When a search is finished (no reads for a minute), every tab is cleared to a blank page and stays open, and the next search reuses those tabs, opening new ones only if it needs more than are open.

The companion also watches its own download speed. It never runs fewer searches because of it, but the status page counts slow and timed-out result pages and says whether each was **bandwidth** (downloads were near the fastest this companion has reached, so the internet connection was full) or **slow answers** (the connection had room, so Google or this machine was slow). A result page only times out after 10 seconds in which no data arrived for any tab, so pages waiting their turn behind other searches aren't given up on.

## Keys

The companion's Keys page holds API keys, so none are in the app or in this repository, and you don't type them on the phone. Paste one per row, or several lines of `name=key`. Gasket fetches them once a day and when you tap Refresh keys in Settings → Connections → Home companion, and keeps them encrypted on the phone, so they work away from home. A key typed in Gasket itself is used instead of the one from here. A key removed here is gone from the phone at its next fetch.

The file is `/data/keys.json`, readable only by the companion's own user. It is not encrypted: anyone who can read the Umbrel's disk or an unencrypted Umbrel backup can read it, like the token and the Google session beside it.

Who can read the keys:

| Who | What they get |
| --- | --- |
| The phone, with the token | All values, from `GET /v1/keys` |
| Someone with only the token | The same. Before the Keys page a leaked token gave prices only, so make a new token if it may have got out, and replace the keys |
| Someone with only the Umbrel login | The page shows names, dates and the last 4 characters. It also shows the token, and the token gives the values. The Umbrel login is therefore as good as the keys |
| A web page open in your browser | Nothing. `/v1/keys` refuses every request that comes from a web page, and the page's own requests refuse other sites and other Umbrel apps |
| The companion's sign-in browser | Nothing. The companion refuses callers inside its own container |
| Another app on the same Umbrel | It can reach the companion on the Umbrel's internal network without the login, so it could read the token and then the keys. This was already so for the token. Install only apps you trust |

Up to companion 0.1.22, some Umbrel versions (checked in the source of 1.4.2) also let anyone on your network past the login on paths below the phone's own, such as `/v1/read/local/status` (the token) and `/v1/read/browser/` (the signed-in Google browser). The companion now refuses those itself. After updating from 0.1.22 or older, press New token once.

## What is not stored in git

The token is created on the Umbrel the first time the app starts. It is not in this repository. The git pack served to Umbrel is built at deploy time and is not committed. The Google profile never leaves the Umbrel except in your own Umbrel backup.

The companion's copies of `gasweb_worker.js`, `pricing.js`, and `keylessgas.js` match the phone copies. Change them together.

## Diagnostics

When Google changes what Maps sends, the companion can show what the signed-in page actually received. Send a normal read with `"mode": "diagnose"` to `/v1/read` with the same token:

```json
{"key":"gasweb","args":{"url":"https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en","grade":"diesel","mode":"diagnose","clicks":3,"raw":false}}
```

The answer lists Google's own search and place responses (status, type, size, the first characters, and every snippet with a dollar amount or a grade name), what the reader's replay of the search gets back, the visible result cards, and what each of the first `clicks` stations' details panel shows (0–8, default 3). `"raw": true` adds up to eight response bodies, 1.5 MB each. Email addresses are replaced with `<email>`. Diagnostics stop at a Google check like a normal read.
