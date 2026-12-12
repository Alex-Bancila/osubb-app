import { Toast } from '../../components/ui/toast';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Info, Plus } from 'lucide-react';
import { FabAction } from '../../components/layout';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import { FieldError } from '../../components/ui/field';
import { Select } from '../../components/ui/select';
import { FormSheet, FormSheetFooter } from '../../components/ui/form-sheet';
import { ChoiceRow } from '../../components/ui/radio-group';
import { SegmentedRadio } from '../../components/ui/segmented-radio';
import { useAuth } from '../../lib/auth';
import { bucharestWallTimeToIso } from '../../lib/calendar-time';
import { useCapabilities } from '../../lib/capabilities';
import {
  GROUP_MINIMUM_LEVELS,
  minimumLevelOptions,
} from '../../lib/minimum-level';
import {
  announcementSchema,
  fieldForReason,
} from '../../lib/schemas/announcement';
import { useFormValidation } from '../../lib/use-form-validation';
import { useCreateAnnouncement } from '../../queries/announcements';
import { useForms } from '../../queries/forms';
import { useMyGroupRoles } from '../../queries/my-groups';
import { useGroups } from '../../queries/reference';
import { announcementOrigins } from './announcement-origins';
import {
  EMPTY_ANNOUNCEMENT_DRAFT,
  type AnnouncementDraft,
} from './announcement-draft';
import { AnnouncementFields } from './AnnouncementFields';
import { mayPlaceForm } from '../administrare/formulare/form-groups';
import { FormPicker } from '../forms/FormPicker';

const AUDIENCES: ReadonlyArray<{ value: 'local' | 'org'; label: string }> = [
  { value: 'local', label: 'Doar grupul' },
  { value: 'org', label: 'Toată organizația' },
];

/**
 * "Anunț nou". `presetFormId` is **Postează în Anunțuri** from Formulare
 * (R67, #1235, decision 14): the sheet opens with that Form chosen, and
 * `onPresetUsed` lets the page drop the address parameter that carried it.
 */
