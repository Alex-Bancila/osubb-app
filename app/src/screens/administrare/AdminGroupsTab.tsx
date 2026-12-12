import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';
import {
  DataTable,
  type DataTableColumn,
} from '../../components/data-table/DataTable';
import {
  focusRingClass,
  Panel,
  panelBoxClass,
  SegmentedToggle,
} from '../../components/layout';
import { ErrorState, Loading } from '../../components/states';
import { TaskActionSuccess as Receipt } from '../../components/tasks/TaskActionSuccess';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useCapabilities } from '../../lib/capabilities';
import { CommandError } from '../../lib/command-reasons';
import { useAuth } from '../../lib/auth';
import { minimumLevelText } from '../../lib/minimum-level';
import { useMyGroups, useRoles } from '../../queries/reference';
import {
  groupAuthority,
  useAdminGroups,
  useAppointableMembers,
  useGroupCommand,
  useMyGroupRoles,
  type AdminGroup,
  type GroupCommand,
} from '../../queries/groups-admin';
import { PrivateGroupBadge } from '../../components/group/PrivateGroupBadge';
import { GroupCreateDialog, GroupCreatedReceipt } from './GroupCreateDialog';
import { GroupUnarchiveDialog, UnarchiveButton } from './GroupUnarchiveDialog';
import type { GroupsListState } from './group-delete-summary';
import {
  archivedTree,
  buildTree,
  categoryLabel,
  expandableIds,
  groupRoleLabel,
  createdGroupManager,
  groupStatusLabel,
  leadsAny,
  ledTree,
  parentIsArchived,
  returningSubgroups,
  varies,
  visibleRows,
  type ArchivedRow,
  type LedRow,
  type TreeRow,
} from './group-tree';
import { useGroupsView, type GroupsView } from './groups-view';

/* The name link fills the row's height (layout AD6), and the row itself opens
   the Group on a click, so the 20 px name is no longer the only target. */
const nameLinkClass =
  'inline-flex min-h-11 min-w-0 items-center wrap-break-word text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
const rowLinkClass = 'cursor-pointer';

/* A top-level Group carries the weight; a subgroup reads as subordinate. */
function nameWeight(depth: number) {
  return depth === 0 ? 'font-semibold' : 'font-normal';
}

function groupPath(id: number) {
  return `/administrare/grupuri/${id}`;
}

/** An archived Group is marked beside its name, not in a column of its own. */
function StatusBadge({ status }: { status: string }) {
  if (status === 'active') return null;
  return <Badge variant="secondary">{groupStatusLabel(status)}</Badge>;
}

/**
 * The tree's node: a top-level Group is a full-strength dot in its colour, a
 * subgroup a ring of it (#921). 11 px, so the 1 px rail sits on a whole pixel
 * through its centre.
 */
function GroupNode({ color, depth }: { color: string | null; depth: number }) {
  const ink = color || 'var(--brand-red)';
  return (
    <span
      aria-hidden="true"
      data-slot="group-node"
      className={cn(
        'size-[11px] shrink-0 rounded-full',
        depth > 0 && 'border-[1.5px]',
      )}
      style={depth === 0 ? { backgroundColor: ink } : { borderColor: ink }}
    />
  );
}

/* The tree guide's geometry, from the cell's padding edge: the cell's 8 px
   padding, the 17 px fold gutter when the tree folds (a 16 px chevron and a
   1 px gap — with the 11 px node, 28 px before a top-level name), 20 px per
   level, and the node's 5 px to its centre line. Vertically the node sits on
   the name's first line — 2 px of padding plus half the 44 px line, 24 px
   down — so a name that wraps never moves the node off its elbow. */
const INDENT_REM = 1.25;
function railLeft(level: number, gutter: boolean) {
  return `calc(${0.5 + level * INDENT_REM}rem + ${gutter ? 22 : 5}px)`;
}

const railClass = 'pointer-events-none absolute w-px bg-(--ink-300)';

/**
 * The tree rail (#921): a vertical line from a parent's node through its
 * children, with an elbow into each child, so a subgroup is recognisable
 * without reading its indentation. Drawn against the cell (`relative`), full
 * height and across the row border, so the rail never breaks between rows.
 */
