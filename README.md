<p align="center"><img src="public/logo.svg" width="72" alt="StrainAI logo"></p>

# StrainAI (meme coin bot, live Solana data)

One bot (`trader.js`) screens new Solana coins and trades them through Jupiter. It starts in **practice mode**: real market quotes, no money. It can later trade your own wallet with real money, see [REAL_TRADING.md](REAL_TRADING.md).

The bot runs on your own server, all the time. The dashboard (served by that server) shows its trades in SOL and controls it.

## Run it (Wispbyte or any Node server)
1. Create a server with the **Node.js** image, version 18 or newer, and get this repository onto it.
2. Get a Jupiter API key at https://developers.jup.ag/portal
3. Next to `runner.js`, create a file named `.env`:

       OWNER_USER_ID=your-own-user-uid   (Supabase: Authentication, Users)
       JUPITER_API_KEY=your-jupiter-key

4. Set the startup file (`JS_FILE`) to `runner.js` and press **Start**.
5. Open `http://IP:PORT` (your server's address) and sign in with that account.

## Accounts for other people (optional)
`OWNER_USER_ID` decides which account is yours.

- Sign in with your account to see your own sandboxes, as before.
- Anyone else who signs in on `/login` gets sandboxes by plan, with their own rules, trades, journal, lessons, rule sets and notifications. The server checks this on every request.

| Plan | Sandboxes | Live at once | Money |
|---|---|---|---|
| Free | 1 | 1 | real only |
| Plus | 2 | 1 | real or practice |
| Max | 5 | 5 | real or practice |

Plans are kept in Supabase:

1. In the Supabase project people sign in with, open **SQL Editor**, paste [supabase/setup.sql](supabase/setup.sql) and press **Run**.
2. Add `AUTH_SUPABASE_SECRET_KEY` (that project's secret key) to `.env` and restart. `SUPABASE_URL` and `SUPABASE_KEY` are only for saving trades and may belong to another project.
3. In **Table Editor**: set an account's plan in `user_plans`; change what a plan includes in `plans` (sandboxes 1 to 20, practice, real). The server picks changes up within 30 seconds.

Without `AUTH_SUPABASE_SECRET_KEY`, plans come from `plans.json` next to `runner.js`: `{"<User UID>": "plus"}`.

### Real money for other accounts (off by default)
With `USER_REAL_TRADING=1`, `PRIVY_APP_ID` and `PRIVY_APP_SECRET` in `.env`, each account gets its own Privy wallet. While it is off, free accounts cannot trade at all.

**Before switching it on:** your server can spend everything in those wallets, and holding or managing crypto for other people generally needs a licence in the EU (in the Netherlands from the AFM). Get advice first. Anyone who gets into your server or your Privy account, or into a user's sign-in, can take that user's money.

- Live sandboxes per account: 1 on free and plus, up to 5 on max, each with its own wallet. They start paused.
- Paying for a plan: /checkout/plus-monthly, plus-yearly, max-monthly and max-yearly. Addresses in .env: PLAN_WALLET (Solana, takes SOL, USDC and USDT), PLAN_WALLET_BTC and PLAN_WALLET_ETH. Paid plans are kept in trader-billing.json: back it up. PayPal: set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET (the subscription plan ids are in billing.js; PAYPAL_ENV=sandbox for testing). A code lowers the price for crypto and for PayPal (on every PayPal payment); affiliate commission for PayPal is written down on the first payment only. Discount and affiliate codes go in codes.json, for example {"ANNA":{"percent":10,"affiliate":"Anna","commission":20,"maxUses":100}}.
- Optional fee for you: `FEE_REFERRAL_ACCOUNT=<your Jupiter referral account>` charges other accounts `FEE_BPS` (default 50 = 0.5%) on each real buy and sell. Jupiter keeps 20% of it. Create the account and its SOL token account at https://referral.jup.ag with your personal wallet. Without the token account, trades still go through but no fee is paid.
- Users deposit in the wallet menu: their own wallet (Phantom, Solflare, Backpack) asks them to approve the transfer.
- Users withdraw in the wallet menu, after pressing Stop.
- `accounts.json` records which wallet belongs to whom. Back it up.
- There is no limit on the number of accounts. Watch the ngrok request quota and your server's memory.
- Before going back to an older version of the server, restore your copy of `runner-state.json`: older versions do not know who owns a sandbox.
- Tests: `node --test test/*.test.js`

## Owner dashboard
Open `/owner` while signed in with the `OWNER_USER_ID` account: members, bans, plans, discount codes, payments, affiliates and announcements. Press **Turn on notifications** there to hear about new sign-ups and payments.

- Set `AUTH_SUPABASE_SECRET_KEY` in `.env` to see email addresses and to be told about new sign-ups.
- A plan you set here wins over `user_plans` and over what was paid, until you set it back to Automatic.
- A banned account cannot buy or change anything, but can still stop its bot and withdraw.
- Bans, plans, notes and payouts are kept in `owner-data.json`, codes in `codes.json`. Back both up.

## A fixed https address: ngrok (free)
Wallets only work over `https://`, and some hosts do not let web visitors reach your port. A free ngrok account comes with one `https://` address of its own that **never changes**, and the bot can connect it to the dashboard.

1. Make a free account at https://ngrok.com
2. In the ngrok dashboard, copy your **authtoken** (Getting Started → Your Authtoken) and your address (Domains, something like `abc-def.ngrok-free.app`).
3. Add these lines to `.env`:

       TUNNEL=ngrok
       NGROK_AUTHTOKEN=your-authtoken
       NGROK_DOMAIN=abc-def.ngrok-free.app

4. Make sure `npm install` runs next to `runner.js`. It adds ngrok's official package (`@ngrok/ngrok`). Many Node hosts, Wispbyte included, do this at every start when `package.json` is there.
5. Restart. The console shows `tunnel: YOUR DASHBOARD: https://abc-def.ngrok-free.app (stays the same)`. Bookmark it and sign in.

- The first time you open it, ngrok shows a warning page. Press **Visit Site**; ngrok remembers that for 7 days in that browser.
- The free plan allows about **20,000 requests a month**. So on the ngrok address the dashboard refreshes every 15 seconds instead of every second, and not at all while its tab is hidden. That is roughly 80 hours of an open dashboard a month. The bot itself keeps trading all the time; only the page refreshes less.
- Anyone who has the address can open the page; the data and controls still need you to sign in.
- Keep your authtoken secret, like everything in `.env`.
- If the tunnel fails, the bot keeps running and tries again. Remove the lines to switch it off.

`TUNNEL=cloudflare` still works too: a Cloudflare "quick tunnel" with no account, but its address changes at every restart and Cloudflare means it for testing.

## Notifications on your phone
The server can send a notification to your phone, like any other app, when a bot buys or sells, also while the dashboard is closed. Example: **Sold BONK +12.3%** · *+0.00615 SOL (take profit) · today +0.0123 SOL · Sandbox 1 · practice*.

**iPhone / iPad** (iOS 16.4 or newer):
1. In Safari, open your **https** address (the ngrok one). Notifications do not work on `http://IP:PORT`.
2. If you added the dashboard to your home screen before this update, remove that icon first.
3. Tap **Share → Add to Home Screen**, then open **StrainAI** from the home screen.
4. Tap the **bell** at the top, then **Turn on**, and allow notifications. A first message arrives straight away.

**Android / computer:** open the https address in Chrome, Edge or Firefox, tap the bell, **Turn on**.

- Turn it on once on every device you want messages on. **Only trades with real money** stops the practice sandboxes from messaging that device.
- No account or extra service is needed. Your server sends the messages through Apple's or Google's push service. They are encrypted for your device, so those services cannot read them.
- The server keeps its notification keys in `push-keys.json` and the devices in `push-subs.json`. Keep both when updating. If `push-keys.json` is lost, turn notifications on again on each device.
- Nothing arrives? Check that the server is running, then use **Send a test** under the bell. On an iPhone also check **Settings → Notifications → StrainAI**, and Focus modes.

## Journal
The **Journal** tab (top right, next to Dashboard) shows a calendar with the result of every day: P&L, number of trades and win rate, with week totals. Click a day to see its trades. Below the calendar are this month's numbers and all-time stats: total result, win rate, profit factor, green days, day streak, drawdown by day, a running total and the result per weekday.

The bot keeps one small total per day in its state file, so the calendar and stats cover all your trades even after old trades leave the file (it keeps the last 500). Days follow UTC unless you set your time zone in `.env`:

    JOURNAL_TZ=Europe/Amsterdam

Changing the time zone later sorts only the trades still in the file into days again.

### Save every trade in Supabase (optional)
With Supabase the bot also saves every closed trade in your own database. The file on the server then keeps only the last 200 trades, and the journal shows the trades of any day, however old. It is free for this amount of data.

1. Make a project at https://supabase.com
2. Open **SQL Editor**, paste this and press **Run**:

       create table if not exists public.trades (
         id text primary key,
         sandbox text not null,
         mode text not null,
         run text not null,
         day date not null,
         at timestamptz not null,
         sym text,
         mint text,
         cost bigint,
         got bigint,
         pnl bigint,
         pnl_sol double precision,
         why text,
         dur_ms bigint,
         feat jsonb,
         created_at timestamptz not null default now()
       );
       create index if not exists trades_by_day on public.trades (sandbox, run, day);
       alter table public.trades enable row level security;

   Row level security with no rules means only your secret key can read or write the table.
3. In **Project Settings → API Keys**, copy the **Project URL** and a **secret key** (`sb_secret_...`, or the older `service_role` key).
4. Add to `.env` and restart:

       SUPABASE_URL=https://your-project.supabase.co
       SUPABASE_KEY=sb_secret_...

- The trades already in the file are sent on the first start, 100 every few seconds.
- If Supabase cannot be reached, trades stay in the file and are sent later; the journal header shows the problem.
- The secret key can read and change your database. Keep it in `.env` only, never in the web page or GitHub.
- `cost`, `got` and `pnl` are in lamports (1 SOL = 1,000,000,000); `pnl_sol` is the result in SOL. `sandbox` is the sandbox (`practice`, `p…` or `real`) and `run` changes when you reset a practice account.

## Balance in money
Under **Balance** you can switch the dashboard's amounts between SOL, euros and dollars, and convert amounts either way. The bot's log lines and the CSV export stay in SOL. It uses the Coinbase price, refreshed every minute, so money values are approximate. The bot itself always works in SOL.

## Rug protection
Before buying, the bot refuses a coin when, among other things, the biggest pool's liquidity is less than 90% locked or burned, one wallet holds over 10%, it has fewer than 100 holders or RugCheck gives more than 2 warnings. While holding, it sells when the pool's liquidity falls 30% below what it was just after the buy. All of these are under **Trading rules**.

**No filter stops every rug pull.** When liquidity is pulled in one transaction, selling afterwards is too late. Stricter rules also mean fewer buys.

If Jupiter cannot quote a held coin, the bot shows it as worth nothing and keeps trying. In practice mode, after 5 minutes without any quote it is closed as a total loss (**could not be sold**). With real money it stays open until it can be sold.

## Coins with no price, and migrating coins (pump.fun)
Jupiter sometimes has no price for a coin you hold. The most common cause is a pump.fun coin that sold out its bonding curve and is moving (migrating) to its own pool: for a few minutes there is no price, or a nonsense one, and the old pool empties. That looks like -100% or a rug pull, but it is not.

A missing price is never treated as "worth nothing" and never as a stop loss. The bot keeps the last real price, makes no exit decision, and carries on when a price comes back.
- A quote more than 80% below the last one only counts after it shows up twice, at least 2.5 seconds apart. A real crash is sold within seconds; one odd quote is ignored.
- The bot checks the coin's pump.fun bonding curve on the chain only to put a label on the position: yellow **MIGRATING** when the curve was open after the buy and is now complete, **NO PRICE** otherwise.
- While there is no price there is no stop loss, trailing stop, liquidity-drop or time-limit sale. **Stop** (sell everything) still tries to sell.
- As soon as the coin trades again, the normal rules apply. If the real price is below your stop loss, it sells right away.
- In practice mode, a coin that has had no price for 15 minutes (migrating) or 5 minutes (anything else) is counted as lost. Real money never gives up by itself.
- You get a phone notification when a coin starts migrating.

The check uses `SOLANA_RPC_URL` from `.env` if you set it, otherwise Solana's free public RPC. It only recognises pump.fun migrations.

## Learning from rug pulls
A few minutes after every losing trade the bot looks at the coin again. It counts as a rug when RugCheck marks it rugged, the pool lost 60% or more, the price fell 70% or more, or the trade itself lost at least 30% (or twice your stop loss, if that is more). It then records what happened, blocks the creator wallet, and makes **at most one** rule stricter: preferably one that would have refused that coin while refusing few earlier winners. A rule is never made stricter when the profit of the earlier winners it would have refused is more than the rug losses it would have stopped (this rug plus any earlier rugs it also catches), because on the trades so far it would have ended with less money. Sometimes there is no sensible change, and the lesson says so.

- Lessons only make rules stricter than yours, never looser, and stop at fixed limits (see `learn.js`).
- The dashboard shows them under **Lessons from rug pulls**, where you can switch learning off or **Forget lessons**. Do that if the bot has become so strict that it barely buys.
- They are kept in `trader-learned.json`, shared by practice and real mode, and survive **Reset**.
- A handful of trades is little evidence. A lesson can be wrong.

## Dashboard traffic
The page asks the server for its state every second, but only while the tab is visible, and the server answers `304` (a few bytes) when nothing has changed since the page's last copy. After a few unchanged answers the page asks less often. The server builds the answer at most once a second however many tabs or devices are open.

## Controls
- The bot runs whether or not the page is open.
- **Pause:** no new buys. Open positions still follow the exit rules.
- **Stop:** sells all open positions and buys nothing until you press **Resume**.
- **Trading rules** are saved to the server and used by the bot automatically.
- **Active agents** (under Sandbox settings) can be switched off in practice mode. With real money every check always runs.
- **Reset** starts the practice account again with the SOL balance you enter. Not available with real money.

In real mode the web page is limited, see [REAL_TRADING.md](REAL_TRADING.md).

## Good to know
- The `http://IP:PORT` address is not encrypted, so someone who intercepts it could read your sign-in. Use the https address.
- Free servers can be stopped if you do not log in to the panel for a while. Check the current rules, including whether this kind of app is allowed.
- Keep `.env`, `runner-state.json` and the `trader-*` files when updating. The first start after the rug-protection update raises older saved safety rules to the new defaults.
- Dollar results from the earlier paper bot are not carried over. Your pause/stop setting and trading rules are.
- While the server, Jupiter or a data service is down, prices are not checked and stop losses do not work.
- Speed is limited by the free services. The bot looks for new coins every 3 seconds (DexScreener) and 20 seconds (GeckoTerminal) and checks up to 5 at a time. If RugCheck says it is asked too often, the bot waits 30 seconds.
- Jupiter's free plan allows 1 request per second, shared by price checks and buys. To save those requests, an open position gets a real quote at most every 8 seconds (`QUOTE_EVERY_MS` in `.env`); in between it is valued from the market price, which the bot already fetches for all positions in one call, and a real quote is taken at once when that price nears take profit, stop loss, the trailing stop or the time limit. Every sale still uses a real quote. Set `QUOTE_EVERY_MS=0` to quote every position every round.
- All sandboxes share one set of market-data answers (new coins, RugCheck reports), so more sandboxes do not mean more requests to those services. While many new coins are already waiting, the bot looks for more less often. With a [paid plan](https://developers.jup.ag/docs/portal/rate-limits) that allows 10 per second, add `JUPITER_MIN_MS=110` to `.env`.
- A coin with incomplete RugCheck data is refused.
- Smart money and sentiment are proxies (unique buyers and buy ratio).
- Optional: add `SOLANA_RPC_URL=...` to `.env`.

## Wallet button
**Connect wallet** (Phantom, Solflare or Backpack) shows your address and SOL balance. It is view only and separate from the bot: the page never asks to sign or send anything. Wallets only work over `https://` or on `localhost`, so not on a plain `http://IP:PORT` server address.

## Vercel
A Vercel deployment (Framework Preset **Other**) only shows the dashboard and the view-only wallet button. It does not run a bot and cannot control your server. The functions in `api/` (Python, standard library only) serve its data; `feeds.js` mirrors them on your server. If you change one, change the other.

## Rule changes: what changed and what it did
Every time the rules a sandbox really uses change, the bot starts a new **version**: when you edit a rule, when learning tightens one, when you apply a rule set, when auto-pick switches, or when you undo a lesson. Each trade is counted in the version it was made under. Under **Lessons from rug pulls** the list **Rule changes and what they did** shows, per version, which rules changed (before to after), how many trades, the win rate and result since, and whether it is better or worse per trade than the version before (only once both have 5 trades or more). Each rule learning made stricter has an **Undo** button.
Versions are kept in `trader-versions-<sandbox>.json`.

## Rule sets and auto-pick
Press **Rule sets** under **Lessons from rug pulls**. The bot replays every closed trade of all your sandboxes (`trader-data.json`, at most 3000, built from your existing trade history on the first start) under each set of rules: entry filters from the coin's data at the time, and take profit, stop loss, trailing stop and time limit from the saved price path (kept for new trades). It lists:
- **Your rules now**, the ready-made **Careful**, **Default** and **Bold**, and your own saved sets
- sets the bot found on your data: **Best on your trades**, **Steadiest**, **Most trades**, **Smallest change**

Press **Use in this sandbox** to apply one. When adding a sandbox you can pick a rule set to start with. Position size, limits and learning stay each sandbox's own; applying a set clears learning's changes, so the rules in force are exactly the set (blocked creators stay).

**Skipped coins.** A coin that a bot refused only because of a number you can change (liquidity, LP lock, top-10 share, dev holding, holders, analyst score and so on) is followed for the length of your time limit, without buying it: its price is read every 10 seconds, all followed coins in one request. Its result is kept as a trade that was not made, in `trader-skipped.json` (newest 1500), and the rule sets replay it like a real trade, so a rule that is too strict now shows up. A coin that fails anything else (mint or freeze authority, honeypot, RugCheck danger flag, a known bad creator, age, volume flow) is never followed, because no looser number would have made it a buy. Each coin is followed once, never if any sandbox bought it.

What a followed coin is worth is a guess: it uses the market price, not a quote, so a trading cost is subtracted (`SHADOW_COST_PCT`, default 3%, plus the practice fee); a pool that loses 30% of its liquidity ends the path, as the bot's own exit would; a coin whose price is gone for 3 minutes counts as a total loss; open-position limits are not modelled. So a followed coin counts **half** in the replay, followed coins alone never make suggestions (at least 20 bought trades are needed too), and **sandboxes with real money only use real trades**. Turn it off with `SHADOW=0`; `SHADOW_MAX` (default 25, at most 30) is how many coins are followed at once.

**Honest limits.** Without followed coins, only coins your bots really bought are in the data, so a replay can say "stricter would have been better", never "looser". Searching many rule combinations on past trades also finds luck, so the suggestions are checked three times on newer trades they were not fitted on. If they do not clearly win each time, the dialog says "Suggestions did not pass the test" and auto-pick will not switch. A synthetic test of 60 runs of pure noise fooled it once; a real signal was found about half the time. It is cautious on purpose.

**Auto-pick** (on by default in practice sandboxes, off for real money; the checkbox is in the dialog) looks every 5 minutes. It needs at least 60 trades (followed coins count, but at least 20 must be bought), a passed test, at least 25 new trades since its last check, and a clear gain, and switches at most once per 24 hours. Every switch shows under **Rule changes**, and you can undo it by applying another set.

## Files
| File | What it does |
|---|---|
| `runner.js` | Server: starts the bot, serves the dashboard, takes the controls |
| `trader.js` | The bot: finds coins, buys and sells, keeps the records |
| `strategy.js` | Default rules and the screening agents |
| `learn.js` | Studies rug pulls and tightens the rules |
| `wallet.js` | Signs trades with the bot wallet's private key |
| `feeds.js` | Market data from GeckoTerminal, DexScreener and RugCheck |
| `journal.js` | Day totals for the Journal tab |
| `store.js` | Optional: saves trades in Supabase |
| `tunnel.js` | Optional https address: a fixed one through ngrok, or Cloudflare's quick tunnel |
| `rulesets.js` | Ranks rule sets on your past trades; auto-pick logic |
| `shadow.js` | Follows coins the bots skipped, to see what a buy would have made |
| `push.js` | Phone notifications for buys and sells (Web Push) |
| `public/sw.js` | Shows those notifications on your device |
| `public/index.html` | The dashboard |

The only place for the bot wallet's private key is `.env` on your server (see REAL_TRADING.md). Never put a wallet private key, an app secret or `.env` in this repo, in the page, or in public environment variables.

These files appear on your server and should be kept when you update: `trader-data.json` (trades for rule sets), `trader-skipped.json` and `trader-shadow.json` (followed coins), `trader-versions-*.json` (rule changes) and `trader-rulesets.json` (your saved sets).

## Preset library

The Rules page learns presets from the closed trades of all sandboxes on the server (only coin details and results, no accounts or wallets). People can list their own rules there for free. Mention this in your terms or privacy text.

### Selling presets

Set `MARKET_FEE_WALLET=<your Solana address>` in `.env` to let people sell presets for SOL. Buyers pay from their own wallet in one transaction: 90% goes into the seller's sandbox wallet (they withdraw it from there), 10% to that address. Without it, presets can only be published for free. Purchases are recorded in `trader-sales.json`: back it up. Check the rules for selling trading strategies where you operate before turning this on.

## Coin collector and nightly learning

With `AUTH_SUPABASE_SECRET_KEY` set (the project accounts are in), every coin the sandboxes screen that passes the hard safety checks (plus a 3% sample of the others) is followed for 90 minutes and saved. `COINS=0` turns it off. Make the tables once:

    create table if not exists public.coins (
      mint text primary key, at timestamptz not null, sym text,
      sample boolean not null default false, feat jsonb not null, path text not null);
    create index if not exists coins_by_time on public.coins (at desc);
    create table if not exists public.learned_presets (id int primary key, at timestamptz not null, data jsonb not null);
    alter table public.coins enable row level security;
    alter table public.learned_presets enable row level security;
    grant select, insert, delete on public.coins to service_role;
    grant select, insert, update on public.learned_presets to service_role;

`learn-job.js` learns the shared presets every night on GitHub Actions. Add that project's address and secret key as `SUPABASE_URL` and `SUPABASE_KEY` under the repository's Settings, Secrets and variables, Actions. The server uses the result while it is under 3 days old; before 1,000 coins it keeps learning from trades.

## Affiliate program

People apply at /affiliates. You approve them on the owner page (Affiliates), where you also approve every payout. Affiliates earn a share of every payment their customers make, for as long as they pay, and see it on /affiliates/dashboard.

- Press "Create payout wallet" on the owner page once, then send SOL to it. It is a Privy wallet of its own (needs `PRIVY_APP_ID` and `PRIVY_APP_SECRET`); no bot trades with it. Keep only what you expect to pay out.
- `AFFILIATE_HOLD_DAYS` (14) and `AFFILIATE_MIN_USD` (20) in `.env` change the waiting period and the minimum payout.
- `trader-inbox.json` holds each account's inbox (the bell at the top right): deposits, withdrawals, affiliate and plan news.
- `trader-affiliates.json` says who is owed money. Back it up, together with `trader-billing.json` and `accounts.json`.
