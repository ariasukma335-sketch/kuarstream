import {useEffect, useState} from 'react';
import {ChevronRight, MessageCircle} from 'lucide-react';
import {subscribeGlobalChat} from '../lib/globalChatService';
import type {GlobalChatMessage} from '../types/anime';

interface GlobalChatPreviewCardProps {
  onOpenFullChat: () => void;
}

export function GlobalChatPreviewCard({onOpenFullChat}: GlobalChatPreviewCardProps) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeGlobalChat(
      (list) => {
        setMessages(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return unsub;
  }, []);

  const latest = messages.length > 0 ? messages[messages.length - 1] : null;

  return (
    <button
      type="button"
      onClick={onOpenFullChat}
      aria-label="Buka Chat Global"
      className="liquid-glass-subtle flex min-h-[46px] w-full items-center gap-2.5 rounded-2xl border border-white/14 px-3.5 py-2 text-left transition-colors hover:bg-white/[0.12] active:scale-[0.99]"
    >
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-orange-400/35 bg-orange-500/20 text-orange-300">
        <MessageCircle className="h-3.5 w-3.5" />
      </div>

      <div className="min-w-0 flex-1 truncate text-xs text-zinc-200">
        {loading ? (
          <span className="text-zinc-400">Chat Global · Memuat...</span>
        ) : latest ? (
          <>
            <span className="font-bold text-orange-300">{latest.author}:</span>{' '}
            <span className="text-zinc-100">{latest.text.replace(/\s+/g, ' ')}</span>
          </>
        ) : (
          <>
            <span className="font-bold text-white">Chat Global</span>{' '}
            <span className="text-zinc-400">· Jadilah yang pertama menyapa</span>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
          {messages.length}
        </span>
        <ChevronRight className="h-4 w-4 text-zinc-400" />
      </div>
    </button>
  );
}
