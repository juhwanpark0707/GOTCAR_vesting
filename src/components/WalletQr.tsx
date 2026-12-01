import { messages, type Language } from "../i18n";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getUri, subscribeUri } from "../walletConnect";
export default function WalletQr({ lang }: { lang: Language }) {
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
        {messages[lang].walletQr}
      </p>
    </div>
  ) : null;
}
