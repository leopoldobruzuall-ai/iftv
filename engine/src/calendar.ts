// One day's events from every calendar that's on, together with the plan typed into the Up Next widget.
import { useMemo } from 'react';
import { dayItems, planEvents, type DayItem } from './logic.ts';
import { useCalendars } from './native.ts';
import { ACCENTS } from './state.ts';
import { useEngine } from './store.ts';

export function useDay(now: Date, offset = 0): DayItem[] {
  const { sources, events } = useCalendars();
  const plan = useEngine((s) => s.widgets.find((w) => w.kind === 'agenda'));
  const hour24 = useEngine((s) => s.hour24);
  const minute = Math.floor(now.getTime() / 60_000);
  return useMemo(() => {
    const looks = new Map(sources.map((s) => [s.name, s] as const));
    const shown = events.filter((e) => looks.get(e.calendar)?.on !== false);
    const typed = plan && offset === 0 ? planEvents(plan.agenda, now, ACCENTS[plan.accent]) : [];
    return dayItems(shown.concat(typed), now, hour24, offset);
  }, [sources, events, plan, hour24, minute, offset]); // eslint-disable-line react-hooks/exhaustive-deps
}
