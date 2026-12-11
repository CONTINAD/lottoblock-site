# LOTTO BLOCK: the mechanic, honestly (researched 2026-12-11)

**One line:** $LOTTO's creator fees rent Bitcoin SHA-256 hashrate by the hour and point it at a solo pool. If the rented hash ever finds a block, the whole reward (3.125 BTC + fees) buys back $LOTTO. It's a lottery with published odds.

## Live numbers (pulled 2026-12-11 from the mempool API, emzy mirror)
- Tip: block 979,655 (AntPool). Hash `00000000000000000000576d7150bf…`, 20 leading hex zeros.
- Difficulty: 145,088,938,867,954 (145.09 T). nBits 0x1701f0a3, target `0x00000000000000000001f0a3…` (79 leading zero bits).
- Network hashrate (3-day): ~959 EH/s. Hashrate Index showed 965.76 EH/s.
- Next retarget: block 979,776, 121 blocks away, estimated −6.4%.
- Fees: 1–2 sat/vB. Recent blocks carry ~0.004 BTC in fees, so the reward is effectively 3.125 BTC.
- BTC ≈ $46,830–46,890 (mempool `/v1/prices`, hashrateindex.com).

The site shows all of these live. It refreshes every 15 seconds, with a fallback from mempool.space to mempool.emzy.de, because mempool.space timed out from this network.

## The odds formula
Each hash wins with probability target / 2^256 ≈ 1 / (difficulty × 2^32).
P(block in t seconds at H hashes/s) = 1 − exp(−H·t / (D·2^32)) ≈ H·t / (D·2^32), where D·2^32 = 6.2316 × 10^23 today.

| Rented hashrate | Chance per day | Chance by Dec 25 (14 days) | Cost per day at ~$21.5/PH/day |
|---|---|---|---|
| 1 PH/s | 1 in 7,212 | 1 in 516 | ~$21.5 |
| 10 PH/s | 1 in 722 | 1 in 52 | ~$215 |
| 100 PH/s | 1 in 72.6 | 1 in 5.7 (17.6%) | ~$2,150 |
| 1 EH/s | 1 in 7.7 (12.9%) | 85.6% | ~$21,500 |

**Expected value:** 1 PH/s for a day costs about the hashprice ($20.34). It wins 3.125 BTC × $46.9K ≈ $146.5K with p = 1.39 × 10^−4, so the EV is ≈ $20.3. Before fees it's break-even on average. After the marketplace fee (0–3%) and the pool fee (0.5–2%), it's slightly negative. **This is a lottery, not yield.** The variance is the product.

## Renting hashrate
- **Hashprice (the fair price):** $20.34/PH/day today per hashrateindex.com, the lowest in 365 days (about $20.08 on 2026-12-06). November 2026 averaged $30.08. Sources: https://hashrateindex.com/, https://hashrateindex.com/blog/luxor-hashrate-lookback-series-november-2026/
- **Braiins Hashpower** (public beta since 2026-01-22): quoted in BTC/EH/day. Spot traded at about 1.02–1.08× hashprice (review dated 2026-12-04). Minimum spot speed is 1 PH/s. Minimum budget is 10,000 sats with a speed limit, or 100,000 sats without. Spot bid fee is 0%. It offers "one-click solo" packages to Braiins Solo. Sources: https://braiins.com/blog/buy-bitcoin-hashrate-introducing-braiins-hashpower, https://www.bitcoin.com/wealth-management/reviews/braiins-hashpower/, https://academy.braiins.com/braiins-hashpower/fees.md
  - [unverified] whether spot hash can target an outside pool such as solo.ckpool.org. The pages didn't load from here.
