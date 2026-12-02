export function AutometriaLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-[#0d1526] shadow-inner shadow-cyan-500/10">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-cyan-400"
        >
          <path
            d="M4 16.5A8.5 8.5 0 1 1 20 16.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M7.5 16.5A4.8 4.8 0 0 1 16.5 16.5"
            stroke="#10b981"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M12 14L16.5 8.5"
            stroke="#22d3ee"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="14" r="1.75" fill="#22d3ee" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-[0.18em] text-white">
            AUTOMETRIA
          </span>
          <span className="mt-1 text-[10px] font-medium tracking-wider text-cyan-400/80 uppercase">
            Every Vehicle. Every Metric.
          </span>
        </div>
      )}
    </div>
  );
}
