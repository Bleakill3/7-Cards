import type { VisibleCard } from '../types/game';

interface PlayingCardProps {
  card: VisibleCard;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  selectable?: boolean;
  onClick?: () => void;
  delayMs?: number;
}

export function PlayingCard({
  card,
  size = 'md',
  selected = false,
  selectable = false,
  onClick,
  delayMs = 0,
}: PlayingCardProps) {
  const sizeClasses =
    size === 'sm'
      ? 'w-10 h-14 rounded-md text-xs'
      : size === 'lg'
        ? 'w-16 h-24 sm:w-[74px] sm:h-[106px] rounded-lg text-base'
        : 'w-12 h-[68px] sm:w-14 sm:h-20 rounded-lg text-sm';

  if (card.hidden) {
    return (
      <div
        style={{ animationDelay: `${delayMs}ms` }}
        className={`${sizeClasses} animate-card-enter relative select-none shrink-0 bg-[#10203a] border border-amber-400/40 shadow-md overflow-hidden flex items-center justify-center`}
        aria-label="Hidden card"
      >
        <div className="absolute inset-1 rounded border border-amber-400/35 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.18)_0%,rgba(15,23,42,0.9)_75%)] flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="w-4 h-4 text-amber-400/75" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 3L20 12L12 21L4 12Z" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          </svg>
        </div>
      </div>
    );
  }

  const isRed = card.color === 'red';
  const colorClass = isRed ? 'text-red-600' : 'text-slate-900';

  const highlightRing = card.isWinner
    ? 'ring-2 ring-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.45)] -translate-y-1.5 border-amber-400'
    : selected
      ? 'ring-2 ring-amber-400 -translate-y-3 shadow-xl border-amber-400'
      : 'border-slate-300 shadow-md';

  const interactiveClasses = selectable
    ? 'cursor-pointer hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400'
    : 'cursor-default';

  const Component = selectable ? 'button' : 'div';

  return (
    <Component
      type={selectable ? 'button' : undefined}
      onClick={selectable ? onClick : undefined}
      style={{ animationDelay: `${delayMs}ms` }}
      aria-pressed={selectable ? selected : undefined}
      aria-label={`${card.label} of ${card.suit}`}
      className={`${sizeClasses} ${highlightRing} ${interactiveClasses} animate-card-enter relative select-none shrink-0 bg-[#fcfaf5] border transition-transform duration-150 flex flex-col justify-between p-1.5`}
    >
      <div className={`flex flex-col items-start leading-none font-bold ${colorClass}`}>
        <span className="font-mono-nums tracking-tighter">{card.label}</span>
        <span className={size === 'sm' ? 'text-[10px]' : 'text-xs'}>{card.sym}</span>
      </div>

      <div className={`self-center leading-none ${colorClass} ${size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl sm:text-3xl' : 'text-xl'}`}>
        {card.sym}
      </div>

      <div className={`flex flex-col items-end leading-none font-bold rotate-180 ${colorClass}`}>
        <span className="font-mono-nums tracking-tighter">{card.label}</span>
      </div>

      {selected && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-amber-500 text-slate-950 text-[10px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap">
          Drop
        </span>
      )}
    </Component>
  );
}
