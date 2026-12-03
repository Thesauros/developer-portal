import { parseAbi, decodeEventLog } from "viem";
import { crosschain, sameAddress } from "./crosschain-config.mjs";
import {
  epochAbi,
  verifyCrosschain,
  requestId,
} from "./crosschain-transactions.mjs";
import { vaultClients } from "./vault-rpc.mjs";
import { jsonSafe } from "./vault-reads.mjs";
import { providerAbi, tokenAbi } from "./vault-contracts.mjs";
import { chainByChainId } from "./chains.mjs";

// The network the batch vault lives on, and every spoke, read through the client
// of their own network from the registry.
const hubClient = () => vaultClients[chainByChainId(crosschain.chainId)?.id];

const epoch =
  "(uint64 openedAt,uint64 closedAt,uint64 openTickId,uint64 depositTickId,uint64 redeemTickId,bool depositsCleared,bool redeemsCleared,bool funded,uint128 openRateBid,uint128 depositAssets,uint128 redeemShares,uint128 rateOffer,uint128 priceRedeem,uint128 sharesMinted,uint128 assetsOwed,uint128 redeemSharesClaimed,uint128 assetsPaid)";
const tick =
  "(uint64 referenceTime,uint64 committedAt,uint64 hubBlock,uint8 status,uint8 flags,uint128 rateBid,uint128 rateOffer,uint128 navBid,uint128 navOffer,bytes32 navHash)";
const readAbi = parseAbi([
  "function currentEpoch() view returns (uint64)",
  `function getEpoch(uint64) view returns (${epoch})`,
  "function epochConfig() view returns ((uint64 minDuration,uint64 maxDuration,uint64 minTicks,uint64 maxClearingDelay))",
  "function accounting() view returns (uint256 cash,uint256 pendingDeposits,uint256 liabilities,uint256 reserved,uint256 escrowRedeemShares,uint256 unclaimedDepositShares)",
  "function totalSupply() view returns (uint256)",
  "function symbol() view returns (string)",
  "function limits() view returns ((uint128 minDeposit,uint128 maxEpochDeposits,uint128 minimumBuffer,uint128 minBufferRatio,uint128 maxInstantWithdrawal,uint128 dailyInstantLimit,uint64 instantFee,uint64 instantMaxTickAge))",
]);
const accountantAbi = parseAbi([
  `function latestAccepted() view returns (uint64 tickId,${tick} tick)`,
  "function frozen() view returns (bool)",
  "function quarantined() view returns (bool)",
  "function getFees() view returns (uint96 managementFee,uint96 performanceFee,uint256 highWaterMark,address treasury)",
  "function config() view returns ((uint64 minTickInterval,uint64 maxSnapshotAge,uint64 maxTickAge,uint64 maxTransit,uint128 maxSpread,uint128 depositClearingMaxDown,uint128 maxInFlightRatio,uint128 maxOverdueInFlight))",
]);
const agentAbi = parseAbi([
  "function idle() view returns (uint256)",
  "function strategy() view returns (address)",
  "function strategyShares() view returns (uint256)",
]);
const strategyAbi = parseAbi([
  "function convertToAssets(uint256) view returns (uint256)",
  "function getProviders() view returns (address[])",
  "function totalAssets() view returns (uint256)",
  "function getProviderCap(address) view returns (uint256)",
  "function getManagementFee() view returns (uint96)",
  "function getPerformanceFee() view returns (uint96)",
]);
// Where a strategy lends: balance, rate and limit per market. A market whose read
// fails stays listed with unknown values; unknown never counts as zero.
async function readStrategyMarkets(client, strategy, blockNumber) {
  const read = (address, abi, functionName, args) =>
    client.readContract({ address, abi, functionName, args, blockNumber });
  try {
    const [providers, totalAssets, managementFee, performanceFee] =
      await Promise.all([
        read(strategy, strategyAbi, "getProviders"),
        read(strategy, strategyAbi, "totalAssets"),
        read(strategy, strategyAbi, "getManagementFee"),
        read(strategy, strategyAbi, "getPerformanceFee"),
      ]);
    const markets = await Promise.all(
      providers.slice(0, 16).map(async (address) => {
        const [assets, rateRay, capBps] = await Promise.allSettled([
          read(address, providerAbi, "getDepositBalance", [strategy, strategy]),
          read(address, providerAbi, "getDepositRate", [strategy]),
          read(strategy, strategyAbi, "getProviderCap", [address]),
        ]);
        const value = (result) =>
          result.status === "fulfilled" ? result.value : null;
        return {
          address,
          assets: value(assets),
          rateRay: value(rateRay),
          capBps: value(capBps),
        };
      }),
    );
    const known = markets.filter(
      (row) => row.assets != null && row.rateRay != null,
    );
    const total = known.reduce((sum, row) => sum + row.assets, 0n);
    const rateRay =
      known.length === markets.length && total > 0n
        ? known.reduce((sum, row) => sum + row.assets * row.rateRay, 0n) / total
        : null;
    return { markets, totalAssets, rateRay, managementFee, performanceFee };
  } catch (error) {
    // A programming error must not look like an unreadable strategy.
    if (error instanceof ReferenceError || error instanceof TypeError)
      throw error;
    return {
      markets: [],
      totalAssets: null,
      rateRay: null,
      managementFee: null,
      performanceFee: null,
    };
  }
}
export const requestEvents = parseAbi([
  "event DepositRequested(uint256 indexed requestId,uint64 indexed epoch,address indexed owner,address receiver,uint256 assets)",
  "event RedeemRequested(uint256 indexed requestId,uint64 indexed epoch,address indexed owner,address receiver,uint256 shares)",
]);

