import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { TextInput } from '../components/ui/Field';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      if (location.pathname === '/' || location.pathname === '/login') {
        navigate('/bills', { replace: true });
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '登录失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-card">
        <img src="/icons/onigiri.svg" alt="" />
        <p className="section-heading__eyebrow">TUANZI LEDGER · 团子记账</p>
        <h1>欢迎回到两个人的小账本。</h1>
        <p className="muted-copy">请使用已绑定的邮箱和密码登录。</p>
        <form className="bill-form" onSubmit={submit}>
          <TextInput
            label="邮箱"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <TextInput
            label="密码"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <Button type="submit" disabled={busy}>{busy ? '正在登录…' : '登录'}</Button>
        </form>
        <small>会话 7 天有效。登录失败会触发限流保护。</small>
      </section>
    </main>
  );
}
