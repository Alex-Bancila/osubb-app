import { useEffect, useMemo, useRef } from 'react';

import { ApprovalRequestsButton } from '../../components/approvals/ApprovalRequestsButton';
import { Empty, ErrorState, Loading } from '../../components/states';
import type { WorkFilterState } from '../../lib/use-work-filter';
import { chosenGroupId } from '../../lib/work-filter';
import {
  useEvent,
  useEventsInRange,
  type EventPresentation,
} from '../../queries/events';
import { useMyEventAnswers } from '../../queries/event-rsvp';
import {
  NO_SUBJECTS,
  useReadNotificationsAbout,
} from '../../queries/notifications';
import type { Group } from '../../queries/reference';
import {
  awaitsDecision,
  eventCardId,
  countLabel,
  eventIsPast,
  eventIsUnderWay,
  eventRangeForDays,
  filterEvents,
  groupEventsByDay,
} from './calendar-presentation';
import type { EventRelevance } from './calendar-presentation';
import { CalendarGroupEmpty } from './CalendarGroupEmpty';
import EventCard from './EventCard';

const RANGE_FIRST = 'Corectează perioada din filtre ca să vezi evenimentele.';

function earlier(a: string, b: string): string {
  return a <= b ? a : b;
}

function later(a: string, b: string): string {
  return a >= b ? a : b;
}

/** No preferred-Groups filter: everything is shown. */
const keepAll = () => true;

/**
 * The Agendă: readable Events by day, inside the Work Filter's range on the
 * Event start. Without a range it starts today and is open-ended — **Ce
 * urmează**. A `?event=<id>` link widens the range to the Event's day, and the
 * Event is shown even when the filter's Group or Campaign would hide it, then
 * scrolled to and focused. An Event over several days is listed once, under
 * its first day, naming the day it ends (#1098, R63) — one still going when
 * the range opens is read too, under the day it began.
 */
