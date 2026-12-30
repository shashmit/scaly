import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, BookOpen, ChevronDown, ChevronLeft, ChevronRight, FileText, LayoutDashboard, LogOut, Plus, Repeat, Settings, User, Users, type LucideIcon } from 'lucide-react';
import { createHistorySheetController, useSheetDismissal, useVirtualKeyboardOpen } from '../lib/mobileShell';

export interface SidebarProps {
  currentView: string;
  onChangeView: (view: string) => void;
  userName: string;
  onSignOut: () => void;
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

/** The landing poster's hills, cropped to stand at the foot of the sidebar. */
export function SidebarScene() {
  return (
    <svg className="sidebar-scene" viewBox="0 0 240 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path data-scene-layer="ridge" d="M0 96C38 70 74 84 112 74s84-34 128-12v238H0z" fill="#2c5bea" />
      <g data-scene-layer="hills">
        <path d="M0 150c44-34 92-30 134-6s70 22 106 4v152H0z" fill="#e86a29" />
        <path d="M0 196c52-16 88-46 140-40s72 18 100 14v130H0z" fill="#15543b" />
        <path d="M0 236c40-14 96 6 142-4s72-22 98-20v88H0z" fill="#093b29" />
      </g>
      <path data-scene-layer="road" d="M150 157c22 10 30 20 14 32s-34 18-24 34c5 8 12 9 14 9l-16 1c-10-2-20-12-14-26s34-20 38-30-10-14-22-20z" fill="#ffdeb0" />
    </svg>
  );
}

/** Creating, editing and viewing an invoice all live under Invoices. */
export const navViewFor = (view: string) => (['create', 'edit', 'view'].includes(view) ? 'history' : view);

const NAV: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: 'list', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'history', label: 'Invoices', icon: FileText },
  { id: 'recurring', label: 'Recurring', icon: Repeat },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export const Sidebar: React.FC<SidebarProps> = ({ currentView: routeView, onChangeView, userName, onSignOut }) => {
  const currentView = navViewFor(routeView);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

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

  return (
    <aside id="app-sidebar" className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
      <SidebarScene />
      <div className="sidebar-header">
        <div className="logo-container">
          <TramMark />
          {!isCollapsed && <span className="logo-text">Scaly</span>}
        </div>
        <button
          className="collapse-toggle"
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
        </button>
      </div>

      <button type="button" className="sidebar-new" title={isCollapsed ? 'New invoice' : undefined} aria-label={isCollapsed ? 'New invoice' : undefined} onClick={() => onChangeView('create')}>
        <Plus size={18} aria-hidden="true" />
        {!isCollapsed && 'New invoice'}
      </button>

      <nav className="sidebar-nav" aria-label="Primary navigation">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onChangeView(id)}
            className={`nav-item ${currentView === id ? 'active' : ''}`}
            title={isCollapsed ? label : undefined}
            aria-label={isCollapsed ? label : undefined}
            aria-current={currentView === id ? "page" : undefined}
          >
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            {!isCollapsed && <span className="nav-label">{label}</span>}
          </button>
        ))}
      </nav>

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
              onChangeView('settings');
              setIsUserMenuOpen(false);
            }}
          >
            <Settings size={18} strokeWidth={1.8} aria-hidden="true" />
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
            <BookOpen size={18} strokeWidth={1.8} aria-hidden="true" />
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
            <LogOut size={18} strokeWidth={1.8} aria-hidden="true" />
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
            <User size={20} strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <>
              <span className="account-menu-name">{userName || 'Account'}</span>
              <ChevronDown className="account-menu-chevron" size={16} aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </aside>
  );
};

/** Phone navigation: every primary destination stays within thumb reach. */
export const MobileShell: React.FC<SidebarProps> = ({ currentView, onChangeView, userName, onSignOut }) => {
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
  const pageLabel = ['create', 'edit', 'view'].includes(currentView)
    ? 'Invoice'
    : NAV.find(item => item.id === currentView)?.label ?? 'Settings';
  const initials = (userName || 'Account')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const tabs: Array<{ id: string; label: string; icon: LucideIcon }> = [
    { id: 'list', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'history', label: 'Invoices', icon: FileText },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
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
        <button type="button" className="mobile-topbar-new" aria-label="New invoice" onClick={() => selectView('create')}><Plus size={20} aria-hidden="true" /></button>
      </header>

      <nav className={`mobile-tabbar${keyboardOpen ? ' mobile-tabbar--hidden' : ''}`} aria-label="Primary navigation">
        {tabs.map(({ icon: Icon, ...item }) => {
          const active = activeView === item.id;
          return (
            <button key={item.id} type="button" className={`mobile-tab${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => selectView(item.id)}>
              <span className="mobile-tab-icon" aria-hidden="true"><Icon size={21} strokeWidth={1.8} /></span>
              <span className="mobile-tab-label">{item.label}</span>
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
        <header className="mobile-sheet-head"><span>Signed in as</span><strong className="mobile-sheet-name">{userName || 'Account'}</strong></header>
        <button ref={firstSheetActionRef} type="button" className={`account-menu-item${currentView === 'recurring' ? ' account-menu-item--active' : ''}`} aria-current={currentView === 'recurring' ? 'page' : undefined} tabIndex={accountOpen ? 0 : -1} onClick={() => selectView('recurring')}>
          <Repeat size={20} strokeWidth={1.8} aria-hidden="true" /><span>Recurring</span>
        </button>
        <div className="account-menu-divider" />
        <button type="button" className={`account-menu-item${currentView === 'settings' ? ' account-menu-item--active' : ''}`} aria-current={currentView === 'settings' ? 'page' : undefined} tabIndex={accountOpen ? 0 : -1} onClick={() => selectView('settings')}>
          <Settings size={20} strokeWidth={1.8} aria-hidden="true" /><span>Settings</span>
        </button>
        <button type="button" className="account-menu-item" tabIndex={accountOpen ? 0 : -1} onClick={() => dismissAccount(() => navigate('/document'))}>
          <BookOpen size={20} strokeWidth={1.8} aria-hidden="true" /><span>Docs</span>
        </button>
        <div className="account-menu-divider" />
        <button type="button" className="account-menu-item account-menu-item--danger" tabIndex={accountOpen ? 0 : -1} onClick={() => dismissAccount(onSignOut)}>
          <LogOut size={20} strokeWidth={1.8} aria-hidden="true" /><span>Sign out</span>
        </button>
      </section>
    </>
  );
};
