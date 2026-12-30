import type { CarSettingsSections } from "./database.types";

// The read of the versions of a car's Setup and Interactions (20261231370000_car_settings_versions.sql). Hand-written;
// the test beside it checks it against the SQL. The writes are in DatabaseFunctions.

export interface CarSettingsVersion {
  version: number;
  /** "found": what the live file said when it was first changed here, or after a change made elsewhere. */
  source: "admin" | "found";
  created_at: string;
  /** Null when the reader may not read the staff's names. */
  created_by: string | null;
  /** Null: it never went live. */
  live_at: string | null;
  live_fingerprint: string | null;
}

export interface CarSettingsVersions {
  /** The newest 50, the newest first. */
  versions: CarSettingsVersion[];
  /** Those of the version asked for. */
  sections: CarSettingsSections | null;
}

export interface CarSettingsReadFunctions {
  admin_car_settings_versions: {
    Args: { p_brand_key: string; p_model_key: string; p_version?: number | null };
    Returns: CarSettingsVersions;
  };
}
