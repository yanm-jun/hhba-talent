import type { ChangeEvent } from 'react';
import '../styles/account-agreement-consent.css';

type Props = {
  mode: 'login' | 'register';
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** One explicit, unchecked-by-default agreement for each authentication mode. */
export function AccountAgreementConsent({ mode, checked, onChange }: Props) {
  const id = 'hhba-auth-agreement';
  return (
    <div className="hhba-account-consent">
      <input
        id={id}
        type="checkbox"
        name="accountAgreement"
        required
        checked={checked}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.checked)}
        aria-describedby="hhba-auth-agreement-text"
      />
      <div id="hhba-auth-agreement-text" className="hhba-account-consent-copy">
        <label htmlFor={id}>我已阅读并同意</label>
        <a href="/terms" target="_blank" rel="noopener noreferrer">《用户服务协议》</a>
        与
        <a href="/privacy" target="_blank" rel="noopener noreferrer">《隐私政策》</a>
        {mode === 'login'
          ? '，并了解平台为完成登录及账户安全验证所必需的信息处理规则。'
          : '，并同意汇方职场按照相关约定处理注册及账户管理所必需的个人信息。'}
      </div>
    </div>
  );
}
