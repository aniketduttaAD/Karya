import tailwind from '@tailwindcss/vite';

export default {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  core: { disableTelemetry: true },
  // the app's own vite config declares the two HTML entries, which Storybook must not inherit
  viteFinal: (config: { plugins?: unknown[]; build?: { rolldownOptions?: { input?: unknown } } }) => {
    delete config.build?.rolldownOptions?.input;
    return { ...config, plugins: [...(config.plugins ?? []), tailwind()] };
  },
};
