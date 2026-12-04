import React, { useState } from 'react';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import type { NotificationItem } from '../types';
import { formatDateTimeBR } from '../constants';

interface NotificationBellProps {
  notifications: NotificationItem[];
  onMarkAllRead: (id?: string) => Promise<void>;
  onNavigateTab: (tab: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  onMarkAllRead,
  onNavigateTab,
}) => {
  const [open, setOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#282E2B] bg-[#1D2220] text-[#F8FAF9] transition hover:bg-[#262B29] hover:border-[#10B981]/55 cursor-pointer"
        aria-label="Central de Notificações"
      >
        <Bell className="h-4 w-4 text-[#10B981]" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#10B981] border border-[#161918] px-1 text-[10px] font-bold text-[#161918] tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
          />
          <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-11 z-40 sm:w-96 rounded-xl border border-[#E2E7E4] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] text-[#161918] dark:text-[#F8FAF9] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E7E4] dark:border-[#282E2B] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Central de Notificações
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {unreadCount} {unreadCount === 1 ? 'aviso não lido' : 'avisos não lidos'}
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => onMarkAllRead()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#047857] dark:text-[#10B981] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Marcar lidas
                </button>
              )}
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-[#E2E7E4] dark:divide-[#282E2B]">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                  Nenhuma notificação no momento.
                </div>
              ) : (
                notifications.slice(0, 20).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      void onMarkAllRead(item.id);
                      if (item.relatedTab) {
                        onNavigateTab(item.relatedTab);
                      }
                      setOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 transition hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29] cursor-pointer ${
                      item.read
                        ? 'bg-white dark:bg-[#1D2220]'
                        : 'bg-[#F8FAF9] dark:bg-[#222725]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {item.level === 'urgent' && (
                          <Clock className="mr-1 inline h-3.5 w-3.5 text-[#059669] dark:text-[#10B981]" />
                        )}
                        {item.title}
                      </span>
                      {!item.read && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#3D4642] dark:text-[#CBD4D0] leading-relaxed">
                      {item.message}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#747E7A] dark:text-[#88928D] tabular-nums">
                      {formatDateTimeBR(item.createdAt)}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
