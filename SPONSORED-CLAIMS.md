# GOTCAR sponsored claims

Sponsor address (BSC mainnet): `0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe`.
This is a public address, not signing authorization. Sponsorship stays disabled
until all server environment variables are configured. The API reports its state
at `/api/sponsor`. The portal only displays free claims after it reports enabled.
Claims require sponsorship. If the sponsor is unavailable, the portal asks the
investor to retry later; it never offers a user-paid transaction. The portal's
guide explains wallet connection, schedules, free request signing and MetaMask
security notices in English and Korean.

## Activation by the wallet owner

1. Use this address exclusively for sponsorship. Concurrent external transactions
   can consume its nonce. Keep only the intended operating BNB balance in it.
2. Create an Upstash Redis database (Vercel Marketplace integration or Upstash
   console). Use a dedicated database with eviction disabled, and keep its data
   across deployments. Copy its HTTPS REST URL and REST token into the server
   environment variables listed in `.env.server.example`.
3. In Vercel > gotcar-claim-portal > Settings > Environment Variables, enter
   `SPONSOR_PRIVATE_KEY` directly as a **Secret (legacy: Sensitive), Production-only** variable.
   It must control the exact sponsor address above. Do not paste it in chat,
   frontend configuration, GitHub, a screenshot, or a source file. This design
   requires trusting the Vercel server runtime with this dedicated key; a managed
   signing service would require a separate signer adapter.
4. Set `SPONSOR_APP_ORIGIN=https://gotcar-claim-portal.vercel.app`, optional
   `SPONSOR_BSC_RPC_URL`, and `SPONSOR_ENABLED=true`. Redeploy production.
   For a custom domain, update the origin and redeploy before using that domain.
5. Check `GET /api/sponsor`: enabled must be true. Connect the registered
   beneficiary wallet. Review must show the fee is paid by GOTCAR. Sign only
   the short-lived **GOTCAR Sponsored Claim** request. No token allowance is
   requested. The first mainnet claim must be deliberately submitted by the owner
   of the beneficiary wallet; the development checks do not send transactions.
6. For an emergency stop set `SPONSOR_ENABLED=false` and redeploy. Already
   broadcast transactions remain on-chain. Pending transactions are preserved
   and recover after re-enabling; never delete their Redis records to unblock a
   queue. Keep the same Redis database across redeploys.

## Fixed controls

- Chain 56; verified token runtime hash and explicitly reviewed allocation runtime
  hash; live owner must match the registered beneficiary. Requests cannot select
  arbitrary targets, token addresses, calldata, recipients, or native value.
- Five-minute EIP-712 authorization scoped to the portal origin, chain, vesting
  contract, beneficiary, token and unique nonce. ERC-1271 verification uses viem.
- Only `release(GOTCAR)` with zero BNB value is signed. The reviewed contract
  transfers tokens to its owner, regardless of who pays the transaction fee.
- Shared Redis lock with fencing; signed bytes and hash saved atomically before
  broadcast. One globally pending transaction. On unknown RPC results the service
  rebroadcasts the SAME signed bytes. No automatic nonce changes or replacements.
- Maximum gas 200,000; gas price 5 gwei; maximum reserved fee 0.0002 BNB/claim;
  daily fee reservation 0.002 BNB; minimum balance reserve 0.001 BNB. Conservative
  reservations are not refunded if the actual fee is lower. Day boundary is UTC.
- At most five submitted claims per beneficiary per UTC day. Challenge limits:
  20 per beneficiary/hour and 40 per IP/hour. Both successful and reverted
  broadcasts consume the reservation. Zero-claimable requests are blocked.
- A confirmed transaction needs two blocks before the sponsor queue advances.
  A dropped transaction deliberately holds the queue for operator inspection.

## Verification scope

Local tests use mocked chains/signers and do not spend BNB. Before activating,
verify Redis connectivity and Vercel environment settings. Address validation,
read-only balance checks and simulations do not establish that the server can
sign. Never describe the service as active based only on a funded public address.
