import type { Text } from '../i18n';

export default function ClaimGuide({ t }: { t: Text }) {
  const steps = [
    { title: t.guideConnectTitle, body: t.guideConnectBody },
    { title: t.guideReviewTitle, body: t.guideReviewBody },
    { title: t.guideClaimTitle, body: t.guideClaimBody },
  ];
  return (
    <aside className="claim-guide" aria-labelledby="claim-guide-title">
      <div className="guide-heading">
        <span className="guide-eyebrow">{t.guideEyebrow}</span>
        <h2 id="claim-guide-title">{t.guideTitle}</h2>
      </div>
      <ol className="guide-steps">
        {steps.map(({ title, body }, index) => (
          <li key={title}>
            <span className="guide-step-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <div><h3>{title}</h3><p>{body}</p></div>
          </li>
        ))}
      </ol>
      <div className="guide-fee">
        <div><strong>{t.guideFeeTitle}</strong><p>{t.guideFeeBody}</p></div>
      </div>
      <div className="guide-warning">
        <h3>{t.guideWarningTitle}</h3>
        <p>{t.guideWarningBody}</p>
        <code>gotcar-claim-portal.vercel.app</code>
        <p className="guide-warning-stop">{t.guideWarningStop}</p>
        <a href="https://support.metamask.com/configure/wallet/security-alerts/" target="_blank" rel="noreferrer">
          {t.guideWarningLink}
        </a>
      </div>
    </aside>
  );
}
