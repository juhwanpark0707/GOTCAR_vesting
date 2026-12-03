import ClaimProgress from "./components/ClaimProgress";
import { useEffect, useRef, useState } from "react";
import {
  useConnection,
  useConnect,
  useConnectors,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import { loadAllocations, knownAllocations } from "./contracts/registry";
import { useQuery, useQueries } from "@tanstack/react-query";
import { formatUnits, isAddress, isAddressEqual } from "viem";
import { messages, localError, languageOptions, locales, type Language } from "./i18n";
import { explorer } from "./config/network";
import { tokenAddress, support, website } from "./config/token";
import { vestingContracts } from "./config/vestingContracts";
import { findAllocations, requireReviewed } from "./contracts/policy";
import { readVesting } from "./contracts/adapters/ozV5";
import { useClaim } from "./hooks/useClaim";
import Schedule from "./components/Schedule";
import ClaimGuide from './components/ClaimGuide';
import WalletQr from "./components/WalletQr";
import { closePairing } from "./walletConnect";
import { formatTime, timeZones } from "./time";

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-6)}`;
export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem("gotcar-language-v2");
    return languageOptions.find(option => option.value === saved)?.value ?? "en";
  });
  const t = messages[lang];
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, setZone] = useState(() => {
    const saved = localStorage.getItem("gotcar-timezone");
    try {
      if (saved) {
        new Intl.DateTimeFormat("en", { timeZone: saved });
        return saved;
      }
    } catch {}
    return "Asia/Singapore";
  });
  const zoneLabels: Record<string, string> = {
    "Asia/Seoul": t.seoul,
    UTC: t.utc,
    "America/New_York": t.newYork,
    "America/Chicago": t.chicago,
    "America/Denver": t.denver,
    "America/Los_Angeles": t.losAngeles,
    "Europe/London": t.london,
    "Asia/Tokyo": t.tokyo,
    "Asia/Singapore": t.singapore,
  };
  const { address, chainId, isConnected } = useConnection();
  const connect = useConnect();
  const connectors = useConnectors();
  const disconnect = useDisconnect();
  const switcher = useSwitchChain();
  const [activeClaim, setActiveClaim] = useState<string>();
  const [walletOpen, setWalletOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [input, setInput] = useState("");
  const [lookupMessage, setLookupMessage] = useState<keyof typeof t>();
  const [copied, setCopied] = useState(false);
  const additionalQuery = useQuery({queryKey:['registered-allocations', address], queryFn:()=>loadAllocations(address!), enabled:!!address&&chainId===56, staleTime:30000, refetchInterval:60000});
  const registry = additionalQuery.data ? knownAllocations() : vestingContracts;
  const allocations = findAllocations(registry, address);
  const correctChain = chainId === 56;
  const queries = useQueries({
    queries: allocations.map((item) => ({
      queryKey: ["vesting", address, chainId, item.contractAddress],
      queryFn: () => readVesting(item, address!),
      enabled:
        !!address &&
        correctChain &&
        !!tokenAddress &&
        item.contractType !== "unverified",
      refetchInterval: 20_000,
      staleTime: 0,
    })),
  });
  const claim = useClaim(() => {
    queries.forEach((query) => void query.refetch());
  });
  const allReady =
    allocations.length > 0 &&
    correctChain &&
    queries.every((q) => q.data && !q.isError && !q.isFetching);
  const snapshots = queries.flatMap((q) =>
    q.data && !q.isError ? [q.data] : [],
  );
  const decimals = snapshots[0]?.decimals ?? 18;
  const amount = (value: bigint, d = decimals) => {
    const [whole, fraction] = formatUnits(value, d).split(".");
    return `${BigInt(whole).toLocaleString(locales[lang])}${fraction ? `.${fraction}` : ""}`;
  };
  const total = (key: "total" | "claimable" | "released" | "locked") =>
    allReady
      ? amount(snapshots.reduce((sum, snapshot) => sum + snapshot[key], 0n))
      : "—";
  const progress = allReady
    ? (() => {
        const sum = snapshots.reduce((s, a) => s + a.total, 0n);
        return sum
          ? Number(
              (snapshots.reduce((s, a) => s + a.released + a.claimable, 0n) *
                10_000n) /
                sum,
            ) / 100
          : 0;
      })()
    : 0;
  const date = (value: bigint) => (
    <>
      <span>{formatTime(value, zone, lang)}</span>
      {zone !== "UTC" && <small>{formatTime(value, "UTC", lang)}</small>}
    </>
  );
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("gotcar-language-v2", lang);
    document.title = `${t.title} · GOTCAR`;
  }, [lang, t.title]);
  useEffect(() => {
    if (isConnected) setWalletOpen(false);
  }, [isConnected]);
  const modalRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = modalRef.current;
    if ((walletOpen || claim.review) && !dialog?.open) dialog?.showModal();
    if (!walletOpen && !claim.review && dialog?.open) dialog.close();
  }, [walletOpen, claim.review]);
  function closeModal() {
    closePairing();
    setWalletOpen(false);
    claim.cancel();
  }
  function lookup() {
    if (!isAddress(input, { strict: false }))
      return setLookupMessage("invalid");
    const item = registry.find(
      (v) => v.enabled && isAddressEqual(v.contractAddress, input),
    );
    if (!item) return setLookupMessage("untrusted");
    if (!address || !isAddressEqual(item.beneficiary, address))
      return setLookupMessage("notYours");
    try {
      requireReviewed(item);
    } catch {
      return setLookupMessage("verify");
    }
    setLookupMessage(undefined);
    document
      .getElementById(item.id)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const index = allocations.findIndex((v) => v.id === item.id);
    if (index >= 0) void queries[index].refetch();
  }
  const setupIncomplete =
    !tokenAddress ||
    vestingContracts.some((v) => v.enabled && v.contractType === "unverified");
  return (
    <div className="page">
      <header className="topbar">
        <a
          className="brand"
          href={import.meta.env.BASE_URL}
          aria-label="GOTCAR"
        >
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}gotcar-logo.png`} alt="GOTCAR logo" width={38} height={38} />
          <span>
            GOTCAR<span className="brand-caption">Claim Portal</span>
          </span>
        </a>
        <div className="language select-wrap">
          <select aria-label="Language / 언어" value={lang} onChange={event => setLang(event.target.value as Language)}>
            {languageOptions.map(option => <option key={option.value} value={option.value} lang={option.value}>{option.label}</option>)}
          </select>
        </div>
      </header>
      <main>
        <div className="heading">
          <span className="network">
            BNB Smart Chain
          </span>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="claim-layout">
        <div className="claim-column">
        {isConnected && <div className="timezone-row">
          <label htmlFor="timezone">{t.timezone}</label>
          <div className="select-wrap">
            <select
              id="timezone"
              title={t.timeHint}
              value={zone}
              onChange={(e) => {
                setZone(e.target.value);
                localStorage.setItem("gotcar-timezone", e.target.value);
              }}
            >
              {[...new Set([deviceZone, ...timeZones])].map((value) => (
                <option key={value} value={value}>
                  {zoneLabels[value] || `${t.localZone} (${value})`}
                </option>
              ))}
            </select>
          </div>
        </div>}
        <section className="portal" aria-label={t.title}>
          <div className="wallet-row">
            <div className="wallet-label">
              <span>{isConnected ? t.wallet : t.connect}</span>
            </div>
            {isConnected && address ? (
              <div className="connected">
                <button
                  className="address"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(address);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    } catch {
                      setCopied(false);
                    }
                  }}
                  aria-label={`${t.copy}: ${address}`}
                >
                  {short(address)}
                  <span className="control-label">{copied ? t.copied : t.copy}</span>
                </button>
                <button
                  className="icon-button"
                  aria-label={t.disconnect}
                  title={t.disconnect}
                  disabled={claim.busy}
                  onClick={() => disconnect.mutate()}
                >
                  {t.disconnect}
                </button>
              </div>
            ) : (
              <span className="muted">{t.notConnected}</span>
            )}
          </div>
          {isConnected && !correctChain && (
            <div className="notice warning" role="alert">
              <p>{t.wrong}</p>
              <button
                className="secondary"
                onClick={() => switcher.mutate({ chainId: 56 })}
                disabled={switcher.isPending}
              >
                {t.switch}
              </button>
              {switcher.error && <p>{localError(switcher.error, t)}</p>}
            </div>
          )}
          {!isConnected ? (
            <div className="welcome">
              <h2>{t.welcome}</h2>
              <p>{t.welcomeDetail}</p>
              <button className="primary" onClick={() => setWalletOpen(true)}>
                {t.connect}
              </button>
            </div>
          ) : (
            <>
              <div className="allocation-summary">
                <div className="summary-label">
                  {t.total}
                  <span>GOTCAR</span>
                </div>
                <div className="big-number">{total("total")}</div>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label={t.total}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
                <div className="progress-caption">
                  <span>
                    {t.claimed} + {t.available}
                  </span>
                  <span>{allReady ? `${progress}%` : "—"}</span>
                </div>
              </div>
              <dl className="metrics">
                <div>
                  <dt>{t.available}</dt>
                  <dd className="accent">{total("claimable")}</dd>
                </div>
                <div>
                  <dt>{t.claimed}</dt>
                  <dd>{total("released")}</dd>
                </div>
                <div>
                  <dt>{t.locked}</dt>
                  <dd>{total("locked")}</dd>
                </div>
              </dl>
              <div className="contracts-heading">
                <h2>
                  {t.allocations}
                  <span>{allocations.length}</span>
                </h2>
                <button
                  className="icon-button"
                  title={t.refresh}
                  aria-label={t.refresh}
                  disabled={
                    !correctChain ||
                    claim.busy ||
                    queries.some((q) => q.isFetching)
                  }
                  onClick={() => queries.forEach((q) => void q.refetch())}
                >
                  {t.refresh}
                </button>
              </div>
              {additionalQuery.isError && allocations.length === 0 && <div className="notice warning" role="alert">{t.networkError}<button className="text-button" onClick={()=>void additionalQuery.refetch()}>{t.retry}</button></div>}
              {allocations.length === 0 && !additionalQuery.isLoading && !additionalQuery.isError && (
                <div className="empty">
                  <p>{t.empty}</p>
                  <span>{t.emptyDetail}</span>
                </div>
              )}
              {allocations.map((item, i) => {
                const query = queries[i];
                const data =
                  !query.isError && correctChain ? query.data : undefined;
                const verified =
                  item.contractType !== "unverified" && !!tokenAddress;
                return (
                  <article className="contract" id={item.id} key={item.id}>
                    <div className="contract-title">
                      <h3>
                        {item.id === "allocation-001"
                          ? t.allocation
                          : item.id.startsWith("factory-") ? t.allocations : item.label}
                      </h3>
                      <span
                        className={`status ${data?.claimable ? "ready" : ""}`}
                      >
                        {!verified
                          ? t.verify
                          : query.isFetching
                            ? t.loading
                            : data
                              ? data.claimable > 0n
                                ? t.available
                                : data.locked === 0n && data.total > 0n
                                  ? t.complete
                                  : t.locked
                              : t.unknown}
                      </span>
                    </div>
                    <div className="contract-amount">
                      {data ? amount(data.claimable, data.decimals) : "—"}{" "}
                      <span>GOTCAR</span>
                    </div>
                    {!verified && <p className="muted">{t.setupDetail}</p>}
                    {query.isError && (
                      <div role="alert" className="notice warning">
                        {localError(query.error, t)}
                        <button
                          className="text-button"
                          disabled={!correctChain}
                          onClick={() => void query.refetch()}
                        >
                          {t.retry}
                        </button>
                      </div>
                    )}
                    {data && (
                      <>
                        <dl className="contract-metrics">
                          <div>
                            <dt>{t.total}</dt>
                            <dd>{amount(data.total)} GOTCAR</dd>
                          </div>
                          <div>
                            <dt>{t.claimed}</dt>
                            <dd>{amount(data.released)} GOTCAR</dd>
                          </div>
                          <div>
                            <dt>{t.locked}</dt>
                            <dd>{amount(data.locked)} GOTCAR</dd>
                          </div>
                        </dl>
                        <div
                          className="progress"
                          role="progressbar"
                          aria-label={t.allocations}
                          aria-valuenow={data.progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <span style={{ width: `${data.progress}%` }} />
                        </div>
                        <div className="dates">
                          <div>
                            <span>{t.start}</span>
                            {date(data.start)}
                          </div>
                          <div>
                            <span>{t.end}</span>
                            {date(data.end)}
                          </div>
                          {data.cliff !== undefined && (
                            <div>
                              <span>{t.cliff}</span>
                              {date(data.cliff)}
                            </div>
                          )}
                        </div>
                        <small>
                          {t.live} · {t.block} {data.blockNumber.toString()}
                        </small>
                      </>
                    )}
                    <button
                      className="primary"
                      disabled={
                        !data ||
                        query.isFetching ||
                        query.isError ||
                        !correctChain ||
                        data.claimable === 0n ||
                        claim.busy ||
                        !verified
                      }
                      onClick={() => { setActiveClaim(item.contractAddress); void claim.prepare(item); }}
                    >
                      {claim.busy
                        ? t[
                            claim.stage === "idle"
                              ? "checking"
                              : claim.stage === "checking"
                                ? "checking"
                                : claim.stage === "signature"
                                  ? "signature"
                                  : "pending"
                          ]
                        : data && data.claimable === 0n
                          ? data.locked === 0n && data.total > 0n
                            ? t.complete
                            : t.lockState
                          : t.claim}
                    </button>
                    {(activeClaim === item.contractAddress || claim.pendingContract === item.contractAddress) && (
                      <ClaimProgress lang={lang} stage={claim.stage} review={!!claim.review} hash={claim.hash}
                        received={claim.received !== undefined ? amount(claim.received) : undefined}
                        error={claim.error ? localError(claim.error, t) : undefined} />
                    )}
                    <Schedule
                      key={`${item.id}-${zone}`}
                      item={item}
                      wallet={address!}
                      zone={zone}
                      lang={lang}
                      t={t}
                      enabled={
                        verified && correctChain && !!data && !query.isError
                      }
                    />
                    <a
                      className="explorer-link"
                      href={explorer(item.contractAddress)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.view}
                      <span>{short(item.contractAddress)}</span>
                    </a>
                  </article>
                );
              })}
              {!activeClaim && !claim.pendingContract && <div aria-live="polite">
                {!!claim.error && (
                  <div className="notice warning" role="alert">
                    {localError(claim.error, t)}
                  </div>
                )}
                {claim.stage === "success" && (
                  <div className="notice success">
                    <div>
                      {t.success}
                      {claim.received !== undefined && (
                        <strong>{amount(claim.received)} GOTCAR</strong>
                      )}
                    </div>
                  </div>
                )}
                {claim.hash && (
                  <a
                    className="transaction-link"
                    href={`https://bscscan.com/tx/${claim.hash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t.view}: {short(claim.hash)}
                  </a>
                )}
              </div>}
              <button
                className="advanced-toggle"
                aria-expanded={advanced}
                onClick={() => setAdvanced(!advanced)}
              >
                {t.advanced}
              </button>
              {advanced && (
                <form
                  className="advanced"
                  onSubmit={(event) => {
                    event.preventDefault();
                    lookup();
                  }}
                >
                  <label htmlFor="contract-address">{t.address}</label>
                  <div className="input-row">
                    <input
                      id="contract-address"
                      placeholder="0x…"
                      value={input}
                      onChange={(event) => {
                        setInput(event.target.value.trim());
                        setLookupMessage(undefined);
                      }}
                    />
                    <button type="submit" className="secondary">
                      {t.lookup}
                    </button>
                  </div>
                  {lookupMessage && <p role="status">{t[lookupMessage]}</p>}
                </form>
              )}
            </>
          )}
          <div className="guide-fee">
            <strong>{t.guideFeeTitle}</strong>
            <p>{t.guideFeeBody}</p>
          </div>
        </section>
        {setupIncomplete && (
          <p className="setup-note">
            {t.setup} · {t.setupDetail}
          </p>
        )}
        </div>
        <ClaimGuide t={t} />
        </div>
      </main>
      <footer>
        <span>© {new Date().getFullYear()} GOTCAR</span>
        <nav aria-label="Links">
          {website && (
            <a href={website} target="_blank" rel="noreferrer">
              {t.website}
            </a>
          )}
          {support && (
            <a href={support} target="_blank" rel="noreferrer">
              {t.support}
            </a>
          )}
          <a href="https://bscscan.com" target="_blank" rel="noreferrer">
            BscScan
          </a>
        </nav>
      </footer>
      <dialog
        ref={modalRef}
        onCancel={closeModal}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeModal();
        }}
        aria-labelledby="modal-title"
      >
        <div className="modal-header">
          <h2 id="modal-title">{claim.review ? t.review : t.choose}</h2>
          <button
            className="icon-button"
            onClick={closeModal}
            aria-label={t.close}
          >
            {t.close}
          </button>
        </div>
        {claim.review ? (
          <div className="review">
            <strong>
              {amount(
                claim.review.snapshot.claimable,
                claim.review.snapshot.decimals,
              )}{" "}
              GOTCAR
            </strong>
            <dl>
              <dt>{t.recipient}</dt>
              <dd>{claim.review.account}</dd>
              <dt>{t.contract}</dt>
              <dd>{claim.review.item.contractAddress}</dd>
              <dt>{t.estimatedGas}</dt>
              <dd>{t.sponsoredFee}</dd>
            </dl>
            <button className="primary" onClick={() => void claim.submit()}>
              {t.sponsoredConfirm}
            </button>
            <button className="text-button" onClick={closeModal}>
              {t.cancel}
            </button>
          </div>
        ) : (
          <div className="wallet-options">
            <WalletQr lang={lang} />
            {connectors.map((connector) => (
              <button
                className="wallet-option"
                key={connector.uid}
                disabled={connect.isPending}
                onClick={() => connect.mutate({ connector })}
              >
                <span>
                  {connector.id === "injected"
                    ? "MetaMask / Browser wallet"
                    : connector.name}
                </span>
              </button>
            ))}
            <p>{t.walletMissing}</p>
            {!import.meta.env.VITE_WALLETCONNECT_PROJECT_ID && (
              <p>{t.mobileSetup}</p>
            )}
            {connect.error && (
              <p className="error" role="alert">
                {localError(connect.error, t)}
              </p>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
