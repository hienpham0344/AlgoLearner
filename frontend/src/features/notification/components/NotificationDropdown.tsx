import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Bell, Check, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { LoadingValue } from '@/components/ui/LoadingScreen';
import { dashboardDemoData } from '@/features/dashboard/dashboardDemoData';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../hooks/useNotifications';
import { notificationHref } from '../notificationLinks';
import './notification-dropdown.css';

const dateFormatter = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Ho_Chi_Minh', month: 'short', day: 'numeric',
});

type DropdownStyle = CSSProperties & { '--origin-x'?: string; '--idx'?: number };

function canAnimateExit() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    && typeof Element !== 'undefined'
    && typeof Element.prototype.getAnimations === 'function';
}

export function NotificationDropdown({ unreadCount = 0 }: { unreadCount?: number }) {
  const { user } = useAuth();
  const isDemo = useIsDemoMode();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [openCycle, setOpenCycle] = useState(0);
  const [placement, setPlacement] = useState<DropdownStyle>({});
  const [demoReadIds, setDemoReadIds] = useState<Set<string>>(() => new Set());
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  // Warms the shared notification feed cache for both students and teachers before the bell opens.
  const query = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const role = user?.role ?? 'STUDENT';
  const canReceiveNotifications = role === 'STUDENT' || role === 'TEACHER';
  const items = isDemo && canReceiveNotifications
    ? dashboardDemoData.notifications.map(item => ({ ...item, read: item.read || demoReadIds.has(item.id) }))
    : canReceiveNotifications
      ? (query.data?.items ?? []).map(item => ({
          id: item.id, title: item.title, createdAt: item.createdAt,
          read: item.readAt !== null, href: notificationHref(item.actionUrl, role),
        }))
      : [];
  const loading = !isDemo && canReceiveNotifications && query.isPending;
  const failed = !isDemo && canReceiveNotifications && query.isError && !query.data;
  const hasFeed = isDemo || Boolean(query.data);
  const count = hasFeed ? items.filter(item => !item.read).length : unreadCount;
  const partialFeed = !isDemo && canReceiveNotifications && (query.data?.pagination.totalPages ?? 0) > 1;
  const canMarkRead = canReceiveNotifications;

  function read(id: string) {
    if (!canMarkRead || markAllRead.isPending) return;
    markAllRead.reset();
    if (isDemo) setDemoReadIds(previous => new Set([...previous, id]));
    else markRead.mutate(id);
  }

  function readAll() {
    if (!canMarkRead || count === 0 || markAllRead.isPending) return;
    markRead.reset();
    if (isDemo) {
      setDemoReadIds(previous => new Set([...previous, ...items.map(item => item.id)]));
    } else {
      markAllRead.mutate();
    }
  }

  const closeAndFocus = () => { setOpen(false); triggerRef.current?.focus(); };
  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  useLayoutEffect(() => {
    clearCloseTimer();
    setOpen(false);
    setRendered(false);
  }, [clearCloseTimer, location.key]);

  useLayoutEffect(() => {
    if (open || !rendered) return;
    if (!canAnimateExit()) {
      setRendered(false);
      return;
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setRendered(false);
    }, 220);
    return clearCloseTimer;
  }, [clearCloseTimer, open, rendered]);

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      if (!trigger) return;
      const width = Math.min(360, window.innerWidth - 24);
      const top = Math.max(12, Math.min(trigger.bottom + 10, window.innerHeight - 160));
      const left = Math.max(12, Math.min(trigger.right - width, window.innerWidth - width - 12));
      const bellCenter = trigger.left + trigger.width / 2;
      const originX = Math.round(Math.max(24, Math.min(width - 16, bellCenter - left)));
      setPlacement({ width, top, left, maxHeight: window.innerHeight - top - 12, '--origin-x': `${originX}px` });
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const outside = (event: Event) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div className="notification-dropdown" ref={rootRef}>
    <button ref={triggerRef} type="button" className="dashboard-icon-link"
      aria-label={count ? partialFeed ? 'Unread notifications' : `${count} unread notifications` : 'Notifications'}
      aria-expanded={open} aria-controls={open ? panelId : undefined} aria-haspopup="dialog"
      onClick={() => {
        if (open) {
          setOpen(false);
          return;
        }
        clearCloseTimer();
        setRendered(true);
        setOpen(true);
        setOpenCycle(cycle => cycle + 1);
        if (query.isStale && !query.isFetching && !isDemo && canReceiveNotifications) void query.refetch();
      }}>
      <Bell key={openCycle} data-ring={open || undefined} size={18} strokeWidth={1.8} aria-hidden="true" />
      {count > 0 && <span className="dashboard-notification-dot" aria-hidden="true" />}
    </button>
    {rendered && <div key={openCycle} id={panelId} ref={panelRef} className="notification-dropdown-panel" style={placement}
      data-state={open ? 'open' : 'closing'} role={open ? 'dialog' : undefined} aria-label={open ? 'Notifications' : undefined}
      aria-hidden={!open || undefined} tabIndex={open ? -1 : undefined} inert={!open}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && !open) {
          clearCloseTimer();
          setRendered(false);
        }
      }}>
      <div className="notification-dropdown-heading">
        <h2>Notifications</h2>
        <div className="flex items-center gap-1.5">
          {canMarkRead && (
            <button
              type="button"
              className="whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold text-[#3e4933] transition-colors hover:bg-[#eaede4] disabled:cursor-not-allowed disabled:opacity-45"
              disabled={count === 0 || markAllRead.isPending}
              onClick={readAll}
            >
              Mark all as read
            </button>
          )}
          <button type="button" className="dashboard-icon-link" aria-label="Close notifications" onClick={closeAndFocus}><X size={16} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="notification-dropdown-content" aria-busy={loading}>
        {(markRead.isError || markAllRead.isError) && (
          <p className="notification-read-error" role="alert">
            {markAllRead.isError
              ? 'Could not mark all notifications as read. Try again.'
              : 'Could not mark notification as read. Try again.'}
          </p>
        )}
        {loading ? <ul className="notification-menu-list" role="status">
          <li className="sr-only">Loading notifications…</li>
          {[0, 1, 2].map(index => <li className="notification-menu-item" key={index} aria-hidden="true" style={{ '--idx': index } as DropdownStyle}><div className="notification-menu-link"><span className="notification-menu-dot" /><div className="notification-menu-copy"><strong><LoadingValue width="85%" /></strong><span className="notification-menu-date"><LoadingValue width="6ch" /></span></div></div><span /></li>)}
        </ul> : failed ? <div className="notification-dropdown-message" role="alert"><p>Could not load notifications.</p><button type="button" onClick={() => void query.refetch()}>Try again</button></div>
          : items.length ? <ul className="notification-menu-list">
            {items.slice(0, 5).map((item, index) => <li key={item.id} className="notification-menu-item" data-notification-id={item.id} data-unread={!item.read} style={{ '--idx': index } as DropdownStyle}>
              <Link className="notification-menu-link" to={notificationHref(item.href, role)} onClick={() => { if (!item.read) read(item.id); setOpen(false); }}>
                <span className="notification-menu-dot" data-unread={!item.read} aria-hidden="true" />
                <span className="sr-only">{item.read ? 'Read: ' : 'Unread: '}</span>
                <div className="notification-menu-copy"><strong>{item.title}</strong><time className="notification-menu-date" dateTime={item.createdAt}>{dateFormatter.format(new Date(item.createdAt))}</time></div>
              </Link>
              {!item.read && canMarkRead ? <button type="button" className="notification-mark-read" aria-label={`Mark ${item.title} as read`} title="Mark as read" disabled={markAllRead.isPending} onClick={() => read(item.id)}><Check size={15} aria-hidden="true" /></button> : <span aria-hidden="true" />}
            </li>)}
          </ul> : <div className="notification-dropdown-message"><Bell size={22} strokeWidth={1.5} aria-hidden="true" /><strong>No notifications yet.</strong></div>}
      </div>
      <Link className="notification-dropdown-footer" to="/notifications" onClick={() => setOpen(false)}>View all notifications <ArrowRight size={14} aria-hidden="true" /></Link>
    </div>}
  </div>;
}
