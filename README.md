# Math Hunt — a `+` `−` `×` `÷` arcade game

Creatures swoop in carrying a maths question — times tables, or a mix of `+` `−` `×` `÷` as you
choose; type the right answer and the hero's beam zaps them before they reach her. Built for an
eight-year-old working on **speed**: one round is 12 creatures by default (4–50 with the **Questions**
stepper) with speed-tiered points, a combo
streak, three hearts, and gems that buy outfits for the hero. Every visible element is a shop item,
so the copy stays theme-neutral (no "night", no "bats") and works with any hero, beam, enemy or sky.

Pure HTML/CSS/JS — no build step, no libraries, no network calls.

<p align="center">
  <img src="docs/setup.png" alt="start screen: ops chips, numbers up to, Start and the gem button" width="31%">
  <img src="docs/play.png" alt="gameplay: bat with a question, bunny with a wand" width="31%">
  <img src="docs/results.png" alt="results screen" width="31%">
</p>
<p align="center">
  <img src="docs/shop.png" alt="gem shop screen: tabs, hero grid, gem balance" width="31%">
</p>

## How a round plays

1. **Choose what to practise** — any combination of `+` `−` `×` `÷` (chips on the setup card; at
   least one stays on), **numbers up to** 2–50 and **questions** per round 4–50, both with a stepper
   (or type a number). Both stick between rounds.
   Trivial facts are left out for every op (×1, ÷1, +1, −1, answers of 0).
   The gem shop is its own screen: tap the gem button beside **Start**; its back arrow returns here.
2. A creature appears at the top with the question on its bubble and drifts down toward the hero.
   Each one comes in a little faster than the last (about 8.8 s down to 4.3 s).
   **The swarm is earned by a winning streak, not by the clock:** a run of 3 right answers brings
   a second creature, 7 in a row a third — each with its own bubble, in its own lane. A wrong
   answer (or one that gets through) resets the streak: the extra creatures fly off and their
   questions go back into the queue, so nothing is lost and the round still asks every one.
3. **Type the answer** on the screen keypad or your keyboard — the digits appear in the hero's
   speech bubble. **Only the gold-rimmed creature** accepts an answer: it is the one closest to
   the hero, its question is mirrored into the reading prompt, and typing its number fires the
   bolt (✓ / Enter also submits). A number that would answer a different creature on screen is
   refused with "That is the other one — answer the gold bubble first" and costs nothing. A
   correct entry lingers in the bubble, green, for `ANSWER_LINGER_MS` (1 s); a wrong one clears
   the bubble so she retypes from scratch. Every creature still shows its own question.
4. A wrong answer resets the streak and the creature keeps coming. If a creature reaches
   the hero you lose one of **3 hearts**; lose them all and the round ends early.
5. After the last creature (or when the hearts run out): stars, score, slips, average time, the facts to
   practise, and the gems you earned.

### What the ops do with "numbers up to N"

Every number **printed in the question** stays ≤ N; the answer is not printed, so it can be larger
(2N for `+`, N² for `×`).

| Op | Example | Rule |
|---|---|---|
| `+` | `8 + 5 =` | both addends 2…N (sums can reach 2N) |
| `−` | `14 − 6 =` | minuend 3…N, subtrahend 2…minuend−1 — never negative, no 0 answers |
| `×` | `7 × 8 =` | both factors 2…N (so the answer can reach N², e.g. 50 × 50 = 2500) |
| `÷` | `24 ÷ 6 =` | every printed number stays within the limit: dividend 4…N, exact division, answer ≥ 2 (e.g. 24 ÷ 3, 24 ÷ 4, 24 ÷ 6, 24 ÷ 8 all appear) |

A mixed selection splits the round's questions evenly across the chosen ops (12 questions over four
ops → 3 each, shuffled), so a mixed round really covers every kind. Best scores are kept per
**combination + number + round length** (`× up to 10, 12 questions` and `× up to 10, 20 questions`
are different records); records from before these settings existed count for the 12-question
default, and the ×-only records also for that.
for `×` alone.

## What makes it tick (the gamification)

| Element | How it works |
|---|---|
| **Speed points** | First-try correct: **10** under 2 s, **8** under 3.5 s, **6** under 5 s, else **4**. A retry earns **1**. |
| **Combo** | A streak of 5+ multiplies points by **×1.5**; 10+ by **×2**. Flame counter in the HUD. |
| **Hearts** | 3 per round. A creature that reaches the hero costs one and resets the streak. |
| **Swarm** | Tied to the streak, never to time survived: 0–2 in a row → 1 creature, 3–6 → 2, 7+ → 3. Each extra creature stretches the descent pace ~22%, and a broken streak sends the extras home. |
| **Slips** | One per wrong submission (✓ / Enter on a number that matches no creature) plus one per creature that reaches the hero. Shown as a single count on the results screen, and the reason the "All clear — no slips!" chip appears at 0. |
| **Stars** | ⭐⭐⭐ for ≤1 slip with an average under 4 s, ⭐⭐ for up to a quarter of the round in slips, otherwise ⭐ — thresholds scale with the round length. |

