import { useEffect, useState } from 'react';
import { estimateTokens } from '@sw/shared';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { tr } from '../../i18n';
import type { StreamingState } from '../../store.ts';

/** 这么久没有新内容，就提醒作者可以停下重来 */
const SLOW_MS = 30_000;

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** 等 AI 回复时的进度：在做什么、等了多久、已经生成多少 */
export function ReplyProgress({ s }: { s: StreamingState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const doing = s.text
    ? tr('✍ AI 正在写')
    : s.thinking
      ? tr('💭 AI 正在思考')
      : s.assistantId
        ? tr('⏳ 已发给 AI，等它回应')
        : tr('⏳ 正在准备要发送的内容');
  const tokens = s.thinking + estimateTokens(s.text);
  const quiet = now - s.activeAt;
  return (
    <div className="space-y-1 text-xs text-stone-500" aria-label={tr('回复进度')}>
      <Tip content={HELP.reply_progress}>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span className="animate-pulse">{doing}</span>
          <span>· {clock(now - s.startedAt)}</span>
          {tokens > 0 && <span>{tr('· 约 {0} token', tokens.toLocaleString())}</span>}
        </span>
      </Tip>
      {quiet > SLOW_MS && (
        <p className="text-amber-700 dark:text-amber-400">
          {tr(
            '已经 {0} 秒没有新内容了。可以再等等，也可以点"■ 停止"后重新生成。',
            Math.floor(quiet / 1000),
          )}
        </p>
      )}
    </div>
  );
}