export function CalendarAgenda({
  now,
  todayKey,
  filter,
  linkedId,
  groups,
  relevanceOf,
  keepEvent = keepAll,
  onReview,
}: {
  /** The screen's clock, in milliseconds (a render must not read the time). */
  now: number;
  todayKey: string;
  filter: WorkFilterState;
  linkedId: number | null;
  groups: Map<number, Group> | undefined;
  relevanceOf: (event: EventPresentation) => EventRelevance;
  /** R43: whether an Event is shown under the preferred Groups. */
  keepEvent?: (event: EventPresentation) => boolean;
  /**
   * Opens a pending Event's review, for a Member who decides it: from its
   * card, and once from a link that lands on it (2026-10-18).
   */
  onReview?: (eventId: number) => void;
}) {
  const linked = useEvent(linkedId);
  const linkedEvent = linkedId !== null ? (linked.data ?? null) : null;
  // #1012 (R37): a link that opens an Event reads the member's Notifications
  // about it.
  useReadNotificationsAbout(
    linkedEvent ? [`event:${linkedEvent.id}`] : NO_SUBJECTS,
  );
  const waitingForLink = linkedId !== null && linked.isPending;

  const to = filter.value.to;
  // No range at all: Ce urmează starts today. An end alone bounds only the end.
  const from = filter.value.from ?? (to === undefined ? todayKey : undefined);
  const startsToday = from === todayKey;
  const range = useMemo(() => {
    if (!filter.params || waitingForLink) return null;
    const day = linkedEvent?.dayKey;
    return eventRangeForDays(
      day && from ? earlier(from, day) : from,
      day && to ? later(to, day) : to,
    );
  }, [filter.params, waitingForLink, linkedEvent?.dayKey, from, to]);
  const events = useEventsInRange(range);
  // Every card's answer in one read (#1134), the screen's own.
  const answers = useMyEventAnswers();

  const { shown, hiddenByPreference } = useMemo(() => {
    // The range is the query's; the Group and Campaign levels narrow here.
    const filtered = filterEvents(events.data ?? [], {
      ...filter.value,
      from: undefined,
      to: undefined,
    });
    const narrowed = filtered.filter(keepEvent);
    if (linkedEvent && !narrowed.some((event) => event.id === linkedEvent.id))
      narrowed.push(linkedEvent);
    return {
      shown: narrowed,
      // R43: Events in range, every one of them in a Group the member unselected.
      hiddenByPreference: filtered.length > 0 && narrowed.length === 0,
    };
  }, [events.data, filter.value, linkedEvent, keepEvent]);
  const days = groupEventsByDay(shown);

  // Land on the linked card once per link: a refetch must not pull the page
  // back, but a new link lands afresh.
  const landed = useRef<number | null>(null);
  const landing =
    linkedEvent && events.data && shown.some((e) => e.id === linkedEvent.id)
      ? linkedEvent.id
      : null;
  useEffect(() => {
    if (landing === null) {
      if (linkedId === null) landed.current = null;
      return;
    }
    if (landed.current === landing) return;
    landed.current = landing;
    const card = document.getElementById(eventCardId(landing));
    card?.scrollIntoView?.({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [landing, linkedId]);

  // The link a request Notification carries lands a decider on the review,
  // once per link: closing it leaves the card, its review a click away. The
  // decider's flag may arrive after the landing, so it is its own effect.
  const reviewed = useRef<number | null>(null);
  const reviewLanding =
    onReview && linkedEvent && awaitsDecision(linkedEvent) ? landing : null;
  useEffect(() => {
    if (reviewLanding === null) {
      if (linkedId === null) reviewed.current = null;
      return;
    }
    if (reviewed.current === reviewLanding) return;
    reviewed.current = reviewLanding;
    onReview?.(reviewLanding);
  }, [reviewLanding, linkedId, onReview]);

  return (
    <div className="calendar-agenda-view">
      {/* The Cereri de aprobare (spec 2026-10-11): the month view's icon, at
          the head of the list. */}
      <div className="mb-3 flex justify-end empty:hidden">
        <ApprovalRequestsButton kind="event" />
      </div>
      {linkedId !== null && !linked.isPending && !linkedEvent && (
        <p className="calendar-notice" role="alert">
          {linked.isError
            ? 'Nu am putut încărca evenimentul din link.'
            : 'Evenimentul nu este disponibil.'}
        </p>
      )}

      {!filter.params ? (
        <Empty text={RANGE_FIRST} />
      ) : waitingForLink || events.isPending ? (
        <Loading label="Se încarcă evenimentele…" />
      ) : events.isError ? (
        <ErrorState
          error={events.error}
          text="Nu am putut încărca evenimentele."
          onRetry={() => void events.refetch()}
        />
      ) : days.length === 0 && chosenGroupId(filter.value) !== undefined ? (
        // R40: the chosen Group holds nothing in this range.
        <CalendarGroupEmpty filter={filter}>
          {startsToday && to === undefined
            ? 'Nimic programat de acum înainte.'
            : 'Nimic în acest interval.'}
        </CalendarGroupEmpty>
      ) : days.length === 0 ? (
        <Empty
          text={
            hiddenByPreference
              ? 'Nimic în grupurile tale preferate în acest interval.'
              : startsToday
                ? 'Nu sunt evenimente viitoare pentru tine.'
                : 'Nu sunt evenimente în acest interval.'
          }
        />
      ) : (
        <div className="calendar-agenda" aria-label="Evenimente">
          {days.map((day) => {
            const headingId = `calendar-day-${day.dayKey}`;

            return (
              <section
                key={day.dayKey}
                className="calendar-day"
                aria-labelledby={headingId}
              >
                <header className="calendar-day-head">
                  <span className="calendar-day-rule" aria-hidden="true" />
                  <h2 id={headingId}>
                    <time dateTime={day.dayKey}>{day.dayLabel}</time>
                  </h2>
                  <span className="calendar-day-count">
                    {countLabel(day.events.length, 'eveniment', 'evenimente')}
                  </span>
                </header>

                <ol className="calendar-event-list">
                  {day.events.map((event) => (
                    <li key={event.id}>
                      <EventCard
                        event={event}
                        answers={answers}
                        groups={groups}
                        relevance={relevanceOf(event)}
                        past={eventIsPast(event, now)}
                        underWay={eventIsUnderWay(event, now)}
                        highlighted={event.id === linkedId}
                        manageable
                        onReview={onReview}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
