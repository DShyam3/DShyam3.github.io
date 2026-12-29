# Finance snapshot execution and temporary writes

29 December 2026 · Local benchmark on `5c15122b` · Invented data only · [Snapshot SQL](../supabase/schemas/40_finance.sql#L2707) · [Client contract](../src/features/finance/transaction-snapshot.ts)

**The current query can write temporary data at two points.** At 10,000 standard rows, the sort wrote 263 blocks and another 306 appeared when returning the JSON. Giving only the snapshot function 8 MiB of work memory avoided both writes. The median local HTTP call fell from 48.2 to 42.6 ms. The change did little for small ledgers and regressed on very wide rows at the limit.

Keep production unchanged. The local savings were milliseconds. This experiment cannot explain a multi-second hosted outlier. A larger allowance can increase memory use when several operations run together. Test the same variants under representative CPU and memory constraints before proposing a change.

The [resource-constrained replay](finance-constrained-replay.md) adds concurrent Finance and Watchlist requests under controlled CPU and memory limits.

## Local HTTP results

Each cell shows median / slowest milliseconds for ten single requests after two warmups. The columns vary PostgreSQL `work_mem` inside this function only. Baseline used 2,184 KiB as a test setting. The effective hosted request setting was not verified. All 288 responses including warmups matched the original byte for byte.

| Profile rows | Payload bytes | Baseline | 4 MiB | 8 MiB | 16 MiB |
|---|---:|---:|---:|---:|---:|
| 4,000 | 999,372 | 18.2 / 19.1 | 18.4 / 24.2 | 18.2 / 19.0 | 18.2 / 18.7 |
| 10,000 | 2,501,038 | 48.2 / 70.6 | 42.1 / 43.9 | 42.6 / 47.2 | 42.3 / 43.7 |
| 20,000 | 5,021,087 | 99.2 / 105.8 | 100.3 / 105.4 | 88.3 / 91.6 | 88.3 / 94.0 |
| 8,000 wide | 3,510,989 | 58.1 / 62.3 | 50.6 / 52.3 | 50.5 / 52.9 | 50.4 / 55.0 |
| 20,000 wide | 8,797,087 | 143.9 / 147.9 | 146.5 / 173.1 | 148.2 / 170.1 | 128.5 / 137.0 |
| 20,001 | 75 | 1.9 / 2.1 | 1.8 / 1.9 | 1.8 / 2.0 | 1.9 / 2.0 |

The final row measures the oversized marker only. The client must still page through the ledger. The test did not time that fallback.

With four concurrent requests for 20,000 standard rows, the median of the slowest call in each batch fell from 122.6 to 108.0 ms at 8 MiB. It won all ten paired rounds. The slowest individual calls were 151.0 and 123.8 ms respectively. All 96 responses including warmups matched the baseline. This stress case repeats one request. A mixed production workload may behave differently.

## Temporary blocks written per call

Each temporary block represents 8 KiB written during execution. The files are temporary and do not increase permanent database size. Counts were stable across the ten measured trials per cell. The SQL times include a replay of the PostgREST JSON wrapper. I/O time is the median sum of temporary read and write time reported by PostgreSQL.

| Profile rows | Baseline blocks | 4 MiB | 8 MiB | 16 MiB | Baseline I/O ms | Baseline SQL ms | 8 MiB SQL ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4,000 | 0 | 0 | 0 | 0 | 0 | 14.7 | 14.8 |
| 8,000 | 0 | 0 | 0 | 0 | 0 | 29.7 | 29.9 |
| 10,000 | 569 | 0 | 0 | 0 | 1.58 | 44.4 | 38.4 |
| 14,000 | 796 | 0 | 0 | 0 | 2.38 | 62.4 | 54.8 |
| 20,000 | 1,139 | 1,137 | 0 | 0 | 3.68 | 89.1 | 77.4 |
| 8,000 wide | 828 | 0 | 0 | 0 | 2.30 | 50.8 | 43.3 |
| 20,000 wide | 2,073 | 2,069 | 2,067 | 0 | 6.15 | 126.9 | 129.9 |
| 10,000 plus 15,000 in another profile | 569 | 0 | 0 | 0 | 1.64 | 44.1 | 38.0 |
| 20,001 | 0 | 0 | 0 | 0 | 0 | 1.0 | 1.0 |

### Isolating the writes

At 10,000 standard rows the original nested plan used the profile index followed by an external merge sort on date and ID. The sort reported 2,096 KiB on disk. The outer plan's block count already includes that sort.

- Calling the original function directly without the API wrapper still wrote 569 blocks.
- Discouraging explicit sorts in the test function selected the existing profile/date/ID index. Writes fell to 306 blocks, but shared buffer hits increased from 655 to 10,456. A duplicate index would add no new ordering.
- A PL/pgSQL return of the same expression left only the 263 sort blocks. Together these controls point to the SQL function buffering its large return value as the second source.
- At 8 MiB the sort stayed in memory and used 2,547 KiB. Total temporary writes fell to zero for this fixture.

## Method and checks

- Used an isolated PostgreSQL 17.12 container and PostgREST 14.18 over private loopback. No external network, real records or hosted changes. Both containers were removed.
- Copied the relevant table definitions, indexes, profile constraints, admin function, row policies, grants and snapshot SQL. Stand-ins supplied the auth schema, identity claims and bank account reference. Executed as the authenticated role with an invented admin. This was a focused schema fixture.
- Generated deterministic payments in non-date order with repeated dates, nullable fields, tags and varied amounts. Four in five rows have notes with a 64-character prefix, or 300 in wide cases. A second profile holds 500 rows unless indicated. Vacuumed and analysed before each scenario.
- Used nested auto_explain and EXPLAIN ANALYZE with buffers, I/O timing on and JIT off. Replayed the scalar wrapper observed through pg_stat_statements. Ran 560 measured exploratory plans and 360 confirmation plans in shuffled order, after two warmups per case. HTTP calls rotated variant order, used a fresh curl client and included reading the full response body. No browser rendering, internet transfer or production pool delay was simulated.
- Replayed the [repository SQL contract](../supabase/sql-tests/finance_transaction_snapshot.sql) against all six function definitions. Verified privileges, non-admin denial, missing and empty profiles, typed tuple order, the exact 20,000-row ceiling and the oversized marker. Additional comparisons required identical JSON text for every synthetic profile scenario.
