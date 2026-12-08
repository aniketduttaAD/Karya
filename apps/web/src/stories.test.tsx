// @vitest-environment jsdom
import { render } from '@testing-library/react';
import axe from 'axe-core';
import type { ComponentType } from 'react';
import { expect, it } from 'vitest';

const modules = import.meta.glob<Record<string, unknown>>('./**/*.stories.tsx', { eager: true });
const stories = Object.entries(modules).flatMap(([file, exports]) =>
  Object.entries(exports)
    .filter(([name]) => name !== 'default')
    .map(([name, story]) => [`${file} ${name}`, story as ComponentType] as const),
);

it.each(stories)('%s has no accessibility violations', async (_, Story) => {
  const { container, unmount } = render(<Story />);
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations).toEqual([]);
  unmount();
});
