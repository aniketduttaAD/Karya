// Starting permissions per role. Later modules add their own lines here.
export const ROLE_TEMPLATES: Record<string, string[]> = {
  Admin: [
    'identity.member.read',
    'identity.member.manage',
    'identity.role.read',
    'identity.role.manage',
    'ai.settings.manage',
    'platform.activity.read',
  ],
  Auditor: ['identity.member.read', 'identity.role.read', 'platform.activity.read'],
  Accountant: ['platform.activity.read'],
  Sales: [],
  Purchase: [],
  Stock: [],
  Cashier: [],
};

export const MFA_ROLES = new Set(['Owner', 'Admin']);
