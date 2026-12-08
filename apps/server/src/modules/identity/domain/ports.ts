/** What the actions need from the permission cache. */
export interface AccessCache {
  clear(tenantId: string): Promise<unknown>;
}