function TreeGuide({
  row,
  gutter,
  stem,
}: {
  row: TreeRow;
  gutter: boolean;
  /** Its children show below it: a rail leaves its node downwards. */
  stem: boolean;
}) {
  const lines: { key: string; style: CSSProperties; className: string }[] = [];
  row.continues.forEach((runsOn, level) => {
    if (runsOn)
      lines.push({
        key: `through-${level}`,
        style: { left: railLeft(level, gutter) },
        className: 'top-0 -bottom-px',
      });
  });
  if (row.depth > 0 && !row.last)
    lines.push({
      key: 'sibling',
      style: { left: railLeft(row.depth - 1, gutter) },
      className: 'top-0 -bottom-px',
    });
  if (stem)
    lines.push({
      key: 'stem',
      style: { left: railLeft(row.depth, gutter) },
      className: 'top-[32px] -bottom-px',
    });
  return (
    <span aria-hidden="true" data-slot="tree-guide">
      {lines.map((line) => (
        <span
          key={line.key}
          className={cn(railClass, line.className)}
          style={line.style}
        />
      ))}
      {row.depth > 0 && (
        <span
          data-slot="tree-elbow"
          className="pointer-events-none absolute top-0 h-[24.5px] w-3 rounded-bl-[6px] border-b border-l border-(--ink-300)"
          style={{ left: railLeft(row.depth - 1, gutter) }}
        />
      )}
    </span>
  );
}

/**
 * The name cell: the fold control in a narrow gutter of its own (aligned on
 * every parent, whatever its depth, and no wider than its chevron — its
 * target reaches 44 px over the empty space around it), the rail, the node,
 * the name, and the Group's state (Privat, Arhivat) at the cell's end. A
 * subgroup's name tells a screen reader whose subgroup it is.
 */
function TreeName({
  row,
  gutter,
  stem,
  toggle,
  link = true,
}: {
  row: TreeRow;
  gutter: boolean;
  stem: boolean;
  toggle?: { expanded: boolean; onToggle: () => void };
  /** False for a context parent in Conduse de mine: shown, not opened. */
  link?: boolean;
}) {
  const Icon = toggle?.expanded ? ChevronDown : ChevronRight;
  const subgroupOf = row.parentName && (
    <span className="sr-only">, subgrup al {row.parentName}</span>
  );
  return (
    <span className="flex min-w-0 items-start">
      <TreeGuide row={row} gutter={gutter} stem={stem} />
      {gutter &&
        (row.hasChildren && toggle ? (
          <button
            type="button"
            data-slot="tree-fold"
            className={cn(
              'relative me-px inline-flex h-11 w-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground after:absolute after:inset-y-0 after:-right-5 after:-left-2 hover:text-foreground [&_svg]:size-4',
              focusRingClass,
            )}
            aria-expanded={toggle.expanded}
            aria-label={
              toggle.expanded
                ? `Restrânge subgrupurile ${row.group.name}`
                : `Extinde subgrupurile ${row.group.name}`
            }
            onClick={toggle.onToggle}
          >
            <Icon aria-hidden="true" />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="me-px inline-block h-11 w-4 shrink-0"
          />
        ))}
      <span
        aria-hidden="true"
        className="shrink-0"
        style={{ width: `${row.depth * INDENT_REM}rem` }}
      />
      <span className="flex h-11 shrink-0 items-center">
        <GroupNode color={row.group.color} depth={row.depth} />
      </span>
      <span className="ms-2 flex min-w-0 flex-1 items-center gap-x-2">
        {link ? (
          <Link
            to={groupPath(row.group.id)}
            className={cn(nameLinkClass, nameWeight(row.depth))}
          >
            {row.group.name}
            {subgroupOf}
          </Link>
        ) : (
          <span
            data-slot="tree-context-name"
            className={cn(
              'inline-flex min-h-11 min-w-0 items-center wrap-break-word',
              nameWeight(row.depth),
            )}
          >
            {row.group.name}
            {subgroupOf}
          </span>
        )}
        <span
          data-slot="group-state"
          className="ms-auto flex shrink-0 items-center gap-1.5 empty:hidden"
        >
          <PrivateGroupBadge isPrivate={row.group.is_private} />
          <StatusBadge status={row.group.status} />
        </span>
      </span>
    </span>
  );
}

/* A subgroup's details step back with it (#921); an archived Group is muted
   whatever its depth. */
function rowTone(row: TreeRow) {
  return row.depth > 0 || row.group.status !== 'active'
    ? 'text-muted-foreground'
    : '';
}

