import { useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Copy,
  FolderOpen,
  History,
  Megaphone,
  MessageSquareText,
  Plus,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { countLabel } from '../../../components/delete-for-good/delete-text';
import {
  BackLink,
  backLinkState,
  FabAction,
  focusRingClass,
  PageGrid,
  panelBoxClass,
  SectionHeader,
} from '../../../components/layout';
import { WorkFilter } from '../../../components/work-filter/WorkFilter';
import { Empty, ErrorState, Loading } from '../../../components/states';
import { Badge } from '../../../components/ui/badge';
import { buttonVariants } from '../../../components/ui/button';
import { ActionMenu } from '../../../components/ui/menu';
import { Toast } from '../../../components/ui/toast';
import { formatBucharestShortDay } from '../../../lib/calendar-time';
import { useCapability } from '../../../lib/capabilities';
import { describeFailure } from '../../../lib/command-reasons';
import { minimumLevelText } from '../../../lib/minimum-level';
import { useWorkFilter } from '../../../lib/use-work-filter';
import { chosenGroupId, type WorkFilterLevels } from '../../../lib/work-filter';
import {
  useFormInstances,
  type FormInstanceSummary,
  type FormItemKind,
} from '../../../queries/form-answers';
import {
  useFormAction,
  useForms,
  useFormStates,
  type FormAction,
  type FormState,
  type FormSummary,
} from '../../../queries/forms';
import { useGroups } from '../../../queries/reference';
import {
  ITEM_PAGE,
  locsOnSide,
  locToRead,
  postInAnnouncementsPath,
  postInResourcesPath,
  formResponsesPath,
  responsesPath,
  wantsArchive,
} from '../../forms/form-paths';
import { FormArchiveDialog } from './FormArchiveDialog';
import { FormDeleteDialog } from './FormDeleteDialog';
import {
  COPY_RECEIPT,
  FORMULARE_ARCHIVE_PATH,
  FORMULARE_PATH,
  formEditorPath,
  INSTANCE_MODE_ICON,
  INSTANCE_MODE_LABEL,
  NEW_FORM_PATH,
  questionCount,
  useReceipt,
  type FormulareState,
} from './form-text';

/** By Group only, as on Anunțuri: a Form has no Campaign or dates. */
const FILTER_LEVELS: WorkFilterLevels = { campaign: false, dates: false };

/** What the card runs at once; Arhivează asks first (FormArchiveDialog). */
type CardAction = Exclude<FormAction, 'delete' | 'archive'>;

const ACTION_FAILED: Record<CardAction, string> = {
  duplicate: 'Nu am putut duplica formularul. Reîncearcă.',
  unarchive: 'Nu am putut scoate formularul din arhivă. Reîncearcă.',
};

/** The icon the app's navigation gives each kind of item. */
const PLACE_ICON: Record<FormItemKind, LucideIcon> = {
  announcement: Megaphone,
  resource: FolderOpen,
  event: CalendarDays,
};

/** At most this many places on a card; the rest are counted. */
const PLACES_SHOWN = 3;

type PlaceEntry = {
  key: string;
  /** `null` for a closed loc: nothing carries it, so no kind is known. */
  kind: FormItemKind | null;
  title: string;
  closed: boolean;
};

/**
 * Where a Form is placed (#1231), newest first: the items carrying it now,
 * then the closed locuri that kept answers. BC and the Moderator read every
 * item from `form_states().places`, a single set's carriers included; anyone
 * else, the separate locuri they read. Under a chosen Group, only there.
 */
function placeEntries(
  state: FormState | undefined,
  locs: readonly FormInstanceSummary[],
  canWrite: boolean,
  groupId: number | undefined,
): PlaceEntry[] {
  const open: PlaceEntry[] = canWrite
    ? (state?.places ?? [])
        .filter((place) => groupId === undefined || place.groupId === groupId)
        .map((place) => ({
          key: `${place.kind}-${place.id}`,
          kind: place.kind,
          title: place.title,
          closed: false,
        }))
    : locs.flatMap((loc) =>
        loc.item && loc.closedAt === null
          ? [
              {
                key: `${loc.item.kind}-${loc.item.id}`,
                kind: loc.item.kind,
                title: loc.label ?? loc.formTitle,
                closed: false,
              },
            ]
          : [],
      );
  // A closed loc matters for its answers; an empty one is no place at all.
  const closed = locs
    .filter((loc) => loc.closedAt !== null && loc.responseCount > 0)
    .map((loc) => ({
      key: `closed-${loc.instanceId}`,
      kind: null,
      title: loc.label ?? loc.formTitle,
      closed: true,
    }));
  return [...open, ...closed];
}

/** The places, quiet: muted text, the item's own icon, three then "+n". */
function FormPlaces({ entries }: { entries: readonly PlaceEntry[] }) {
  if (entries.length === 0) return null;
  const shown = entries.slice(0, PLACES_SHOWN);
  const more = entries.length - shown.length;
  return (
    <ul
      aria-label="Locuri"
      className="m-0 grid list-none gap-0.5 p-0 text-sm text-muted-foreground"
    >
      {shown.map((entry) => {
        const Icon = entry.kind ? PLACE_ICON[entry.kind] : History;
        return (
          <li
            key={entry.key}
            data-slot="form-place"
            className="flex min-w-0 items-center gap-1.5"
          >
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">
              {entry.kind
                ? `${ITEM_PAGE[entry.kind].noun} · ${entry.title}`
                : entry.title}
            </span>
            {entry.closed && <span className="shrink-0">· închis</span>}
          </li>
        );
      })}
      {more > 0 && (
        <li className="pl-5">
          <span aria-hidden="true">+{more}</span>
          <span className="sr-only">
            și încă {countLabel(more, 'loc', 'locuri')}
          </span>
        </li>
      )}
    </ul>
  );
}

/**
 * One Form in the list: its title, its kind, its Minimum Level and where it
 * is placed (#1231). For BC and the Moderator the card itself opens the
 * editor, and it says whether the Form has Responses; for anyone else who
 * reads one of its locuri, the card opens Răspunsuri on the newest. The one
 * visible button is **Postează** for everyone who may place the Form: În
 * Anunțuri or În Resurse (decision 14). Behind ⋯, for BC: Răspunsuri when
 * they read one of its locuri, Duplică, Arhivează (which asks first: the
 * Responses go into the archive with the Form) or Scoate din arhivă, and
 * Șterge.
 */
function FormCard({
  form,
  state,
  canWrite,
  mayPlace,
  locs,
  groupId,
  busy,
  statesPending,
  onAction,
  onArchive,
  onDelete,
}: {
  form: FormSummary;
  state: FormState | undefined;
  canWrite: boolean;
  /** Writes Announcements (a Group Role, BC, the Moderator). */
  mayPlace: boolean;
  /** This Form's locuri the viewer reads, newest first. */
  locs: readonly FormInstanceSummary[];
  /** The Group the list is narrowed to, if any. */
  groupId: number | undefined;
  busy: boolean;
  /** Whether the Forms' states are still being read: Șterge waits for them. */
  statesPending: boolean;
  onAction: (action: CardAction, form: FormSummary) => void;
  onArchive: (form: FormSummary, trigger: HTMLElement | null) => void;
  onDelete: (form: FormSummary, trigger: HTMLElement | null) => void;
}) {
  const titleId = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButton = () =>
    menuRef.current?.querySelector<HTMLElement>('[data-slot="action-menu"]') ??
    null;
  const KindIcon = INSTANCE_MODE_ICON[form.instanceMode];
  const archived = form.archivedAt !== null;
  const place = mayPlace && !archived;
  // Răspunsuri opens on its newest loc with answers, or its newest.
  const newest = locToRead(locs);
  // Below BC the card is the way to the answers; BC's opens the editor.
  const readsAnswers = !canWrite && newest !== undefined;
  return (
    <article
      aria-labelledby={titleId}
      data-slot="form-card"
      className={cn(
        panelBoxClass,
        'relative flex h-full flex-col gap-3',
        (canWrite || readsAnswers) && 'pressable',
      )}
    >
      {canWrite && (
        // The whole card opens the editor; the menus sit above this link.
        <Link
          to={formEditorPath(form.id)}
          aria-label={`Editează formularul ${form.title}`}
          className={cn('absolute inset-0 rounded-[inherit]', focusRingClass)}
        />
      )}
      {readsAnswers && (
        <Link
          to={formResponsesPath(form.id, newest.instanceId)}
          state={backLinkState(location, 'Formulare')}
          aria-label={`Răspunsuri la formularul ${form.title}`}
          className={cn('absolute inset-0 rounded-[inherit]', focusRingClass)}
        />
      )}
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          // The same muted tile as a Resource's row: red is not decoration.
          className="grid size-10 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
        >
          <ClipboardList className="size-5" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h3
            id={titleId}
            className="m-0 text-base leading-snug font-bold wrap-break-word"
          >
            {form.title}
          </h3>
          <p className="m-0 text-sm text-muted-foreground">
            {questionCount(form.questionCount)} · de la{' '}
            {minimumLevelText(form.minLevel)}
            {canWrite &&
              ` · schimbat ${formatBucharestShortDay(form.updatedAt)}`}
          </p>
          <FormPlaces entries={placeEntries(state, locs, canWrite, groupId)} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline" className="h-auto min-h-5 whitespace-normal">
          <KindIcon aria-hidden="true" />
          {INSTANCE_MODE_LABEL[form.instanceMode]}
        </Badge>
        {archived && <Badge variant="secondary">Arhivat</Badge>}
        {canWrite && state?.locked && <Badge>Are răspunsuri</Badge>}
      </div>

      {(place || canWrite) && (
        <div className="mt-auto flex items-center justify-end gap-2">
          {place && (
            <ActionMenu
              className="relative z-10"
              trigger={
                <>
                  <Megaphone aria-hidden="true" />
                  Postează{' '}
                  <span className="sr-only">formularul {form.title}</span>
                  <ChevronDown aria-hidden="true" />
                </>
              }
              items={[
                {
                  label: 'În Anunțuri',
                  icon: Megaphone,
                  onSelect: () =>
                    void navigate(postInAnnouncementsPath(form.id)),
                },
                {
                  label: 'În Resurse',
                  icon: FolderOpen,
                  onSelect: () => void navigate(postInResourcesPath(form.id)),
                },
              ]}
            />
          )}
          {canWrite && (
            <div ref={menuRef} className="relative z-10">
              <ActionMenu
                label={`Mai multe pentru ${form.title}`}
                items={[
                  newest && {
                    label: 'Răspunsuri',
                    icon: MessageSquareText,
                    onSelect: () =>
                      void navigate(
                        formResponsesPath(form.id, newest.instanceId),
                        {
                          state: backLinkState(location, 'Formulare'),
                        },
                      ),
                  },
                  {
                    label: 'Duplică',
                    icon: Copy,
                    disabled: busy,
                    onSelect: () => onAction('duplicate', form),
                  },
                  archived
                    ? {
                        label: 'Scoate din arhivă',
                        icon: ArchiveRestore,
                        disabled: busy,
                        onSelect: () => onAction('unarchive', form),
                      }
                    : {
                        label: 'Arhivează',
                        icon: Archive,
                        disabled: busy,
                        onSelect: () => onArchive(form, menuButton()),
                      },
                  {
                    label: 'Șterge',
                    icon: Trash2,
                    destructive: true,
                    disabled: busy || statesPending,
                    onSelect: () => onDelete(form, menuButton()),
                  },
                ]}
              />
            </div>
          )}
        </div>
      )}
    </article>
  );
}

const NO_LOCS: readonly FormInstanceSummary[] = [];

function FormList({
  label,
  forms,
  states,
  locsByForm,
  ...card
}: {
  label: string;
  forms: readonly FormSummary[];
  states: Map<number, FormState> | undefined;
  locsByForm: Map<number, FormInstanceSummary[]>;
} & Omit<Parameters<typeof FormCard>[0], 'form' | 'state' | 'locs'>) {
  return (
    <PageGrid columns={2} as="ul" role="list" aria-label={label} equalHeights>
      {forms.map((form) => (
        <li key={form.id}>
          <FormCard
            form={form}
            state={states?.get(form.id)}
            locs={locsByForm.get(form.id) ?? NO_LOCS}
            {...card}
          />
        </li>
      ))}
    </PageGrid>
  );
}

/**
 * Administrare › Formulare (R67 §D page 1, Direction 1): the Forms the
 * viewer may place. A Group Manager or Responsible sees the Forms at or
 * below their Level, to place them from an item's own form; BC and the
 * Moderator see every Form and write them: Creează (the page's plus
 * button), Editează, Duplică, Arhivează, Șterge. Archived Forms, their
 * Responses with them, are BC's archive (`?arhiva=1`), opened by the button
 * under the last active Form (2026-12-04). Which Forms come back is the
 * server's decision (`forms_read`).
 */
export default function FormulareTab() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const opened = useReceipt();
  const canWrite = useCapability('manageRoles').data === true;
  const mayPlace = useCapability('managesAnyGroup').data === true;
  const forms = useForms();
  const groups = useGroups();
  const filter = useWorkFilter(FILTER_LEVELS);
  // Only BC and the Moderator are given archived Forms (`forms_read`).
  const showArchive = canWrite && wantsArchive(params);
  // The archive is short and BC's alone: it lists every archived Form.
  const groupId = showArchive ? undefined : chosenGroupId(filter.value);
  // Every loc the viewer reads, and under a chosen Group the ones there: a
  // separate loc by its own Group, a single set by the Groups of the items
  // carrying it now (`form_instance_list`).
  const allLocs = useFormInstances();
  const groupLocs = useFormInstances(
    groupId === undefined ? {} : { groupId },
    groupId !== undefined,
  );
  const locs = groupId === undefined ? allLocs : groupLocs;
  const locsByForm = useMemo(() => {
    const byForm = new Map<number, FormInstanceSummary[]>();
    for (const loc of locs.data ?? []) {
      const list = byForm.get(loc.formId) ?? [];
      list.push(loc);
      byForm.set(loc.formId, list);
    }
    return byForm;
  }, [locs.data]);
  const filterGroups = useMemo(
    () => [...(groups.data?.values() ?? [])],
    [groups.data],
  );
  const states = useFormStates(canWrite);
  const act = useFormAction();
  // A receipt only confirms: a Toast. A refusal stays on the page.
  const [receipt, setReceipt] = useState<string | null>(opened);
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<FormSummary | null>(null);
  const [archiving, setArchiving] = useState<FormSummary | null>(null);
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const archiveTrigger = useRef<HTMLElement | null>(null);
  const archivedId = useId();

  // A chosen Group keeps the Forms placed on something in it: one nobody
  // has used there shows only with no Group chosen.
  const all = (forms.data ?? []).filter(
    (form) => groupId === undefined || locsByForm.has(form.id),
  );
  const active = all.filter((form) => form.archivedAt === null);
  // Every archived Form, whatever Group is chosen: the button counts them.
  const archived = (forms.data ?? []).filter(
    (form) => form.archivedAt !== null,
  );
  // Răspunsuri beside Filtrează reads the active Forms' locuri; the
  // archive's are read from the archive.
  const activeLocs = locsOnSide(allLocs.data ?? [], false);
  const archivedLocs = locsOnSide(allLocs.data ?? [], true);

  function run(action: CardAction, form: FormSummary) {
    setReceipt(null);
    setFailure(null);
    act.mutate(
      { action, formId: form.id },
      {
        onSuccess: (id) => {
          if (action === 'duplicate') {
            const state: FormulareState = { receipt: COPY_RECEIPT };
            void navigate(formEditorPath(id), { state });
            return;
          }
          setReceipt(
            `Formularul „${form.title}” a fost scos din arhivă, cu răspunsurile lui.`,
          );
        },
        onError: (error) =>
          setFailure(describeFailure(error, ACTION_FAILED[action]).message),
      },
    );
  }

  function askToArchive(form: FormSummary, trigger: HTMLElement | null) {
    setReceipt(null);
    setFailure(null);
    archiveTrigger.current = trigger;
    setArchiving(form);
  }

  const card = {
    states: states.data,
    locsByForm,
    groupId,
    canWrite,
    mayPlace,
    busy: act.isPending,
    statesPending: canWrite && states.isPending === true,
    onAction: run,
    onArchive: askToArchive,
    onDelete: (form: FormSummary, trigger: HTMLElement | null) => {
      setReceipt(null);
      setFailure(null);
      deleteTrigger.current = trigger;
      setDeleting(form);
    },
  };

  const failureLine = failure && (
    <p role="alert" className="m-0 text-sm text-destructive">
      {failure}
    </p>
  );

  const loadState = forms.isPending ? (
    <Loading label="Se încarcă formularele…" />
  ) : forms.isError ? (
    <ErrorState
      error={forms.error}
      text="Nu am putut încărca formularele."
      onRetry={() => void forms.refetch()}
      retrying={forms.isFetching}
    />
  ) : null;

  const dialogs = (
    <>
      <FormDeleteDialog
        form={deleting}
        state={deleting ? states.data?.get(deleting.id) : undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        returnFocus={() => deleteTrigger.current}
        onDeleted={(form) =>
          setReceipt(`Formularul „${form.title}” a fost șters definitiv.`)
        }
        onArchive={(form) => askToArchive(form, deleteTrigger.current)}
      />
      <FormArchiveDialog
        form={archiving}
        state={archiving ? states.data?.get(archiving.id) : undefined}
        onOpenChange={(open) => {
          if (!open) setArchiving(null);
        }}
        returnFocus={() => archiveTrigger.current}
        onArchived={(form) =>
          setReceipt(
            `Formularul „${form.title}” a fost arhivat, cu răspunsurile lui.`,
          )
        }
      />
      {receipt && <Toast onClose={() => setReceipt(null)}>{receipt}</Toast>}
    </>
  );

  if (showArchive)
    return (
      <>
        <BackLink to={FORMULARE_PATH} label="Formulare active" />
        <section aria-labelledby={archivedId} className="flex flex-col gap-3">
          <SectionHeader
            titleId={archivedId}
            title="Arhivate"
            control={
              archivedLocs.length > 0 ? (
                <Link
                  to={responsesPath(undefined, true)}
                  state={backLinkState(location, 'Arhivate')}
                  className={cn(buttonVariants({ variant: 'outline' }))}
                >
                  <MessageSquareText aria-hidden="true" />
                  Răspunsuri
                </Link>
              ) : undefined
            }
          />
          {failureLine}
          {loadState ??
            (archived.length === 0 ? (
              <Empty bare text="Niciun formular arhivat." />
            ) : (
              <FormList label="Formulare arhivate" forms={archived} {...card} />
            ))}
        </section>
        {dialogs}
      </>
    );

  return (
    <>
      {canWrite && (
        <FabAction
          label="Creează formular"
          icon={Plus}
          onSelect={() => void navigate(NEW_FORM_PATH)}
        />
      )}

      {/* The tab (on a phone, the page's title) already says Formulare. */}
      <section aria-label="Formulare" className="flex flex-col gap-3">
        {failureLine}
        <WorkFilter
          label="Filtre formulare"
          groups={filterGroups}
          campaigns={[]}
          levels={FILTER_LEVELS}
          alwaysShowGroups
          preferredNotice={false}
          hint="Doar formularele puse pe ceva din grupul ales: un anunț al lui sau, pentru un singur set, un anunț care îl poartă acum."
          // Every active Form's loc the viewer reads, a Form above their
          // Level included: a button beside Filtrează, of its size (#1231).
          trailing={
            activeLocs.length > 0 ? (
              <Link
                to={responsesPath()}
                state={backLinkState(location, 'Formulare')}
                className={cn(buttonVariants({ variant: 'outline' }))}
              >
                <MessageSquareText aria-hidden="true" />
                Răspunsuri
              </Link>
            ) : undefined
          }
        />
        {loadState ??
          (groupId !== undefined && groupLocs.isPending ? (
            <Loading label="Se încarcă formularele…" />
          ) : groupId !== undefined && groupLocs.isError ? (
            <ErrorState
              error={groupLocs.error}
              text="Nu am putut încărca formularele grupului."
              onRetry={() => void groupLocs.refetch()}
              retrying={groupLocs.isFetching}
            />
          ) : active.length === 0 ? (
            <Empty
              bare
              text={
                groupId !== undefined
                  ? 'Niciun formular pus pe ceva din acest grup.'
                  : !canWrite
                    ? 'Niciun formular pentru nivelul tău încă.'
                    : archived.length > 0
                      ? 'Niciun formular activ. Scrie unul cu „Creează formular”.'
                      : 'Niciun formular încă. Scrie primul cu „Creează formular”.'
              }
            />
          ) : (
            <FormList label="Formulare active" forms={active} {...card} />
          ))}
        {/* Under the last active Form: the archive, with its count. */}
        {canWrite && archived.length > 0 && (
          <Link
            to={FORMULARE_ARCHIVE_PATH}
            data-slot="archive-link"
            className={cn(buttonVariants({ variant: 'outline' }), 'self-start')}
          >
            <Archive aria-hidden="true" />
            Formulare arhivate
            <Badge variant="secondary">{archived.length}</Badge>
          </Link>
        )}
      </section>

      {dialogs}
    </>
  );
}