export async function readCrosschainVault() {
  const client = hubClient();
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  await verifyCrosschain(client, blockNumber);
  const read = (address, abi, functionName, args) =>
    client.readContract({ address, abi, functionName, args, blockNumber });
  const [
    current,
    timing,
    latest,
    risk,
    frozen,
    quarantined,
    fees,
    block,
    accounting,
    totalSupply,
    symbol,
    limits,
    depositPaused,
    redeemPaused,
  ] = await Promise.all([
    read(crosschain.vault, readAbi, "currentEpoch"),
    read(crosschain.vault, readAbi, "epochConfig"),
    read(crosschain.accountant, accountantAbi, "latestAccepted"),
    read(crosschain.accountant, accountantAbi, "config"),
    read(crosschain.accountant, accountantAbi, "frozen"),
    read(crosschain.accountant, accountantAbi, "quarantined"),
    read(crosschain.accountant, accountantAbi, "getFees").catch(() => null),
    client.getBlock({ blockNumber }),
    read(crosschain.vault, readAbi, "accounting"),
    read(crosschain.vault, readAbi, "totalSupply"),
    read(crosschain.vault, readAbi, "symbol"),
    read(crosschain.vault, readAbi, "limits"),
    read(crosschain.vault, epochAbi, "paused", [0]),
    read(crosschain.vault, epochAbi, "paused", [1]),
  ]);
  const currentEpoch = await read(crosschain.vault, readAbi, "getEpoch", [
    current,
  ]);
  const [tickId, value] = latest;
  return jsonSafe({
    fees: fees && { managementFee: fees[0], performanceFee: fees[1] },
    chainId: crosschain.chainId,
    vault: crosschain.vault,
    asset: crosschain.asset,
    profile: crosschain.profile,
    decimals: 6,
    source: "Base RPC",
    blockNumber,
    symbol,
    totalSupply,
    limits,
    depositPaused,
    redeemPaused,
    accounting: {
      cash: accounting[0],
      pendingDeposits: accounting[1],
      liabilities: accounting[2],
      reserved: accounting[3],
    },
    tick: {
      ...value,
      id: Number(tickId),
      frozen,
      quarantined,
      ageSeconds:
        tickId > 0n ? Number(block.timestamp - value.committedAt) : null,
    },
    risk: { maxTickAge: Number(risk.maxTickAge) },
    observedAt: Number(block.timestamp) * 1000,
    epoch: {
      id: Number(current),
      openedAt: Number(currentEpoch.openedAt),
      earliestCloseAt: Number(currentEpoch.openedAt + timing.minDuration),
      latestCloseAt: Number(currentEpoch.openedAt + timing.maxDuration),
      openRateBid: currentEpoch.openRateBid,
      // What the open batch has taken: the contract refuses a deposit that
      // would bring it over the limit.
      depositAssets: currentEpoch.depositAssets,
    },
  });
}
export async function readCrosschainAllocation() {
  const chains = await Promise.all(
    crosschain.networks.map(async (network) => {
      const client =
        vaultClients[chainByChainId(network.chainId)?.id];
      if ((await client.getChainId()) !== network.chainId)
        throw new Error("Wrong allocation RPC network.");
      const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      const read = (functionName) =>
        client.readContract({
          address: network.agent,
          abi: agentAbi,
          functionName,
          blockNumber,
        });
      const [idle, strategy, shares] = await Promise.all([
        read("idle"),
        read("strategy"),
        read("strategyShares"),
      ]);
      if (!sameAddress(strategy, network.strategy))
        throw new Error("The chain agent strategy has changed.");
      const strategyValue = await client.readContract({
        address: strategy,
        abi: strategyAbi,
        functionName: "convertToAssets",
        args: [shares],
        blockNumber,
      });
      const detail = await readStrategyMarkets(client, strategy, blockNumber);
      return { ...network, idle, strategyValue, ...detail, blockNumber };
    }),
  );
  // There is no transfer index in the supplied API. Unknown is never reported as zero.
  return jsonSafe({ chains, inFlight: null, source: "Chain RPCs" });
}