function CategoryBadge({ row }: { row: TreeRow }) {
  return (
    <Badge
      variant="outline"
      className={cn(row.depth > 0 && 'text-muted-foreground')}
    >
      {categoryLabel(row.group.category)}
    </Badge>
  );
}

/* Tree order is the point of this table, so no column sorts: sorting by
   member count would scatter every Child Group away from its parent. A
   column shows only when its values differ across the Groups (relevance
   B48): a Nivel minim column that reads "Recrut" on every row says nothing. */
function detailColumns<Row extends TreeRow>(
  rows: readonly Row[],
): DataTableColumn<Row>[] {
  const columns: DataTableColumn<Row>[] = [];
  if (varies(rows, (row) => row.group.category))
    columns.push({
      id: 'category',
      accessorFn: (row) => categoryLabel(row.group.category),
      header: 'Categorie',
      enableSorting: false,
      cell: ({ row }) => <CategoryBadge row={row.original} />,
    });
  if (varies(rows, (row) => row.group.min_level))
    columns.push({
      id: 'min_level',
      accessorFn: (row) => minimumLevelText(row.group.min_level),
      header: 'Nivel minim',
      enableSorting: false,
    });
  return columns;
}

function treeColumns(
  rows: readonly TreeRow[],
  shown: readonly TreeRow[],
  expanded: ReadonlySet<number>,
  toggle: (id: number) => void,
): DataTableColumn<TreeRow>[] {
  const members = (row: TreeRow) => row.group.memberCount;
  const gutter = rows.some((row) => row.hasChildren);
  const next = new Map(shown.map((row, index) => [row, shown[index + 1]]));
  const columns: DataTableColumn<TreeRow>[] = [
    {
      id: 'name',
      accessorFn: (row) => row.group.name,
      header: 'Grup',
      enableSorting: false,
      cell: ({ row }) => (
        <TreeName
          row={row.original}
          gutter={gutter}
          stem={(next.get(row.original)?.depth ?? 0) > row.original.depth}
          toggle={{
            expanded: expanded.has(row.original.group.id),
            onToggle: () => toggle(row.original.group.id),
          }}
        />
      ),
    },
    ...detailColumns(rows),
  ];
  if (varies(rows, members))
    columns.push({
      id: 'members',
      accessorFn: members,
      header: 'Membri',
      enableSorting: false,
    });
  return columns;
}

/**
 * Conduse de mine: the led Groups in tree order, each with the viewer's
 * function — "moștenit" when it comes from a Group above (ruling R14) — and a
 * context parent greyed, without a link or a function.
 */
function ledColumns(rows: readonly LedRow[]): DataTableColumn<LedRow>[] {
  const next = new Map(rows.map((row, index) => [row, rows[index + 1]]));
  const led = rows.filter((row) => row.lead !== null);
  // The viewer's own title first, then the position as this Group names it
  // (#962, #967): a Responsible under "Responsabil IT" or a Coordonator under
  // "Vicepreședinte Educațional" reads that; one held from a Group above, or
  // untitled, reads what the Group calls the position.
  const lead = (row: LedRow) =>
    row.lead
      ? groupRoleLabel(
          row.lead.groupRole,
          row.group.manager_title,
          row.lead.positionTitle,
          row.group.responsible_title,
        )
      : '';
  return [
    {
      id: 'name',
      accessorFn: (row) => row.group.name,
      header: 'Grup',
      enableSorting: false,
      cell: ({ row }) => (
        <TreeName
          row={row.original}
          gutter={false}
          stem={(next.get(row.original)?.depth ?? 0) > row.original.depth}
          link={row.original.lead !== null}
        />
      ),
    },
    {
      id: 'group_role',
      accessorFn: lead,
      header: 'Funcția ta',
      enableSorting: false,
      cell: ({ row }) => {
        const position = row.original.lead;
        if (!position) return null;
        return (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="outline">{lead(row.original)}</Badge>
            {/* Keyed on the position, not on the roster row: a Coordonator
                from above who is also a plain member here still inherits it
                (F-17). */}
            {position.inherited && (
              <span className="text-xs text-muted-foreground">moștenit</span>
            )}
          </span>
        );
      },
    },
    ...detailColumns(led),
  ];
}

