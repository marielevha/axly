import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
export type WorkspaceRole = 'owner' | 'admin' | 'manager' | 'contributor' | 'viewer';
export interface WorkspaceContext {
  id: string; slug: string; name: string; role: WorkspaceRole; userId: string; email: string;
  pool: Pool; teamIds: string[];
  rankingTeamId?: string | null;
  trashMode?: boolean;
}
declare global { var __axlyWorkspaceStorage: AsyncLocalStorage<WorkspaceContext> | undefined; }
const storage = global.__axlyWorkspaceStorage ??= new AsyncLocalStorage<WorkspaceContext>();
export const activeWorkspace = (): WorkspaceContext | undefined => storage.getStore();
export const scopeKey = (): string => activeWorkspace()?.id ?? 'community';
export const inWorkspace = <T>(context: WorkspaceContext, callback: () => T): T => storage.run(context, callback);
export const inCommunity = <T>(callback: () => T): T => storage.exit(callback);
