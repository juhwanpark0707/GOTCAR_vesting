import { useEffect, useState, useSyncExternalStore } from "react";
import { getUri, subscribeUri } from "../walletConnect";
export default function WalletQr({ lang }: { lang: "ko" | "en" }) {
  const uri = useSyncExternalStore(subscribeUri, getUri);
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    setSrc("");
    if (uri)
      void import("qrcode")
        .then((qr) => qr.toDataURL(uri, { margin: 2, width: 280 }))
        .then((value) => {
          if (active) setSrc(value);
        });
    return () => {
      active = false;
    };
  }, [uri]);
  return uri ? (
    <div className="wallet-qr">
      {src && <img src={src} width="240" height="240" alt="WalletConnect QR" />}
      <p>
        {lang === "ko"
          ? "지갑 앱으로 QR 코드를 스캔하세요. 휴대폰에서는 지갑 앱의 브라우저에서도 연결할 수 있습니다."
          : "Scan with your wallet app. On mobile, you can also open this portal in your wallet’s browser."}
      </p>
    </div>
  ) : null;
}
