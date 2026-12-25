import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Whether a height-limited box hides part of its content (1px of rounding is not hidden text). */
export const isCut = (box: { scrollHeight: number; clientHeight: number }) =>
  box.scrollHeight - box.clientHeight > 1;

/**
 * Markdown limited to about six lines, with a Show more button when that hides something.
 * Give it a `key` per entity, so that the next one starts collapsed.
 */
export function ExpandableText({ children, title }: { children: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  // A layout effect: the observer must be gone before the expanded box, which cuts nothing, is
  // measured. Otherwise the button could disappear on opening.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    // Reports once at the start, then when the panel, the fonts or the text change its size.
    const observer = new ResizeObserver(() => setCut(isCut(el)));
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [open, children]);

  return (
    <ExpandableView
      title={title}
      cut={cut}
      open={open}
      boxRef={box}
      onToggle={() => {
        setOpen(!open);
        // Closing a long text moves the button up, possibly out of view.
        if (open) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }));
      }}
      onReveal={() => {
        setCut(true);
        setOpen(true);
      }}
    >
      {children}
    </ExpandableView>
  );
}

export function ExpandableView({
  children,
  title,
  cut,
  open,
  boxRef,
  onToggle,
  onReveal,
}: {
  children: string;
  /** What the text is, for the button's accessible name. */
  title: string;
  cut: boolean;
  open: boolean;
  boxRef?: React.Ref<HTMLDivElement>;
  onToggle?: () => void;
  onReveal?: () => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        id={id}
        ref={boxRef}
        // The browser scrolls the box when Tab or find-in-page lands on hidden text: show it all.
        onScroll={(e) => {
          if (!open && e.currentTarget.scrollTop > 0) onReveal?.();
        }}
        className={cn(
          'w-full',
          !open && 'max-h-[9.6em] overflow-x-auto overflow-y-hidden text-sm',
          !open && cut && 'mask-b-from-60%',
        )}
      >
        <Markdown className="break-words">{children}</Markdown>
      </div>
      {cut && (
        <Button
          variant="ghost"
          size="xs"
          className="-ml-2 text-muted-foreground"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
        >
          {open ? 'Show less' : 'Show more'}
          <span className="sr-only"> of {title}</span>
        </Button>
      )}
    </div>
  );
}
