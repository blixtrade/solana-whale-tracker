export interface WhaleTrade {
  side: string;
  usd: number;
  mint: string;
  txHash?: string;
  time?: number;
  [key: string]: unknown;
}

export declare function watchSeconds(value: unknown): number;
export declare function findPools(mint: string, count?: number): Promise<unknown[]>;
export declare function trendingPools(count?: number): Promise<unknown[]>;
export declare function normalizeTrade(raw: unknown, mint: string, extra?: Record<string, unknown>): WhaleTrade | null;
export declare function poolTrades(pool: unknown, minUsd: number, mint?: string, extra?: Record<string, unknown>): Promise<WhaleTrade[]>;
export declare function loadTrades(pools: unknown[], minUsd: number, mint?: string): Promise<WhaleTrade[]>;
export declare function summarize(trades: WhaleTrade[]): Record<string, unknown>;
export declare function isAddress(value: string): boolean;
export declare function short(address: string): string;
export declare function usd(value: number | null | undefined): string;
