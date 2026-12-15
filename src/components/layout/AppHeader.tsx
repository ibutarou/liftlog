'use client';

import type { CSSProperties } from 'react';
import { BrandLogoIcon, MoonIcon, SettingsIcon, SunIcon } from '@/components/icons/UiIcons';
import type { TabId, ThemeMode } from '@/types/workout';

interface AppHeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  usingSampleData: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  settingsModalOpen: boolean;
  settingsBtnRef: React.RefObject<HTMLButtonElement | null>;
  onOpenSettings: () => void;
  inert?: boolean;
}

const DESKTOP_NAV_ITEMS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'record', label: '記録' },
  { id: 'growth', label: '成長グラフ' },
  { id: 'balance', label: '部位バランス' },
  { id: 'history', label: '履歴' },
];

export function AppHeader({
  activeTab,
  onSelectTab,
  usingSampleData,
  theme,
  onToggleTheme,
  settingsModalOpen,
  settingsBtnRef,
  onOpenSettings,
  inert = false,
}: AppHeaderProps) {
  const isDark = theme === 'dark';

  return (
    <header
      className="app-header"
      aria-hidden={inert ? true : undefined}
      {...(inert ? { inert: true as unknown as boolean } : {})}
      style={{ '--brand-align': 'center' } as CSSProperties}
    >
      <div className="header-inner">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">
            <BrandLogoIcon />
          </span>
          <div>
            <span className="brand-name">マチョめも</span>
            <span className="brand-sub">筋トレ記録・成長・部位バランス</span>
          </div>
        </div>

        <nav className="desktop-nav" aria-label="メインナビゲーション">
          {DESKTOP_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-tab${activeTab === item.id ? ' is-active' : ''}`}
              data-tab={item.id}
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <span id="sampleDataBadge" className="sample-badge" hidden={!usingSampleData}>
            チュートリアル用サンプル
          </span>
          <button
            ref={settingsBtnRef}
            type="button"
            id="openSettingsModalBtn"
            className="header-settings-btn"
            aria-haspopup="dialog"
            aria-expanded={settingsModalOpen}
            aria-controls="settingsModal"
            aria-label="設定とデータ管理を開く"
            title="設定・データ管理"
            onClick={onOpenSettings}
          >
            <span className="header-settings-icon" aria-hidden="true">
              <SettingsIcon />
            </span>
            <span className="header-settings-label">設定</span>
          </button>
          <button
            type="button"
            id="themeToggleBtn"
            className="theme-toggle-btn"
            aria-pressed={isDark}
            aria-label={isDark ? 'ライトテーマに切り替え' : 'ダークテーマに切り替え'}
            title="テーマを切り替え"
            onClick={onToggleTheme}
          >
            <span className="theme-toggle-icon" aria-hidden="true">
              {isDark ? <SunIcon /> : <MoonIcon />}
            </span>
            <span className="theme-toggle-label">{isDark ? 'ライト' : 'ダーク'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
