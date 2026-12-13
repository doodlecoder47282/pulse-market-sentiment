# /ES futures: the probe (step 0)

## What this is for

The Models tab reads SPX and SPY today. The owner wants it to cover /ES, the E-mini S&P 500 future, too.
Before any screen is built we need one fact we do not have: what our Schwab connection answers when it is
asked about a future. Schwab might answer everything, part of it, or refuse. Guessing would mean inventing
data, so the first step is a small check that asks and reports back.

The check is called the futures probe. It only reads. It stores nothing, changes no screen, and nothing in
the app calls it. It runs when the owner opens its address, and at no other time.

## How to run it

1. Sign in to the live site in a browser, the same way as any other day.
2. In the same browser, open this address on the live site:

   `/api/schwab/futures-probe`

   For the micro contract, open `/api/schwab/futures-probe?root=/MES` instead. Only `/ES` and `/MES` are
   accepted. Any other root gets a 400 answer and no request goes to Schwab.
3. The page shows a block of JSON. Copy all of it and send it to whoever is building the ES view.

If step 2 shows a 401 answer (`batcave_auth_required`): the site is protected by an access key, and a browser
does not send that key when an address is typed in by hand. The app sends it as a header on its own requests.
In that case run the probe from the signed-in site itself:

1. On the live site, open the browser's developer console (on a Mac: Option + Command + J in Chrome).
2. Paste this one line and press Enter:

   ```js
   fetch("/api/schwab/futures-probe", { headers: { "x-batcave-key": localStorage.getItem("batcave.accessKey") || "" } }).then((r) => r.text()).then((t) => console.log(t));
   ```

3. The JSON prints in the console. Copy all of it.

That line reads the key this browser already saved at sign-in and sends it to this site only. It does not
print the key.

Things to know:

- Running it inside regular hours (9:30 AM to 4:00 PM Eastern on a market day) and once more in the evening
  gives the most useful pair of answers, because futures trade overnight and stocks do not.
- It can run once per 60 seconds. A second run inside that minute shows the earlier answer again with
  `"held": true`, and no request goes to Schwab.
- On the demo site it answers "Not run on the demo" and asks Schwab nothing.
- The address is behind the same access check as every other `/api` address. It was not opened up for this
  check. A request without the access key answers 401.

## What it asks Schwab

At most six requests, one after another, each with a 10 second limit:

| `call` | What is asked |
| --- | --- |
| `quote` | The quote for `/ES`. |
| `history_daily_root` | One month of daily bars for `/ES`. |
| `history_5min_root` | Two days of 5-minute bars for `/ES`, overnight hours included. |
| `history_daily_contract` | The same daily bars, asked with the dated contract (for example `/ESZ26`). |
| `history_5min_contract` | The same 5-minute bars, asked with the dated contract. |
| `chain` | The option chain for `/ES`, two strikes only. |

`/ES` is a root: a family name. The contract that is trading has a month letter and a year on the end.
`/ESZ26` is the December 2026 contract. Schwab may want the root for some requests and the dated contract
for others, which is why the price history is asked both ways.

## How to read the answer

Top of the answer:

- `ran`: `true` when requests were made. `false` on the demo, or when Schwab is not connected.
- `held`: `true` when this is a repeat of the last answer (see the 60 second rule above).
  `holdSecondsRemaining` says how long until a fresh run is possible.
- `root`: the root that was probed.
- `ranAt`: when the run started, in Eastern time with the full date.
- `contractKey`: the dated contract Schwab named for the root, or `null` when its answer named none. It is
  read from the answer. It is never worked out from a calendar.
- `note`: one plain sentence about the run.

Each entry in `calls`:

- `outcome`:
  - `ok`: Schwab answered with a 2xx status.
  - `refused`: Schwab answered with another status.
  - `skipped`: no request was made. `reason` says why.
  - `failed`: no answer came back in time.
