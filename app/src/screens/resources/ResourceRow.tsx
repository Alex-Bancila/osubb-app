import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Link2,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react';
import { cn } from 'cn';
import { ListRow } from '../../components/layout';
import { backLinkState } from '../../components/layout/back-link-state';
import { Badge } from '../../components/ui/badge';
import { ActionMenu } from '../../components/ui/menu';
import { describeFailure } from '../../lib/command-reasons';
import { minimumLevelText } from '../../lib/minimum-level';
import { useSwitchFormAnswers } from '../../queries/form-answers';
import type { Resource } from '../../queries/resources';
import { formAnswerPath, responsesPath } from '../forms/form-paths';
import { addressHost } from './resource-groups';

/** The ring round the whole row, drawn by the title's stretched `::after`. */
const stretchedLinkClass =
  'min-w-0 font-semibold wrap-anywhere text-foreground underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-sm hover:underline focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-solid focus-visible:after:outline-ring';

/** The Form's state for the viewer, under its title. */
function FormBadge({ form }: { form: NonNullable<Resource['form']> }) {
  if (form.answered) return <Badge variant="secondary">Trimis</Badge>;
  if (form.answersStoppedAt) return <Badge>Oprit</Badge>;
  return <Badge variant="outline">De completat</Badge>;
}

/** The line under the title: its description, else where it leads. */
function subLine(resource: Resource): string {
  if (resource.description) return resource.description;
  if (resource.url) return addressHost(resource.url);
  return resource.form ? `Formular: ${resource.form.title}` : '';
}

/**
 * One Resource (R67 §D page 6): the whole row opens it — its address in a
 * new tab, or its Form's answer page through this Resource. Its managers get
 * a ⋯ menu instead of the arrow: **Editează**; on a Form whose answers they
 * read, **Răspunsuri** and stopping or resuming its answers (the pieces of
 * an Announcement's Form block, #1235); **Șterge** last.
 */
export function ResourceRow({
  resource,
  groupFloor,
  marked,
  onEdit,
  onDelete,
  onReceipt,
}: {
  resource: Resource;
  /** The Group's Minimum Level: a Resource above it says who sees it. */
  groupFloor: number;
  /** The Resource the address names (`?resursa=<id>`), outlined. */
  marked: boolean;
  onEdit: (resource: Resource) => void;
  onDelete: (resource: Resource, trigger: HTMLElement | null) => void;
  onReceipt: (receipt: string) => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const switching = useSwitchFormAnswers();
  const [error, setError] = useState<string | null>(null);
  const { form } = resource;
  const Icon = form ? ClipboardList : Link2;
  const sub = subLine(resource);
  const restricted = resource.canManage && resource.minLevel > groupFloor;
  const rowId = `resursa-${resource.id}`;

  // The Resource a link names (the back link from its Form) comes into view.
  useEffect(() => {
    if (marked)
      document.getElementById(rowId)?.scrollIntoView?.({ block: 'center' });
  }, [marked, rowId]);

  function switchAnswers(stop: boolean) {
    if (!form) return;
    setError(null);
    switching.mutate(
      { instanceId: form.instanceId, stop },
      {
        onSuccess: () =>
          onReceipt(
            stop
              ? form.mode === 'single'
                ? 'Formularul nu mai primește răspunsuri de nicăieri.'
                : 'Resursa nu mai primește răspunsuri.'
              : 'Răspunsurile sunt primite din nou.',
          ),
        onError: (failure) =>
          setError(
            describeFailure(
              failure,
              stop
                ? 'Nu am putut opri răspunsurile. Reîncearcă.'
                : 'Nu am putut relua răspunsurile. Reîncearcă.',
            ).message,
          ),
      },
    );
  }

  const readsAnswers = form !== null && resource.canReadResponses;
  const stopped = Boolean(form?.answersStoppedAt);

  return (
    <ListRow
      id={rowId}
      className={cn(
        'pressable relative px-4',
        marked && 'rounded-sm bg-primary/5 ring-1 ring-primary/30',
      )}
      leading={
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-md bg-muted text-muted-foreground"
        >
          <Icon className="size-5" />
        </span>
      }
      action={
        resource.canManage ? (
          <span
            className="relative z-1"
            // The menu's button takes focus back after a delete is cancelled.
            data-resource-menu={resource.id}
          >
            <ActionMenu
              label={`Acțiuni pentru ${resource.title}`}
              items={[
                {
                  label: 'Editează',
                  icon: Pencil,
                  onSelect: () => onEdit(resource),
                },
                readsAnswers && {
                  label: 'Răspunsuri',
                  icon: MessageSquareText,
                  onSelect: () =>
                    void navigate(responsesPath(form.instanceId), {
                      state: backLinkState(location, 'Resurse'),
                    }),
                },
                readsAnswers && {
                  label: stopped
                    ? 'Primește din nou răspunsuri'
                    : 'Oprește răspunsurile',
                  icon: stopped ? Play : Pause,
                  disabled: switching.isPending,
                  onSelect: () => switchAnswers(!stopped),
                },
                {
                  label: 'Șterge',
                  icon: Trash2,
                  destructive: true,
                  onSelect: () =>
                    onDelete(
                      resource,
                      document.querySelector<HTMLElement>(
                        `[data-resource-menu="${resource.id}"] button`,
                      ),
                    ),
                },
              ]}
            />
          </span>
        ) : form ? (
          <ChevronRight
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
        ) : (
          <ExternalLink
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
        )
      }
      footer={
        error && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {error}
          </p>
        )
      }
    >
      <p className="m-0 flex min-w-0">
        {resource.url ? (
          <a
            href={resource.url}
            target="_blank"
            rel="noopener noreferrer"
            className={stretchedLinkClass}
          >
            {resource.title}{' '}
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        ) : form ? (
          <Link
            to={formAnswerPath(form.instanceId, {
              kind: 'resource',
              id: resource.id,
            })}
            className={stretchedLinkClass}
          >
            {resource.title}
          </Link>
        ) : (
          <span className="font-semibold wrap-anywhere">{resource.title}</span>
        )}
      </p>
      {(form || sub || restricted) && (
        <p className="m-0 line-clamp-2 text-sm wrap-anywhere text-muted-foreground">
          {/* Under the title, so a phone's row keeps its width for it. */}
          {form && (
            <span className="mr-1.5 inline-flex align-text-bottom">
              <FormBadge form={form} />
            </span>
          )}
          {sub}
          {sub && restricted && ' · '}
          {restricted && `Doar de la ${minimumLevelText(resource.minLevel)}`}
        </p>
      )}
    </ListRow>
  );
}
