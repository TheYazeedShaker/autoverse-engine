// The read of one's own staff profile (20261231410000_staff_names.sql). Hand-written; the test beside it checks it
// against the SQL. The two writes are in DatabaseFunctions.

export interface OwnProfile {
  name: string | null;
  /** The current admin's name for the person, only while they have none here. */
  suggested_name: string | null;
  email: string | null;
  last_sign_in_at: string | null;
}

export interface OwnProfileReadFunctions {
  admin_own_profile: { Args: Record<never, never>; Returns: OwnProfile };
}
