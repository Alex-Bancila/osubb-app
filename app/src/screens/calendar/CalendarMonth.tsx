import { useMemo, useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';

import { EmptyState, Panel } from '../../components/layout';
import { ApprovalRequestsButton } from '../../components/approvals/ApprovalRequestsButton';
import { ErrorState } from '../../components/states';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import type { WorkFilterState } from '../../lib/use-work-filter';
import {
  chosenGroupId,
  parseWorkFilter,
  serializeWorkFilter,
} from '../../lib/work-filter';
import { usePendingCandidatureTasks } from '../../queries/calendar-tasks';
import { useMyEventAnswers } from '../../queries/event-rsvp';
import { useEventsInRange, type EventPresentation } from '../../queries/events';
import type { Group } from '../../queries/reference';
import {
  useManagedTasksInRange,
  useMyTasksInRange,
} from '../../queries/task-lists';
import { useTaskManagement } from '../../queries/task-tabs';
import {
  awaitsDecision,
  buildMonthGrid,
  calendarTasks,
  dayCellLayout,
  dayKeyHeading,
  daySummary,
  eventIsPast,
  eventIsUnderWay,
  eventRangeForDays,
  filterEvents,
  filterTasks,
  gridBounds,
  itemsByDay,
  layoutWeekBars,
  monthBounds,
  monthLabel,
  monthOfDay,
  relevanceColor,
  shiftMonth,
  TASK_SOURCE_LABELS,
  WEEKDAYS,
  type CalendarDay,
  type CalendarTask,
  type EventRelevance,
  type MonthKey,
  type WeekBar,
} from './calendar-presentation';
import { CalendarGroupEmpty } from './CalendarGroupEmpty';
import EventCard from './EventCard';

/** Chips a day cell draws before it says "+N". */
const CHIPS_PER_DAY = 3;

/** No preferred-Groups filter: everything is shown. */
const keepAll = () => true;

/**
 * **Lună**: the month grid (#692). Each day carries the readable Events that
 * start on it and the member's Task deadlines; tapping a day lists it below.
 * An Event over several days (#1098, R63) is one bar across them, broken at
 * the week rows, above the day's own chips; the day lists it on each of them.
 * The Work Filter's range picks the month (its first day's) and bounds the
 * chips; the arrows move a whole month by writing that month as the range.
 */
export function CalendarMonth({
  month,
  now,
  todayKey,
  filter,
  groups,
  relevanceOf,
  keepEvent = keepAll,
  keepGroup = keepAll,
  showManaged,
  onShowManagedChange: setShowManaged,
  onReview,
}: {
  month: MonthKey;
  /** The screen's clock, in milliseconds (a render must not read the time). */
  now: number;
  todayKey: string;
  filter: WorkFilterState;
  groups: Map<number, Group> | undefined;
  relevanceOf: (event: EventPresentation) => EventRelevance;
  /** R43: whether an Event is shown under the preferred Groups. */
  keepEvent?: (event: EventPresentation) => boolean;
  /** R43: whether a managed Task's Group is shown; the member's own deadlines always are. */
  keepGroup?: (groupId: number) => boolean;
  /** **Taskurile gestionate**, kept by the screen: its Work Filter reads it too (#845). */
  showManaged: boolean;
  onShowManagedChange: (next: boolean) => void;
  /**
   * Opens a pending Event's review, for a Member who decides it: from its
   * card under the grid, and from its chip (2026-10-18).
   */
  onReview?: (eventId: number) => void;
}) {
  const [, setParams] = useSearchParams();
  const weeks = useMemo(
    () => buildMonthGrid(month, todayKey),
    [month, todayKey],
  );
  const grid = useMemo(() => gridBounds(weeks), [weeks]);
  const range = useMemo(
    () => (filter.params ? eventRangeForDays(grid.first, grid.last) : null),
    [filter.params, grid.first, grid.last],
  );
  const events = useEventsInRange(range);
  // The cards under the grid take their answers from one read (#1134).
  const answers = useMyEventAnswers();
  // The Tasks with a deadline on the grid, open and finished: one month's
  // worth, never the whole list (#1053, ruling R55).
  const taskRange = useMemo(
    () => (range?.from && range.to ? { from: range.from, to: range.to } : null),
    [range],
  );

  const mine = useMyTasksInRange(taskRange);
  const candidatures = usePendingCandidatureTasks();
  const management = useTaskManagement();
  const managesTasks = management.data === true;
  const managed = useManagedTasksInRange(
    taskRange,
    managesTasks && showManaged,
  );

  const tasks = useMemo(
    () =>
      calendarTasks(
        {
          own: mine.data,
          candidate: candidatures.data,
          managed: managesTasks && showManaged ? managed.data : null,
        },
        groups,
      ),
    [
      mine.data,
      candidatures.data,
      managed.data,
      managesTasks,
      showManaged,
      groups,
    ],
  );
  const shownEvents = useMemo(
    () => filterEvents(events.data ?? [], filter.value).filter(keepEvent),
    [events.data, filter.value, keepEvent],
  );
  const byDay = useMemo(
    () =>
      itemsByDay(
        shownEvents,
        filterTasks(tasks, filter.value).filter(
          (task) => task.source !== 'managed' || keepGroup(task.groupId),
        ),
        grid,
      ),
    [shownEvents, tasks, filter.value, keepGroup, grid],
  );
  // #1098 (R63): each week row's several-day Events, laid out in lanes.
  const barsByWeek = useMemo(
    () => weeks.map((week) => layoutWeekBars(week, shownEvents)),
    [weeks, shownEvents],
  );

  // The day listed below the grid; today's when today is in this month. A day
  // chosen in another month is forgotten when the month changes.
  const [picked, setPicked] = useState<{ month: MonthKey; day: string }>();
  const selectedDay =
    picked?.month === month
      ? picked.day
      : monthOfDay(todayKey) === month
        ? todayKey
        : null;

  function goToMonth(next: MonthKey | null) {
    const bounds = next ? monthBounds(next) : null;
    setParams(
      (current) =>
        serializeWorkFilter(
          {
            ...parseWorkFilter(current),
            from: bounds?.first,
            to: bounds?.last,
          },
          current,
        ),
      { replace: true },
    );
  }

  const taskError = mine.isError || candidatures.isError || managed.isError;
  const tasksLoading =
    mine.isPending ||
    candidatures.isPending ||
    (managesTasks && showManaged && managed.isPending);
  const selected = selectedDay ? byDay.get(selectedDay) : undefined;
  const hasItems = Boolean(
    selected && (selected.events.length > 0 || selected.tasks.length > 0),
  );
  const heading = selectedDay ? dayKeyHeading(selectedDay) : null;

  function eventChip(event: EventPresentation): MonthChip {
    return {
      key: `e${event.id}`,
      // Only a request opens its review (review I1).
      reviewId: awaitsDecision(event) ? event.id : null,
      kind: 'event',
      title: event.title,
      color: relevanceColor(event, relevanceOf(event), groups),
      other: relevanceOf(event) === 'other',
      cancelled: event.cancelledAt !== null,
      // A request BC or its author reads before it is
      // published (spec 2026-10-11): marked, not hidden.
      pending: event.approvalStatus === 'pending',
      rejected: event.approvalStatus === 'rejected',
    };
  }
  // R40: a chosen Group with no Event or deadline in this month says so in
  // place of an empty grid — once the deadlines have settled, so a slow or
  // failed Task read never reads as "nothing".
  const groupMonthEmpty =
    chosenGroupId(filter.value) !== undefined &&
    !tasksLoading &&
    !taskError &&
    ![...byDay.keys()].some((day) => monthOfDay(day) === month);

  return (
    <div className="calendar-month-view">
      <div className="calendar-month-bar">
        {/* The month sits between its arrows (C2), so what they move is
            where the eye already is. */}
        <div className="calendar-month-nav">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Luna anterioară: ${monthLabel(shiftMonth(month, -1))}`}
            onClick={() => goToMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <h2 className="calendar-month-label" aria-live="polite">
            {monthLabel(month)}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Luna următoare: ${monthLabel(shiftMonth(month, 1))}`}
            onClick={() => goToMonth(shiftMonth(month, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
          {monthOfDay(todayKey) !== month && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => goToMonth(null)}
            >
              Luna curentă
            </Button>
          )}
        </div>
        {/* The toggle and the Cereri de aprobare icon (spec 2026-10-11) share
            the row's right end, so the bar keeps its two sides. */}
        <div className="flex items-center gap-2 empty:hidden">
          {managesTasks && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="calendar-managed-toggle"
              aria-pressed={showManaged ? 'true' : 'false'}
              onClick={() => setShowManaged(!showManaged)}
            >
              <span className="calendar-switch" aria-hidden="true" />
              Taskurile gestionate
            </Button>
          )}
          <ApprovalRequestsButton kind="event" />
        </div>
      </div>

      {!filter.params ? (
        <p className="calendar-notice" role="status">
          Corectează perioada din filtre ca să vezi luna.
        </p>
      ) : events.isPending ? (
        <MonthSkeleton weeks={weeks} />
      ) : events.isError ? (
        <ErrorState
          error={events.error}
          text="Nu am putut încărca evenimentele."
          onRetry={() => void events.refetch()}
        />
      ) : groupMonthEmpty ? (
        <CalendarGroupEmpty filter={filter}>
          Nimic în luna aceasta.
        </CalendarGroupEmpty>
      ) : (
        <>
          <table className="calendar-grid" aria-label={monthLabel(month)}>
            <thead>
              <tr>
                {WEEKDAYS.map((weekday) => (
                  <th key={weekday.long} scope="col">
                    <abbr title={weekday.long}>{weekday.short}</abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week, row) => (
                <tr key={week[0]?.dayKey}>
                  {week.map((day, column) => {
                    const items = byDay.get(day.dayKey);
                    // A several-day Event is drawn as its bar, not a chip.
                    const chips = [
                      ...(items?.events ?? [])
                        .filter((event) => !event.multiDay)
                        .map(eventChip),
                      ...(items?.tasks ?? []).map((task) => ({
                        key: `t${task.id}`,
                        reviewId: null,
                        kind: 'task' as const,
                        title: task.title,
                        color: task.color,
                        other: false,
                        cancelled: false,
                        pending: false,
                        rejected: false,
                      })),
                    ];
                    const cell = dayCellLayout(
                      column,
                      barsByWeek[row] ?? [],
                      chips.length,
                      CHIPS_PER_DAY,
                    );
                    return (
                      <td
                        key={day.dayKey}
                        className={cn(!day.inMonth && 'is-outside')}
                      >
                        <button
                          type="button"
                          className="calendar-cell"
                          aria-label={daySummary(day.dayKey, items)}
                          aria-pressed={
                            selectedDay === day.dayKey ? 'true' : 'false'
                          }
                          aria-current={day.isToday ? 'date' : undefined}
                          onClick={(clicked) => {
                            setPicked({ month, day: day.dayKey });
                            // A decider's click on a pending Event's chip
                            // opens its review too. The cell stays the day's
                            // one button: a keyboard picks the day, then
                            // reaches the review on the card below.
                            const chip = (
                              clicked.target as Element
                            ).closest<HTMLElement>('[data-review-event]');
                            if (chip && onReview)
                              onReview(Number(chip.dataset.reviewEvent));
                          }}
                        >
                          <span className="calendar-cell-number">
                            {day.dayNumber}
                          </span>
                          <span className="calendar-chips" aria-hidden="true">
                            {cell.lanes.map((bar, lane) =>
                              bar ? (
                                <BarSegment
                                  key={`b${bar.event.id}`}
                                  bar={bar}
                                  column={column}
                                  chip={eventChip(bar.event)}
                                  reviewable={onReview !== undefined}
                                />
                              ) : (
                                <span
                                  key={`gap${lane}`}
                                  className="calendar-chip is-lane-gap"
                                />
                              ),
                            )}
                            {chips.slice(0, cell.chipsShown).map((chip) => (
                              <span
                                key={chip.key}
                                data-review-event={
                                  onReview
                                    ? (chip.reviewId ?? undefined)
                                    : undefined
                                }
                                className={cn(
                                  'calendar-chip',
                                  chip.kind === 'task' && 'is-task',
                                  chip.other && 'is-other',
                                  chip.cancelled && 'is-cancelled',
                                  chip.pending && 'is-pending',
                                  chip.rejected && 'is-rejected',
                                )}
                                style={
                                  {
                                    '--chip-color': chip.color,
                                  } as CSSProperties
                                }
                              >
                                {chip.kind === 'task' && (
                                  <Flag className="calendar-chip-icon" />
                                )}
                                <span className="calendar-chip-text">
                                  {chip.title}
                                </span>
                              </span>
                            ))}
                            {cell.overflow > 0 && (
                              <span className="calendar-chip-more">
                                +{cell.overflow}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <p className="calendar-legend">
            <span className="calendar-legend-item">
              <span className="calendar-legend-swatch" aria-hidden="true" />
              Eveniment
            </span>
            <span className="calendar-legend-item">
              <Flag className="size-3.5" aria-hidden="true" />
              Termen de task
            </span>
          </p>

          {taskError ? (
            <div className="calendar-notice" role="alert">
              <p>Nu am putut încărca termenele taskurilor.</p>
              <Button
                variant="outline"
                onClick={() => {
                  if (mine.isError) void mine.refetch();
                  if (candidatures.isError) void candidatures.refetch();
                  if (managed.isError) void managed.refetch();
                }}
              >
                Reîncarcă termenele
              </Button>
            </div>
          ) : (
            tasksLoading && (
              <p className="calendar-notice" role="status">
                Se încarcă termenele taskurilor…
              </p>
            )
          )}

          {/* One column under the grid (C1): the kit's header over the day's
              cards, or over a box as tall as its one sentence. */}
          <Panel
            className="calendar-selected-day"
            eyebrow={heading?.weekday}
            icon={CalendarDays}
            title={
              selectedDay && heading ? (
                <time dateTime={selectedDay}>{heading.date}</time>
              ) : (
                'Ziua aleasă'
              )
            }
            bare={hasItems}
            stack={hasItems ? 4 : undefined}
          >
            {!selectedDay ? (
              <EmptyState>
                Alege o zi din lună ca să vezi ce conține.
              </EmptyState>
            ) : !selected || !hasItems ? (
              <EmptyState>Nimic programat în această zi.</EmptyState>
            ) : (
              <>
                {selected.events.length > 0 && (
                  <ol className="calendar-day-list" aria-label="Evenimente">
                    {selected.events.map((event) => (
                      <li key={event.id}>
                        <EventCard
                          event={event}
                          answers={answers}
                          groups={groups}
                          relevance={relevanceOf(event)}
                          past={eventIsPast(event, now)}
                          underWay={eventIsUnderWay(event, now)}
                          manageable
                          onReview={onReview}
                        />
                      </li>
                    ))}
                  </ol>
                )}
                {selected.tasks.length > 0 && (
                  <ul className="calendar-day-list" aria-label="Termene">
                    {selected.tasks.map((task) => (
                      <li key={task.id}>
                        <TaskDayRow task={task} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

/** One line of a day cell: an Event's or a Task deadline's chip. */
type MonthChip = {
  key: string;
  reviewId: number | null;
  kind: 'event' | 'task';
  title: string;
  color: string;
  other: boolean;
  cancelled: boolean;
  pending: boolean;
  rejected: boolean;
};

/**
 * A several-day Event's piece in one day cell (#1098, R63): the cells of a
 * row join into one bar — square where the bar goes on, rounded at its two
 * ends — and the first day of each row carries its title, drawn across the
 * days it still covers in that row.
 */
function BarSegment({
  bar,
  column,
  chip,
  reviewable,
}: {
  bar: WeekBar;
  column: number;
  chip: MonthChip;
  reviewable: boolean;
}) {
  const last = bar.startColumn + bar.span - 1;
  const head = column === bar.startColumn;
  return (
    <span
      data-review-event={reviewable ? (chip.reviewId ?? undefined) : undefined}
      data-event-bar={bar.event.id}
      className={cn(
        'calendar-chip is-span',
        head && 'is-span-head',
        (column > bar.startColumn || bar.continuesBefore) && 'goes-on-before',
        (column < last || bar.continuesAfter) && 'goes-on-after',
        column > bar.startColumn && 'joins-before',
        column < last && 'joins-after',
        chip.other && 'is-other',
        chip.cancelled && 'is-cancelled',
        chip.pending && 'is-pending',
        chip.rejected && 'is-rejected',
      )}
      style={
        {
          '--chip-color': chip.color,
          '--span-days': last - column + 1,
        } as CSSProperties
      }
    >
      {head && <span className="calendar-chip-text">{chip.title}</span>}
    </span>
  );
}

/** A Task deadline under the grid: compact, and a link into the Tracker. */
/**
 * The month while its Events are read: the grid is known before any of them
 * arrives, so the page keeps its shape and fills in, rather than a stack of
 * bars standing where the month will be. Nothing in it can be pressed yet.
 */
function MonthSkeleton({ weeks }: { weeks: CalendarDay[][] }) {
  const label = 'Se încarcă luna…';
  return (
    <div role="status" aria-label={label} data-slot="loading-state">
      <span className="sr-only">{label}</span>
      <table className="calendar-grid" aria-hidden="true">
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday.long} scope="col">
                {weekday.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, row) => (
            <tr key={week[0]?.dayKey}>
              {week.map((day, column) => (
                <td
                  key={day.dayKey}
                  className={cn(!day.inMonth && 'is-outside')}
                >
                  <span className="calendar-cell">
                    <span className="calendar-cell-number">
                      {day.dayNumber}
                    </span>
                    {/* A few placeholder chips, spread over the grid. */}
                    {day.inMonth && (row * 7 + column) % 3 === 0 && (
                      <span
                        data-slot="skeleton"
                        className="block h-4 w-4/5 animate-pulse rounded bg-muted motion-reduce:animate-none"
                      />
                    )}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskDayRow({ task }: { task: CalendarTask }) {
  return (
    <Link
      to={`/tracker?task=${task.id}`}
      className="calendar-task-row"
      style={{ '--chip-color': task.color } as CSSProperties}
    >
      <span className="calendar-task-stripe" aria-hidden="true" />
      <span className="calendar-task-main">
        <span className="calendar-task-title">{task.title}</span>
        <span className="calendar-task-meta">
          <span>{task.groupLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{TASK_SOURCE_LABELS[task.source]}</span>
        </span>
      </span>
      <span className="calendar-task-side">
        <span className="calendar-task-time">
          Termen <time dateTime={task.deadline}>{task.time}</time>
        </span>
        <span className="calendar-task-status">{task.statusLabel}</span>
      </span>
    </Link>
  );
}