/**
 * Arhivate (#1110, ruling R65): the archived Groups in tree order, an active
 * parent greyed as context without a link, and **Dezarhivează** on each one
 * the viewer may archive — disabled, with the reason, under an archived
 * parent. The button only chooses the Group: the confirmation lives outside
 * the table, so a click inside it never reaches the row.
 */
function archivedColumns(
  rows: readonly ArchivedRow[],
  byId: ReadonlyMap<number, AdminGroup>,
  canUnarchive: (group: AdminGroup) => boolean,
  choose: (group: AdminGroup) => void,
): DataTableColumn<ArchivedRow>[] {
  const next = new Map(rows.map((row, index) => [row, rows[index + 1]]));
  const archived = rows.filter((row) => !row.context);
  const columns: DataTableColumn<ArchivedRow>[] = [
    {
      id: 'name',
      accessorFn: (row) => row.group.name,
      header: 'Grup',
      enableSorting: false,
      cell: ({ row }) => (
        <TreeName
          row={row.original}
          gutter={false}
          stem={(next.get(row.original)?.depth ?? 0) > row.original.depth}
          link={!row.original.context}
        />
      ),
    },
    ...detailColumns(archived),
  ];
  if (archived.some((row) => canUnarchive(row.group)))
    columns.push({
      id: 'unarchive',
      header: 'Acțiuni',
      enableSorting: false,
      cell: ({ row }) => {
        const { group, context } = row.original;
        if (context || !canUnarchive(group)) return null;
        return (
          <UnarchiveButton
            group={group}
            parentArchived={parentIsArchived(group, byId)}
            onClick={() => choose(group)}
          />
        );
      },
    });
  return columns;
}

/* Under 640 px the tree is the names: a long one wraps, the detail columns
   wait for the Group page, and a header over one column of names says
   nothing, so it goes too (`hideHeaderUnderSm`). The name cell anchors the rail and keeps its first
   line at the top, where the rail's elbow meets it; 2 px of padding around
   the 44 px name makes a 48 px row. */
const treeColumnClass = {
  name: 'relative whitespace-normal [&:is(td)]:py-0.5 [&:is(td)]:align-top',
  category: 'max-sm:hidden',
  min_level: 'max-sm:hidden',
  members: 'max-sm:hidden',
  unarchive: 'text-end [&:is(td)]:py-0.5',
};

const VIEW_LABELS: Record<GroupsView, string> = {
  all: 'Toate',
  led: 'Conduse de mine',
  archived: 'Arhivate',
};

function ViewToggle({
  views,
  view,
  onChange,
}: {
  views: readonly GroupsView[];
  view: GroupsView;
  onChange: (view: GroupsView) => void;
}) {
  return (
    <SegmentedToggle
      label="Grupuri afișate"
      options={views.map((value) => ({ value, label: VIEW_LABELS[value] }))}
      value={view}
      onChange={onChange}
      className="max-sm:min-w-0 max-sm:flex-1 max-sm:*:flex-auto max-sm:*:px-3"
    />
  );
}

function countText(count: number) {
  return count === 1 ? '1 grup' : `${count} grupuri`;
}

/**
 * How many Groups the list holds. Beside the view switch on a phone there is
 * no room for it, so it is only spoken there; with nothing else on the row —
 * no switch, nothing to expand — a number alone above the list is only
 * spoken, and the row takes no space.
 */
function GroupCount({
  count,
  quiet,
}: {
  count: number;
  /** `phone`: spoken only under 640 px; `always`: spoken only, everywhere. */
  quiet: false | 'phone' | 'always';
}) {
  return (
    <p
      role="status"
      className={cn(
        'm-0 ms-auto text-sm text-muted-foreground',
        quiet === 'phone' && 'max-sm:sr-only',
        quiet === 'always' && 'sr-only',
      )}
    >
      {countText(count)}
    </p>
  );
}

/**
 * The list's frame: one row of controls — the view switch at the start, the
 * count and Extinde tot at the end — over the box. No heading: the page
 * already says Grupuri, so the list is named by `label` alone.
 */
function GroupsList({
  label,
  toolbar,
  children,
}: {
  label: string;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Panel aria-label={label} bare stack={3}>
      {toolbar && (
        <div
          data-slot="groups-toolbar"
          className="flex min-h-11 min-w-0 items-center gap-2 empty:hidden has-[>.sr-only:only-child]:contents"
        >
          {toolbar}
        </div>
      )}
      <div className={panelBoxClass}>{children}</div>
    </Panel>
  );
}

