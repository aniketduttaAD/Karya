import { createApiReference } from '@scalar/api-reference';
import '@scalar/api-reference/style.css';

// No CDN fonts, proxy or telemetry: the content security policy allows only our own origin.
createApiReference('#root', {
  url: '/api/v1/openapi.json',
  proxyUrl: '',
  withDefaultFonts: false,
  telemetry: false,
  showDeveloperTools: 'never',
  agent: { disabled: true },
});
