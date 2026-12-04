/** No account lookup is allowed unless the session contains a user ID. */
export function sessionUserId(session: { user?: { id?: string | null } | null } | null | undefined): string | null {
  return session?.user?.id || null;
}
