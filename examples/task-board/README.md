# SIC task board

Static read-only dashboard for Base mainnet. No build, wallet, keys or dependencies. MIT licensed.

## Run and deploy

From this directory run `python3 -m http.server 8000` and visit http://localhost:8000/. For GitHub Pages, publish the repository root and visit `/examples/task-board/` under the project's Pages URL, or publish this folder as a Pages artifact. Serve .mjs files as JavaScript.

## Verify

Run `node test.mjs` with Node 20 or later. Add `--live` to compare tasks 1 through 4 across both public RPC services and verify the posting transaction links. On 13 December 2026 the two checks at Base blocks 69757890 and 69757894 returned identical task rows, all Accepted, with four distinct task IDs and posting links. The contract reported SICEscrow-0.3.0.

Use the status menu to switch between Accepted and Open. Select All statuses to restore the list. Refresh reads a new snapshot. The timestamp beside each deadline is relative to the last render. A failed refresh preserves the previous data with a warning.

## Data

The board checks chain ID 8453, pins contract calls to a specific block and requests at most 25 tasks per batch. It reads VERSION(), nextTaskId() and getTask(uint256) from [SICEscrow](https://basescan.org/address/0x6a156bb17046cb941b79ac7691b242163f98a472#readContract). Task IDs start at 1 and stop before nextTaskId. Amounts use six USDC decimals and represent current escrow, which can be zero after settlement.

The default endpoint is mainnet.base.org with base.publicnode.com as fallback. RPC settings accepts a public HTTPS URL for primary reads. No account data is requested or saved. Public RPC providers receive requests directly from your browser. The newest 25 task links use an optional batched TaskPosted log lookup on base.publicnode.com, estimating blocks from the timestamp of task 2 and checking the indexed ID. Older tasks, missing events, cadence changes or log service failures fall back to the BaseScan contract reader. Enter the displayed ID in getTask. The board refuses snapshots above 10,000 tasks.

## Compare a snapshot

Select **Compare at this block** to read the same height from a different
public RPC hostname. The comparison covers the version, task count and
decoded task fields. It excludes historical posting links. A difference
shows the first five disagreements without overwriting the current board.
If the other provider is behind or rate limited, retry after a short wait.
Matching replies are a consistency check, not a guarantee of finality.
