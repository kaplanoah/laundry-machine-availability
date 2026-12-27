# Security and privacy

## What the project guarantees

- **No conversations leave the laundry room.** The sensor's microphone is used only to measure how loud the room is in 8 broad frequency bands. The firmware turns sound into those levels on the chip (each band's average, loudest moment and variation over 30 seconds, plus the strongest tone's frequency) and throws the audio away, so nothing that could hold speech is ever stored or sent.
- **Only people with the access code get answers.** The code travels in a header, is compared in constant time, and wrong guesses are rate-limited per client.
- **The Worker keeps little.** It stores:
  - The sensor's readings, for 90 days, and the washing machine's cycles.
  - For each person who signs up for texts: their phone number, when they signed up, the exact words they agreed to, when they were first texted, whether they texted STOP, and a hash of each Siri setup code. These stay until the person asks for deletion.
  - A request to be texted when the washing machine is done, for at most 4 hours, and any text still waiting to be sent.
  - A keyed hash of a client's address after a wrong code, only for the rate limit's ten minutes.

  The words people text in are never stored. The live site's `/privacy` page explains this to the people who use it.

- **No secrets in the repository.** A test fails if a tracked file holds a real token, account id, access code, or Worker address.

## Reporting a problem

Please report security issues privately through GitHub's "Report a vulnerability" button on the Security tab, not in a public issue.
