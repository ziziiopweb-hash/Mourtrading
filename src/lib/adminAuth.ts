export const ADMIN_EMAIL = 'jackwilliam2026a@gmail.com';

export interface ClerkLikeUser {
  publicMetadata?: Record<string, unknown> | null;
  primaryEmailAddress?: { emailAddress?: string | null } | null;
  emailAddresses?: Array<{ emailAddress?: string | null }> | null;
}

/**
 * Authoritative Admin check for MourTrading frontend UI:
 * Only true when signed in via Clerk AND either:
 *   1) user.publicMetadata.role === 'admin'
 *   2) verified Clerk account email matches jackwilliam2026a@gmail.com
 */
export function isAdminClerkUser(
  clerkUser: ClerkLikeUser | null | undefined,
  isSignedIn: boolean | undefined,
): boolean {
  if (!isSignedIn || !clerkUser) return false;
  if (clerkUser.publicMetadata?.role === 'admin') return true;
  const primary = clerkUser.primaryEmailAddress?.emailAddress?.trim().toLowerCase();
  if (primary === ADMIN_EMAIL) return true;
  return Boolean(
    clerkUser.emailAddresses?.some(
      (item) => item.emailAddress?.trim().toLowerCase() === ADMIN_EMAIL,
    ),
  );
}
