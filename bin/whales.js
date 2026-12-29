#!/usr/bin/env node
import { age, c, compact, footer, isAddress, main, pad, parseArgs, short, sleep, table, usd } from "../lib/core.js";
import { findPools, loadTrades, summarize, toCsv, trendingPools, watchSeconds } from "../lib/whales.js";
import pkg from "../package.json" with { type: "json" };

/**
 * A whole number above 0 from a numeric flag, or the fallback when the flag is
 * absent. Bad input is rejected instead of silently replaced, so `--limit -2`
 * fails loudly rather than reaching `trades.slice(0, -2)`.
 */
function positiveInt(name, value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`--${name} must be a whole number above 0 (got "${value}").`);
  return n;
}

/** Like positiveInt, but 0 is allowed (for --min-usd, where 0 means "everything"). */
function nonNegativeNumber(name, value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a number of 0 or more (got "${value}").`);
  return n;
}

const HELP = `solana-whale-tracker: big buys and sells on any Solana token

Usage:
  whales <mint> [options]        Whale trades on one token
  whales --trending [options]    Whale trades across the trending pools

Options:
  --min-usd <n>     Smallest trade to count, in USD (default 1000, 0 for everything)
  --pools <n>       Pools to read: the token's deepest (default 3, max 5), or trending pools (default 5, max 10)
  --limit <n>       Trades to list (default 20)
  --wallets <n>     Wallets in each leaderboard (default 5)
  --side <buy|sell> Filter trades to only buys or only sells
  --watch <sec>     Keep running and print new whale trades (default 30, minimum 20)
  --json            Print trades and summary as JSON (with --watch: one trade per line)
  --csv             Print trades as RFC 4180 CSV
  --version         Show the version
  --help            Show this help

Numeric flags are validated before any network call: --min-usd takes 0 or more,
and --pools, --limit and --wallets take whole numbers above 0. Anything else exits
with an error rather than falling back to a default.

Each pool returns its 300 most recent matching trades from the last 24 hours,
so on a busy token raise --min-usd to see further back.
`;

main(async () => {
  const args = parseArgs(process.argv.slice(2), { booleans: ["trending", "json", "csv", "help", "version"] });
  const known = new Set(["min-usd", "limit", "wallets", "pools", "side", "trending", "watch", "json", "csv", "help", "version"]);
  for (const key of Object.keys(args)) {
    if (key !== "_" && !known.has(key)) throw new Error(`unknown option --${key} (see --help)`);
  }
  const mint = args._[0];
  if (args.help || (!mint && !args.trending && !args.version)) { console.log(HELP); process.exit(args.help || args.version ? 0 : 1); }
  if (args.version) { console.log(`solana-whale-tracker ${pkg.version}`); return; }
  if (mint && args.trending) throw new Error("Pass either a token mint or --trending, not both.");
  if (mint && !isAddress(mint)) throw new Error(`"${mint}" is not a Solana address.`);
  const minUsd = nonNegativeNumber("min-usd", args["min-usd"], 1000);
  const limit = positiveInt("limit", args.limit, 20);
  const walletCount = positiveInt("wallets", args.wallets, 5);
  const watch = watchSeconds(args.watch);
  const poolCount = Math.min(mint ? 5 : 10, positiveInt("pools", args.pools, mint ? 3 : 5));
  const sideFilter = args.side === undefined ? null : String(args.side).toLowerCase();
  if (sideFilter !== null && sideFilter !== "buy" && sideFilter !== "sell") {
    throw new Error(`--side must be "buy" or "sell" (got "${args.side}").`);
  }

  let pools, title, single = null;
  if (mint) {
    single = await findPools(mint, poolCount);
    pools = single.pools;
    title = `${single.name} (${single.symbol})`;
  } else {
    pools = await trendingPools(poolCount);
    title = `Trending pools: ${pools.map((p) => p.symbol).join(", ")}`;
  }

  const line = (t) => {
    const side = t.side === "buy" ? c.green("BUY ") : c.red("SELL");
    const size = t.usd >= minUsd * 10 ? c.bold(usd(t.usd)) : usd(t.usd);
    return `${pad(age(Date.now() - t.time) + " ago", 9, true)}  ${side}  ${pad(size, 9, true)}  ${pad(compact(t.tokens), 9, true)} ${pad(t.symbol || single?.symbol || "", 10)}  ${pad(short(t.wallet, 5), 12)}  ${c.dim("solscan.io/tx/" + t.signature)}`;
  };

  const rawTrades = await loadTrades(pools, minUsd, mint);
  const trades = sideFilter ? rawTrades.filter((t) => t.side === sideFilter) : rawTrades;
  const summary = summarize(trades);
  if (args.json && !watch) { console.log(JSON.stringify({ token: single, pools, minUsd, summary, trades }, null, 2)); return; }
  if (args.csv && !watch) { console.log(toCsv(trades, single?.symbol)); return; }

  if (!args.json) {
    console.log(`\n${c.bold(title)}${mint ? "  " + c.dim(mint) : ""}`);
    const span = trades.length ? `covering the last ${age(Date.now() - trades.at(-1).time)}` : "last 24h";
    console.log(c.dim(`Trades of ${usd(minUsd)} or more, ${span}, ${pools.length} pool${pools.length === 1 ? "" : "s"}\n`));
    if (!trades.length) console.log(`No trades of ${usd(minUsd)} or more. Try a lower --min-usd.`);
    else {
      const net = summary.netUsd;
      console.log(`${c.green(`${summary.buys} buys ${usd(summary.buyUsd)}`)}  ·  ${c.red(`${summary.sells} sells ${usd(summary.sellUsd)}`)}  ·  net ${(net >= 0 ? c.green : c.red)((net >= 0 ? "+" : "-") + usd(Math.abs(net)))}  ·  ${summary.wallets} wallets\n`);
      for (const t of trades.slice(0, limit)) console.log(line(t));
      if (trades.length > limit) console.log(c.dim(`… ${trades.length - limit} more (use --limit).`));
      const board = (name, list, colour) => {
        if (!list.length) return;
        console.log(`\n${c.bold(name)}`);
        table(
          [{ title: "Wallet", width: 44 }, { title: "Net", width: 10, right: true }, { title: "Bought", width: 9, right: true }, { title: "Sold", width: 9, right: true }, { title: "Trades", width: 6, right: true }, { title: "Last", width: 8, right: true }],
          list.slice(0, walletCount).map((w) => [w.wallet, colour((w.netUsd >= 0 ? "+" : "-") + usd(Math.abs(w.netUsd))), usd(w.buyUsd), usd(w.sellUsd), w.buys + w.sells, age(Date.now() - w.last)]),
        );
      };
      board("Biggest net buyers", summary.topBuyers, c.green);
      board("Biggest net sellers", summary.topSellers, c.red);
    }
  }

  if (!watch) { footer("/solana-whale-tracker", "Whale and smart-money tracking with wallet labels, live"); return; }

  const seen = new Set(trades.map((t) => t.id));
  // In JSON watch mode the initial batch is printed as JSON lines too, oldest
  // first, so a script reading the stream sees the trades already on screen
  // rather than only the ones that arrive later.
  if (args.json) {
    for (const t of trades.slice().reverse()) console.log(JSON.stringify(t));
  } else {
    console.error(c.dim(`\nWatching for new trades every ${watch}s. Ctrl+C to stop.`));
  }
  process.on("SIGINT", () => { if (!args.json) footer("/solana-whale-tracker", "Whale and smart-money tracking with wallet labels, live"); process.exit(0); });
  for (;;) {
    await sleep(watch * 1000);
    try {
      const fresh = (await loadTrades(pools, minUsd, mint)).filter((t) => (!sideFilter || t.side === sideFilter) && !seen.has(t.id)).reverse();
      for (const t of fresh) { seen.add(t.id); console.log(args.json ? JSON.stringify(t) : line(t)); }
    } catch (err) {
      const message = `[refresh failed] ${err.message}`;
      console.error(args.json ? message : c.dim(message));
    }
  }
});
