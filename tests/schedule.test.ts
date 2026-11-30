// @vitest-environment jsdom
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const read = vi.hoisted(() => vi.fn());
vi.mock("../src/contracts/adapters/ozV5", () => ({ readAtTime: read }));
import Schedule from "../src/components/Schedule";
import { messages } from "../src/i18n";
import { vestingContracts } from "../src/config/vestingContracts";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("reads the exact selected Korean timestamp and shows the contract result", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const timestamp = BigInt(Date.parse("2090-11-29T00:00:00Z") / 1000);
  read.mockResolvedValue({
    timestamp,
    available: 3000000n,
    vested: 4000000n,
    decimals: 0,
    blockNumber: 123n,
  });
  render(
    React.createElement(
      QueryClientProvider,
      { client },
      React.createElement(Schedule, {
        item: vestingContracts[0],
        wallet: vestingContracts[0].beneficiary,
        zone: "Asia/Seoul",
        lang: "ko",
        t: messages.ko,
        enabled: true,
      }),
    ),
  );
  fireEvent.click(screen.getByText("수령 일정 확인"));
  fireEvent.change(screen.getByLabelText("조회할 날짜·시각 · Asia/Seoul"), {
    target: { value: "2090-11-29T09:00:00" },
  });
  fireEvent.click(screen.getByRole("button", { name: "해당 시각 수량 조회" }));
  await waitFor(() =>
    expect(read).toHaveBeenCalledWith(
      vestingContracts[0],
      vestingContracts[0].beneficiary,
      timestamp,
    ),
  );
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("3000000 GOTCAR"),
  );
  expect(screen.getByRole("status").textContent).toContain(
    "예약 수령은 실행되지 않습니다.",
  );
  client.clear();
});
it("does not query an unverified contract", () => {
  const client = new QueryClient();
  render(
    React.createElement(
      QueryClientProvider,
      { client },
      React.createElement(Schedule, {
        item: vestingContracts[0],
        wallet: vestingContracts[0].beneficiary,
        zone: "UTC",
        lang: "en",
        t: messages.en,
        enabled: false,
      }),
    ),
  );
  expect(
    (
      screen.getByRole("button", {
        name: "Check amount at this time",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(read).not.toHaveBeenCalled();
  client.clear();
});