- **NiceHash** (SHA256ASICBOOST): minimum order 0.001 BTC. Buyers pay 3% of the BTC spent on delivered hash, plus 0.00001 BTC per order. Custom pools must pass NiceHash's Pool Verifier and may need `d=` difficulty in the password. Sources: https://www.nicehash.com/support/hash-power-marketplace/general-help/what-is-the-service-fee-for-buyers, https://coinbureau.com/review/nicehash
  - [unverified] the live NiceHash price per PH/day. The NiceHash API was blocked from this network.

## Solo pools (where the reward goes straight to you)
- **solo.ckpool.org:** 2% of the block, only when a block is found. The reward is paid in the coinbase straight to the miner's BTC address (username = BTC address, [unverified on a primary page]). It has found 323 blocks as of 2026-11-23. Sources: https://d-central.tech/solo-mining-services/, https://theblock.co/news/ecosystems/2026-11-23-solo-bitcoin-miner-beats-odds-wins-191000-block-reward-444919
- **Braiins Solo:** 0.5% fee, BTC address as username, no sign-up, `solo.stratum.braiins.com:3333`. Source: https://academy.braiins.com/braiins-pool/solo-mining
- **Public Pool** (public-pool.io): 0% on the hosted instance. Source: https://github.com/benjamin-wilson/public-pool
- A newly mined coinbase can't be spent for 100 blocks (consensus rule, ~17 hours), so a buyback can't happen instantly.

## It has actually happened with rented hash
- **2026-02-24, block 938,092:** 3.125 BTC (~$200K). 1 PH/s rented for ~119,000 sats (~$75). Source: https://cointelegraph.com/news/solo-bitcoin-miner-rare-btc-jackpot-rented-hashrate ([unverified]: whether the marketplace was Braiins, and the duration)
- **2025-06-05, block 899,826:** 3.15 BTC on solo.ckpool. The worker jumped from 6.11 PH/s to 261 PH/s, and ckpool's dev said it was "almost certainly a rental". Source: https://www.theblock.co/post/357117
- Tiny-hash wins also happen (pure luck): 2.3 PH/s in July 2025, ~6 TH/s in November 2025, ~11.1 TH/s on 2026-11-22.

## How LOTTO BLOCK would run (design, not built)
1. pump.fun creator fees land in the dev wallet (SOL). [unverified] the exact creator-fee rate for a new coin. pump.fun moved to tiered creator fees in 2025, so the site's slider lets you set the rate.
2. Each hour: swap the fees SOL → BTC, top up a Braiins Hashpower (or NiceHash) spot bid, and point it at Braiins Solo or solo.ckpool with the coin's BTC address as the username.
3. Publish the order IDs, the pool worker page (solo.ckpool shows best share and hashrate per address) and the BTC address, so anyone can check that the hash is real.
4. If a block lands: wait 100 blocks for maturity, then swap BTC → SOL and buy back $LOTTO (burn, or airdrop by vote).

## Trust and risk (said plainly on the site)
- The operator holds the fees, the BTC and the rented-hash account. It's custodial, so this needs a public dashboard and a multisig at minimum.
- Most days nothing happens. With $10K/day of volume and a ~1% creator fee, that's ~$100/day ≈ 4.6 PH/s ≈ 1 in 1,550 per day.
- The marketplace can under-deliver hash, and stale shares are lost.
- Rented hash at hashprice has an EV of about break-even before fees. It's a lottery ticket, not an investment.

## What the site does for real vs simulated
- **Real:** chain tip, the last 15 blocks and their pools, difficulty, retarget countdown, hashrate, fees and mempool. The odds math runs on live difficulty.
- **Real:** the visitor's browser double-SHA-256s a valid block template on the live tip (BIP34 height, 3.125 BTC coinbase to a demo burn-style program, real nBits, the merkle root of that coinbase). The miner was verified by re-mining block 979,655 from its real header and getting the exact hash and nonce 963,665,460.
- **Simulated** (one "Preview · simulated" badge): the coin, its fees, the rented hashrate order, shares and best share. Best share is drawn from the real distribution: best difficulty after N hashes ≈ N / (2^32 · Exp(1)).
