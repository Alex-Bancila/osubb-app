import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import {
  FabAction,
  FabActions,
  Page,
  PageGrid,
  PageHeader,
  Panel,
  rowListClass,
} from '../../components/layout';
import { PreferredGroupsChip } from '../../components/preferred-groups/PreferredGroupsChip';
import { PreferredGroupsScope } from '../../components/preferred-groups/PreferredGroupsScope';
import { usePreferredGroups } from '../../components/preferred-groups/preferred-groups';
import { Empty, ErrorState, Loading } from '../../components/states';
import { Button } from '../../components/ui/button';
import { Toast } from '../../components/ui/toast';
import { FilterSearch } from '../../components/work-filter/FilterToolbar';
import { useAuth } from '../../lib/auth';
import { mayPlaceForm } from '../administrare/formulare/form-groups';
import { useCapability } from '../../lib/capabilities';
import { normalizeSearch } from '../../lib/member-search';
import { useForms } from '../../queries/forms';
import { useMyGroupRoles } from '../../queries/my-groups';
import { useGroups, type Group } from '../../queries/reference';
import { useResources, type Resource } from '../../queries/resources';
import {
  FORM_PRESET_PARAM,
  RESOURCE_PARAM,
  routeId,
} from '../forms/form-paths';
import { ResourceDeleteDialog } from './ResourceDeleteDialog';
import { ResourceFormSheet } from './ResourceFormSheet';
import { ResourceRow } from './ResourceRow';
import {
  matchesResourceSearch,
  resourceGroupName,
  resourceSections,
  resourceWriteGroups,
  type ResourceSection,
} from './resource-groups';

/**
 * **Resurse** (`/resurse`, R67 §B, §D page 6): the Resources the viewer
 * reads, under their Group headings, with a search; for BCE, BC and the
 * Moderator who unselected a Group, the Grupuri preferate star (R43). The
 * Managers and Responsibles of a Group, BC and the Moderator add, edit and
 * delete its Resources. Nothing here notifies anyone (decision 14).
 */
export default function ResourcesScreen() {
  return (
    <Page>
      <FabActions>
        <PreferredGroupsScope>
          <ResourcesContent />
        </PreferredGroupsScope>
      </FabActions>
    </Page>
  );
}

/** The sheet's state: which Resource, or a new one with a preset Form. */
type Sheet = {
  open: boolean;
  resource: Resource | null;
  presetFormId: number | null;
  /** A new body per opening, so a closed form never comes back half-filled. */
  session: number;
};

const CLOSED: Sheet = {
  open: false,
  resource: null,
  presetFormId: null,
  session: 0,
};

function ResourcesContent() {
  const [searchParams, setSearchParams] = useSearchParams();
  const preferred = usePreferredGroups();
  const resources = useResources(preferred.active);
  const groupsQuery = useGroups();
  const myGroups = useMyGroupRoles();
  const managesAnyGroup = useCapability('managesAnyGroup');
  const everywhere = useCapability('manageRoles').data === true;

  const [search, setSearch] = useState('');
  const needle = normalizeSearch(useDeferredValue(search.trim()));
  const [sheet, setSheet] = useState<Sheet>(CLOSED);
  const [deleting, setDeleting] = useState<Resource | null>(null);
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);

  const groupsById = groupsQuery.data;
  const writeGroups = useMemo(
    () =>
      managesAnyGroup.data === true
        ? resourceWriteGroups(
            [...(groupsById?.values() ?? [])],
            myGroups.data ?? [],
            everywhere,
          )
        : [],
    [managesAnyGroup.data, groupsById, myGroups.data, everywhere],
  );
  // Known once the capability, the Groups and the viewer's Roles answered.
  // A read that failed counts as answered: the preset is then dropped.
  const writeGroupsKnown =
    managesAnyGroup.data === false ||
    managesAnyGroup.isError ||
    (managesAnyGroup.data === true &&
      (groupsById !== undefined || groupsQuery.isError) &&
      (myGroups.data !== undefined || myGroups.isError));

  function openSheet(resource: Resource | null, presetFormId: number | null) {
    setSheet((current) => ({
      open: true,
      resource,
      presetFormId,
      session: current.session + 1,
    }));
  }

  // **Postează în Resurse** from Formulare: `?formular=<id>`.
  const presetFormId = routeId(
    searchParams.get(FORM_PRESET_PARAM) ?? undefined,
  );
  function dropFormPreset() {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(FORM_PRESET_PARAM);
        return next;
      },
      { replace: true },
    );
  }

  const markedId = routeId(searchParams.get(RESOURCE_PARAM) ?? undefined);
  const sections = useMemo(
    () =>
      resourceSections(
        (resources.data ?? []).filter((resource) =>
          matchesResourceSearch(resource, needle),
        ),
        groupsById,
      ),
    [resources.data, needle, groupsById],
  );

  const ready = !resources.isPending && !groupsQuery.isPending;
  const total = resources.data?.length ?? 0;

  return (
    <>
      <PageHeader title="Resurse" />
      {writeGroups.length > 0 && (
        <FabAction
          label="Resursă nouă"
          icon={Plus}
          onSelect={() => openSheet(null, null)}
        />
      )}
      {presetFormId !== null && (
        <PresetOpener
          presetFormId={presetFormId}
          writeGroupsKnown={writeGroupsKnown}
          mayWrite={writeGroups.length > 0}
          onUsed={dropFormPreset}
          onOpen={(formId) => openSheet(null, formId)}
        />
      )}
      <div
        role="group"
        aria-label="Filtre resurse"
        className="flex items-center gap-2"
      >
        <FilterSearch
          label="Caută în resurse"
          placeholder="Caută în resurse"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="sm:max-w-md"
        />
        <PreferredGroupsChip />
      </div>
      {resources.isError ? (
        <ErrorState
          text="Nu am putut încărca resursele."
          error={resources.error}
          onRetry={() => void resources.refetch()}
          retrying={resources.isFetching}
        />
      ) : !ready ? (
        <Loading label="Se încarcă resursele…" />
      ) : sections.length === 0 ? (
        <EmptyResources
          searching={needle !== '' && total > 0}
          preferred={preferred.active}
          onClearSearch={() => setSearch('')}
        />
      ) : (
        <PageGrid columns={2}>
          {sections.map((section) => (
            <ResourceGroupPanel
              key={section.groupId}
              section={section}
              markedId={markedId}
              onEdit={(resource) => openSheet(resource, null)}
              onDelete={(resource, trigger) => {
                deleteTrigger.current = trigger;
                setDeleting(resource);
              }}
              onReceipt={setReceipt}
            />
          ))}
        </PageGrid>
      )}
      <ResourceFormSheet
        key={sheet.session}
        open={sheet.open}
        onOpenChange={(open) => setSheet((current) => ({ ...current, open }))}
        resource={sheet.resource}
        groups={writeGroups}
        groupsById={groupsById}
        presetFormId={sheet.presetFormId}
        onSaved={(text) => {
          setSheet((current) => ({ ...current, open: false }));
          setReceipt(text);
        }}
      />
      <ResourceDeleteDialog
        resource={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        returnFocus={() => deleteTrigger.current}
        onDeleted={setReceipt}
      />
      {receipt && <Toast onClose={() => setReceipt(null)}>{receipt}</Toast>}
    </>
  );
}

