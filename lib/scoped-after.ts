import { after as nextAfter } from 'next/server';
import { activeWorkspace, inCommunity, inWorkspace } from '@/lib/workspace-context';
/** Next may execute callbacks after the response: bind the originating data scope explicitly. */
export function after(task: () => void | Promise<void>): void {
  const context = activeWorkspace();
  nextAfter(() => context ? inWorkspace(context, task) : inCommunity(task));
}
