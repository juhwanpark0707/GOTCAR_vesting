import { createPublicClient, http, keccak256 } from 'viem'
import { bsc } from 'viem/chains'
import { mkdir, writeFile } from 'node:fs/promises'
const address = '0x499772E06e2E913626c5DAE866b61B36E6F4E171'
const results = []
for (const url of ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com']) {
  try {
    const client = createPublicClient({ chain: bsc, transport: http(url, { timeout: 15_000, retryCount: 0 }) })
    const chainId = await client.getChainId()
    const blockNumber = await client.getBlockNumber()
    const code = await client.getCode({ address, blockNumber })
    results.push({ url, chainId, blockNumber: blockNumber.toString(), address, hasCode: !!code && code !== '0x', runtimeCodeHash: code ? keccak256(code) : null })
  } catch (error) { results.push({ url, error: error.message }) }
}
const report = { checkedAt: new Date().toISOString(), mode: 'READ ONLY: chain ID and deployed bytecode only. No ABI, beneficiary, token address, vesting amount or release semantics verified.', results }
await mkdir('artifacts', { recursive: true })
await writeFile('artifacts/onchain-check.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
