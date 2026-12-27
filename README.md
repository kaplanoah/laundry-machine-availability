# Laundry machine availability

Find out whether the shared washing machine is available without walking to the basement. Text a number or ask Siri, and get an answer like "The washing machine is in use. It started at 7:42 PM and a normal cycle ends around 8:35 PM."

A small battery sensor sits on the back of the machine, held on by magnets. It feels the machine vibrate, sees whether the room light is on, and measures how loud it is. It reports over LoRa, a long-range low-power radio, to a receiver in your apartment, which passes the readings to a Cloudflare Worker. The Worker decides whether the machine is running and answers your questions.

> **Status:** early. The Worker answers `/status` behind an access code, with a placeholder answer. The sensor firmware, machine detection, texting, and Siri come next; see [Roadmap](#roadmap).

## How it works

```
 basement                      your apartment                internet
+------------------+  LoRa   +------------------+  HTTPS   +---------------------+
| sensor on the    | ------> | bridge, on Wi-Fi | -------> | Cloudflare Worker   |
| washing machine: |         | plugged into USB |          | decides in use or   |
| vibration, light,|         +------------------+          | available, stores   |
| sound levels,    |                                       | cycles              |
| battery          |                                       |                     |
+------------------+                                       +---------------------+
                                                              ^             ^
                                                    text (Twilio)    Siri Shortcut
```

- **Sensor:** a battery-powered [RAK WisBlock](https://docs.rakwireless.com/product-categories/wisblock/) board with an accelerometer, a light sensor and a microphone. It sleeps until the machine starts shaking or the light changes, then sends a short summary every 30 seconds while something is happening, and for 11 minutes after the last active reading so the Worker can confirm when the machine stops. While idle it sends a heartbeat every 15 minutes.
- **Bridge:** a second WisBlock board with LoRa and Wi-Fi that forwards readings to the Worker. Most basements have no Wi-Fi; LoRa gets through several floors of concrete.
- **Worker:** a [Cloudflare Worker](https://developers.cloudflare.com/workers/) with a SQLite [Durable Object](https://developers.cloudflare.com/durable-objects/) that keeps the machine's state and cycle history. All the "is it running?" logic lives here, so tuning it never means a trip to the basement. It fits Cloudflare's free plan.

### Detection

The Worker turns readings into one of four answers: running (with its start time, when a normal cycle ends, and how late a long one can run, or that it is running longer than usual once those pass), finished (stopped in the last half hour, so someone's laundry may still be inside), available, or unknown (a reporting gap of 90 seconds during a cycle, or an hour while idle).

- A cycle starts once the drum has turned for 2 minutes straight. Only movement starts one, since people and other machines make noise too.
- While a cycle runs, movement or sound keeps it going, so a front-loader's soak and drains, when the drum is still, don't end it. Quiet readings must confirm 10 minutes of stillness before the Worker marks a cycle finished.
- A normal cycle's end is the start plus the median of the last 10 real cycles; a long one's is the start plus the longest of them. Until 3 are logged, they're an hour and an hour and a half.
- Siri and texts start from a fixed sentence like the texting campaign's sample messages (`worker/src/status-text.js`), which Claude can reword to fit the question (see [Answers worded by Claude](#answers-worded-by-claude)), such as "The washing machine is in use. It started at 7:42 PM and a normal cycle ends around 8:35 PM. Longer cycles can run until about 9:20 PM."

Every number is in `worker/src/detection-settings.js`, a first guess until real cycles are logged. `tests/detection.test.js` runs simulated cycles through the logic, so a change there shows what it breaks.

## Privacy

The sensor lives in a shared room, so it is built to be boring:

- **No audio leaves the chip.** The microphone is only used to measure how loud the room is in 8 broad frequency bands, so detection can tell a motor's hum from running water. The firmware turns each 64 ms of sound into band levels, sums them into each band's average, loudest moment and variation over 30 seconds, plus the strongest tone's frequency, and discards the samples. Nothing that could hold a conversation is stored or sent.
- **Answers need an access code**, and wrong guesses are rate-limited: 5 per client and 50 from everyone together in 10 minutes, counted apart for each code, so guessing at the household's code never blocks the bridge's readings or the admin code.
- Ask your landlord before installing, and consider labeling the box, for example: "Laundry availability sensor. Measures vibration, light and sound levels only. No audio is recorded." with a link to this repository.

See [SECURITY.md](SECURITY.md) for details.

## Hardware

About $130 for one machine. These are the parts this project's own sensor uses. US parts use the 915 MHz band; elsewhere, buy your region's version. Rokland sells most of them in the US; the RAK18000 microphone is sold only by [RAKwireless](https://store.rakwireless.com), which also sells the rest.

| Part | Qty | For | Approx. cost |
| --- | --- | --- | --- |
| RAK WisBlock Meshtastic Starter Kit, US915 (RAK19007 base, RAK4631 core, LoRa and BLE antennas, USB-C cable, screws) | 1 | Sensor board | $35 |
| RAK1904 accelerometer (LIS3DH), in sensor slot A or B | 1 | Vibration | $3 to $7 |
| RAK12010 light sensor (VEML7700), in sensor slot A or B | 1 | Room light | $7 |
| RAK18000 PDM microphone, in the IO slot | 1 | Loudness | $3 |
| PKCELL 3.7 V 2000 mAh LiPo with JST PH 2.0 plug | 1 | Sensor battery | $13 |
| Rubber-coated magnet pads | 2 | Mounting | $10 to $20 |
| RAK19007 base board (ver B or C) | 1 | Bridge | $10 to $15 |
| RAK3312 core (ESP32-S3 + SX1262), 900 MHz version, with antennas | 1 | Bridge | $15 to $20 |
| USB-C cable and USB wall adapter | 1 | Bridge power |  |

WisBlock modules snap onto the base boards and screw down, so there is no soldering, breadboard or wiring. The bridge stays plugged in; the sensor's battery recharges from a USB-C power bank.

Check the battery's polarity against the + and - marks on the base board before plugging it in; JST PH plugs are not wired the same by every seller. Before buying magnets, check that a magnet sticks to the back of your machine; some have plastic panels. An enclosure comes later (see the [Roadmap](#roadmap)): choose one that fits the board and the battery side by side, with a small hole over the microphone.

## Setup

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up), a GitHub account, and [Node.js](https://nodejs.org/) 22 or newer.

1. **Fork this repository**, then clone your fork and install:

   ```sh
   npm ci
   ```

2. **Make a Cloudflare API token.** In the Cloudflare dashboard, go to My Profile > API Tokens > Create Token and use the "Edit Cloudflare Workers" template. Copy the token and your Account ID (shown on the Workers & Pages overview).

3. **Give GitHub the token.** In your fork, go to Settings > Environments, create an environment named `production`, and limit it to the `main` branch. Add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

4. **Make the key that encrypts phone numbers.** A deploy stops without it. If asked to create the Worker, say yes:

   ```sh
   npx wrangler login
   openssl rand -base64 32 | npx wrangler secret put PHONE_NUMBER_KEY --config worker/wrangler.toml
   ```

   Never change it later: the numbers already stored couldn't be read anymore, so everyone would have to sign up again.

5. **Deploy.** Push to `main`, or re-run the latest CI run on `main`. When CI passes, the Deploy workflow publishes the Worker at `https://laundry-machine-availability.<subdomain>.workers.dev`, where `<subdomain>` is your account's workers.dev subdomain.

6. **Set the Worker's secrets.** Pick a random access code of at least 16 characters (the Worker refuses a shorter one), then store it and the name and email the public pages show:

   ```sh
   npx wrangler secret put ACCESS_CODE --config worker/wrangler.toml
   npx wrangler secret put BRAND_NAME --config worker/wrangler.toml
   npx wrangler secret put CONTACT_EMAIL --config worker/wrangler.toml
   npx wrangler secret put TIME_ZONE --config worker/wrangler.toml
   ```

   `BRAND_NAME` is the name you text as; for a US texting number, use the brand name exactly as registered with your carrier (see [Texting](#texting)). `CONTACT_EMAIL` is where people write for help. `TIME_ZONE` is your [IANA time zone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), like `America/Chicago`; without a valid one, answers give times in UTC and say so.

7. **Optional: use your own domain.** Register one in the Cloudflare dashboard (Domain Registration), then add it to the Worker under Workers & Pages > laundry-machine-availability > Settings > Domains & Routes > Add > Custom domain. With Email Routing on that domain, an address like `help@` can forward to your own inbox, for `CONTACT_EMAIL`.

8. **Try it:**

   ```sh
   curl -H "Authorization: Bearer <your code>" https://<your Worker address>/status
   ```

   Until the sensor reports, you should see `The sensor hasn't reported yet, so the washing machine's status is unknown.` Without the code, you get a 401.

### Ask Siri

Say "Hey Siri, is the washing machine available?" and Siri reads the status, like "The washing machine is in use. It started at 7:42 PM and a normal cycle ends around 8:35 PM. Longer cycles can run until about 9:20 PM." To get a text when a cycle is done, text the service and reply yes to its offer.

Each person who signs up at `/sms` gets their own Siri setup code, so the shared shortcut never holds the household access code. The store keeps only a hash of each code. Signing up again adds a new code and leaves older ones working, up to the five newest per number, so a working shortcut never breaks because someone signed up again. Codes stop working only when the owner resets that number's Siri codes or deletes the number (see [Deleting a number](#deleting-a-number)).

**Build the shortcut once** in the Shortcuts app on an iPhone, iPad or Mac. Tap **+**, name it **Is the washing machine available** (Siri listens for the name), and add three actions:

1. **Text**, left empty. It holds the person's setup code.
2. **Get Contents of URL**, with the URL `https://<your domain>/status`. Under Headers, add `Authorization` with the value `Bearer ` (one space after it) followed by the **Text** from step 1.
3. **Show Content** (called **Show Result** on older iOS), showing **Contents of URL**. Siri reads it aloud. If neither is listed, **Speak Text** with **Contents of URL** works too.

**Share it:**

1. In the shortcut's settings (the **i** button), choose **Import Questions** and add one for the **Text** from step 1: `Paste the setup code from the sign-up page`.
2. Choose **Copy iCloud Link** and save it on the Worker as `SHORTCUT_URL`. The simplest way is the Cloudflare dashboard: Workers & Pages > laundry-machine-availability > Settings > Variables and Secrets > Add. Choose type **Secret**, because each deploy replaces plain **Text** variables with the ones in `wrangler.toml`, which names none. Or run:

   ```sh
   npx wrangler secret put SHORTCUT_URL --config worker/wrangler.toml
   ```

   The link must start with `https://www.icloud.com/shortcuts/`. Until it is set, sign-up skips the Siri step and makes no codes.

**Add it on each phone:** sign up at `/sms`. The Siri step's button copies the code and opens the shortcut, so paste the code when Shortcuts asks. The shortcut then also works on that person's Mac, iPad and Apple Watch through iCloud.

If Siri says "That code isn't right", the code isn't one the Worker knows: it was mistyped, the number was deleted, or five newer sign-ups pushed it out. Sign up again and paste the new code into the shortcut. If Siri says "Send the access code as an Authorization: Bearer header", the shortcut sent no code: check that the **Authorization** header is `Bearer ` followed by the **Text** from step 1, and that the **Text** holds the code. If you change the shortcut, share a new link and update `SHORTCUT_URL`.

### Texting

The Worker serves the public pages a US texting campaign (A2P 10DLC) needs:

- `/privacy`: Privacy Policy
- `/terms`: Terms & Conditions, with SMS terms
- `/sms`: the sign-up form. It asks for a phone number, the household access code, and two separate, unchecked agreements: one to receive texts and one to the Privacy Policy and Terms. Each sign-up is stored with its time and the exact words agreed to. After signing up, the page walks through trying a first text (or texting START, for a number that texted STOP before) and, on Apple devices, adding the Siri shortcut.

The service only replies to texts from people who signed up, and hasn't texted STOP since. The one text it sends unasked is a single confirmation right after someone signs up. While the washing machine runs, a reply ends "Want a text when this cycle is done?"; a plain yes, like "Yes", "Yeah" or "Sure" (or "notify me", "let me know", "text me when..."), opens a watch, and so does "Ok" or "Thanks" within 30 minutes of that question. A yes counts only when it is the whole text, so "ok, is it done yet?" just gets the status, and "no thanks" or "nah" never counts, and the store's alarm checks every minute and sends one text when the cycle ends, or after 4 hours if it never seems to. The Worker retries temporary Twilio HTTP errors up to twice, one minute apart. If the connection drops before Twilio confirms the request, the Worker avoids sending a possible duplicate. Watches need the Twilio API key from step 6 below; without it, replies don't offer them.

To connect a Twilio number:

1. **Register the campaign.** US numbers need an A2P 10DLC brand and campaign in Twilio. Point the campaign at the pages above, and use the replies below and the status reply in `worker/src/texting.js` as its sample messages.
2. **Give the Worker your auth token**, from the Twilio Console's Account Info, so it can check that each webhook request really comes from Twilio:

   ```sh
   npx wrangler secret put TWILIO_AUTH_TOKEN --config worker/wrangler.toml
   ```

   Twilio signs webhooks with the account's auth token, so an API key can't stand in for it; the Worker only checks signatures and replies in the webhook's answer, so it needs no other Twilio credential. When you rotate the auth token in Twilio, put the new one in this secret right away: Twilio signs with the new token at once, and the Worker refuses every text until the secret matches.

3. **Send incoming texts to the Worker.** In the Messaging Service that holds your number, under Integration, choose "Send a webhook" and set the request URL to `https://<your domain>/twilio` with method POST. Use the exact address Twilio will call: the signature covers it.
4. **Set Twilio's keyword replies.** Twilio itself answers STOP, START and HELP and blocks texts to anyone who sent STOP; the Worker records each STOP and START and adds no reply of its own. In the Messaging Service's Opt-Out Management (Advanced Opt-Out), remove YES from the opt-in keywords, since YES answers the "Want a text when this cycle is done?" question instead. Then print the replies, worded with your brand, and paste each in:

   ```sh
   npm run twilio-replies -- "<brand name>" <contact email>
   ```

5. **Show the number after sign-up.** The page someone sees after signing up has a button that opens their messages app with "free now?" already written to your number. Give the Worker the number; it stays out of the repository like the other settings:

   ```sh
   npx wrangler secret put TEXTING_NUMBER --config worker/wrangler.toml
   ```

   Without it, the page just tells people to text the number.

6. **Confirm each sign-up by text.** Carriers expect a text confirming an opt-in, and it puts your number in the person's messages so they can reply to it. In the Twilio Console, under Account > API keys & tokens, create a Restricted API key whose only permission is to create messages (Messaging > Messages > Create). Then give the Worker the key, your Account SID, and the Messaging Service SID (it starts with MG):

   ```sh
   npx wrangler secret put TWILIO_ACCOUNT_SID --config worker/wrangler.toml
   npx wrangler secret put TWILIO_API_KEY_SID --config worker/wrangler.toml
   npx wrangler secret put TWILIO_API_KEY_SECRET --config worker/wrangler.toml
   npx wrangler secret put TWILIO_MESSAGING_SERVICE_SID --config worker/wrangler.toml
   ```

   The confirmation is the START reply above, sent at most once a day per number. Without all four, sign-up still works and sends nothing; if a send fails, the sign-up still goes through and the next sign-up tries again.

7. **Try it.** Sign up at `/sms`; the confirmation arrives within seconds. Then text the number anything. The first message after someone signs up, or texts START, opens with your brand name so they know who is texting: the confirmation when it was sent, otherwise the first reply. Later replies leave it out, and Twilio's STOP, START and HELP replies always carry it. No message carries a link. Text STOP and the replies stop until you text START or sign up again.

### Sensor alerts

The Worker can text you when the sensor goes quiet for an hour (often the bridge lost power or Wi-Fi), when it reports again, and when its battery drops below 3.5 V. It needs the Twilio API key from step 6 above, and your own number, which must also sign up at `/sms`:

```sh
npx wrangler secret put OWNER_PHONE_NUMBER --config worker/wrangler.toml
```

Each alert is sent once, not on every check. A broken Worker can't report itself, so the [uptime watch](#uptime-watch) checks it from outside.

### Uptime watch

Every 15 minutes, the **Watch site** workflow opens the site's home page and `/health`. It keeps one open GitHub issue while the site isn't answering (checked twice a minute apart, so a moment's hiccup opens nothing), one for each sensor that hasn't reported for an hour, and one for each sensor whose battery is below 3.5 V. Each issue closes itself once it's right again, and a low battery's once it's back above 3.8 V. GitHub emails new issues to anyone watching the repository.

`/health` needs no code, so it says only whether each sensor is reporting and whether its battery is low, never a time or a reading:

```json
{
  "ok": true,
  "sensors": [
    { "sensor": "washer", "reporting": true, "batteryLow": false, "batteryCharged": true }
  ]
}
```

Give the workflow the site's address as the secret `SITE_URL` in the `production` environment, like `https://example.com`. Until then, each run fails and says so. GitHub turns off a schedule after 60 days without a commit to the repository; turn it back on under Actions > Watch site.

### Answers worded by Claude

With an Anthropic API key, the Worker asks Claude to word each status answer so it fits the question ("when will it be done?" leads with the end time) and doesn't read the same every time. Claude only rewords, and never writes a time: it gets the Worker's answer as a template with placeholders like `{start}` and `{normal_end}`, and the Worker fills in its own times afterward. `worker/src/phrasing-check.js` sends Claude's words only if they use each placeholder exactly once, write no number, keep the status's meaning, and follow the wording rules (no "washer", "free" or personal pronouns, plain ASCII, no links). Otherwise, or if Claude takes more than 6 seconds or fails, the fixed sentence goes out. The brand opening, the STOP reminder and the offer to text when the cycle is done are always added by the Worker, never worded by Claude.

Create a key in the [Claude Console](https://platform.claude.com/settings/keys), ideally in a workspace of its own with a monthly spend limit, then:

```sh
npx wrangler secret put ANTHROPIC_API_KEY --config worker/wrangler.toml
```

Claude gets a text's words and the status sentence, never a phone number. Without the key, every answer uses the fixed wording.

### Deleting a number

The Privacy Policy tells people to email you to have their number deleted. To do it, set an owner-only code once (at least 16 characters, different from `ACCESS_CODE`, and never shared with the household):

```sh
npx wrangler secret put ADMIN_CODE --config worker/wrangler.toml
```

Then delete everything kept about a number, its consents and any opt-out:

```sh
curl -X POST -H "Authorization: Bearer <your admin code>" --data-urlencode "phone=212-555-0123" https://<your domain>/admin/forget
```

The number gets no more replies until it signs up again. Wrong admin codes have their own limit, the same size as the access code's.

If a Siri setup code leaks, turn off all of that number's Siri codes and leave its sign-up and texts as they are:

```sh
curl -X POST -H "Authorization: Bearer <your admin code>" --data-urlencode "phone=212-555-0123" https://<your domain>/admin/reset-siri
```

The person then signs up again at `/sms` for a new code. A leaked code only answers whether the washing machine is available; it can't send texts or read numbers.

### Bridge

The bridge sends each reading to `/readings` with a key only it knows. Make a long random one and set it on the Worker:

```sh
openssl rand -hex 32
npx wrangler secret put BRIDGE_KEY --config worker/wrangler.toml
```

The bridge firmware gets the same key. Each reading is one JSON object, and the Worker refuses anything else, including extra fields:

```sh
curl -X POST -H "Authorization: Bearer <your bridge key>" -H "Content-Type: application/json" \
  -d '{"sensor":"washer","vibration":42.5,"loudness":-38,"light":120,"battery":3.9,
       "bandMeans":[-60,-62,-65,-70,-72,-75,-80,-90],"bandPeaks":[-50,-52,-55,-60,-62,-65,-70,-80],
       "bandSpreads":[1,1,1,1,1,1,1,1],"tone":94,"stage":"idle"}' \
  https://<your domain>/readings
```

`vibration` is average movement in milli-g with gravity removed, `loudness` is average loudness in dBFS, `light` is lux, and `battery` is volts. The three band lists give, for each of 8 frequency bands from 62.5 Hz to 8 kHz (lowest first), the average level and the loudest 64 ms in dBFS, and how much the level moved, in dB. `tone` is the strongest tone's frequency in Hz, and `stage` is the sensor's own guess: `idle`, `water`, `tumbling` or `spinning`. The Worker still decides in use or available itself; it logs the sensor's guess beside its readings so the two can be compared. The Worker stamps each reading when it arrives, keeps readings for 90 days to tune detection, and keeps every cycle it finds.

### Automated pull request reviews

The required `review` check can use Claude or Codex. Claude is the default. Set the repository variable `TRUSTED_REVIEW_DEFAULT_PROVIDER` to `codex` to change the default.

- Claude uses the repository secret `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`.
- Codex uses the repository secret `TRUSTED_REVIEW_OPENAI_API_KEY`. Its review is posted as a PR comment with the commit SHA.
- The owner can switch a PR with the `review-provider:codex` or `review-provider:claude` label. The most recently added active owner label wins and starts a fresh review. A selected provider's error fails the check.
- Drafts, Dependabot PRs and forks are skipped. Changes to the review workflow or provider selection need a manual review.

## Firmware

`firmware/core/src/` holds everything the two boards run that doesn't touch hardware, in plain C++ that `npm run test:firmware` builds and tests on your computer:

- **The packet** (`reading_message.h`) is the only thing the sensor sends: its id (up to 10 characters), a counter, the vibration, loudness, sound band, light and battery numbers, and the stage guess, in at most 65 bytes. It has no room for anything else, such as audio. `airtime.h` checks that the longest packet stays under the 400 ms a US 915 MHz transmission may take on one channel.
- **Signing.** Each packet carries an 8-byte HMAC-SHA256 tag made with a key that only the sensor and the bridge hold, so the bridge refuses packets from anyone else. The counter goes up with every packet and with every restart, so the bridge also refuses a recorded packet played back.
- **Summaries** (`summaries.h`) turn 30 seconds of samples into those numbers as they arrive, keeping only running sums. Vibration is the spread of the acceleration's strength, which leaves out gravity however the sensor is mounted. Loudness is the microphone's power without its DC offset, in dBFS.
- **Sound bands** (`sound_bands.h`) run an FFT on every 64 ms of microphone samples and add each frame's level in 8 octave bands to the window's sums: the average, the loudest frame, and the spread, plus the strongest tone. Levels travel as one byte each, in half-dB steps.
- **The stage guess** (`stage_guess.h`) names what the washing machine seems to be doing from one window: spinning or tumbling from vibration, or water running from the 500 Hz to 4 kHz bands while the drum is still. Its thresholds are guesses until real cycles are logged.
- **The bridge's JSON** (`reading_json.h`) is exactly what `/readings` takes.

`firmware/sensor/` and `firmware/bridge/` are the two boards' programs. They only read hardware and call the core. CI compiles both for their real boards on every pull request.

### Flashing the boards

1. Install the [Arduino IDE](https://www.arduino.cc/en/software). In Settings, add these Additional boards manager URLs:
   - `https://raw.githubusercontent.com/RAKWireless/RAKwireless-Arduino-BSP-Index/main/package_rakwireless_index.json`
   - `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. In Boards Manager, install **RAKwireless nRF Boards** 0.21.20 and **esp32** by Espressif 3.3.13. In Library Manager, install **RadioLib** 7.8.1, **SparkFun LIS3DH Arduino Library** 1.0.3 and **Adafruit VEML7700 Library** 2.1.6. Then add `firmware/core` as a library: compress the folder into a `.zip`, and pick that file in Sketch > Include Library > Add .ZIP Library. Do this again whenever `firmware/core` changes.
3. Make the key that signs LoRa packets, already written as C bytes:

   ```sh
   openssl rand -hex 32 | sed 's/../0x&, /g'
   ```

4. Copy `firmware/sensor/config.example.h` to `config.h` in the same folder (git ignores it), and paste the key into `LORA_KEY`. Do the same for `firmware/bridge/`, with the same key, your Wi-Fi, your Worker's `/readings` address and the `BRIDGE_KEY` from [Bridge](#bridge).
5. Attach each core's LoRa and Bluetooth antennas before powering it: running a radio without its antenna can damage it. The RAK3312 takes only MHF-4 antenna plugs, so use the pair that came with it.
6. Flash `firmware/sensor` to the RAK4631 (board **WisBlock Core RAK4631 Board**) and `firmware/bridge` to the RAK3312 (board **RAKwireless RAK3112**). Open the Serial Monitor at 115200 baud to watch either one. A sensor that is missing a module says which one and stops.

### Range test

Set `RANGE_TEST_MODE` to 1 in the sensor's `config.h` and flash it, so it sends every 5 seconds. Leave the bridge where it will live, with its Serial Monitor open, and take the sensor to the washing machine. Each packet prints its RSSI and SNR. At spreading factor 9 the radio can decode down to about -12.5 dB SNR, so steady packets with SNR above -7 dB leave a healthy margin. Set `RANGE_TEST_MODE` back to 0 and flash again before mounting. The test sends real readings to the Worker, so ignore its answers meanwhile, and leave both boards running afterward: an hour without a reading counts as the sensor going quiet, and sets off the [alerts](#sensor-alerts).

## Development

```sh
npx playwright install chromium webkit firefox  # once, for the browser tests
npm run check   # format, lint, types, dead code, tests, browser tests, and a dry-run build
npm test        # tests only
npm run test:browsers  # measure the pages in WebKit, Chromium and Firefox
npm run test:mutation  # Stryker mutation testing, also run weekly in CI
npm run test:firmware  # build and test the firmware core with g++
npm run dev     # run the Worker locally
```

For `npm run dev`, put a local code in `worker/.dev.vars` (ignored by git):

```
ACCESS_CODE=any-local-code
```

[AGENTS.md](AGENTS.md) has the rules for changes.

## Roadmap

1. Worker with access code and rate limit (done)
2. Texting through a Twilio number (done)
3. Siri Shortcut (done)
4. LoRa range test, basement to apartment (firmware ready; waits for the parts)
5. Data logger: record real cycles
6. In use / available detection, tuned and replayed against the recorded cycles (logic in, tested on simulated cycles; tuning waits for real ones)
7. Live answers with start time and estimated end (done)
8. Battery mode, low-battery and offline alerts
9. Enclosure
10. More machines

## License

[MIT](LICENSE)
