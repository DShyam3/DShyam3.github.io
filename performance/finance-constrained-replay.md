# Finance and Watchlist under CPU and memory limits

29 December 2026 · Local replay on `5c15122b` · [Snapshot plans](finance-snapshot-plans.md) · [770 timed trials](finance-constrained-trials.csv)

**Keep the existing foreground priority.** On half a CPU, starting the Library first cut its median completion time from 61 to 17 ms. With two CPUs, overlapping the two workloads finished both sooner. A fixed delay on all preloads would penalise some visits.

The slowest snapshot request in the database replay took 603 ms. This benchmark did not reproduce a multi-second stall. A separate [browser comparison](#background-finance-in-chrome) tested the effect of starting the ledger earlier within the existing six Finance slots.

## What competed for resources

The standard ledger had 10,000 payments and a 2,501,038-byte response. Each cell below is the median HTTP duration in milliseconds for the snapshot alone, followed by its slowest observation. Each has ten trials after two warmups. The first three columns of results use a 2,184 KiB test baseline. The last changes only the snapshot function's work memory.

| Run | Database CPU quota | RAM cap | Snapshot alone | With five small reads | With those reads and Library | Same mix at 8 MiB |
|---|---:|---:|---:|---:|---:|---:|
| a | 2 | 1 GiB | 50.6 / 53.1 | 51.6 / 54.0 | 53.5 / 56.1 | 47.5 / 58.3 |
| c | 2 | 512 MiB | 51.0 / 58.3 | 53.2 / 59.4 | 56.3 / 63.5 | 48.0 / 63.8 |
| d | 0.5 | 1 GiB | 89.0 / 141.8 | 92.1 / 135.7 | 174.7 / 242.5 | 113.2 / 177.2 |
| b | 0.5 | 512 MiB | 80.7 / 91.3 | 98.0 / 146.0 | 155.5 / 168.6 | 135.7 / 182.2 |

At 512 MiB, the database hit its CPU quota in 128 of 130 active periods on half a CPU and zero of 77 periods on two CPUs. Neither run reached the memory cap. Increasing RAM alone showed no consistent improvement. The half-CPU runs varied with the 100 ms quota period. Treat their small timing differences cautiously.

## Which page should start first?

In a separate run, the same requests ran in three orders. Together starts all ten reads. Finance first starts the snapshot and five small reads, then releases the Library when the snapshot returns. Library first waits for all four Library responses before launching Finance. Times start at the common launch signal, so they include deliberate waits and client process startup. The finish line is the arrival of data. Rendering time is excluded.

Baseline work memory, 512 MiB database cap, ten measured rounds per order. Times are median / slowest in ms.

| CPU | Order | Snapshot complete | Library complete | All requests complete |
|---|---|---:|---:|---:|
| 0.5 | Together | 169.5 / 247.6 | 60.6 / 145.2 | 169.5 / 247.6 |
| 0.5 | Finance first | 87.0 / 97.2 | 150.8 / 156.1 | 150.8 / 156.1 |
| 0.5 | Library first | 103.0 / 167.7 | 16.6 / 51.4 | 103.0 / 167.7 |
| 1 | Together | 59.3 / 72.0 | 21.4 / 23.1 | 59.3 / 72.0 |
| 1 | Finance first | 56.1 / 69.7 | 72.5 / 88.2 | 72.5 / 88.2 |
| 1 | Library first | 71.9 / 79.8 | 16.4 / 20.3 | 71.9 / 79.8 |
| 2 | Together | 57.7 / 66.9 | 22.0 / 25.8 | 57.7 / 66.9 |
| 2 | Finance first | 54.1 / 128.1 | 70.2 / 147.5 | 70.2 / 147.5 |
| 2 | Library first | 70.5 / 79.6 | 16.9 / 18.7 | 70.5 / 79.6 |

The [site warmup](../src/hooks/useSiteWarmup.ts) already holds automatic work during foreground loading. The experiment models possible overlap. It does not establish that a particular visit launched these requests together.

## Memory, execution and temporary writes

- The standard ledger wrote 569 temporary 8 KiB blocks per snapshot at baseline and zero at 8 MiB. In the 512 MiB runs, mean SQL execution across all four request mixes was 48.7 vs 43.6 ms at two CPUs and 100.8 vs 89.7 ms at half a CPU. Statement statistics include warmups and one extra baseline reference read per run.
- Under a tighter 256 MiB cap, sampled total memory reached 254 MiB. The memory controller recorded limit events but no out-of-memory kills. With two CPUs, median completion for both workloads together was 59.6 ms, compared with 57.7 ms at 512 MiB. With half a CPU, the corresponding times were 134.1 and 169.5 ms. The lower cap did not consistently slow this workload.
- The wide ledger returned 8,797,087 bytes for 20,000 rows. At half a CPU and 512 MiB, the mixed run reached 510 MiB sampled memory including file cache, with 368 MiB anonymous plus shared memory. The controller recorded 97 limit events. No run had an out-of-memory kill.

| Wide ledger with Library | Baseline | 8 MiB | 16 MiB |
|---|---:|---:|---:|
| Snapshot HTTP ms, half CPU and 512 MiB | 362.2 / 432.5 | 363.1 / 603.3 | 272.4 / 356.3 |
| Snapshot HTTP ms, two CPUs and 1 GiB | 152.9 / 224.1 | 166.9 / 208.3 | 132.3 / 160.1 |
| Temporary 8 KiB blocks per call | 2,073 | 2,067 | 0 |
| Half CPU and 512 MiB, fresh pool per setting, HTTP ms | 417.6 / 471.8 | 350.3 / 375.9 | 272.5 / 352.9 |

The 16 MiB test avoided temporary writes even for wide rows. Work memory is an allowance per operation. It can multiply across queries and connections. This test did not establish safe hosted capacity, or that a change would solve the live stalls.

## How to read the measurements

- Only the PostgreSQL 17.12 container was capped. PostgREST 14.18 and the curl load driver shared its private loopback in separate containers. No external network, host data mounts or real records. PostgreSQL used 64 MiB shared buffers, JIT off, no swap allowance and enabled I/O timing. These Docker limits are test scenarios. Hosted CPU scheduling, storage, gateway processing, browser behaviour and internet transit were not reproduced.
- Reused the original snapshot, admin checks, authenticated role, row policies and synthetic ledger fixtures. A second profile held 500 rows. Five indexed lists of 100 invented rows each approximate the other [off-page Finance reads](../src/integrations/supabase/write-tracking-fetch.ts). They do not model individual Finance queries.
- Library traffic used the [packed TV view](../supabase/schemas/20_watchlist.sql#L1684) with 300 shows, 750 seasons and 8,625 episodes, two movie pages covering 1,500 films and 50 favourites. The requests used the [Library projections](../src/features/watchlist/library-query.ts), ordering and exact counts. No art, ratings, writes or retries.
- Each condition ran twice to warm up and ten times for measurement. Request order within each round was shuffled across conditions except the single-setting repeats. Across 924 rounds including warmups, all 7,344 HTTP responses matched their references byte for byte. The three containers were removed.
- Memory samples approximately every 100 ms cover each database run including setup. They can miss spikes and include retained connections and cache. The database used the same instance across runs. The fresh-pool check restarted only the API between settings.
- In the CSV, runs a–d cover the standard ledger and e–f the wide ledger. Runs g, h, i use 1, 0.5 and 2 CPUs at 512 MiB. Runs j and k use 2 and 0.5 CPUs at 256 MiB. The wide-prefixed repeats used fresh pools. Stock means baseline. The workload codes solo, siblings, overlap, defer and first mean snapshot only, five added lists, both workloads together, Finance first and Library first. A zero Library time means no Library request. Snapshot HTTP time starts at curl dispatch. Completion times start at the common launch signal.

## Background Finance in Chrome

A signed-in Dev visit showed smaller Finance reads ahead of the ledger. Most of the snapshot time was spent waiting for headers. To isolate the part the browser controls, the local change gives a queued snapshot the next free Finance slot. Other reads keep their order. Opening Finance still releases both queues.

The table shows medians in milliseconds. “Ready” measures the interval from Finance entering Loading to the ledger being ready in the background. It excludes any earlier wait to start Finance.

| Simulated snapshot delay | Queue before | Queue after | Ready before | Ready after |
|---|---:|---:|---:|---:|
| 1,600 ms | 199 | 23 | 1,930 | 1,760.5 |
| 100 ms | 209.5 | 31 | 774.5 | 750.5 |

The slower ledger was ready about 170 ms sooner. With a fast snapshot the benefit was less consistent. Two of four pairs were 2 ms slower. Neither comparison measures the cause of the earlier hosted stall.

- Compared the build at `5c15122b` with the local [queue change](../src/integrations/supabase/write-tracking-fetch.ts). A temporary Chrome driver opened Dev in 16 fresh contexts, four pairs per delay, alternating which build ran first. It read the same counters as the Dev panel.
- Intercepted all external requests and used invented [test rows](../scripts/layout-check-rows.mjs). Each database GET had 95 ms added except the snapshot and the TV library, which had the specified snapshot delay and 910 ms respectively.
- Every run dispatched one snapshot, reached six concurrent Finance reads and recorded zero query errors or application table writes through ledger readiness. The snapshot moved from the fifteenth Finance read to the eighth. The [queue regression test](../src/integrations/supabase/write-tracking-fetch.test.ts) checks dispatch order without relying on wall-clock timings.
