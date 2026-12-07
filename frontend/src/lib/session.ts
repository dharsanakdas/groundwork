// Small wrapper around localStorage so the rest of the app doesn't touch keys directly.
const TOKEN = 'gw.token';
const ORG = 'gw.activeOrg';

export const session = {
  token: () => localStorage.getItem(TOKEN),
  setToken: (token: string | null) => (token ? localStorage.setItem(TOKEN, token) : localStorage.removeItem(TOKEN)),
  /** only used by super admins, who switch between organizations */
  activeOrg: () => localStorage.getItem(ORG),
  setActiveOrg: (orgId: string | null) => (orgId ? localStorage.setItem(ORG, orgId) : localStorage.removeItem(ORG)),
  clear: () => {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(ORG);
  },
};