function GroupTree({
  groups,
  label,
  viewToggle,
}: {
  groups: AdminGroup[];
  label: string;
  viewToggle?: ReactNode;
}) {
  const rows = useMemo(() => buildTree(groups), [groups]);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(
    () => new Set<number>(),
  );
  const expandable = useMemo(() => expandableIds(rows), [rows]);
  const shown = useMemo(() => visibleRows(rows, expanded), [rows, expanded]);
  const toggle = (id: number) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allOpen = expandable.length > 0 && expanded.size === expandable.length;
  const columns = treeColumns(rows, shown, expanded, toggle);
  const navigate = useNavigate();

  return (
    <GroupsList
      label={label}
      toolbar={
        <>
          {viewToggle}
          <GroupCount
            count={groups.length}
            quiet={
              viewToggle ? 'phone' : expandable.length > 0 ? false : 'always'
            }
          />
          {expandable.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={allOpen ? 'Restrânge tot' : 'Extinde tot'}
              title={allOpen ? 'Restrânge tot' : 'Extinde tot'}
              onClick={() =>
                setExpanded(allOpen ? new Set<number>() : new Set(expandable))
              }
            >
              {allOpen ? (
                <ChevronsDownUp aria-hidden="true" />
              ) : (
                <ChevronsUpDown aria-hidden="true" />
              )}
            </Button>
          )}
        </>
      }
    >
      <DataTable
        columns={columns}
        data={shown}
        emptyTitle="Niciun grup."
        columnClassName={treeColumnClass}
        hideHeaderUnderSm
        rowClassName={(row) => cn(rowLinkClass, rowTone(row))}
        onRowClick={(row) => void navigate(groupPath(row.group.id))}
      />
    </GroupsList>
  );
}

function LedGroups({
  rows,
  label,
  viewToggle,
}: {
  rows: LedRow[];
  label: string;
  viewToggle?: ReactNode;
}) {
  const columns = useMemo(() => ledColumns(rows), [rows]);
  const navigate = useNavigate();
  const count = rows.filter((row) => row.lead !== null).length;
  return (
    <GroupsList
      label={label}
      toolbar={
        <>
          {viewToggle}
          {count > 0 && (
            <GroupCount count={count} quiet={viewToggle ? 'phone' : 'always'} />
          )}
        </>
      }
    >
      <DataTable
        columns={columns}
        data={rows}
        columnClassName={treeColumnClass}
        hideHeaderUnderSm
        emptyTitle="Nu ai nicio funcție într-un grup."
        emptyDescription="Grupurile în care ai o funcție apar aici."
        rowClassName={(row) =>
          row.lead ? cn(rowLinkClass, rowTone(row)) : 'text-muted-foreground'
        }
        onRowClick={(row) => {
          if (row.lead) void navigate(groupPath(row.group.id));
        }}
      />
    </GroupsList>
  );
}

