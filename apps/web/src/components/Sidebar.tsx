import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createHistorySheetController, useSheetDismissal, useVirtualKeyboardOpen } from '../lib/mobileShell';

export interface SidebarProps {
  currentView: string;
  onChangeView: (view: string) => void;
  userName: string;
  onSignOut: () => void;
  /** Unpaid invoices other businesses sent me; shown as a pill on Inbox. */
  inboxCount?: number;
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

// Same mark as the landing page wordmark.
function TramMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" {...stroke}>
      <path d="M14 3v3M11 6h6" />
      <rect x="5" y="7" width="18" height="14" rx="3" />
      <path d="M5 15h18" />
      <rect x="8" y="10" width="3.5" height="3" fill="currentColor" stroke="none" />
      <rect x="12.25" y="10" width="3.5" height="3" fill="currentColor" stroke="none" />
      <rect x="16.5" y="10" width="3.5" height="3" fill="currentColor" stroke="none" />
      <circle cx="10" cy="23" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="18" cy="23" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

// A calm, static crop of the landing hero: the same sky, clouds, hills and
// road, composed for the sidebar's tall, narrow canvas.
function SidebarScene() {
  return (
    <svg
      className="sidebar-scene"
      viewBox="0 0 260 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="sidebar-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f1e9a" />
          <stop offset="0.62" stopColor="#1a2fb8" />
          <stop offset="1" stopColor="#2342cc" />
        </linearGradient>
        <radialGradient id="sidebar-sun">
          <stop offset="0" stopColor="#f8e8c6" stopOpacity="0.92" />
          <stop offset="0.34" stopColor="#f3d9a6" stopOpacity="0.42" />
          <stop offset="1" stopColor="#f3d9a6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sidebar-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9cf9d" />
          <stop offset="1" stopColor="#f6e4be" />
        </linearGradient>
      </defs>

      <rect data-scene-layer="sky" width="260" height="900" fill="url(#sidebar-sky)" />
      <circle cx="218" cy="125" r="95" fill="url(#sidebar-sun)" />
      <circle cx="218" cy="125" r="25" fill="#f8e8c6" opacity="0.92" />

      <g data-scene-layer="clouds" fill="#f6e4be" opacity="0.78">
        <circle cx="18" cy="310" r="34" />
        <circle cx="55" cy="290" r="52" />
        <circle cx="103" cy="312" r="39" />
        <rect x="-15" y="310" width="142" height="34" />
        <circle cx="214" cy="395" r="44" />
        <circle cx="256" cy="375" r="60" />
        <rect x="170" y="394" width="110" height="36" />
      </g>

      <g data-scene-layer="hills">
        <path d="M0 465 C50 440 104 468 154 448 S225 438 260 456 L260 660 L0 660Z" fill="#2e4fd9" />
        <path d="M0 515 C72 478 132 520 198 486 S242 488 260 492 L260 680 L0 680Z" fill="#1d3bb8" />
        <path d="M0 570 C74 530 132 558 194 612 L194 735 L0 735Z" fill="#d4581c" />
        <path d="M150 585 C202 545 232 550 260 565 L260 720 L150 720Z" fill="#cf521a" />
        <path d="M0 665 C72 614 150 646 208 624 S244 616 260 622 L260 900 L0 900Z" fill="#1b5233" />
        <path d="M0 790 C72 748 126 770 176 840 L176 900 L0 900Z" fill="#134126" />
      </g>

      <path
        data-scene-layer="road"
        d="M143 900 C127 838 132 790 157 741 C168 720 171 695 165 663 L178 659 C188 699 185 729 172 754 C148 802 151 850 180 900Z"
        fill="url(#sidebar-road)"
      />
      <path d="M164 666 C169 700 166 727 157 746" fill="none" stroke="#12173f" strokeWidth="2" strokeDasharray="7 8" opacity="0.2" />

    </svg>
  );
}

/** Creating, editing, viewing and the received side all live under Invoices. */
export const navViewFor = (view: string) => (['create', 'edit', 'view', 'inbox'].includes(view) ? 'history' : view);

export const Sidebar: React.FC<SidebarProps> = ({ currentView: routeView, onChangeView, userName, onSignOut, inboxCount = 0 }) => {
  const currentView = navViewFor(routeView);
  const [isDesktopCollapsed, setIsCollapsed] = useState(false);
  const isCollapsed = isDesktopCollapsed;
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const pickView = (view: string) => {
    onChangeView(view);
  };

  useEffect(() => {
    if (!isUserMenuOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) setIsUserMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsUserMenuOpen(false);
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isUserMenuOpen]);

  const menuItems = [
    {
      id: 'list',
      label: 'Dashboard',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      id: 'customers',
      label: 'Customers',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: 'recurring',
      label: 'Recurring',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
      ),
    },
    {
      id: 'history',
      label: 'Invoices',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <path d="M3 3v5h5" />
          <path d="M3.05 13a9 9 0 1 0 .5-4.5L3 8" />
          <path d="M12 7v5l3 3" />
        </svg>
      ),
    },
    {
      id: 'analytics',
      label: 'Analytics',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  return (
    <aside id="app-sidebar" className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <div className="logo-container">
          <TramMark />
          {!isCollapsed && <span className="logo-text">Scaly</span>}
        </div>
        <button
          className="collapse-toggle"
          onClick={() => setIsCollapsed(!isDesktopCollapsed)}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2}><polyline points="9 18 15 12 9 6" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2}><polyline points="15 18 9 12 15 6" /></svg>
          )}
        </button>
      </div>

      <nav className="sidebar-nav">
        {menuItems.filter(item => item.id !== 'settings').map((item) => (
          <button
            key={item.id}
            onClick={() => pickView(item.id)}
            className={`nav-item ${currentView === item.id ? 'active' : ''}`}
            title={isCollapsed ? item.label : undefined}
            aria-current={currentView === item.id ? "page" : undefined}
          >
            <span className="nav-icon">{item.icon}</span>
            {!isCollapsed && <span className="nav-label">{item.label}</span>}
            {item.id === 'history' && inboxCount > 0 && (
              <span className="nav-count" aria-label={`${inboxCount} unpaid`}>{inboxCount}</span>
            )}
          </button>
        ))}

      </nav>

      <SidebarScene />

      <div className="sidebar-footer" ref={accountMenuRef}>
        <div
          className={`account-menu-popover ${isUserMenuOpen ? 'account-menu-popover--open' : ''}`}
          role="menu"
          aria-hidden={!isUserMenuOpen}
        >
          <button
            type="button"
            className="account-menu-item"
            role="menuitem"
            tabIndex={isUserMenuOpen ? 0 : -1}
            onClick={() => {
              pickView('settings');
              setIsUserMenuOpen(false);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
              <circle cx="12" cy="12" r="3" />
              <path d="M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
            <span>Settings</span>
          </button>
          <Link
            to="/document"
            className="account-menu-item"
            role="menuitem"
            tabIndex={isUserMenuOpen ? 0 : -1}
            onClick={() => {
              setIsUserMenuOpen(false);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
              <path d="M4 19.5V5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 19.5z" />
              <path d="M8 7h6M8 11h6" />
            </svg>
            <span>Docs</span>
          </Link>
          <div className="account-menu-divider" />
          <button
            type="button"
            className="account-menu-item account-menu-item--danger"
            role="menuitem"
            tabIndex={isUserMenuOpen ? 0 : -1}
            onClick={() => {
              setIsUserMenuOpen(false);
              onSignOut();
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
              <path d="M10 17l5-5-5-5M15 12H3" />
              <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
            </svg>
            <span>Sign out</span>
          </button>
        </div>

        <button
          type="button"
          className={`account-menu-trigger ${currentView === 'settings' ? 'account-menu-trigger--active' : ''}`}
          aria-label="Open account menu"
          aria-haspopup="menu"
          aria-expanded={isUserMenuOpen}
          title={isCollapsed ? userName || 'Account' : undefined}
          onClick={() => setIsUserMenuOpen(open => !open)}
        >
          {isCollapsed ? (
            <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
          ) : (
            <>
              <span className="account-menu-name">{userName || 'Account'}</span>
              <svg className="account-menu-chevron" width="16" height="16" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};

/** Phone navigation: every primary destination stays within thumb reach. */
export const MobileShell: React.FC<SidebarProps> = ({ currentView, onChangeView, userName, onSignOut, inboxCount = 0 }) => {
  const navigate = useNavigate();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const firstSheetActionRef = useRef<HTMLButtonElement>(null);
  const keyboardOpen = useVirtualKeyboardOpen(true);

  const sheetControllerRef = useRef<ReturnType<typeof createHistorySheetController> | null>(null);
  if (!sheetControllerRef.current) sheetControllerRef.current = createHistorySheetController(() => setAccountOpen(false));
  const dismissAccount = useCallback((afterClose?: () => void) => {
    sheetControllerRef.current!.dismiss(window.history, afterClose);
  }, []);
  const closeFromHistory = useCallback(() => sheetControllerRef.current!.complete(), []);
  const dismissWithoutAction = useCallback(() => dismissAccount(), [dismissAccount]);
  useSheetDismissal(accountOpen, dismissWithoutAction);

  useEffect(() => {
    if (!accountOpen) return;
    window.history.pushState({ ...window.history.state, scalyMobileAccount: true }, '');
    window.addEventListener('popstate', closeFromHistory);
    const frame = requestAnimationFrame(() => firstSheetActionRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', closeFromHistory);
      accountTriggerRef.current?.focus();
    };
  }, [accountOpen, closeFromHistory]);

  const activeView = navViewFor(currentView);
  const pageLabel = currentView === 'create' || currentView === 'edit' || currentView === 'view'
    ? 'Invoice'
    : currentView === 'list' ? 'Dashboard'
      : currentView === 'inbox' ? 'Invoices'
      : currentView === 'history' ? 'Invoices'
        : currentView.charAt(0).toUpperCase() + currentView.slice(1);
  const initials = (userName || 'Account')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const tabs = [
    {
      id: 'list', label: 'Dashboard', icon: <svg viewBox="0 0 24 24" {...stroke}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></svg>,
    },
    {
      id: 'customers', label: 'Customers', icon: <svg viewBox="0 0 24 24" {...stroke}><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 6.5a3 3 0 0 1 0 5.8M17 15a5 5 0 0 1 4 4.9" /></svg>,
    },
    {
      id: 'history', label: 'Invoices', icon: <svg viewBox="0 0 24 24" {...stroke}><path d="M6 3h9l3 3v15H6z" /><path d="M15 3v4h4M9 12h6M9 16h6" /></svg>,
    },
    {
      id: 'analytics', label: 'Analytics', icon: <svg viewBox="0 0 24 24" {...stroke}><path d="M4 20V11M10 20V5M16 20v-7M22 20H2" /></svg>,
    },
  ];

  const selectView = (view: string) => {
    if (accountOpen) dismissAccount(() => onChangeView(view));
    else onChangeView(view);
  };

  return (
    <>
      <header className="mobile-topbar">
        <div className="logo-container"><TramMark /><span className="logo-text">Scaly</span></div>
        <span className="mobile-topbar-view">{pageLabel}</span>
      </header>

      <nav className={`mobile-tabbar${keyboardOpen ? ' mobile-tabbar--hidden' : ''}`} aria-label="Primary navigation">
        {tabs.map((item) => {
          const active = activeView === item.id;
          return (
            <button key={item.id} type="button" className={`mobile-tab${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => selectView(item.id)}>
              <span className="mobile-tab-icon" aria-hidden="true">{item.icon}</span>
              <span className="mobile-tab-label">{item.label}</span>
              {item.id === 'history' && inboxCount > 0 && <span className="nav-count" aria-label={`${inboxCount} unpaid`}>{inboxCount}</span>}
            </button>
          );
        })}
        <button
          ref={accountTriggerRef}
          type="button"
          className={`mobile-tab${activeView === 'settings' || activeView === 'recurring' || accountOpen ? ' active' : ''}`}
          aria-label="Open account menu"
          aria-haspopup="dialog"
          aria-expanded={accountOpen}
          aria-current={activeView === 'settings' || activeView === 'recurring' ? 'page' : undefined}
          onClick={() => accountOpen ? dismissAccount() : setAccountOpen(true)}
        >
          <span className="mobile-tab-icon mobile-tab-avatar" aria-hidden="true">{initials}</span>
          <span className="mobile-tab-label">Account</span>
        </button>
      </nav>

      <div className={`mobile-sheet-backdrop${accountOpen ? ' mobile-sheet-backdrop--open' : ''}`} aria-hidden="true" onClick={() => dismissAccount()} />
      <section className={`mobile-sheet${accountOpen ? ' mobile-sheet--open' : ''}`} role="dialog" aria-modal="true" aria-label="Account menu" aria-hidden={!accountOpen}>
        <span className="mobile-sheet-handle" aria-hidden="true" />
        <header className="mobile-sheet-head"><span className="mobile-sheet-eyebrow">Signed in as</span><strong className="mobile-sheet-name">{userName || 'Account'}</strong></header>
        <button ref={firstSheetActionRef} type="button" className={`account-menu-item${currentView === 'recurring' ? ' account-menu-item--active' : ''}`} aria-current={currentView === 'recurring' ? 'page' : undefined} tabIndex={accountOpen ? 0 : -1} onClick={() => selectView('recurring')}>
          <svg viewBox="0 0 24 24" {...stroke}><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6.1 8.2A7 7 0 0 1 19.5 11M4.5 13A7 7 0 0 0 17.9 15.8" /></svg><span>Recurring</span>
        </button>
        <div className="account-menu-divider" />
        <button type="button" className={`account-menu-item${currentView === 'settings' ? ' account-menu-item--active' : ''}`} aria-current={currentView === 'settings' ? 'page' : undefined} tabIndex={accountOpen ? 0 : -1} onClick={() => selectView('settings')}>
          <svg viewBox="0 0 24 24" {...stroke}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM12 2v3M12 19v3M2 12h3M19 12h3" /></svg><span>Settings</span>
        </button>
        <button type="button" className="account-menu-item" tabIndex={accountOpen ? 0 : -1} onClick={() => dismissAccount(() => navigate('/document'))}>
          <svg viewBox="0 0 24 24" {...stroke}><path d="M4 19.5V5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 19.5z" /><path d="M8 7h6M8 11h6" /></svg><span>Docs</span>
        </button>
        <div className="account-menu-divider" />
        <button type="button" className="account-menu-item account-menu-item--danger" tabIndex={accountOpen ? 0 : -1} onClick={() => dismissAccount(onSignOut)}>
          <svg viewBox="0 0 24 24" {...stroke}><path d="M10 17l5-5-5-5M15 12H3" /><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" /></svg><span>Sign out</span>
        </button>
      </section>
    </>
  );
};
