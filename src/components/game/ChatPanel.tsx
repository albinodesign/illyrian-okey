'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MessageCircle, SendHorizontal, X } from 'lucide-react';
import {
  QUICK_CHAT_IDS,
  type ChatMessage,
  type PublicPlayer,
  type QuickChatId,
  type SystemChatEvent,
} from '../../shared/protocol';
import { useApp } from '../providers/AppProvider';

export function systemText(
  event: SystemChatEvent,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (event.type === 'match-started') return t('sys.matchStarted');
  const name = event.name ?? t('common.player');
  switch (event.type) {
    case 'joined':
      return t('sys.joined', { name });
    case 'left':
      return t('sys.left', { name });
    case 'disconnected':
      return t('sys.disconnected', { name });
    case 'reconnected':
      return t('sys.reconnected', { name });
    case 'host-changed':
      return t('sys.hostChanged', { name });
    case 'kicked':
      return t('sys.kicked', { name });
    case 'match-abandoned':
      return t('sys.abandoned', { name });
  }
}

export function ChatPanel({
  open,
  chat,
  youSeat,
  players,
  onClose,
  onSend,
  onQuick,
}: {
  open: boolean;
  chat: ChatMessage[];
  youSeat: number;
  players: PublicPlayer[];
  onClose: () => void;
  onSend: (text: string) => Promise<boolean>;
  onQuick: (id: QuickChatId) => Promise<void>;
}) {
  const { t, reducedMotion, haptic } = useApp();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    const id = window.setTimeout(() => {
      list.scrollTo({ top: list.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [open, chat.length, reducedMotion]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    const ok = await onSend(trimmed);
    setSending(false);
    if (ok) setText('');
  };

  const nameFor = (seat: number, fallback: string): string => {
    if (seat === youSeat) return fallback;
    return players.find((p) => p.seat === seat)?.name ?? fallback;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="chat-panel"
          aria-label={t('game.chat')}
          initial={{ opacity: 0, y: -14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.985 }}
          transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className="chat-head">
            <div className="flex items-center gap-2">
              <MessageCircle size={16} className="text-[#e6cc93]" />
              <h2 className="font-display text-[23px] font-semibold leading-none text-[#f4ead9]">
                {t('game.chat')}
              </h2>
            </div>
            <button
              type="button"
              className="icon-btn !h-8 !w-8 !rounded-[10px]"
              onClick={onClose}
              aria-label={t('game.closeChat')}
            >
              <X size={16} />
            </button>
          </div>

          <div className="chat-messages no-scrollbar" ref={listRef} role="log" aria-live="polite" aria-relevant="additions">
            {chat.length === 0 && <div className="chat-system py-4">{t('game.chatEmpty')}</div>}
            {chat.map((message) => {
              if (message.kind === 'system') {
                return (
                  <div key={message.id} className="chat-system">
                    {systemText(message.event, t)}
                  </div>
                );
              }
              const mine = message.seat === youSeat;
              return (
                <div key={message.id} className="chat-msg-row" data-mine={mine ? 'true' : 'false'}>
                  <span className="chat-msg-name">{nameFor(message.seat, message.name)}</span>
                  <div className="chat-bubble" data-kind={message.kind}>
                    {message.kind === 'quick' ? t(`quick.${message.quickId}`) : message.text}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="chat-quick-row no-scrollbar" aria-label={t('game.chat')}>
            {QUICK_CHAT_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="chat-quick-chip"
                disabled={quickBusy}
                onClick={async () => {
                  if (quickBusy) return;
                  setQuickBusy(true);
                  haptic(6);
                  await onQuick(id);
                  setQuickBusy(false);
                }}
              >
                {t(`quick.${id}`)}
              </button>
            ))}
          </div>

          <form className="chat-input-row" onSubmit={submit}>
            <input
              ref={inputRef}
              type="text"
              className="chat-input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('game.chatPlaceholder')}
              maxLength={200}
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="send"
              aria-label={t('game.chatPlaceholder')}
            />
            <button
              type="submit"
              className="chat-send-btn"
              aria-label={t('game.chatSend')}
              disabled={sending || text.trim().length === 0}
            >
              <SendHorizontal size={17} />
            </button>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
