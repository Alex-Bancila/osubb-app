import {
  useChoicePicks,
  type InstanceQuestion,
} from '../../queries/form-answers';
import { useMemberIdentities } from '../../queries/member-identities';
import type { MemberIdentity } from '../../components/member/member-identity';

/** What the by-question view reads to say who picked what. */
export type QuestionPickers = {
  /** Member ids per option, in the order they answered. */
  byOption: Map<number, string[]>;
  /** Member ids per number of a scale (1 to 5). */
  byScale: Map<number, string[]>;
  names: Map<string, MemberIdentity> | undefined;
  isPending: boolean;
  isError: boolean;
  retry: () => void;
};

/**
 * Who picked each option, or each step of a scale, on one loc. Asked only
 * when `enabled` (the by-question view of a choice or scale question):
 * Rezumat keeps its counts without names. Read through the same policy as
 * Responses by person, so the readers see no more than they already could.
 */
export function useQuestionPickers(
  instanceId: number,
  question: Pick<InstanceQuestion, 'id'>,
  enabled: boolean,
): QuestionPickers {
  const picks = useChoicePicks(instanceId, question.id, enabled);
  const names = useMemberIdentities(
    (picks.data ?? []).map((pick) => pick.memberId),
  );
  const byOption = new Map<number, string[]>();
  const byScale = new Map<number, string[]>();
  for (const pick of picks.data ?? []) {
    if (pick.optionId !== null)
      byOption.set(pick.optionId, [
        ...(byOption.get(pick.optionId) ?? []),
        pick.memberId,
      ]);
    if (pick.scale !== null)
      byScale.set(pick.scale, [
        ...(byScale.get(pick.scale) ?? []),
        pick.memberId,
      ]);
  }
  return {
    byOption,
    byScale,
    names: names.data,
    isPending: enabled && picks.isPending,
    isError: picks.isError && picks.data === undefined,
    retry: () => void picks.refetch(),
  };
}
