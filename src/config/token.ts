import { isAddress, isAddressEqual, type Address } from "viem";
export const officialTokenAddress: Address =
  "0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975";
export const tokenRuntimeCodeHash =
  "0xb2d87e309fe5ed223def0daa1261f03fc46082aa277885e10ffb8b3b03cee8f8";
const value = import.meta.env.VITE_GOTCAR_TOKEN_ADDRESS || officialTokenAddress;
export const tokenAddress: Address | undefined =
  isAddress(value, { strict: false }) &&
  isAddressEqual(value as Address, officialTokenAddress)
    ? (value as Address)
    : undefined;
export function safeUrl(value?: string) {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
export const website = safeUrl(import.meta.env.VITE_OFFICIAL_WEBSITE_URL);
export const support = safeUrl(import.meta.env.VITE_OFFICIAL_SUPPORT_URL);
