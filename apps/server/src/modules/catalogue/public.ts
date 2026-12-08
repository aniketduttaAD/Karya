import { importActions } from './actions/imports.js';
import { masterActions } from './actions/masters.js';
import { pricingActions } from './actions/pricing.js';

export const catalogueActions = [...masterActions, ...pricingActions, ...importActions];
