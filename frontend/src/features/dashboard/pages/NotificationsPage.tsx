import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import '../styles/dashboard.css';
import {
  useDemoNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useNotificationUnreadCount,
} from '@/features/notification/hooks/useNotifications';
import { notificationFallback, notificationHref } from '@/features/notification/notificationLinks';
import './notification-page.css';
import { ClassroomPendingText } from '@/features/classroom/components/ClassroomContentSkeletons';

const DISPLAY_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const shortDateFormatter = new Intl.DateTimeFormat('en', {
  timeZone: DISPLAY_TIME_ZONE,
  month: 'short',
  day: 'numeric',
});

const formatTimestamp = (iso: string): string => {
  const createdMs = new Date(iso).getTime();
  const diffHours = Math.round((Date.now() - createdMs) / (60 * 60 * 1000));
  if (diffHours >= 0 && diffHours < 1) return 'Just now';
  if (diffHours >= 1 && diffHours < 24) return `${diffHours}h ago`;
  return shortDateFormatter.format(new Date(iso));
};

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const isDemo = useIsDemoMode();
  const [pageNumber, setPageNumber] = useState(0);
  const [readError, setReadError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const query = useNotifications(pageNumber, true, unreadOnly);
  const unread = useNotificationUnreadCount();
  const { demoItems, markDemoRead } = useDemoNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const totalPages = isDemo ? undefined : query.data?.pagination.totalPages;

  useEffect(() => {
    if (totalPages === undefined) return;
    const lastPage = Math.max(0, totalPages - 1);
    if (pageNumber > lastPage) setPageNumber(lastPage);
  }, [pageNumber, totalPages]);

  if (!user) return <Navigate to="/login" replace />;

  const items = isDemo
    ? demoItems.map(item => ({
        id: item.id,
        title: item.title,
        content: [item.content || item.detail, item.course].filter(Boolean).join(' · '),
        createdAt: item.createdAt,
        read: item.read,
        href: item.href,
      }))
    : (query.data?.items ?? []).map(item => ({
        id: item.id,
        title: item.title,
        content: item.message ?? '',
        createdAt: item.createdAt,
        read: item.readAt !== null,
        href: item.actionUrl,
      }));
  const loading = query.isPending && !isDemo;
  const pagination = !isDemo ? query.data?.pagination : undefined;
  const visibleUnreadCount = items.filter(item => !item.read).length;
  const unreadCount = isDemo ? visibleUnreadCount : unread.data?.unreadCount ?? visibleUnreadCount;
  const visibleItems = unreadOnly ? items.filter(item => !item.read) : items;

  const markAsRead = (id: string) => {
    if (markAllRead.isPending) return;
    setReadError('');
    if (isDemo) {
      markDemoRead([id]);
      return;
    }
    markRead.mutate(id, { onError: () => setReadError('Could not mark this notification as read. Please try again.') });
  };

  const markAllAsRead = () => {
    if (unreadCount === 0 || markAllRead.isPending) return;
    setReadError('');
    if (isDemo) {
      markDemoRead(items.map(item => item.id));
      return;
    }
    markAllRead.mutate(undefined, {
      onSuccess: () => setPageNumber(0),
      onError: () => setReadError('Could not mark all notifications as read. Please try again.'),
    });
  };

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#222427] px-6 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e7e5] pb-4">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to workspace</span>
          </Link>
          <span className="font-mono text-[11px] uppercase tracking-widest text-slate-600">
            ALGOLEARN / NOTIFICATIONS
          </span>
        </header>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="dashboard-eyebrow">STAY IN THE LOOP</span>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Notifications.</h1>
            <p className="mt-1 text-sm text-slate-600">
              {user.role === 'ADMIN' ? 'Updates on moderation, accounts, and system activity.' : 'Updates across your classrooms, deadlines, and submissions.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={unreadCount === 0 || markAllRead.isPending}
              onClick={markAllAsRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCheck size={15} aria-hidden="true" />
              <span>{markAllRead.isPending ? 'Marking all as read…' : 'Mark all as read'}</span>
            </button>
            <Link
              to={notificationFallback(user.role)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
            >
              <Bell size={15} aria-hidden="true" />
              <span>{user.role === 'ADMIN' ? 'Open submissions' : 'Open classrooms'}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <section className="notification-page-section" aria-label="All notifications">
          <div role="group" aria-label="Filter notifications" className="flex gap-2 p-3">
            {[false, true].map(unreadFilter => {
              const label = unreadFilter ? 'Unread' : 'All';
              return <button key={label} type="button" aria-label={label} aria-pressed={unreadOnly === unreadFilter}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 aria-pressed:bg-slate-900 aria-pressed:text-white"
                onClick={() => { setUnreadOnly(unreadFilter); setPageNumber(0); }}>{label}</button>;
            })}
          </div>
          {readError && <p className="notification-page-error" role="alert">{readError}</p>}
          {loading ? <div role="status">
            <span className="sr-only">Loading notifications…</span>
            <ul className="notification-page-list" aria-busy="true" aria-hidden="true">
              {[0, 1, 2].map(row => <li className="notification-page-row" key={row}>
                <span className="notification-page-indicator" />
                <div className="notification-page-body">
                  <div className="notification-page-head"><strong><ClassroomPendingText className="w-64 max-w-full" /></strong><time><ClassroomPendingText className="w-16" /></time></div>
                  <p className="notification-page-message"><ClassroomPendingText className="w-80 max-w-full" /></p>
                </div>
              </li>)}
            </ul>
          </div> : query.isError && !query.data && !isDemo ? (
            <div className="dashboard-empty dashboard-empty-notifications" role="alert"><strong>Could not load notifications.</strong><button type="button" aria-label="Try again: reload notifications" onClick={() => void query.refetch()}>Try again</button></div>
          ) : visibleItems.length ? (
            <ul className="notification-page-list">
              {visibleItems.map(item => (
                <li className="notification-page-row" key={item.id} data-unread={!item.read} data-notification-id={item.id}>
                  <span className="notification-page-indicator" aria-hidden="true" />
                  <div className="notification-page-body">
                    <div className="notification-page-head">
                      <Link className="notification-page-title" to={notificationHref(item.href, user.role)}
                        onClick={() => { if (!item.read) markAsRead(item.id); }}>
                        <span className="sr-only">{item.read ? 'Read notification: ' : 'Unread notification: '}</span>
                        <strong>{item.title}</strong>
                      </Link>
                      <time dateTime={item.createdAt}>{formatTimestamp(item.createdAt)}</time>
                    </div>
                    {item.content && item.content !== item.title && <p className="notification-page-message">{item.content}</p>}
                    <div className="notification-page-actions">
                      {item.read ? <span className="notification-page-read">Read</span> : (
                        <button
                          type="button"
                          aria-label={`Mark as read: ${item.title}`}
                          disabled={markAllRead.isPending || (markRead.isPending && markRead.variables === item.id)}
                          onClick={() => markAsRead(item.id)}
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="dashboard-empty dashboard-empty-notifications"><strong>All caught up.</strong><p>{unreadOnly ? 'No unread notifications.' : 'New notifications will appear here.'}</p></div>
          )}
          {pagination && pagination.totalPages > 1 && (
            <nav className="notification-page-pagination" aria-label="Notification pages">
              <button type="button" aria-label="Previous notification page" disabled={pagination.isFirst} onClick={() => setPageNumber(page => Math.max(0, page - 1))}>Previous</button>
              <span>Page {pageNumber + 1} of {pagination.totalPages}</span>
              <button type="button" aria-label="Next notification page" disabled={pagination.isLast} onClick={() => setPageNumber(page => page + 1)}>Next</button>
            </nav>
          )}
        </section>
      </div>
    </main>
  );
};