export function deriveEpochRequest(request, current, epoch) {
  if (request.status === 0) throw new Error("Request does not exist.");
  const kind = request.kind === 0 ? "deposit" : "redeem";
  let state,
    cancellable = false;
  if (request.status === 2) state = "cancelled";
  else if (request.status === 3) state = "claimed";
  else if (request.epoch === current) {
    state = "pending";
    cancellable = true;
  } else if (kind === "deposit") {
    state = epoch.depositsCleared ? "claimable" : "clearing";
    cancellable = !epoch.depositsCleared;
  } else
    state = !epoch.redeemsCleared
      ? "clearing"
      : epoch.funded
        ? "claimable"
        : "awaiting_liquidity";
  const claimable =
    state !== "claimable"
      ? null
      : kind === "deposit"
        ? (request.amount * 10n ** 18n) / epoch.rateOffer
        : (request.amount * epoch.priceRedeem) / 10n ** 18n;
  // A settled withdrawal has a fixed value, even while it waits for funds.
  const owed =
    kind === "redeem" && ["claimable", "awaiting_liquidity"].includes(state)
      ? (request.amount * epoch.priceRedeem) / 10n ** 18n
      : null;
  return {
    ...request,
    epoch: Number(request.epoch),
    kind,
    state,
    cancellable,
    claimable,
    owed,
  };
}
export function receiptRequestIds(receipt, owner) {
  return receipt.logs.flatMap((log) => {
    if (!sameAddress(log.address, crosschain.vault)) return [];
    try {
      const event = decodeEventLog({
        abi: requestEvents,
        data: log.data,
        topics: log.topics,
      });
      return sameAddress(event.args.owner, owner) &&
        sameAddress(event.args.receiver, owner)
        ? [event.args.requestId.toString()]
        : [];
    } catch {
      return [];
    }
  });
}
export async function readCrosschainUser(owner, ids = []) {
  const client = hubClient();
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  await verifyCrosschain(client, blockNumber);
  const read = (abi, functionName, args) =>
    client.readContract({
      address: crosschain.vault,
      abi,
      functionName,
      args,
      blockNumber,
    });
  const [shares, current, latest, cash, allowance, eth, limits] =
    await Promise.all([
      read(epochAbi, "balanceOf", [owner]),
      read(readAbi, "currentEpoch"),
      client.readContract({
        address: crosschain.accountant,
        abi: accountantAbi,
        functionName: "latestAccepted",
        blockNumber,
      }),
      client.readContract({
        address: crosschain.asset,
        abi: tokenAbi,
        functionName: "balanceOf",
        args: [owner],
        blockNumber,
      }),
      client.readContract({
        address: crosschain.asset,
        abi: tokenAbi,
        functionName: "allowance",
        args: [owner, crosschain.vault],
        blockNumber,
      }),
      client.getBalance({ address: owner, blockNumber }),
      read(readAbi, "limits", []),
    ]);
  const requests = await Promise.all(
    ids.map(async (id) => {
      const request = await read(epochAbi, "getRequest", [requestId(id)]);
      if (
        !sameAddress(request.owner, owner) &&
        !sameAddress(request.receiver, owner)
      )
        throw new Error("Request belongs to a different wallet.");
      const epoch = await read(readAbi, "getEpoch", [request.epoch]);
      return { ...deriveEpochRequest(request, current, epoch), id };
    }),
  );
  return jsonSafe({
    address: owner,
    shares,
    cash,
    allowance,
    eth,
    minDeposit: limits.minDeposit,
    valueBid: (shares * latest[1].rateBid) / 10n ** 18n,
    rateBid: latest[1].rateBid,
    requests,
    historyScope: "Browser-tracked request IDs; verified on chain",
    blockNumber,
  });
}

// Closing time and prices of the batches that had requests in them.
export async function readBatchDetails(epochs) {
  const client = hubClient();
  return jsonSafe(
    await Promise.all(
      epochs.map(async (group) => {
        const epoch = await client.readContract({
          address: crosschain.vault,
          abi: readAbi,
          functionName: "getEpoch",
          args: [BigInt(group.epoch)],
        });
        return {
          ...group,
          openedAt: Number(epoch.openedAt) * 1000,
          closedAt: Number(epoch.closedAt) * 1000 || null,
          settled: epoch.depositsCleared && epoch.redeemsCleared,
          funded: epoch.funded,
          priceIn: epoch.rateOffer,
          priceOut: epoch.priceRedeem,
        };
      }),
    ),
  );
}
