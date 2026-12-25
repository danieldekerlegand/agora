import { render } from '@testing-library/react';
import { expect, it } from 'vitest';

import { Json } from './Json.tsx';

it('colours keys, strings and values, and changes no character', () => {
  const text = JSON.stringify({ 'a "b"': 'c: 1\\', n: [-1.5e3, true, null], '': '' }, null, 2);
  const { container } = render(<Json text={text} />);
  expect(container.textContent).toBe(text);
  const kinds = [...container.querySelectorAll('span')].map((each) => each.className.slice(12));
  expect(kinds).toEqual(['key', 'string', 'key', 'value', 'value', 'value', 'key', 'string']);
});
