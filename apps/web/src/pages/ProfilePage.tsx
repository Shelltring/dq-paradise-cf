import { useState } from 'react';
import type { BackupPayload, ThemePreference } from '@tuanzi/shared';
import { WarmQuote } from '../components/profile/WarmQuote';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { Toast } from '../components/ui/Toast';
import { ApiError, apiClient } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getLastSnapshotAt } from '../lib/cacheScope';
import { useOnlineStatus } from '../lib/offline';
import { useTheme } from '../lib/theme';

const themeOptions: Array<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '清泉自然' },
  { value: 'dark', label: '夜间森林' },
];

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const theme = useTheme();
  const online = useOnlineStatus();
  const [toast, setToast] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const downloadBackup = async () => {
    setDownloading(true);
    try {
      const payload = await apiClient.get<BackupPayload>('/api/backup');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `tuanzi-backup-${payload.exportedAt.slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setToast(online ? '备份已下载，请妥善保管' : '已下载缓存快照，可能不是最新数据');
    } catch (error) {
      setToast(error instanceof ApiError ? error.message : '备份下载失败');
    } finally {
      setDownloading(false);
    }
  };

  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <p className="section-heading__eyebrow">PROFILE · 我的</p>
          <h1>{user.nickname}，这本团子账由我们一起照看。</h1>
        </div>
      </header>

      <section className="profile-card">
        <img src="/icons/onigiri.svg" alt="" />
        <div>
          <strong>{user.nickname}</strong>
          <p>共享账本成员 · {online ? '在线同步中' : '离线只读'}</p>
          <small>最近快照：{online ? '在线实时数据' : (getLastSnapshotAt() ?? '设备缓存快照')}</small>
        </div>
      </section>

      <WarmQuote />

      <section className="stats-section">
        <div className="section-heading">
          <div>
            <p className="section-heading__eyebrow">THEME · 主题</p>
            <h2>选一个舒服的光线</h2>
          </div>
        </div>
        <div className="theme-options" role="group" aria-label="主题偏好">
          {themeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={theme.preference === option.value}
              onClick={() => theme.setPreference(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="stats-section">
        <div className="section-heading">
          <div>
            <p className="section-heading__eyebrow">DATA · 数据</p>
            <h2>把账本握在自己手里</h2>
          </div>
        </div>
        <p className="muted-copy">JSON 备份包含两位成员、类型和全部账单，请勿公开分享。</p>
        <Button type="button" onClick={() => { void downloadBackup(); }} disabled={downloading}>
          {downloading ? '正在准备备份…' : '下载 JSON 备份'}
        </Button>
      </section>

      <section className="stats-section">
        <div className="section-heading">
          <div>
            <p className="section-heading__eyebrow">SESSION · 会话</p>
            <h2>离开时记得关好门</h2>
          </div>
        </div>
        <Button type="button" variant="secondary" onClick={() => { void logout(); }}>退出登录</Button>
      </section>

      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
