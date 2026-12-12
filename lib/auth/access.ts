import { checkAppAccess } from "@/lib/authz";
import { logger } from '@/lib/logger';

// Whether this email may use the app, as the owner set it in Axly
// (Access & roles): the owner and org admins always, anyone else only with
// access (and a role, once the app has roles). Written by Axly. Fails closed: if the database
// can't be read, nobody gets in.
export async function hasAppAccess(email: string | null): Promise<boolean> {
  try {
    return await checkAppAccess(email);
  } catch (e) {
    logger.error("auth.access_check_failed", { error: e });
    return false;
  }
}
