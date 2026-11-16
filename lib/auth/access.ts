import { checkAppAccess } from "@/lib/authz";

// Whether this email may use the app, as the owner set it in Digicraft
// (Access & roles): the owner and org admins always, anyone else only with
// access (and a role, once the app has roles). Written by Digicraft. Fails closed: if the database
// can't be read, nobody gets in.
export async function hasAppAccess(email: string | null): Promise<boolean> {
  try {
    return await checkAppAccess(email);
  } catch (e) {
    console.error("[auth] access check failed, refusing:", e);
    return false;
  }
}