### Scoring, exactly

- **Points per creature** = a base from the time since *that creature appeared* (`t0`): 10 under 2 s,
  8 under 3.5 s, 6 under 5 s, else 4 — but only if no wrong submission was charged to it. A creature
  you wrong-footed and then zap is worth **1**.
- **Combo**: the streak counts consecutive first-try zaps (a wrong submission or an escaped creature
  resets it). Once the streak reaches **5** every zap is ×1.5, at **10+** ×2 — applied to the zap
  that hits the milestone and on, rounded to whole points (`round(base × combo)`).
- **Average time** is the mean of the first-try zap times only (creatures you retried are left out).
- **Gems** = one per zapped creature + 2 for a 3-star round.
- **Stars** come from the slip count and the average as above; the round length only scales the
  thresholds (e.g. 12 questions: 3★ = ≤1 slip and avg ≤ 4 s, 2★ = ≤3 slips).
| **Gems** | One per zapped creature, plus 2 for a 3-star round. Saved in `localStorage`. |
| **Gem shop** | Its own screen (gem button beside Start, back arrow to return): spend gems across five categories — hero, hat, beam, enemy, sky — and wear any item you own. See the table below. |
| **Tricky ones** | Facts you got wrong or let escape come back as chips on the results screen (`Round complete!` → **Play again** / **Home**). |
| **Reading the screen** | Questions live on the creatures' bubbles (no separate prompt row). Typed digits appear in the hero's bubble; an accepted answer stays there in green for a second so she can see what she entered, a rejected one empties the bubble for a fresh attempt. |
| **Keypad ↔ keyboard** | No browser API says "a keyboard is attached", so it is inferred: a device with no touch input hides the on-screen keypad and gives the stage the whole height (a small `⌨ type the answer` hint appears); a hardware key press on a touch device hides the keypad too (tablet + keyboard case), and a finger on the glass brings it back. The round button in the stage's lower-right corner toggles the keypad by hand and that choice wins from then on (stored in `msprint.keypad`, kept between games and reloads). Toggling it mid-round re-anchors falling creatures to the new floor — a creature's arrival is timed (`dur` seconds from spawn, 8.8 s down to 5 s by streak, ×1.22 per extra swarm member), not distance-based, so the stage height never changes the difficulty. |
| **Personal best** | Best score kept per **ops combination + numbers-up-to** setting; shown as ★ New best! on the results screen (the start card doesn't print it). |
| **Feel** | Beam trail, creature poof, floating points, combo chime, heart-loss wobble, confetti on a 3-star or new-best round. Sound is mutable. |

### The gem shop

Everything visible in the scene is swappable, and each item has a live preview thumbnail in the shop:

| Tab | Items (price in gems, first is free) |
|---|---|
| **Hero** | Luna · Cleo 10 · Fenn 14 · Mochi 18 · Soleil 26 |
| **Hats** | None · Bow 6 · Daisy 8 · Wizard hat 12 · Halo 16 · Crown 24 |
| **Beam** | Star · Heart 8 · Meteor 12 · Sparkle 14 · Rainbow 18 · Lightning 22 |
| **Foes** | Bat · Ghost 10 · Owl 14 · Imp 20 |
| **Sky** | Night · Sunset 8 · Meadow 10 · Space 12 · Aurora 16 |

The hero, hat, beam, foe and sky are independent, so mixing a panda with a crown firing
lightning at ghosts under an aurora costs you nothing extra. Owning everything costs 298 gems,
about 22–25 full rounds at the 12–14 earned per good round — the collection is the long game.
A purchase equips immediately; tapping an owned item equips or unequips it. A wardrobe saved by
the earlier version (bow/hat/crown only) is migrated into the Hats tab on first load.

Nothing is sent anywhere. Best scores, gems, owned items, the sound preference and the last
number used live in the browser's `localStorage`. The game pauses itself while the tab is hidden,
so switching apps can't ambush her with a bat.

## Run it locally

With Docker (nginx serving the static files, bound to all interfaces):

```bash
docker compose up          # http://localhost:8099, or http://<this-machine's-ip>:8099 from a phone
```

or without compose:

```bash
docker build -t multiplication-sprint .
docker run --rm -p 8099:80 multiplication-sprint
```

No Docker? Any static server works from this folder — for example `python3 -m http.server 8099`.

## Host it for free on GitHub Pages

Everything is static and uses relative paths, so there is no build or configuration.

**Option A — deploy from a branch (two clicks):** push this folder to a repository, then
**Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`,
folder `/ (root)`. The game lands at `https://<your-username>.github.io/<repo>/`.

**Option B — Actions workflow (included):** `.github/workflows/pages.yml` publishes on every push
to `main`; choose **Source: GitHub Actions** once in Settings → Pages.

## Files

| File | Purpose |
|---|---|
| `index.html` | The three screens: setup + dressing-up box, play, results. |
| `styles.css` | All layout and styling, including short-screen and reduced-motion rules. |
| `app.js` | Canvas scene (sky, bats, bunny, bolts, particles), input, scoring, shop, sound, storage. |
| `nginx.conf`, `Dockerfile`, `docker-compose.yml` | Local container preview on port 8099. |
| `debug-chat.js`, `debug-bridge.py` | Temporary debug chat overlay and its bridge (see below). |
| `.github/workflows/pages.yml` | Publishes the folder to GitHub Pages on push. |
| `docs/*.png` | The screenshots above. |

## Debug chat (temporary, development only)

A floating chat bubble so bugs and screenshots can be sent to the assistant that maintains this
repo straight from the phone (Telegram chat can't take pasted screenshots).

- **Turn it on:** open the game once with `?chat=1` (e.g. `http://<host>:8099/?chat=1`). It is
  remembered in `localStorage`. Turn it off from the panel's **Hide** button or `?chat=0`.
- **It never loads otherwise:** `index.html` only fetches `debug-chat.js` when `?chat=1` is in the
  URL or the flag is already set in that browser, and the script itself bails out on any non-`http:`
  page (so a GitHub Pages deployment never shows it). The Pages workflow also leaves
  `debug-chat.js`, `debug-bridge.py`, `docs/`, the README and the Docker files out of the deployed
  artifact (`_site/`), so players only get `index.html`, `styles.css`, `app.js`.
- **Run the bridge** on the machine serving the game: `python3 debug-bridge.py` (port **8098**,
  all interfaces). It answers by running a one-shot `hermes -p research-assistant -z ...` turn, so
  it needs this machine's Hermes install. Stop it with Ctrl-C.
- **What is sent** per message: the text, the last few bubbles, a JSON snapshot of the visible
  state and layout boxes, and the game canvas as PNG. No auth — LAN use only.
- **Remove it:** delete `debug-chat.js`, `debug-bridge.py`, and the loader `<script>` snippet at the
  bottom of `index.html`. Nothing in the game depends on any of it.

## Tuning it

- `Q_DEFAULT`, `Q_MIN`, `Q_MAX`, `MAX_HEARTS` and `MIN_MAX` sit at the top of `app.js`; `CATS` is the shop catalogue
  (five categories, item ids, names, prices). Adding an item = add it to `CATS` and add a branch in
  the matching draw function (`drawCharacter`, `drawAccessory`, `drawBeam`, `drawEnemy`,
  `drawBackground`); the preview thumbnail is generated from the same code.
- Creature pace comes from `spawnEnemy()`: `base = Math.max(5000, 8800 - streak * 300)` ms, times
  `(1 + 0.22 * (level - 1))`. So a broken streak also slows the next ones down.
  Swarm steps live in `level()` (`streak >= 3` → 2, `>= 7` → 3, else 1). Extra creatures retreat in
  `trimSwarm()`; the spawn lanes are the three fractions in `pickX()`.
- `window.__msGame()` is a read-only accessor for the live round state (used by browser tests / the
  debug chat); nothing in the game reads it.
- Point tiers and star thresholds are in `correct()` and `endRound()`.
- The number stepper is `.max-row` → `.custom-max` with `#max-minus` / `#max-input` / `#max-plus`;
  the op chips are the `.op[data-op]` buttons. Question pools per op live in `questionPool(op, limit)`; the even split
  across ops is `splitCounts(count, ops.length)` in `makeQuestions(limit, count)`.

## Notes for parents

- Works on phones, tablets and desktops (portrait and landscape); big tap targets, no text keyboard needed.
  On a big window the playfield fills the width and height — the stage, hero and creatures scale with it
  (drawing scale `heroK`/`enemyK` up to 2.4×, `resize()`), while the HUD and the "N to go" row stay in a
  1100 px centred column and the cards (setup, shop, results) remain a 520 px reading column.
- Sound is one tap to mute and the choice is remembered.
- No accounts, no ads, no tracking, no external requests — it runs offline once loaded.
- The gem shop is the long game: a full round earns ~12–14 gems, so a new hero or sky roughly
  every round and the whole catalogue (298 gems) in about three weeks of daily play.
- Nothing in the shop changes difficulty — it is purely cosmetic; the maths stays the same.