- `httpStatus`: the number Schwab answered with. 200 is a normal answer. 400 usually means the request was
  not understood (for example a symbol it does not serve there). 401 means the sign-in was not accepted. 403
  means not allowed. 429 means too many requests. `null` means no request was made or no answer came.
- `reason`: the refusal reason in Schwab's words (cleaned of anything private), or why the call was skipped.
  `skipped: cooling` means the app had already rested that endpoint after an earlier refusal somewhere else,
  so the probe left it alone.
- `topLevelKeys`: the names of the top-level parts of the answer. Names only.
- `invalidSymbols`: symbols Schwab said it does not recognise.
- `asked`: the symbol and bar size that were sent.

On the `quote` call, `quote` holds:

- `foundUnder`: the key the quote sat under in the answer (`/ES` or the dated contract).
- `fieldNames`: the NAMES of every field Schwab sent, grouped by block. This shows what exists without
  printing it all.
- `prices`: the only numbers shown: `lastPrice`, `mark`, and any field with "close" or "settle" in its name.
- `quoteTime` and `tradeTime`: when the quote and the last trade happened, in Eastern time with the full date.

On the four `history_*` calls, `candles` holds:

- `count`: how many bars came back. Zero with a 200 status means "accepted, but nothing there".
- `first` and `last`: the time of the earliest and latest bar, in Eastern time with the full date.
- `outsideRegularHours` and `outsideRegularHoursCount`: whether, and how many, bars start before 9:30 AM or
  at or after 4:00 PM Eastern. For 5-minute bars a `true` here means Schwab serves the overnight session.
  For daily bars it only shows what clock time Schwab stamps on a day.
- `earliestClockEastern` and `latestClockEastern`: the earliest and latest time of day any bar starts at.

On the `chain` call, `chain` holds the status word Schwab sent, whether it flagged the chain as delayed, the
underlying symbol it named, and how many expirations and contracts came back.

## What is never in the answer

No request headers, no access token, no account number or account hash, and no email address. Refusal text is
cleaned before it is shown. The server writes one log line per run, `[schwab] futures-probe`, with the status
of each call and nothing else.

## Why it cannot disturb SPX and SPY

When Schwab refuses a request, the app rests that whole endpoint for a minute or more. That rest is shared:
if price history is resting, SPX charts wait too. This is why the app has never asked for futures bars.

The probe is built so that it cannot cause a rest:

- It has its own request path. It does not use the shared one that counts refusals and starts rests.
- It is handed three things only: the existing sign-in token reader, the ability to make a web request, and a
  read-only look at whether an endpoint is resting. It has no way to write a rest, a refusal count or a saved
  answer.
- It respects a rest that already exists: a resting endpoint is skipped, not called.
- If Schwab answers 429 (too many requests) during a run, the probe stops calling that endpoint for the rest
  of the run.

The cost of a run is at most six extra requests to Schwab, once per minute at most.

## Also in this step

The app's normal quote for a root future now carries one more optional field, `futuresContractKey`, next to
the quote time it already had (`quoteTimeMs`). Nothing on screen reads it yet, so nothing on screen changed.

## The planned next step

What gets built depends on the probe's answers. The plan, to be confirmed against them:

- An ES view on the Models tab, priced from Schwab's own /ES quote and, if Schwab serves them, its own /ES
  bars.
- Option-derived levels (the strikes where option positioning is concentrated) come from SPX options, because
  that is the chain the app already reads and trusts. They are moved onto the ES scale by adding the gap
  between ES and SPX.
- That gap is measured, not assumed: the ES price minus the SPX price, both read at the same moment. The tab
  prints the gap, the two prices it came from and the time they were read, so a reader can check the shift.
- There is no fixed conversion number. The gap changes through the day and from contract to contract, so a
  constant would be wrong much of the time. When the two prices cannot be read at the same moment (for
  example overnight, when SPX is not printing), the view says so and shows no shifted levels.
- If Schwab does serve /ES option chains, that is noted as a later option. It is not part of the next step.
