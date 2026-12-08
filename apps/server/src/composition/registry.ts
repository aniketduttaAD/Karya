import { Registry } from '../kernel/actions.js';
import { createPing, listActivity } from '../modules/platform/actions.js';

export const registry = () => new Registry().add(createPing, listActivity);
