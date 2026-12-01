import { IconWallet, IconCoins, IconSignature, IconCheck, IconShieldCheck, IconAlertTriangle, IconArrowUpRight } from '@tabler/icons-react';
import type { Text } from '../i18n';

export default function ClaimGuide({ t }: { t: Text }) {
  const steps = [
    { title: t.guideConnectTitle, body: t.guideConnectBody, icon: IconWallet, art: 'wallet' },
    { title: t.guideReviewTitle, body: t.guideReviewBody, icon: IconCoins, art: 'balance' },
    { title: t.guideClaimTitle, body: t.guideClaimBody, icon: IconSignature, art: 'sign' },
  ];
  return (
    <aside className="claim-guide" aria-labelledby="claim-guide-title">
      <div className="guide-heading">
        <span className="guide-eyebrow">{t.guideEyebrow}</span>
        <h2 id="claim-guide-title">{t.guideTitle}</h2>
      </div>
      <ol className="guide-steps">
        {steps.map(({ title, body, icon: Icon, art }, index) => (
          <li key={art}>
            <div className={`guide-art guide-art-${art}`} aria-hidden="true">
              <span className="guide-step-number">{index + 1}</span>
              <div className="guide-mini-card">
                <Icon size={25} stroke={1.5} />
                <span className="guide-mini-line" />
                <span className="guide-mini-line short" />
              </div>
              {art === 'sign' && <span className="guide-mini-check"><IconCheck size={12} stroke={2.5} /></span>}
              {art === 'wallet' && <span className="guide-mini-network" />}
            </div>
            <div><h3>{title}</h3><p>{body}</p></div>
          </li>
        ))}
      </ol>
      <div className="guide-fee">
        <IconShieldCheck size={23} stroke={1.5} aria-hidden="true" />
        <div><strong>{t.guideFeeTitle}</strong><p>{t.guideFeeBody}</p></div>
      </div>
      <div className="guide-warning">
        <h3><IconAlertTriangle size={17} stroke={1.7} aria-hidden="true" />{t.guideWarningTitle}</h3>
        <p>{t.guideWarningBody}</p>
        <code>gotcar-claim-portal.vercel.app</code>
        <p className="guide-warning-stop">{t.guideWarningStop}</p>
        <a href="https://support.metamask.com/configure/wallet/security-alerts/" target="_blank" rel="noreferrer">
          {t.guideWarningLink}<IconArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
