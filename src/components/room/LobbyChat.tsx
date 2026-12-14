'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SendHorizontal } from 'lucide-react';
import {
  QUICK_CHAT_IDS,
  type ChatMessage,
  type PublicPlayer,
  type QuickChatId,
} from '../../shared/protocol';
import { useApp } from '../providers/AppProvider';
import { Sheet } from '../ui/Sheet';
import { systemText } from '../game/ChatPanel';
import { gameSocket, newActionId } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';

export function LobbyChat({
  open,
  onClose,
  chat,
  youSeat,
  players,
}: {
  open: boolean;
  onClose: () => void;
  chat: ChatMessage[];
  youSeat: number;
  players: PublicPlayer[];
}) {
  const { t, toast, playSound, haptic } = useApp();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    const timer = window.setTimeout(() => {
      list.scrollTop = list.scrollHeight;
    }, 80);
    return () => window.clearTimeout(timer);
  }, [open, chat.length]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    const res = await gameSocket.request('chat:send', { text: trimmed, actionId: newActionId() });
    setSending(false);
    if (res.ok) {
      setText('');
      playSound('message');
    } else {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
    }
  };

  const sendQuick = async (quickId: QuickChatId) => {
    if (quickBusy) return;
    setQuickBusy(true);
    haptic(6);
    const res = await gameSocket.request('chat:quick', { quickId, actionId: newActionId() });
    setQuickBusy(false);
    if (res.ok) {
      playSound('quick');
    } else {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
    }
  };

  const nameFor = (seat: number, fallback: string): string =>
    seat === youSeat ? fallback : players.find((p) => p.seat === seat)?.name ?? fallback;

  return (
    <Sheet open={open} onClose={onClose} title={t('game.chat')}>
      <div className="flex flex-col pb-1">
        <div
          ref={listRef}
          className="chat-messages no-scrollbar !max-h-[36dvh] !min-h-[148px] rounded-2xl border border-[#c9a45c]/14 bg-black/25 px-3 py-2.5"
          role="log"
          aria-live="polite"
        >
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

        <div className="chat-quick-row no-scrollbar !border-0 !px-0 !pt-2.5" aria-label={t('game.chat')}>
          {QUICK_CHAT_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className="chat-quick-chip"
              disabled={quickBusy}
              onClick={() => void sendQuick(id)}
            >
              {t(`quick.${id}`)}
            </button>
          ))}
        </div>

        <form className="chat-input-row !px-0 !pb-1" onSubmit={send}>
          <input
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
      </div>
    </Sheet>
  );
}
