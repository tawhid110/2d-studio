import { useState } from 'react';

export interface MobileSnippetBarProps {
  onInsert: (snippet: string, isBlock: boolean) => void;
}

interface SnippetChip {
  label: string;
  snippet: string;
  isBlock: boolean;
}

const BLOCK_SNIPPETS: readonly SnippetChip[] = [
  {
    label: '+ Scene',
    snippet: 'SCENE "Scene" duration=3.0 backdrop=gradient_mesh colors="#0F172A,#1E293B" transition=fade',
    isBlock: true,
  },
  {
    label: '+ Text',
    snippet: '  TEXT "Headline" x=0.5 y=0.5 fontSize=0.055 color="#F8FAFC" enter=pop',
    isBlock: true,
  },
  {
    label: '+ Icon',
    snippet: '  ICON rocket x=0.5 y=0.38 size=0.14 color="#F59E0B" enter=pop',
    isBlock: true,
  },
  {
    label: '+ Shape',
    snippet: '  SHAPE circle x=0.5 y=0.5 r=0.12 fill="#38BDF8" enter=zoom',
    isBlock: true,
  },
  {
    label: '+ Group',
    snippet: '  GROUP x=0.5 y=0.5 w=0.8 h=0.4\n    TEXT "Grouped" x=0.5 y=0.5 fontSize=0.045 color="#F8FAFC"\n  END_GROUP',
    isBlock: true,
  },
  {
    label: '+ SFX',
    snippet: '  SFX t=0.15 kind=pop volume=0.45',
    isBlock: true,
  },
];

const INLINE_SNIPPETS: readonly SnippetChip[] = [
  { label: 'enter=pop', snippet: 'enter=pop', isBlock: false },
  { label: 'enter=slide_up', snippet: 'enter=slide_up', isBlock: false },
  { label: 'exit=fade', snippet: 'exit=fade', isBlock: false },
  { label: '->', snippet: '0.3->0.5@0..1.2:easeOutQuart', isBlock: false },
  { label: 'spring', snippet: 'scale="spring(0.7->1.0@0.1,240,16)"', isBlock: false },
];

const SWATCHES: readonly { color: string; name: string }[] = [
  { color: '#F59E0B', name: 'Amber' },
  { color: '#38BDF8', name: 'Sky' },
  { color: '#22C55E', name: 'Emerald' },
  { color: '#FB7185', name: 'Rose' },
  { color: '#F8FAFC', name: 'White' },
  { color: '#0F172A', name: 'Slate' },
];

export function MobileSnippetBar({ onInsert }: MobileSnippetBarProps) {
  const [showColors, setShowColors] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="toolbar"
        aria-label="Quick DSL snippets"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
      >
        {BLOCK_SNIPPETS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onInsert(item.snippet, item.isBlock)}
            className="min-h-[38px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100 hover:bg-zinc-800 hover:border-amber-500/50 active:scale-[0.97] text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {item.label}
          </button>
        ))}

        <span aria-hidden="true" className="h-5 w-px bg-zinc-800 shrink-0 mx-0.5" />

        {INLINE_SNIPPETS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onInsert(item.snippet, item.isBlock)}
            className="min-h-[38px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-amber-300 hover:bg-zinc-900 active:scale-[0.97] font-mono text-[11px] whitespace-nowrap shrink-0 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {item.label}
          </button>
        ))}

        <button
          type="button"
          aria-expanded={showColors}
          onClick={() => setShowColors((prev) => !prev)}
          className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
            showColors
              ? 'bg-zinc-800 border-amber-500/60 text-amber-200'
              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          Colors
        </button>
      </div>

      {showColors && (
        <div className="flex items-center gap-2 overflow-x-auto py-1 px-1 rounded-lg bg-zinc-900/70 border border-zinc-800">
          <span className="text-[11px] text-zinc-400 whitespace-nowrap shrink-0 pl-1">Insert color:</span>
          {SWATCHES.map((swatch) => (
            <button
              key={swatch.color}
              type="button"
              aria-label={`Insert ${swatch.name} (${swatch.color})`}
              onClick={() => onInsert(`color="${swatch.color}"`, false)}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2 rounded-md bg-zinc-950 border border-zinc-800 hover:border-zinc-600 text-[11px] font-mono text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className="w-3 h-3 rounded-sm border border-white/20 shrink-0"
                style={{ backgroundColor: swatch.color }}
              />
              <span>{swatch.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
