import { describe, expect, it } from 'vitest';
import {
  expectMapComplete,
  expectRoutable,
  issues,
} from '../../test/schema-issues';
import { CommandError, reasonCopy } from '../command-reasons';
import { fieldForReason, resourceFailure, resourceSchema } from './resource';

const valid = {
  groupId: 5,
  title: '  Ghid de onboarding  ',
  description: '  Primii pași în departament.  ',
  target: 'url' as 'url' | 'form',
  url: '  https://docs.example.org/onboarding  ',
  formId: null as number | null,
  minLevel: 0,
};

function check(patch: Partial<typeof valid>) {
  const result = resourceSchema.safeParse({ ...valid, ...patch });
  expectRoutable(result, fieldForReason);
  return issues(result);
}

describe('resourceSchema (R67, #1238)', () => {
  it('sends a trimmed address and no Form for an address', () => {
    expect(resourceSchema.parse({ ...valid, formId: 7 })).toEqual({
      groupId: 5,
      title: 'Ghid de onboarding',
      description: 'Primii pași în departament.',
      url: 'https://docs.example.org/onboarding',
      formId: null,
      minLevel: 0,
    });
  });

  it('sends the Form and no address for a Form, and no empty description', () => {
    expect(
      resourceSchema.parse({
        ...valid,
        target: 'form',
        formId: 7,
        description: '   ',
      }),
    ).toEqual({
      groupId: 5,
      title: 'Ghid de onboarding',
      description: null,
      url: null,
      formId: 7,
      minLevel: 0,
    });
  });

  it('asks for a Group and a title of 3 to 240 characters', () => {
    expect(check({ groupId: null as unknown as number })).toEqual([
      'groupId: resource_group_required',
    ]);
    expect(check({ title: '  ' })).toEqual(['title: title_required']);
    expect(check({ title: 'Ab' })).toEqual(['title: title_too_short']);
    expect(check({ title: 'a'.repeat(241) })).toEqual([
      'title: title_too_long',
    ]);
    expect(check({ title: 'a'.repeat(240) })).toEqual([]);
  });

  it('keeps the description to 600 characters', () => {
    expect(check({ description: 'a'.repeat(601) })).toEqual([
      'description: resource_description_too_long',
    ]);
    expect(check({ description: 'a'.repeat(600) })).toEqual([]);
  });

  it('asks an address for an address: http(s), at most 4096 characters', () => {
    expect(check({ url: '   ' })).toEqual(['url: resource_url_required']);
    expect(check({ url: 'ftp://files.example.org' })).toEqual([
      'url: resource_url_invalid',
    ]);
    // The server's rule to the letter: the prefix is case-sensitive.
    expect(check({ url: 'HTTPS://example.org' })).toEqual([
      'url: resource_url_invalid',
    ]);
    expect(check({ url: `https://example.org/${'a'.repeat(4096)}` })).toEqual([
      'url: resource_url_too_long',
    ]);
    expect(check({ url: 'http://example.org' })).toEqual([]);
  });

  it('asks a Form for a Form, and ignores the address then', () => {
    expect(check({ target: 'form', formId: null, url: '' })).toEqual([
      'formId: resource_form_required',
    ]);
    expect(check({ target: 'form', formId: 7, url: 'not an address' })).toEqual(
      [],
    );
  });

  it('routes every reason it maps to one of its fields', () => {
    expectMapComplete(
      fieldForReason,
      ['groupId', 'title', 'description', 'url', 'formId', 'minLevel'],
      [
        'resource_manage_forbidden',
        'resource_group_required',
        'group_archived',
        'title_required',
        'resource_description_too_long',
        'resource_url_invalid',
        'resource_url_too_long',
        'link_url_invalid',
        'link_url_too_long',
        'form_not_found',
        'form_archived',
        'form_outside_group',
        'invalid_resource_min_level',
        'resource_min_level_below_group',
        'resource_min_level_above_actor',
      ],
    );
  });
});

describe('a refused link, in Resurse’s words (2026-12-04)', () => {
  it('renames the server’s Attached Link reasons, whose copy says "Adresa"', () => {
    const invalid = resourceFailure(
      new CommandError({ code: 'PT400', message: 'link_url_invalid' }, 'x'),
    );
    expect((invalid as CommandError).reason).toBe('resource_url_invalid');
    expect(reasonCopy('resource_url_invalid')).toBe(
      'Linkul trebuie să înceapă cu http:// sau https://.',
    );
    expect(
      (
        resourceFailure(
          new CommandError(
            { code: 'PT400', message: 'link_url_too_long' },
            'x',
          ),
        ) as CommandError
      ).reason,
    ).toBe('resource_url_too_long');
    expect(reasonCopy('resource_url_too_long')).toBe(
      'Linkul are cel mult 4096 de caractere.',
    );
  });

  it('passes every other failure through', () => {
    const other = new CommandError(
      { code: 'PT400', message: 'title_too_short' },
      'x',
    );
    expect(resourceFailure(other)).toBe(other);
  });
});
