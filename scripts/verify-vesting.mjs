import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, parseAbi, keccak256 } from "viem";
import { bsc } from "viem/chains";
const root = path.resolve("../.contract-verification");
const require = createRequire(path.join(root, "package.json"));
const solc = require("solc");
if (!solc.version().startsWith("0.8.25+")) throw Error("Use solc 0.8.25");
const savedInput = JSON.parse(
  fs.readFileSync("artifacts/verification/vesting-standard-input.json", "utf8"),
);
const sources = savedInput.sources;
const client = createPublicClient({
  chain: bsc,
  transport: http("https://bsc-rpc.publicnode.com"),
});
const address = "0x499772E06e2E913626c5DAE866b61B36E6F4E171";
const blockNumber = await client.getBlockNumber();
const code = await client.getCode({ address, blockNumber });
const strip = (hex) => hex.slice(0, -(parseInt(hex.slice(-4), 16) + 2) * 2);
const actual = strip(code.slice(2));
const abi = parseAbi([
  "function start() view returns(uint256)",
  "function duration() view returns(uint256)",
  "function cliff() view returns(uint256)",
]);
const values = {};
for (const f of abi)
  values["_" + f.name] = await client.readContract({
    address,
    abi,
    functionName: f.name,
    blockNumber,
  });
for (const optimizerEnabled of [true, false])
  for (const evmVersion of ["cancun", "shanghai"]) {
    const input = {
      language: "Solidity",
      sources,
      settings: {
        optimizer: { enabled: optimizerEnabled, runs: 200 },
        evmVersion,
        outputSelection: {
          "*": {
            "*": ["abi", "evm.deployedBytecode", "metadata"],
            "": ["ast"],
          },
        },
      },
    };
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const errors = output.errors?.filter((e) => e.severity === "error");
    if (errors?.length) {
      console.log(errors.map((e) => e.formattedMessage).join("\n"));
      continue;
    }
    const contract =
      output.contracts["TokenVestingWithCliff.sol"].TokenVestingWithCliff;
    let expected = contract.evm.deployedBytecode.object;
    const names = {};
    function walk(node) {
      if (node && typeof node === "object") {
        if (
          node.nodeType === "VariableDeclaration" &&
          node.mutability === "immutable"
        )
          names[node.id] = node.name;
        for (const value of Object.values(node))
          if (Array.isArray(value)) value.forEach(walk);
          else if (value && typeof value === "object") walk(value);
      }
    }
    Object.values(output.sources).forEach((v) => walk(v.ast));
    const verifiedImmutables = [];
    for (const [id, refs] of Object.entries(
      contract.evm.deployedBytecode.immutableReferences,
    )) {
      const name = names[id];
      if (values[name] === undefined) throw Error("Unknown immutable " + name);
      for (const ref of refs) {
        const start = ref.start * 2,
          end = start + ref.length * 2;
        const word = values[name].toString(16).padStart(ref.length * 2, "0");
        verifiedImmutables.push({
          name,
          value: String(values[name]),
          offset: ref.start,
          onchainMatches: code.slice(2).slice(start, end) === word,
        });
        expected = expected.slice(0, start) + word + expected.slice(end);
      }
    }
    const matched = strip(expected) === actual;
    console.log(
      JSON.stringify({
        optimizerEnabled,
        evmVersion,
        compiledBytes: expected.length / 2,
        onchainBytes: code.slice(2).length / 2,
        executableRuntimeMatched: matched,
        verifiedImmutables,
      }),
    );
    if (matched) {
      fs.mkdirSync("artifacts/verification", { recursive: true });
      fs.writeFileSync(
        "artifacts/verification/vesting-standard-input.json",
        JSON.stringify(input, null, 2),
      );
      fs.writeFileSync(
        "artifacts/verification/vesting-compiled-abi.json",
        JSON.stringify(contract.abi, null, 2),
      );
      fs.writeFileSync(
        "artifacts/verification/vesting-runtime-match.json",
        JSON.stringify(
          {
            address,
            chainId: 56,
            blockNumber: String(blockNumber),
            checkedAt: new Date().toISOString(),
            compiler: solc.version(),
            openzeppelin: "5.5.0 source snapshot",
            optimizerEnabled,
            evmVersion,
            runtimeCodeHash: keccak256(code),
            executableRuntimeMatched: matched,
            metadataMatched: expected === code.slice(2),
            verifiedImmutables,
            scope:
              "Executable runtime byte-for-byte match after substituting on-chain immutable values. CBOR metadata excluded from executable comparison; source path/comments may differ. No transaction signed or sent.",
          },
          null,
          2,
        ),
      );
      process.exit(0);
    }
  }
process.exitCode = 2;
