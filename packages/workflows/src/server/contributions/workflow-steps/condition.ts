import { z } from 'zod';
import { defineWorkflowStep } from '../../../index.js';

const text = (value: unknown) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);
const number = (value: unknown, name: string) => {
  const written = text(value).trim();
  const found = typeof value === 'number' ? value : Number(written);
  if (written === '' || !Number.isFinite(found)) throw new Error(`${name} is not a number.`);
  return found;
};
const empty = (value: unknown) =>
  (Array.isArray(value) && value.length === 0) || text(value).trim() === '';

/** workflows.condition: compares a value and goes on by "yes" or "no". */
export default defineWorkflowStep({
  label: 'Condition',
  description: 'Compares a value and goes on by yes or no.',
  settings: z.object({
    value: z
      .unknown()
      .refine((value) => value !== undefined, 'Name the value to look at.')
      .meta({
        title: 'Value',
        placeholder: '{{data.amount}}',
        description: 'Usually a value of the start or of an earlier step.',
      }),
    operator: z
      .enum(['equals', 'not-equals', 'contains', 'greater', 'less', 'empty', 'not-empty'])
      .default('equals')
      .meta({
        title: 'Is',
        choices: {
          equals: 'the same as',
          'not-equals': 'different from',
          contains: 'containing',
          greater: 'more than',
          less: 'less than',
          empty: 'empty',
          'not-empty': 'not empty',
        },
      }),
    compare: z.unknown().meta({ title: 'Compared with', placeholder: '1000' }),
  }),
  ways: { yes: 'Yes', no: 'No' },
  run({ settings }) {
    const { value, operator, compare } = settings;
    const matched =
      operator === 'equals'
        ? text(value) === text(compare)
        : operator === 'not-equals'
          ? text(value) !== text(compare)
          : operator === 'contains'
            ? text(value).toLocaleLowerCase().includes(text(compare).toLocaleLowerCase())
            : operator === 'greater'
              ? number(value, 'The value') > number(compare, 'What it is compared with')
              : operator === 'less'
                ? number(value, 'The value') < number(compare, 'What it is compared with')
                : operator === 'empty'
                  ? empty(value)
                  : !empty(value);
    return { output: { matched }, way: matched ? 'yes' : 'no' };
  },
});
