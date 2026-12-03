import { useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  ClipboardList,
  Copy,
  FolderOpen,
  Megaphone,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { cn } from 'cn';
import { countLabel } from '../../../components/delete-for-good/delete-text';
import {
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
import { formatBucharestShortDay } from '../../../lib/calendar-time';
import { useCapability } from '../../../lib/capabilities';
import { describeFailure } from '../../../lib/command-reasons';
import { minimumLevelText } from '../../../lib/minimum-level';
import { useWorkFilter } from '../../../lib/use-work-filter';
import { chosenGroupId, type WorkFilterLevels } from '../../../lib/work-filter';
import {
  useFormInstances,
  type FormInstanceSummary,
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
  postInAnnouncementsPath,
  postInResourcesPath,
  RESPONSES_PATH,
  responsesPath,
} from '../../forms/form-paths';
import { FormDeleteDialog } from './FormDeleteDialog';
import {
  formEditorPath,
  INSTANCE_MODE_ICON,
  INSTANCE_MODE_LABEL,
  NEW_FORM_PATH,
  questionCount,
  useReceipt,
  type FormulareState,
} from './form-text';

type Notice = { tone: 'done' | 'failed'; text: string };

/** By Group only, as on Anunțuri: a Form has no Campaign or dates. */
const FILTER_LEVELS: WorkFilterLevels = { campaign: false, dates: false };

const ACTION_FAILED: Record<Exclude<FormAction, 'delete'>, string> = {
  duplicate: 'Nu am putut duplica formularul. Reîncearcă.',
  archive: 'Nu am putut arhiva formularul. Reîncearcă.',
  unarchive: 'Nu am putut scoate formularul din arhivă. Reîncearcă.',
};

/**
 * One Form in the list: its title (for BC the way into the editor), its kind,
 * its Minimum Level and its size; for BC and the Moderator also whether it has
 * Responses or sits on an item, and Editează with Duplică, Arhivează and
 * Șterge behind ⋯. For everyone who may place it, **Postează în Anunțuri**
 * and **Postează în Resurse** (decision 14), and **Răspunsuri** when they read one of its locuri.
 */
function FormCard({
  form,
  state,
  canWrite,
  mayPlace,
  locs,
  busy,
  statesPending,
  onAction,
  onDelete,
}: {
  form: FormSummary;
  state: FormState | undefined;
  canWrite: boolean;
  /** Writes Announcements (a Group Role, BC, the Moderator). */
  mayPlace: boolean;
  /** This Form's locuri the viewer reads, newest first. */
  locs: readonly FormInstanceSummary[];
  busy: boolean;
  /** Whether the Forms' states are still being read: Șterge waits for them. */
  statesPending: boolean;
  onAction: (action: Exclude<FormAction, 'delete'>, form: FormSummary) => void;
  onDelete: (form: FormSummary, trigger: HTMLElement | null) => void;
}) {
  const titleId = useId();
  const location = useLocation();
  const menuRef = useRef<HTMLDivElement>(null);
  const KindIcon = INSTANCE_MODE_ICON[form.instanceMode];
  const archived = form.archivedAt !== null;
  const place = mayPlace && !archived;
  const newest = locs[0];
  return (
    <article
      aria-labelledby={titleId}
      data-slot="form-card"
      className={cn(panelBoxClass, 'flex h-full flex-col gap-3')}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-md',
            archived
              ? 'bg-muted text-muted-foreground'
              : 'bg-primary/10 text-primary',
          )}
        >
          <ClipboardList className="size-5" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h3
            id={titleId}
            className="m-0 text-base leading-snug font-bold wrap-break-word"
          >
            {canWrite ? (
              <Link
                to={formEditorPath(form.id)}
                className={cn(
                  'rounded-sm text-foreground no-underline underline-offset-4 hover:underline',
                  focusRingClass,
                )}
              >
                {form.title}
              </Link>
            ) : (
              form.title
            )}
          </h3>
          <p className="m-0 text-sm text-muted-foreground">
            {questionCount(form.questionCount)} · de la{' '}
            {minimumLevelText(form.minLevel)}
            {canWrite &&
              ` · schimbat ${formatBucharestShortDay(form.updatedAt)}`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline" className="h-auto min-h-5 whitespace-normal">
          <KindIcon aria-hidden="true" />
          {INSTANCE_MODE_LABEL[form.instanceMode]}
        </Badge>
        {archived && <Badge variant="secondary">Arhivat</Badge>}
        {canWrite && state?.locked && <Badge>Are răspunsuri</Badge>}
        {canWrite && state?.inUse && (
          <Badge>Pus pe un anunț sau o resursă</Badge>
        )}
      </div>

      {(canWrite || place || newest) && (
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {place && (
            <Link
              to={postInAnnouncementsPath(form.id)}
              data-slot="post-in-announcements"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'no-underline',
              )}
            >
              <Megaphone aria-hidden="true" />
              Postează în Anunțuri{' '}
              <span className="sr-only">formularul {form.title}</span>
            </Link>
          )}
          {place && (
            <Link
              to={postInResourcesPath(form.id)}
              data-slot="post-in-resources"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'no-underline',
              )}
            >
              <FolderOpen aria-hidden="true" />
              Postează în Resurse{' '}
              <span className="sr-only">formularul {form.title}</span>
            </Link>
          )}
          {newest && (
            <Link
              to={responsesPath(newest.instanceId)}
              state={backLinkState(location, 'Formulare')}
              data-slot="form-responses-link"
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'no-underline',
              )}
            >
              <MessageSquareText aria-hidden="true" />
              Răspunsuri · {countLabel(locs.length, 'loc', 'locuri')}{' '}
              <span className="sr-only">pentru {form.title}</span>
            </Link>
          )}
          {canWrite && (
            <div
              ref={menuRef}
              className="ml-auto flex items-center justify-end gap-2"
            >
              <Link
                to={formEditorPath(form.id)}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'no-underline',
                )}
              >
                <Pencil aria-hidden="true" />
                Editează{' '}
                <span className="sr-only">formularul {form.title}</span>
              </Link>
              <ActionMenu
                label={`Mai multe pentru ${form.title}`}
                items={[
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
                        onSelect: () => onAction('archive', form),
                      },
                  {
                    label: 'Șterge',
                    icon: Trash2,
                    destructive: true,
                    disabled: busy || statesPending,
                    onSelect: () =>
                      onDelete(
                        form,
                        menuRef.current?.querySelector<HTMLElement>(
                          '[data-slot="action-menu"]',
                        ) ?? null,
                      ),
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
 * Moderator see every Form, archived ones apart and marked, and write them:
 * Creează (the page's plus button), Editează, Duplică, Arhivează, Șterge.
 * Which Forms come back is the server's decision (`forms_read`).
 */
export default function FormulareTab() {
  const navigate = useNavigate();
  const opened = useReceipt();
  const canWrite = useCapability('manageRoles').data === true;
  const mayPlace = useCapability('managesAnyGroup').data === true;
  const forms = useForms();
  const groups = useGroups();
  const filter = useWorkFilter(FILTER_LEVELS);
  const groupId = chosenGroupId(filter.value);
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
  const [notice, setNotice] = useState<Notice | null>(() =>
    opened ? { tone: 'done', text: opened } : null,
  );
  const [deleting, setDeleting] = useState<FormSummary | null>(null);
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const listId = useId();
  const archivedId = useId();

  // A chosen Group keeps the Forms placed on something in it: one nobody
  // has used there shows only with no Group chosen.
  const all = (forms.data ?? []).filter(
    (form) => groupId === undefined || locsByForm.has(form.id),
  );
  const active = all.filter((form) => form.archivedAt === null);
  const archived = all.filter((form) => form.archivedAt !== null);

  function run(action: Exclude<FormAction, 'delete'>, form: FormSummary) {
    setNotice(null);
    act.mutate(
      { action, formId: form.id },
      {
        onSuccess: (id) => {
          if (action === 'duplicate') {
            const state: FormulareState = {
              receipt:
                'Copia a fost creată. Schimb-o cum vrei, apoi salveaz-o.',
            };
            void navigate(formEditorPath(id), { state });
            return;
          }
          setNotice({
            tone: 'done',
            text:
              action === 'archive'
                ? `Formularul „${form.title}” a fost arhivat. Nu mai poate fi pus nicăieri; răspunsurile lui rămân.`
                : `Formularul „${form.title}” a fost scos din arhivă.`,
          });
        },
        onError: (error) =>
          setNotice({
            tone: 'failed',
            text: describeFailure(error, ACTION_FAILED[action]).message,
          }),
      },
    );
  }

  const card = {
    states: states.data,
    locsByForm,
    canWrite,
    mayPlace,
    busy: act.isPending,
    statesPending: canWrite && states.isPending === true,
    onAction: run,
    onDelete: (form: FormSummary, trigger: HTMLElement | null) => {
      setNotice(null);
      deleteTrigger.current = trigger;
      setDeleting(form);
    },
  };

  return (
    <>
      {canWrite && (
        <FabAction
          label="Creează formular"
          icon={Plus}
          onSelect={() => void navigate(NEW_FORM_PATH)}
        />
      )}

      {/* The tab (on a phone, the page's title) already says Formulare:
          BC's list is titled against Arhivate; a Group Manager's needs none. */}
      <section
        aria-labelledby={canWrite ? listId : undefined}
        aria-label={canWrite ? undefined : 'Formulare'}
        className="space-y-4"
      >
        <SectionHeader
          titleId={listId}
          title={canWrite ? 'Active' : undefined}
          // Every loc the viewer reads, a Form above their Level included.
          action={
            (allLocs.data?.length ?? 0) > 0
              ? { label: 'Răspunsuri', to: RESPONSES_PATH }
              : undefined
          }
          description={
            canWrite
              ? 'Le scrii aici; cine are un rol într-un grup le pune pe anunțurile, evenimentele și resursele lui.'
              : 'Formularele pe care le poți pune pe un anunț, un eveniment sau o resursă din grupurile tale.'
          }
        />
        {notice && (
          <p
            role={notice.tone === 'done' ? 'status' : 'alert'}
            className={cn(
              'm-0 text-sm',
              notice.tone === 'done'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-destructive',
            )}
          >
            {notice.text}
          </p>
        )}
        <WorkFilter
          label="Filtre formulare"
          groups={filterGroups}
          campaigns={[]}
          levels={FILTER_LEVELS}
          alwaysShowGroups
          preferredNotice={false}
          hint="Doar formularele puse pe ceva din grupul ales: un anunț al lui sau, pentru un singur set, un anunț care îl poartă acum."
        />
        {forms.isPending || (groupId !== undefined && groupLocs.isPending) ? (
          <Loading label="Se încarcă formularele…" />
        ) : groupId !== undefined && groupLocs.isError ? (
          <ErrorState
            error={groupLocs.error}
            text="Nu am putut încărca formularele grupului."
            onRetry={() => void groupLocs.refetch()}
            retrying={groupLocs.isFetching}
          />
        ) : forms.isError ? (
          <ErrorState
            error={forms.error}
            text="Nu am putut încărca formularele."
            onRetry={() => void forms.refetch()}
            retrying={forms.isFetching}
          />
        ) : active.length === 0 ? (
          <Empty
            bare
            text={
              groupId !== undefined
                ? 'Niciun formular pus pe ceva din acest grup.'
                : canWrite
                  ? 'Niciun formular încă. Scrie primul cu „Creează formular”.'
                  : 'Niciun formular pentru nivelul tău încă.'
            }
          />
        ) : (
          <FormList label="Formulare active" forms={active} {...card} />
        )}
      </section>

      {canWrite && archived.length > 0 && (
        <section aria-labelledby={archivedId} className="space-y-4">
          <SectionHeader
            titleId={archivedId}
            title="Arhivate"
            description="Nu mai pot fi puse nicăieri. Răspunsurile lor rămân."
          />
          <FormList label="Formulare arhivate" forms={archived} {...card} />
        </section>
      )}

      <FormDeleteDialog
        form={deleting}
        state={deleting ? states.data?.get(deleting.id) : undefined}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        returnFocus={() => deleteTrigger.current}
        onDeleted={(form) =>
          setNotice({
            tone: 'done',
            text: `Formularul „${form.title}” a fost șters definitiv.`,
          })
        }
        onArchive={(form) => run('archive', form)}
      />
    </>
  );
}