export default function AnnouncementComposeSheet({
  presetFormId = null,
  onPresetUsed,
}: {
  presetFormId?: number | null;
  onPresetUsed?: () => void;
} = {}) {
  const { session, claims } = useAuth();
  const capabilities = useCapabilities();
  const myGroups = useMyGroupRoles();
  const groups = useGroups();
  const create = useCreateAnnouncement();
  const [open, setOpen] = useState(false);
  const originFieldId = useId();
  const audienceLabelId = useId();
  const [originId, setOriginId] = useState('');
  const [audience, setAudience] = useState<'local' | 'org'>('local');
  const [pinned, setPinned] = useState(false);
  // The draft as its inputs hold it: the Termen read in Romania (#909), who
  // reads it by the Role names of ruling R29b (everyone by default).
  const [draft, setDraft] = useState<AnnouncementDraft>(
    EMPTY_ANNOUNCEMENT_DRAFT,
  );
  const actorLevel = claims?.member_level ?? 0;
  const levelChoices = minimumLevelOptions(
    GROUP_MINIMUM_LEVELS,
    (level) => actorLevel >= 9 || level <= actorLevel,
  );
  // What the last post became: published, or a request (spec 2026-10-11);
  // 'sent' when the live rank could not be read after the save (R68 #1268).
  const [published, setPublished] = useState<
    'published' | 'pending' | 'sent' | null
  >(null);
  // The Form chosen from Formulare, said once above the fields.
  const [preset, setPreset] = useState<number | null>(null);
  const forms = useForms();
  const presetTitle =
    preset !== null && draft.formId === preset
      ? forms.data?.find((each) => each.id === preset)?.title
      : undefined;
  const managesAnyGroup = capabilities.data?.managesAnyGroup;
  const placeable = forms.data;
  // The Forms could not be read: Anunț nou still opens, and its picker says
  // why it has nothing to offer.
  const formsFailed = forms.isError && placeable === undefined;
  // The preset already acted on: a later read of the Forms must not reset
  // what the Member has written since.
  const usedPreset = useRef<number | null>(null);
  useEffect(() => {
    if (presetFormId === null) {
      usedPreset.current = null;
      return;
    }
    if (
      usedPreset.current === presetFormId ||
      managesAnyGroup === undefined ||
      (placeable === undefined && !formsFailed)
    )
      return;
    usedPreset.current = presetFormId;
    onPresetUsed?.();
    if (!managesAnyGroup) return;
    // An old link to a Form archived since, or one this Member may not
    // place: the picker would not show it, so nothing is chosen for them.
    const onOffer = (placeable ?? []).some(
      (each) =>
        each.id === presetFormId &&
        !each.archivedAt &&
        mayPlaceForm(each, claims?.member_level ?? 0),
    );
    if (!onOffer && !formsFailed) return;
    // Whatever was written while the Forms loaded stays; only the Form is set.
    if (onOffer) {
      setDraft((current) => ({ ...current, formId: presetFormId }));
      setPreset(presetFormId);
    }
    setPublished(null);
    setOpen(true);
    // Once per preset: the page drops the parameter as soon as it is used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetFormId, managesAnyGroup, placeable, formsFailed]);
  // Ruling R8: the same limits `announcements_guard_text` enforces, checked
  // on blur and on publish; the guard's 23514 reason lands under its field.
  const form = useFormValidation(
    announcementSchema,
    {
      title: draft.title,
      body: draft.body,
      groupId: originId ? Number(originId) : null,
      links: draft.links,
      deadline: draft.deadline
        ? (bucharestWallTimeToIso(draft.deadline) ?? '')
        : null,
    },
    fieldForReason,
  );
  const origins = announcementOrigins(
    [...(groups.data?.values() ?? [])],
    myGroups.data ?? [],
    capabilities.data?.createTopLevelGroups === true,
  );
  // R50, R68 point 15: below BCE, a pin is offered only on a local
  // Announcement of a Group; an organisation-wide one (the Organization Group,
  // or the organisation Audience) is pinned by BCE, BC and the Moderator.
  const chosenOrigin = origins.find((group) => String(group.id) === originId);
  const mayPin =
    capabilities.data?.manageRoles === true ||
    capabilities.data?.seeLeadership === true ||
    !(chosenOrigin?.is_organization === true || audience === 'org');

  if (capabilities.data?.managesAnyGroup !== true) return null;

  function clear() {
    setOriginId('');
    setAudience('local');
    setPinned(false);
    setDraft(EMPTY_ANNOUNCEMENT_DRAFT);
    setPreset(null);
    form.reset();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = form.validate();
    if (!values) return;
    const selected = origins.find((group) => group.id === values.groupId);
    if (!selected || !session?.user.id) {
      form.fail(
        { message: 'announcement_group_required' },
        'Alege un grup din lista disponibilă.',
      );
      return;
    }
    try {
      await create.mutateAsync({
        title: values.title,
        body: values.body,
        group_id: selected.id,
        audience,
        priority: draft.priority,
        pinned: mayPin && pinned,
        links: values.links,
        deadline: values.deadline,
        min_level: draft.minLevel,
        form_id: draft.formId,
      });
      // The insert returns no row (a writer may post outside their own read
      // audience), so the receipt follows the stamp's rule: OSUBB-wide by a
      // writer below BCE waits for approval (spec 2026-10-11, R68 point 10).
      // The stamp read the live rank, so the receipt reads it again after the
      // save rather than trust a cached rank or the token's claim; if that read
      // fails, the receipt says only that the Announcement was sent.
      if (selected.is_organization || audience === 'org') {
        const live = await capabilities.refetch();
        setPublished(
          !live.isSuccess
            ? 'sent'
            : live.data?.seeLeadership === true
              ? 'published'
              : 'pending',
        );
      } else {
        setPublished('published');
      }
      setOpen(false);
      clear();
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      form.fail(
        cause,
        code === '42501'
          ? 'Nu ai permisiunea să publici din acest grup. Alege un alt grup sau cere ajutor unui coordonator.'
          : 'Anunțul nu a putut fi publicat. Încearcă din nou.',
      );
    }
  }

  const originField = form.field('groupId');

  return (
    <>
      <div className="space-y-1 empty:hidden">
        <FabAction
          label="Anunț nou"
          icon={Plus}
          className="gap-2"
          onSelect={() => {
            setPublished(null);
            setOpen(true);
          }}
        />
        {published && (
          <Toast onClose={() => setPublished(null)}>
            {published === 'pending'
              ? 'Anunțul așteaptă aprobarea BC.'
              : published === 'sent'
                ? 'Anunțul a fost trimis.'
                : 'Anunțul a fost publicat.'}
          </Toast>
        )}
      </div>
      <FormSheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) clear();
        }}
        title="Anunț nou"
        busy={create.isPending}
      >
        <form
          onSubmit={(event) => void submit(event)}
          noValidate
          className="flex flex-1 flex-col gap-5"
        >
          {presetTitle && (
            <p
              data-slot="form-preset"
              className="m-0 flex gap-2 rounded-md border border-border bg-muted/60 px-3 py-2.5 text-sm"
            >
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                Din Formulare: „{presetTitle}” e deja ales. Nimic nu se publică
                până nu salvezi anunțul.
              </span>
            </p>
          )}
          <AnnouncementFields
            draft={draft}
            onChange={(patch) =>
              setDraft((current) => ({ ...current, ...patch }))
            }
            form={form}
            levelChoices={levelChoices}
            origin={
              <>
                <div className="grid gap-1.5">
                  <label
                    htmlFor={originFieldId}
                    className="text-sm font-medium"
                  >
                    Grup de origine
                  </label>
                  <Select
                    id={originFieldId}
                    value={originId}
                    placeholder="Alege grupul"
                    options={origins.map((group) => ({
                      value: String(group.id),
                      label: group.is_organization ? 'OSUBB' : group.name,
                    }))}
                    onValueChange={setOriginId}
                    required
                    disabled={
                      myGroups.isPending ||
                      myGroups.isError ||
                      groups.isPending ||
                      groups.isError
                    }
                    {...originField}
                  />
                  <FieldError {...form.errorProps('groupId')} />
                </div>
                {(myGroups.isError || groups.isError) && (
                  <p role="alert" className="m-0 text-sm text-destructive">
                    Nu am putut încărca grupurile. Încearcă din nou.
                  </p>
                )}
                <div className="grid gap-1.5">
                  <span id={audienceLabelId} className="text-sm font-medium">
                    Audiență
                  </span>
                  <SegmentedRadio
                    aria-labelledby={audienceLabelId}
                    options={AUDIENCES}
                    value={audience}
                    onValueChange={setAudience}
                  />
                </div>
              </>
            }
            extra={
              mayPin ? (
                <ChoiceRow className="font-medium">
                  <Checkbox
                    checked={pinned}
                    onCheckedChange={(next) => setPinned(next === true)}
                  />
                  Fixează anunțul
                </ChoiceRow>
              ) : undefined
            }
            formPicker={
              <FormPicker
                value={draft.formId}
                onChange={(formId) =>
                  setDraft((current) => ({ ...current, formId }))
                }
                // R69: only Forms within the Group of origin's reach.
                group={chosenOrigin ?? null}
              />
            }
          />
          <FieldError>{form.formError}</FieldError>
          <FormSheetFooter>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => setOpen(false)}
            >
              Renunță
            </Button>
            <Button
              type="submit"
              disabled={create.isPending || origins.length === 0}
            >
              {create.isPending ? 'Se publică…' : 'Publică anunțul'}
            </Button>
          </FormSheetFooter>
        </form>
      </FormSheet>
    </>
  );
}
