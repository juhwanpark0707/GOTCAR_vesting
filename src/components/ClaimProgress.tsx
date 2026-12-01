import { useEffect, useState } from "react";
import type { Language } from "../i18n";

const copy = {
  en: {
    label: 'Claim progress', steps: ['Check', 'Review', 'Sign', 'Process', 'Done'],
    checking: 'Checking claim details', checkingBody: 'We’re checking your wallet and available tokens. Please wait.',
    review: 'Review your claim', reviewBody: 'Check the amount and receiving wallet in the confirmation window, then continue.',
    signature: 'Waiting for your signature', signatureBody: 'Open your wallet and sign the claim request. Signing is free.',
    submitting: 'Submitting your request', submittingBody: 'Your request is signed. Waiting for transaction details.',
    pending: 'Transaction sent', pendingBody: 'Waiting for confirmation on BNB Smart Chain. Please don’t submit another request.',
    success: 'GOTCAR received', successBody: 'The transfer to your receiving wallet is confirmed.',
    error: 'Claim not completed', slow: 'Still waiting for a response. You don’t need to click again.', link: 'View transaction on BscScan',
  },
  ko: {
    label: '수령 진행 상황', steps: ['확인', '검토', '서명', '처리', '완료'],
    checking: '수령 정보를 확인하고 있습니다', checkingBody: '연결된 지갑과 받을 수량을 확인하고 있습니다. 잠시만 기다려주세요.',
    review: '수령 내용을 확인해주세요', reviewBody: '확인창에서 수량과 받는 지갑을 확인한 뒤 계속 진행해주세요.',
    signature: '지갑에서 서명해주세요', signatureBody: '지갑 앱이나 확장 프로그램을 열어 수령 요청에 서명해주세요. 서명에는 BNB가 들지 않습니다.',
    submitting: '수령 요청을 보내고 있습니다', submittingBody: '서명이 완료됐습니다. 거래 전송 상태를 확인하고 있습니다.',
    pending: '거래가 전송됐습니다', pendingBody: 'BNB Smart Chain에서 거래가 확정되기를 기다리고 있습니다. 수령 요청을 다시 누르지 않아도 됩니다.',
    success: 'GOTCAR를 받았습니다', successBody: '받는 지갑으로 토큰이 전송된 것을 확인했습니다.',
    error: '수령 요청을 완료하지 못했습니다', slow: '응답을 기다리고 있습니다. 버튼을 다시 누르지 않아도 됩니다.', link: 'BscScan에서 거래 확인',
  },
  'zh-TW': {
    label: '領取進度', steps: ['檢查', '確認', '簽署', '處理', '完成'],
    checking: '正在檢查領取資料', checkingBody: '正在確認錢包與可領取數量，請稍候。',
    review: '請確認領取內容', reviewBody: '請在確認視窗核對數量與收款錢包，再繼續。',
    signature: '請在錢包中簽署', signatureBody: '請開啟錢包 App 或擴充功能，簽署領取請求。簽署無需 BNB。',
    submitting: '正在送出領取請求', submittingBody: '已完成簽署，正在確認交易傳送狀態，請稍候。',
    pending: '交易已送出', pendingBody: '正在等待 BNB Smart Chain 確認，無需重複送出請求。',
    success: '已收到 GOTCAR', successBody: '已確認代幣轉入您的收款錢包。',
    error: '尚未完成領取', slow: '仍在等待回應，無需再次點擊。', link: '在 BscScan 查看交易',
  },
  'zh-CN': {
    label: '领取进度', steps: ['检查', '确认', '签署', '处理', '完成'],
    checking: '正在检查领取信息', checkingBody: '正在确认钱包与可领取数量，请稍候。',
    review: '请确认领取内容', reviewBody: '请在确认窗口核对数量与收款钱包，再继续。',
    signature: '请在钱包中签署', signatureBody: '请打开钱包 App 或扩展程序，签署领取请求。签署无需 BNB。',
    submitting: '正在发送领取请求', submittingBody: '已完成签署，正在确认交易发送状态，请稍候。',
    pending: '交易已发送', pendingBody: '正在等待 BNB Smart Chain 确认，无需重复提交请求。',
    success: '已收到 GOTCAR', successBody: '已确认代币转入您的收款钱包。',
    error: '领取未完成', slow: '仍在等待响应，无需再次点击。', link: '在 BscScan 查看交易',
  },
  ja: {
    label: '受取状況', steps: ['確認', '内容確認', '署名', '処理', '完了'],
    checking: '受取情報を確認しています', checkingBody: 'ウォレットと受取可能な数量を確認しています。そのままお待ちください。',
    review: '受取内容をご確認ください', reviewBody: '確認画面で数量と受取先を確認し、次へ進んでください。',
    signature: 'ウォレットで署名してください', signatureBody: 'ウォレットアプリまたは拡張機能で受取リクエストに署名してください。署名にBNBはかかりません。',
    submitting: '受取リクエストを送信しています', submittingBody: '署名が完了しました。取引の送信状況を確認しています。',
    pending: '取引を送信しました', pendingBody: 'BNB Smart Chainでの確定を待っています。再度リクエストする必要はありません。',
    success: 'GOTCARを受け取りました', successBody: '受取先ウォレットへのトークンの転送を確認しました。',
    error: '受取を完了できませんでした', slow: '応答を待っています。もう一度押す必要はありません。', link: 'BscScanで取引を確認',
  },
};
export type ClaimProgressProps = {
  lang: Language;
  stage: 'idle' | 'checking' | 'signature' | 'pending' | 'success' | 'error';
  review?: boolean;
  hash?: string;
  received?: string;
  error?: string;
};
export default function ClaimProgress({ lang, stage, review, hash, received, error }: ClaimProgressProps) {
  const t = copy[lang];
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!['checking', 'signature', 'pending'].includes(stage)) return;
    const timer = setTimeout(() => setSlow(true), 20000);
    return () => clearTimeout(timer);
  }, [stage, hash]);
  if (stage === 'idle' && !review) return null;
  const state = review ? 'review' : stage === 'pending' && !hash ? 'submitting' : stage;
  const index = review ? 1 : ({ checking: 0, signature: 2, pending: 3, success: 4, error: -1, idle: -1 })[stage];
  const title = state === 'idle' ? '' : t[state];
  const body = state === 'error' ? error : state === 'idle' ? '' : t[`${state}Body`];
  return (
    <section className={`claim-progress ${stage === 'error' ? 'has-error' : ''}`} aria-label={t.label}>
      <div className="claim-progress-label">{t.label}</div>
      <ol className="claim-progress-steps" aria-label={t.label}>
        {t.steps.map((step, i) => <li key={i} className={i < index || stage === 'success' ? 'done' : i === index ? 'current' : ''} aria-current={i === index ? 'step' : undefined}><span>{String(i + 1).padStart(2, '0')}</span>{step}</li>)}
      </ol>
      <div role={stage === 'error' ? 'alert' : 'status'} aria-live="polite" aria-atomic="true">
        <h3>{title}</h3>
        <p>{body}</p>
        {stage === 'success' && received && <strong className="claim-received">{received} GOTCAR</strong>}
        {slow && stage !== 'error' && <p className="claim-slow">{t.slow}</p>}
      </div>
      {hash && <a className="transaction-link" href={`https://bscscan.com/tx/${hash}`} target="_blank" rel="noreferrer">{t.link}</a>}
    </section>
  );
}