/**
 * Acts on `?formular=<id>` once: drops it from the address and, for someone
 * who writes Resources somewhere, opens Resursă nouă — with that Form chosen
 * when it is one they may place, else empty (an old link to a Form archived
 * since). Mounted only while the parameter is there, so the Forms are read
 * only for it.
 */
function PresetOpener({
  presetFormId,
  writeGroupsKnown,
  mayWrite,
  onUsed,
  onOpen,
}: {
  presetFormId: number;
  writeGroupsKnown: boolean;
  mayWrite: boolean;
  onUsed: () => void;
  onOpen: (formId: number | null) => void;
}) {
  const forms = useForms();
  const actorLevel = useAuth().claims?.member_level ?? 0;
  const formsKnown = forms.data !== undefined || forms.isError;
  const used = useRef(false);
  useEffect(() => {
    if (used.current || !writeGroupsKnown || (mayWrite && !formsKnown)) return;
    used.current = true;
    onUsed();
    if (!mayWrite) return;
    const onOffer = (forms.data ?? []).some(
      (form) =>
        form.id === presetFormId &&
        !form.archivedAt &&
        mayPlaceForm(form, actorLevel),
    );
    onOpen(onOffer ? presetFormId : null);
    // Once per mount: the page drops the parameter as soon as it is used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writeGroupsKnown, mayWrite, formsKnown]);
  return null;
}

function EmptyResources({
  searching,
  preferred,
  onClearSearch,
}: {
  searching: boolean;
  preferred: boolean;
  onClearSearch: () => void;
}) {
  if (searching)
    return (
      <div className="flex flex-col items-center gap-3">
        <Empty text="Nicio resursă nu se potrivește căutării." />
        <Button type="button" variant="outline" onClick={onClearSearch}>
          Șterge căutarea
        </Button>
      </div>
    );
  return (
    <Empty
      text={
        preferred
          ? 'Nicio resursă în grupurile tale preferate.'
          : 'Nicio resursă deocamdată.'
      }
    />
  );
}

function GroupHeading({
  group,
  groupId,
}: {
  group: Group | undefined;
  groupId: number;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full"
        style={{
          backgroundColor: group?.is_organization
            ? 'var(--brand-red)'
            : (group?.color ?? 'var(--ink-500)'),
        }}
      />
      <span className="truncate">
        {group ? resourceGroupName(group) : `Grupul ${groupId}`}
      </span>
    </span>
  );
}

function ResourceGroupPanel({
  section,
  markedId,
  onEdit,
  onDelete,
  onReceipt,
}: {
  section: ResourceSection;
  markedId: number | null;
  onEdit: (resource: Resource) => void;
  onDelete: (resource: Resource, trigger: HTMLElement | null) => void;
  onReceipt: (receipt: string) => void;
}) {
  return (
    <Panel
      flush
      title={<GroupHeading group={section.group} groupId={section.groupId} />}
    >
      <ul className={rowListClass}>
        {section.resources.map((resource) => (
          <ResourceRow
            key={resource.id}
            resource={resource}
            groupFloor={section.group?.min_level ?? 0}
            marked={resource.id === markedId}
            onEdit={onEdit}
            onDelete={onDelete}
            onReceipt={onReceipt}
          />
        ))}
      </ul>
    </Panel>
  );
}
