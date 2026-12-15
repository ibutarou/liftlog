'use client';

import {
  TabBalanceIcon,
  TabGrowthIcon,
  TabHistoryIcon,
  TabRecordIcon,
} from '@/components/icons/UiIcons';
import type { TabId } from '@/types/workout';

interface MobileBottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  inert?: boolean;
}

const MOBILE_NAV_ITEMS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'record', label: '記録' },
  { id: 'growth', label: '成長' },
  { id: 'balance', label: 'バランス' },
  { id: 'history', label: '履歴' },
];

function renderIcon(tab: TabId) {
  if (tab === 'record') return <TabRecordIcon />;
  if (tab === 'growth') return <TabGrowthIcon />;
  if (tab === 'balance') return <TabBalanceIcon />;
  return <TabHistoryIcon />;
}

export function MobileBottomNav({ activeTab, onSelectTab, inert = false }: MobileBottomNavProps) {
  return (
    <nav
      className="mobile-bottom-nav"
      aria-label="モバイルナビゲーション"
      aria-hidden={inert ? true : undefined}
      {...(inert ? { inert: true as unknown as boolean } : {})}
    >
      {MOBILE_NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`mobile-tab${activeTab === item.id ? ' is-active' : ''}`}
          data-tab={item.id}
          aria-current={activeTab === item.id ? 'page' : undefined}
          onClick={() => onSelectTab(item.id)}
        >
          <span className="mobile-tab-icon" aria-hidden="true">
            {renderIcon(item.id)}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