function ArchivedGroups({
  rows,
  groups,
  label,
  viewToggle,
  canUnarchive,
  onUnarchive,
}: {
  rows: ArchivedRow[];
  /** Every Group the viewer reads: the parents and the subtree to list. */
  groups: AdminGroup[];
  label: string;
  viewToggle?: ReactNode;
  canUnarchive: (group: AdminGroup) => boolean;
  onUnarchive: (
    groupId: number,
    onFailure: (failure: unknown) => void,
  ) => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const [target, setTarget] = useState<AdminGroup | null>(null);
  const [open, setOpen] = useState(false);
  const byId = useMemo(
    () => new Map(groups.map((group) => [group.id, group])),
    [groups],
  );
  const columns = useMemo(
    () =>
      archivedColumns(rows, byId, canUnarchive, (group) => {
        setTarget(group);
        setOpen(true);
      }),
    [rows, byId, canUnarchive],
  );
  const subgroups = useMemo(
    () => (target ? returningSubgroups(target, groups) : []),
    [target, groups],
  );
  const count = rows.filter((row) => !row.context).length;
  return (
    <>
      <GroupsList
        label={label}
        toolbar={
          <>
            {viewToggle}
            {count > 0 && (
              <GroupCount
                count={count}
                quiet={viewToggle ? 'phone' : 'always'}
              />
            )}
          </>
        }
      >
        <DataTable
          columns={columns}
          data={rows}
          columnClassName={treeColumnClass}
          hideHeaderUnderSm
          emptyTitle="Niciun grup arhivat."
          rowClassName={(row) =>
            cn(!row.context && rowLinkClass, 'text-muted-foreground')
          }
          onRowClick={(row) => {
            if (!row.context) void navigate(groupPath(row.group.id));
          }}
        />
      </GroupsList>
      {target && (
        <GroupUnarchiveDialog
          group={target}
          subgroups={subgroups}
          open={open}
          onOpenChange={setOpen}
          onUnarchive={(onFailure) => onUnarchive(target.id, onFailure)}
        />
      )}
    </>
  );
}

/**
 * Administrare → Grupuri, scoped by authority (ADR-0009 §Management surface;
 * #825). BC and Moderator see the whole Group tree and create a top-level
 * Group with the page's plus button; when they also hold a Group Role, a **Toate |
 * Conduse de mine** switch (`?vedere=conduse`, #921) narrows it to the Groups
 * they lead. A Group Manager or Responsible sees exactly those — including
 * the Child Groups they reach only through an ancestor (ruling R14) — and
 * never a Group they are only a Member of (relevance B47), so for them the
 * page opens on Conduse de mine. Every viewer also has **Arhivate**
 * (`?vedere=arhivate`, #1110, ruling R65): Toate and Conduse de mine list
 * active Groups only, and the archived ones wait there, with **Dezarhivează**
 * for whoever may archive them. The same Group screen opens from every list,
 * so there is one flow and one command set.
 */
export default function AdminGroupsTab() {
  const capabilities = useCapabilities();
  const createTopLevel = capabilities.data?.createTopLevelGroups === true;
  // R68 (#1267): the live rank at BCE or above, which opens the BCE Reach.
  const bceRank = capabilities.data?.seeLeadership === true;
  const groupsQuery = useAdminGroups();
  const myGroupsQuery = useMyGroupRoles();
  // The viewer's own roster rows: which position is held here, not above.
  // The led view waits for them, so no role is classed without them.
  const rosterQuery = useMyGroups();
  const rosterRows = rosterQuery.membershipRows;
  const rolesQuery = useRoles();
  const membersQuery = useAppointableMembers(createTopLevel);
  const command = useGroupCommand();
  const actorLevel = useAuth().claims?.member_level ?? 0;
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<ReactNode>(null);
  const submitting = useRef(false);
  // A Group deleted for good on its page lands here with its receipt (#1017).
  // Read once, then dropped from history so a reload does not repeat it.
  const location = useLocation();
  const navigate = useNavigate();
  const [deleted] = useState(
    () => (location.state as GroupsListState | null)?.receipt ?? null,
  );
  useEffect(() => {
    if ((location.state as GroupsListState | null)?.receipt)
      void navigate(
        { pathname: location.pathname, search: location.search },
        { replace: true, state: null },
      );
  }, [location, navigate]);

  const groups = useMemo(() => groupsQuery.data ?? [], [groupsQuery.data]);
  const activeGroups = useMemo(
    () => groups.filter((group) => group.status === 'active'),
    [groups],
  );
  const groupsById = useMemo(
    () => new Map(groups.map((group) => [group.id, { name: group.name }])),
    [groups],
  );
  const mine = myGroupsQuery.data;
  // Toate and Conduse de mine list active Groups only; every archived Group
  // the viewer can see is in Arhivate (#1110, ruling R65).
  const activeMine = useMemo(
    () => mine?.filter((row) => row.status === 'active'),
    [mine],
  );
  const ledReady =
    activeMine !== undefined && !rosterQuery.isPending && !rosterQuery.isError;
  const led = useMemo(
    () =>
      activeMine && ledReady
        ? ledTree(activeGroups, activeMine, rosterRows)
        : [],
    [activeGroups, activeMine, ledReady, rosterRows],
  );
  // Arhivate holds what the viewer's other list would: for BC and the
  // Moderator every archived Group, for anyone else the archived Groups they
  // lead (relevance B47).
  const archived = useMemo(() => {
    const shown = createTopLevel
      ? groups.map((group) => group.id)
      : (mine ?? [])
          .filter(
            (row) =>
              row.group_role === 'manager' || row.group_role === 'responsible',
          )
          .map((row) => row.id);
    return archivedTree(groups, new Set(shown));
  }, [createTopLevel, groups, mine]);
  const canUnarchive = useCallback(
    (group: AdminGroup) =>
      groupAuthority(group, mine, createTopLevel, bceRank).archive,
    [mine, createTopLevel, bceRank],
  );
  // BC and the Moderator choose Toate, Conduse de mine when they hold a Group
  // Role, and Arhivate; anyone else has their own Groups and Arhivate.
  const views = useMemo<GroupsView[]>(
    () =>
      createTopLevel
        ? ledReady && leadsAny(activeMine ?? [])
          ? ['all', 'led', 'archived']
          : ['all', 'archived']
        : ['led', 'archived'],
    [createTopLevel, ledReady, activeMine],
  );
  const [view, chooseView] = useGroupsView(views);
  const levels = useMemo(
    () => [
      ...new Set([...(rolesQuery.data?.values() ?? [])].map((r) => r.level)),
    ],
    [rolesQuery.data],
  );

  async function run(
    next: GroupCommand,
    onFailure?: (failure: unknown) => void,
  ): Promise<boolean> {
    if (submitting.current) return false;
    submitting.current = true;
    setError(null);
    setMessage(null);
    try {
      await command.mutateAsync(next);
      setMessage(
        next.kind === 'create' ? (
          <GroupCreatedReceipt
            manager={createdGroupManager(next, membersQuery.data ?? [])}
          />
        ) : next.kind === 'unarchive' ? (
          'Grupul a fost dezarhivat.'
        ) : (
          'Grupul a fost creat.'
        ),
      );
      return true;
    } catch (failure) {
      if (onFailure) onFailure(failure);
      else
        setError(
          failure instanceof CommandError
            ? failure.message
            : 'Nu am putut crea grupul. Reîncearcă.',
        );
      return false;
    } finally {
      submitting.current = false;
    }
  }

  // A Manager's led list is built from `my_groups()`; the Group rows only add
  // the tree's context and the Privat mark, so their failure hides nothing
  // there. Arhivate is built from the Group rows, so there it is a failure.
  const pending = createTopLevel
    ? groupsQuery.isPending
    : myGroupsQuery.isPending || rosterQuery.isPending || groupsQuery.isPending;
  const failed = createTopLevel
    ? groupsQuery.isError
    : myGroupsQuery.isError ||
      rosterQuery.isError ||
      (view === 'archived' && groupsQuery.isError);
  // The list's accessible name; nothing on the page repeats "Grupuri".
  const label =
    view === 'archived'
      ? 'Grupuri arhivate'
      : createTopLevel && view === 'all'
        ? 'Structura grupurilor'
        : 'Grupurile mele';
  const retry = () =>
    void (createTopLevel
      ? groupsQuery.refetch()
      : Promise.all([
          myGroupsQuery.refetch(),
          rosterQuery.refetch(),
          groupsQuery.refetch(),
        ]));
  const viewToggle = (
    <ViewToggle views={views} view={view} onChange={chooseView} />
  );

  return (
    <>
      {createTopLevel && (
        <GroupCreateDialog
          trigger="Creează Grup"
          title="Grup nou"
          parent={null}
          groups={activeGroups}
          groupsById={groupsById}
          levels={levels}
          actorLevel={actorLevel}
          members={membersQuery.data ?? []}
          disabled={command.isPending}
          choosePrivate={createTopLevel}
          onCreate={run}
        />
      )}

      {deleted && message === null && <Receipt>{deleted}</Receipt>}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      {pending ? (
        <GroupsList label={label}>
          <Loading label="Se încarcă grupurile…" />
        </GroupsList>
      ) : failed ? (
        <GroupsList label={label}>
          <ErrorState text="Nu am putut încărca grupurile." onRetry={retry} />
        </GroupsList>
      ) : view === 'archived' ? (
        <ArchivedGroups
          rows={archived}
          groups={groups}
          label={label}
          viewToggle={viewToggle}
          canUnarchive={canUnarchive}
          onUnarchive={(groupId, onFailure) =>
            run({ kind: 'unarchive', groupId }, onFailure)
          }
        />
      ) : createTopLevel && view === 'all' ? (
        <GroupTree
          groups={activeGroups}
          label={label}
          viewToggle={viewToggle}
        />
      ) : (
        <LedGroups rows={led} label={label} viewToggle={viewToggle} />
      )}
    </>
  );
}
