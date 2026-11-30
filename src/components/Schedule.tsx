import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatUnits, type Address } from "viem";
import type { Allocation } from "../config/vestingContracts";
import { readAtTime } from "../contracts/adapters/ozV5";
import { formatTime, wallTime, wallTimeToUnix } from "../time";
import { localError, type Language, type Text } from "../i18n";

export default function Schedule({
  item,
  wallet,
  zone,
  lang,
  t,
  enabled,
}: {
  item: Allocation;
  wallet: Address;
  zone: string;
  lang: Language;
  t: Text;
  enabled: boolean;
}) {
  const [input, setInput] = useState(() =>
    wallTime(Date.now() + 86_400_000, zone),
  );
  const [selected, setSelected] = useState<bigint>();
  const [validation, setValidation] = useState<
    "timeInvalid" | "timeAmbiguous"
  >();
  const query = useQuery({
    queryKey: [
      "vesting-at-time",
      item.contractAddress,
      wallet,
      zone,
      selected?.toString(),
    ],
    queryFn: () => readAtTime(item, wallet, selected!),
    enabled: enabled && selected !== undefined,
    staleTime: 0,
    retry: false,
  });
  const units = (amount: bigint, decimals: number) =>
    formatUnits(amount, decimals);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    setValidation(undefined);
    try {
      const timestamp = wallTimeToUnix(input, zone);
      if (timestamp * 1000n <= BigInt(Date.now()))
        throw new Error("invalid-time");
      if (selected === timestamp) void query.refetch();
      else setSelected(timestamp);
    } catch (error) {
      setSelected(undefined);
      setValidation(
        /ambiguous|nonexistent/.test(String(error))
          ? "timeAmbiguous"
          : "timeInvalid",
      );
    }
  }
  return (
    <details className="schedule">
      <summary>{t.schedule}</summary>
      <form onSubmit={submit}>
        <label htmlFor={`time-${item.id}`}>
          {t.previewTime} · {zone}
        </label>
        <input
          id={`time-${item.id}`}
          type="datetime-local"
          step="1"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setSelected(undefined);
            setValidation(undefined);
          }}
          disabled={!enabled}
        />
        <button
          className="secondary"
          type="submit"
          disabled={!enabled || query.isFetching}
        >
          {query.isFetching ? t.loading : t.preview}
        </button>
      </form>
      {!enabled && <p>{t.setupDetail}</p>}
      {validation && <p role="alert">{t[validation]}</p>}
      {query.isError && (
        <p role="alert">
          {String(query.error).includes("future-time-required")
            ? t.timeInvalid
            : localError(query.error, t)}
        </p>
      )}
      {enabled && !query.isFetching && !query.isError && query.data && (
        <div className="time-result" role="status">
          <small>{formatTime(query.data.timestamp, zone, lang)}</small>
          <span>{t.atTime}</span>
          <strong>
            {units(query.data.available, query.data.decimals)} GOTCAR
          </strong>
          <small>
            {t.vested}: {units(query.data.vested, query.data.decimals)} GOTCAR
          </small>
          <p>{t.projected}</p>
          <small>
            {t.block} {query.data.blockNumber.toString()}
          </small>
        </div>
      )}
    </details>
  );
}
