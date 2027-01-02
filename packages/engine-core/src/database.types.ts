// Row shapes for the engine's schema.
//
// HAND-WRITTEN, deliberately. `supabase gen types typescript` needs either Docker or a hosted
// database carrying these migrations, and the hosted project is still on the tenancy migration
// alone (0-H has not reached main yet). These shapes mirror the 1·A migrations exactly; regenerate
// them with the command in the README the moment the hosted database is up, and this file becomes
// generated output rather than a transcription.
//
// Only the columns the repositories read or write are listed. Adding one here without adding it to
// the migration is a type error waiting to happen at runtime, so keep the two together.

export type PublishState = "draft" | "ready" | "published";
export type SpecRowScope = "all_trims" | "per_trim";
/** D12's lead types (migration 20261216180000 added reserve and interest). Same list as `@autoverse/types`. */
export type LeadType = "test_drive" | "quote" | "contact" | "whatsapp" | "reserve" | "interest";
/** D12's lead statuses, in the enum's order (migration 20261216180000 added scheduled and closed). */
export type LeadStatus =
  "new" | "contacted" | "scheduled" | "qualified" | "won" | "lost" | "closed";
/** The costs a person types. The other three categories are read by the daily run. */
export type TypedCostCategory =
  "railway" | "supabase" | "vercel" | "domains" | "production" | "salaries" | "other";
/** What somebody can be emailed about: the configurator server's own kinds. */
export type AlertKind =
  | "pictures_down"
  | "pictures_up"
  | "protected_frames_down"
  | "unusual"
  | "budget_80"
  | "budget_100"
  | "contract_soon"
  | "contract_ended"
  | "trial_soon"
  | "trial_ended"
  | "invoice_overdue"
  | "invoice_past_due"
  | "lead_waiting"
  | "tokens_out";
/** One address, as admin_ops_alert_settings gives it. Its kinds as stored: null for every kind. */
export type AlertRecipientState = { on: boolean; kinds: string[] | null };
/** An older request's statuses (ops.leads), in D12's words. */
export type LegacyLeadStatus = "new" | "contacted" | "scheduled" | "closed";
export type ActivityKind = "status_change" | "contact_attempt" | "note" | "score_update";
export type EfficiencyIconKind = "pump" | "battery" | "range";
/** D26's sale status on a model (migration 20261216220000). */
export type SaleStatus = "on_sale" | "coming_soon";
export type AssetKind =
  | "source_model"
  | "render"
  | "image"
  | "document"
  | "sequence_video"
  | "banner_video"
  | "per_color_render";

export interface BrandRow {
  id: string;
  slug: string;
  name: string;
  status: "draft" | "live" | "paused";
  tier: "free" | "tier1" | "tier2" | "tier3";
}

export interface BrandMarketRow {
  brand_id: string;
  market_code: string;
  currency: string;
  locale: string;
  rtl: boolean;
  live: boolean;
  /** Unique across all brands: one host resolves to exactly one brand-market. */
  subdomain: string | null;
  /** Per-market consent rules. The EG value is still undecided (HUMAN ONLY). */
  consent_defaults: Record<string, unknown>;
  /** E.164. */
  whatsapp_number: string | null;
  footer_description_en: string | null;
  footer_description_ar: string | null;
  footer_link_columns: unknown[];
  social_links: unknown[];
  footer_tagline_en: string | null;
  footer_tagline_ar: string | null;
  hotline: string | null;
  contact_email: string | null;
  cities_en: string | null;
  cities_ar: string | null;
  /** [{ id, en, ar }], validated by the database. */
  lead_cities: { id: string; en: string; ar: string }[];
}

export interface ModelRow {
  id: string;
  brand_id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  year: number | null;
  /** vocabulary_registry keys (kinds body_type, fuel, drive, transmission). */
  body_type: string | null;
  badge_label: string | null;
  fuel: string | null;
  fuel_category: string | null;
  drive: string | null;
  transmission: string | null;
  seats: number | null;
  accel_0_100_s: number | null;
  power_hp: number | null;
  top_speed_kph: number | null;
  torque_nm: number | null;
  efficiency_label_en: string | null;
  efficiency_label_ar: string | null;
  efficiency_value: string | null;
  efficiency_icon_kind: EfficiencyIconKind | null;
  order_index: number;
  publish_state: PublishState;
  /** D26 (migration 20261216220000): a coming-soon car shows but can't be ordered. */
  sale_status: SaleStatus;
  /** D26: the Enhanced (remote configurator) link, https only; null when there is none. */
  enhanced_url: string | null;
  /** D26: where the model's frames live (a relative path or an https URL); null until set. */
  asset_base_path: string | null;
}

export interface TrimRow {
  id: string;
  brand_id: string;
  model_id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  /** Overrides: null means "inherit the model's value". */
  drive: string | null;
  /** D26: a vocabulary key, kind fuel; null inherits the model's. */
  fuel: string | null;
  seats: number | null;
  accel_0_100_s: number | null;
  power_hp: number | null;
  top_speed_kph: number | null;
  torque_nm: number | null;
  order_index: number;
  publish_state: PublishState;
}

export interface TrimPriceRow {
  brand_id: string;
  trim_id: string;
  market_code: string;
  /** In the market's currency (brand_markets.currency). Null exactly when `on_request`. */
  price_amount: number | null;
  on_request: boolean;
}

export interface AssetRow {
  id: string;
  brand_id: string;
  kind: AssetKind;
  storage_path: string;
  model_id: string | null;
  trim_id: string | null;
  /** e.g. "side" (card) or "front-34" (hero). */
  view_key: string | null;
  width: number | null;
  height: number | null;
  /** Object key of the public published copy (ADR 0018); null = not public. */
  public_path: string | null;
}

export type OptionKind =
  | "exterior_color"
  | "interior_color"
  | "wheel"
  | "interior_theme"
  /** D26 (migration 20261216220000): an option kind, allowed on an option assignment. */
  | "package"
  | "body_type"
  | "fuel"
  | "drive"
  | "transmission";

export interface VocabularyRow {
  id: string;
  kind: OptionKind;
  display_en: string;
  display_ar: string;
  deprecated: boolean;
  ever_used: boolean;
}

export interface SpecRowRow {
  id: string;
  brand_id: string;
  model_id: string;
  group_id: string;
  key_en: string;
  key_ar: string;
  scope: SpecRowScope;
  value_en: string | null;
  value_ar: string | null;
  /** { "<trim_id>": { "en": "...", "ar": "..." } } */
  trim_values: Record<string, { en: string; ar: string }> | null;
  order_index: number;
}

export interface BrandThemeRow {
  brand_id: string;
  market_code: string;
  accent_hex: string;
  on_accent: "black" | "white";
  hover_hex: string;
  muted_hex: string;
  focus_hex: string;
  logo_light_asset_ref: string | null;
  logo_dark_asset_ref: string | null;
  favicon_asset_ref: string | null;
}

export interface LeadRow {
  id: string;
  brand_id: string;
  market_code: string;
  full_name: string;
  phone: string;
  city: string | null;
  model_id: string | null;
  trim_id: string | null;
  preferred_time: string | null;
  type: LeadType;
  status: LeadStatus;
  score: number | null;
  /** Must name a consent_texts row of the lead's own brand-market (migration 20260928140000). */
  consent_text_version: string;
  consent_at: string;
  session_id: string | null;
  created_at: string;
  /** D12 (migration 20261216180000): null on every row written before C4a fills them. */
  email: string | null;
  /** D12: a short code shown to the person; letters, digits, _ and -. */
  reference: string | null;
  /** D12: the chosen configuration, vocabulary ids only, a JSON object. */
  configuration: Json | null;
  /** D12: where the lead came from, e.g. "consumer-form". */
  source: string | null;
}

/** The lead form's consent wording, per brand-market. Append-only: rows are never changed. */
export interface ConsentTextRow {
  id: string;
  brand_id: string;
  market_code: string;
  version: string;
  /** May contain `{Brand}`, filled with the brand's name at render time; no other placeholder. */
  text_en: string;
  text_ar: string;
  published_at: string;
  created_at: string;
}

export interface EventRow {
  id: string;
  brand_id: string;
  session_id: string | null;
  market_code: string | null;
  model_id: string | null;
  trim_id: string | null;
  kind: string;
  payload: Record<string, unknown>;
  received_at: string;
  processed_at: string | null;
}

// -------------------------------------------------------------------------------------------------
// RPCs (PostgREST `/rest/v1/rpc/<name>`), in the shape `supabase gen types typescript` writes under
// `Database["public"]["Functions"]`: `Args` by parameter name (a parameter with a default is
// optional), `Returns` as the function returns it. Hand-written like the rows above, from
// supabase/migrations/20261215120000_staff_write_pattern.sql (A4a). services/admin-mutate builds
// each call's arguments against these, so renaming or retyping a parameter here breaks its
// typecheck, and its contract test checks these names against the migration itself.
// -------------------------------------------------------------------------------------------------

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

/** The closed list `app_auth.soft_delete_area` accepts. */
export type SoftDeleteEntity = "brand" | "model";

export interface RecycleBinRow {
  entity: string;
  id: string;
  brand_id: string;
  slug: string;
  label: string;
  deleted_at: string;
  deleted_by: string | null;
  archived_at: string | null;
  purge_after: string | null;
}

export interface DatabaseFunctions {
  admin_soft_delete: {
    Args: { p_entity: string; p_id: string; p_trace_id?: string };
    Returns: Json;
  };
  admin_restore: {
    Args: { p_entity: string; p_id: string; p_trace_id?: string };
    Returns: Json;
  };
  admin_set_brand_link_market: {
    // p_market: null clears the market. (The generator types every argument as non-null; keep the
    // `| null` when this file is regenerated.)
    Args: {
      p_organisation_id: string;
      p_brand_id: string;
      p_market: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_recycle_bin: {
    Args: { p_entity: string };
    Returns: RecycleBinRow[];
  };
  // The links we hand out (20261231290000_staff_links.sql): area brochures, but for the checks (overview).
  // `p_expected_updated_at`: what the person was looking at, null for a new one; PT409 if it changed.
  // `p_after`: "first", another link's id, or null to leave it where it is (a new one goes last).
  admin_save_staff_link: {
    Args: {
      p_id: string | null;
      p_group: StaffLinkGroup;
      p_name: string;
      p_purpose: string;
      p_audience: string;
      p_languages: string[];
      p_url: string;
      p_access: StaffLinkAccess;
      p_offline: boolean;
      p_roles: string[] | null;
      p_counted_as: string | null;
      p_after: string | null;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { id: string; updated_at: string };
  };
  admin_hide_staff_link: {
    Args: { p_id: string; p_hidden: boolean; p_expected_updated_at: string; p_trace_id?: string };
    Returns: { id: string; updated_at: string };
  };
  admin_staff_links_checked: {
    Args: { p_results: StaffLinkCheck[]; p_trace_id?: string };
    Returns: { kept: number };
  };
  // A car's Setup and Interactions, version by version (20261231370000_car_settings_versions.sql), area catalogue.
  // `p_expected_version`: the newest the person saw, 0 for none; PT409 if there is a newer one.
  // `p_live_sections`: what the live file says, needed when no version went live as `p_based_on`.
  admin_save_car_settings: {
    Args: {
      p_brand_key: string;
      p_model_key: string;
      p_expected_version: number;
      p_based_on: string;
      p_sections: CarSettingsSections;
      p_live_sections: CarSettingsSections | null;
      p_trace_id?: string;
    };
    Returns: { version: number; created_at: string; found_version: number | null };
  };
  admin_mark_car_settings_live: {
    Args: {
      p_brand_key: string;
      p_model_key: string;
      p_version: number;
      p_fingerprint: string;
      p_trace_id?: string;
    };
    Returns: { version: number; live_at: string };
  };
  // A car's and a brand's markets (20261231220000_car_markets_writes.sql), area catalogue. A null
  // configurator: sold there without one. `expected`: what the person was looking at; PT409 if it changed.
  admin_add_car_market: {
    Args: {
      p_model_id: string;
      p_market_code: string;
      p_configurator_id: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_set_car_market_configurator: {
    Args: {
      p_model_id: string;
      p_market_code: string;
      p_expected_configurator_id: string | null;
      p_configurator_id: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_remove_car_market: {
    Args: {
      p_model_id: string;
      p_market_code: string;
      p_expected_configurator_id: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_add_brand_market: {
    Args: {
      p_brand_id: string;
      p_market_code: string;
      p_currency: string;
      p_locale: string;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_remove_brand_market: {
    Args: {
      p_brand_id: string;
      p_market_code: string;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  // A car's prices and its Arabic name (20261231490000_car_prices_writes.sql), area catalogue; prices for the
  // owner and operations only. `expected`: what the person was looking at; PT409 if it changed.
  admin_set_trim_price: {
    Args: {
      p_trim_id: string;
      p_market_code: string;
      /** The price's updated_at, exactly as the read gave it; null when there was none. */
      p_expected_updated_at: string | null;
      /** In the market's currency; null exactly when `p_on_request`. */
      p_price_amount: number | null;
      p_on_request: boolean;
      p_is_official: boolean;
      p_source_url: string | null;
      p_seen_on: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_remove_trim_price: {
    Args: {
      p_trim_id: string;
      p_market_code: string;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  /** Null: no Arabic name, and the English one stands in. */
  admin_set_car_arabic_name: {
    Args: {
      p_model_id: string;
      p_name_ar: string | null;
      p_expected_name_ar: string;
      p_trace_id?: string;
    };
    Returns: { model_id: string; name_ar: string };
  };
  // The older requests and the alerts (20261231240000_daily_work.sql). p_expected_status: the status on the screen;
  // PT409 if somebody else changed it. An alert's read mark is everybody's.
  admin_reveal_legacy_lead_contact: {
    Args: { p_id: number; p_field: "phone" | "email"; p_trace_id?: string };
    Returns: { field: "phone" | "email"; value: string };
  };
  admin_set_legacy_lead_status: {
    Args: {
      p_id: number;
      p_status: LegacyLeadStatus;
      p_expected_status: LegacyLeadStatus;
      p_trace_id?: string;
    };
    Returns: { id: number; status: LegacyLeadStatus; changed: boolean };
  };
  /** 20261231340000_older_leads_export.sql. Full contact details: PII, never logged, never kept. */
  admin_export_legacy_leads: {
    Args: { p_ids: number[]; p_trace_id?: string };
    Returns: LegacyLeadExport;
  };
  admin_add_legacy_lead_note: {
    Args: { p_id: number; p_note: string; p_trace_id?: string };
    Returns: { id: string; at: string };
  };
  admin_mark_alerts_read: {
    Args: { p_ids: number[]; p_trace_id?: string };
    Returns: { marked: number };
  };
  // Unusual activity (20261231250000_unusual_activity.sql): the owner only. Rows are named, never "all".
  admin_solve_problem: {
    Args: { p_id: number; p_trace_id?: string };
    Returns: { id: number; changed: boolean };
  };
  admin_put_away_problems: {
    Args: { p_ids: number[]; p_trace_id?: string };
    Returns: { put_away: number };
  };
  admin_bring_back_problems: {
    Args: { p_ids: number[]; p_trace_id?: string };
    Returns: { brought_back: number };
  };
  // Alert emails (20261231260000_alert_emails.sql). An address only for who may see it. Each takes what the screen
  // showed; PT409 if somebody else changed it.
  admin_save_alert_recipient: {
    Args: {
      p_address: string;
      p_on: boolean;
      /** Null for every kind. */
      p_kinds: AlertKind[] | null;
      /** Null for an address that isn't on the list. */
      p_expected: AlertRecipientState | null;
      p_trace_id?: string;
    };
    Returns: AlertRecipientState & { changed: boolean };
  };
  admin_remove_alert_recipient: {
    Args: { p_address: string; p_expected: AlertRecipientState; p_trace_id?: string };
    Returns: { removed: true };
  };
  admin_set_alert_kind: {
    Args: { p_kind: AlertKind; p_on: boolean; p_expected_on: boolean; p_trace_id?: string };
    Returns: { kind: AlertKind; on: boolean; changed: boolean };
  };
  admin_pause_alert_emails: {
    Args: {
      p_paused: boolean;
      /** The pause's last day (UTC), or null until somebody ends it. */
      p_until: string | null;
      p_expected_paused: boolean;
      p_expected_until: string | null;
      p_trace_id?: string;
    };
    Returns: { paused: boolean; until: string | null; changed: boolean };
  };
  // N-Gen's sign-ins (20261231270000_ngen_sign_in_answers.sql). A question is named by what admin_ngen_sign_ins
  // gives everybody: its newest time, its reason and its country.
  admin_mark_ngen_sign_in_fine: {
    Args: {
      p_at: string;
      p_flag: "country" | "many_refused" | "no_access";
      p_country: string | null;
      p_trace_id?: string;
    };
    /** How many sign-ins the answer covers. */
    Returns: { answered: number };
  };
  /** 20261231330000_ngen_sign_out.sql. Ends every session of the client's person the question is about. */
  admin_sign_out_ngen_person: {
    Args: { p_at: string; p_country: string; p_trace_id?: string };
    /** Both 0: somebody had answered it already. */
    Returns: { answered: number; sessions: number };
  };
  admin_set_ngen_countries: {
    /** p_expected: the countries on the screen. An empty p_countries takes the rule away. */
    Args: { p_org_id: string; p_countries: string[]; p_expected: string[]; p_trace_id?: string };
    Returns: { countries: string[]; changed: boolean };
  };
  // A client, its brands and its people (20261231380000_clients_edit.sql). Each change takes what the screen showed;
  // PT409 if somebody else changed it first.
  admin_add_client: {
    Args: { p_fields: ClientFields; p_trace_id?: string };
    Returns: { id: string; updated_at: string };
  };
  /** p_changes: only the fields the person changed. */
  admin_update_client: {
    Args: {
      p_org_id: string;
      p_changes: ClientFields;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: { id: string; updated_at: string; changed: boolean };
  };
  admin_archive_client: {
    Args: {
      p_org_id: string;
      p_typed_name: string;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: { id: string; status: ClientStanding; updated_at: string };
  };
  admin_bring_back_client: {
    Args: { p_org_id: string; p_expected_updated_at: string; p_trace_id?: string };
    Returns: { id: string; status: ClientStanding; updated_at: string };
  };
  admin_add_client_brand: {
    Args: { p_org_id: string; p_brand_id: string; p_market: string | null; p_trace_id?: string };
    Returns: { brand_id: string; market: string | null };
  };
  admin_change_client_brand_market: {
    Args: {
      p_org_id: string;
      p_brand_id: string;
      p_market: string | null;
      p_expected_market: string | null;
      p_trace_id?: string;
    };
    Returns: { brand_id: string; market: string | null; changed: boolean };
  };
  admin_take_off_client_brand: {
    Args: {
      p_org_id: string;
      p_brand_id: string;
      p_expected_market: string | null;
      p_trace_id?: string;
    };
    Returns: { brand_id: string; taken_off: true };
  };
  /** p_expected_updated_at: null when the brand had no contact yet. */
  admin_set_brand_contact: {
    Args: {
      p_org_id: string;
      p_brand_id: string;
      p_changes: BrandContactFields;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { brand_id: string; updated_at: string | null; changed: boolean };
  };
  admin_set_client_person_role: {
    Args: {
      p_org_id: string;
      p_user_id: string;
      p_role: ClientRole;
      p_expected_role: ClientRole;
      p_trace_id?: string;
    };
    Returns: { user_id: string; role: ClientRole; changed: boolean };
  };
  admin_remove_client_person: {
    Args: { p_org_id: string; p_user_id: string; p_expected_role: ClientRole; p_trace_id?: string };
    Returns: { user_id: string; removed: true };
  };
  // A staff member's name (20261231410000_staff_names.sql): one's own, for every role; another's, area staff.
  // `p_expected_name`: what the person was looking at, null for none; PT409 if it changed.
  admin_set_own_name: {
    Args: { p_name: string; p_expected_name: string | null; p_trace_id?: string };
    Returns: { name: string };
  };
  admin_set_staff_name: {
    Args: {
      p_user_id: string;
      p_name: string;
      p_expected_name: string | null;
      p_trace_id?: string;
    };
    Returns: { user_id: string; name: string };
  };
  // The bell's notifications (20261231320000_role_notifications.sql): a mark is the signed-in person's alone.
  admin_mark_notifications_read: {
    Args: { p_keys: string[]; p_trace_id?: string };
    Returns: { marked: number };
  };
  // Typed costs and exchange rates (20261231280000_costs.sql). A month is its first day. PT409 if somebody else
  // changed it, or the daily run reads the figure.
  admin_save_cost: {
    Args: {
      /** Null for a new cost, and then p_expected_updated_at is null too. */
      p_id: number | null;
      p_month: string;
      p_category: TypedCostCategory;
      p_amount: number;
      p_currency: "USD" | "EGP";
      p_org_id: string | null;
      p_note: string | null;
      p_recurring: boolean;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { id: number; updated_at: string; changed: boolean };
  };
  admin_remove_cost: {
    Args: { p_id: number; p_expected_updated_at: string; p_trace_id?: string };
    Returns: { id: number; removed: true };
  };
  admin_set_fx_rate: {
    Args: {
      p_month: string;
      p_usd_to_egp: number;
      /** Replaces the note. */
      p_note: string | null;
      /** The rate on the screen, or null for a month with none. */
      p_expected_usd_to_egp: number | null;
      p_trace_id?: string;
    };
    Returns: { month: string; usd_to_egp: number; changed: boolean };
  };
  // A client's contract, charges, exceptions and top-ups (20261231390000_contracts_edit.sql). p_expected_state is the
  // read's `state`; PT409 if anything of the four changed since. p_preview answers what the change would do to the
  // client and saves nothing; a save sends that answer's `confirm` back, and is refused when it would do anything else.
  admin_save_contract: {
    Args: { p_org_id: string; p_fields: ContractFields } & ClientChangeArgs;
    Returns: ClientChange<{ id?: string }>;
  };
  /** p_typed_name: the client's name in full; null is enough for the preview. */
  admin_end_contract: {
    Args: { p_org_id: string; p_typed_name: string | null } & ClientChangeArgs;
    Returns: ClientChange<{ id?: string }>;
  };
  /** p_id: null for a new one. A charge never changes what the client can use. */
  admin_save_charge: {
    Args: {
      p_org_id: string;
      p_id: number | null;
      p_fields: ChargeFields;
      p_expected_state: string;
      p_trace_id?: string;
    };
    Returns: { id: number; changed: boolean; state: string };
  };
  admin_remove_charge: {
    Args: { p_org_id: string; p_id: number; p_expected_state: string; p_trace_id?: string };
    Returns: { id: number; removed: true; state: string };
  };
  /** p_value: a JSON null is "no limit". */
  admin_save_exception: {
    Args: {
      p_org_id: string;
      p_key: string;
      p_value: Json;
      p_reason: string;
      p_expires_on: string | null;
    } & ClientChangeArgs;
    Returns: ClientChange<{ key: string }>;
  };
  admin_end_exception: {
    Args: { p_org_id: string; p_key: string } & ClientChangeArgs;
    Returns: ClientChange<{ key: string }>;
  };
  /** p_bought_on: null for today. p_expires_on: null for the price list's months. */
  admin_add_topup: {
    Args: {
      p_org_id: string;
      p_tokens: number;
      p_price: number;
      p_bought_on: string | null;
      p_expires_on: string | null;
      p_note: string | null;
    } & ClientChangeArgs;
    Returns: ClientChange<{ id?: number; expires_on: string }>;
  };
  /** How much of a wrong top-up to take back: by a second entry, never by deleting. */
  admin_correct_topup: {
    Args: {
      p_org_id: string;
      p_id: number;
      p_tokens: number;
      p_price: number;
      p_reason: string;
    } & ClientChangeArgs;
    Returns: ClientChange<{ id?: number }>;
  };
  // Invoices and payments (20261231400000_invoices_edit.sql). p_expected_updated_at is the invoice's time of last
  // change as the read gave it, for a payment too; PT409 if it moved. A number is typed where a client may have it.
  admin_save_invoice: {
    Args: {
      /** Null for a new draft, and then p_expected_updated_at is null too. */
      p_id: string | null;
      p_org_id: string;
      p_currency: "USD" | "EGP";
      p_issue_date: string;
      p_due_date: string;
      p_period_from: string | null;
      p_period_to: string | null;
      /** A fraction: 0.14 is 14%. */
      p_tax_rate: number;
      p_notes: string | null;
      p_lines: InvoiceLineToSave[];
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { id: string; number: string; updated_at: string; changed: boolean };
  };
  /** p_typed_number: null is enough for a draft. */
  admin_void_invoice: {
    Args: {
      p_id: string;
      p_typed_number: string | null;
      p_reason: string;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: InvoiceChanged;
  };
  admin_record_payment: {
    Args: {
      p_invoice_id: string;
      p_amount: number;
      p_paid_on: string;
      p_method: PaymentMethodToSave;
      p_reference: string | null;
      p_note: string | null;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: PaymentChanged;
  };
  admin_void_payment: {
    Args: { p_id: number; p_reason: string; p_expected_updated_at: string; p_trace_id?: string };
    Returns: PaymentChanged;
  };
  /** Claims the sending and sends nothing: the configurator server takes send_id, once. */
  admin_send_invoice: {
    Args: {
      p_id: string;
      p_typed_number: string;
      /** The address the question showed. */
      p_send_to: string;
      p_expected_updated_at: string;
      p_trace_id?: string;
    };
    Returns: InvoiceChanged & { send_id: string };
  };
  /** False makes the invoice a draft again. */
  admin_settle_invoice_send: {
    Args: { p_send_id: string; p_arrived: boolean; p_trace_id?: string };
    Returns: InvoiceChanged;
  };
  /** Records who asked; the configurator server does the work. */
  admin_ask_money_run: { Args: { p_trace_id?: string }; Returns: { asked_at: string } };
  // A client's monthly report (20261231480000_client_reports.sql). p_month is a month's first day, and
  // p_expected_updated_at the report's time of last change as the read gave it, null before the first.
  admin_save_client_report: {
    Args: {
      p_org_id: string;
      p_month: string;
      p_note: string | null;
      p_lang: "en" | "ar";
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { updated_at: string; changed: boolean };
  };
  /** Keeps the figures and claims one email. It sends nothing: the configurator server takes send_id, once. */
  admin_send_client_report: {
    Args: {
      p_org_id: string;
      p_month: string;
      p_send_to: string;
      p_subject: string;
      p_lines: string[];
      p_figures_mark: string;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { send_id: string; updated_at: string };
  };
  /** False makes the report a draft again, unless it reached somebody another time. */
  admin_settle_report_send: {
    Args: { p_send_id: string; p_arrived: boolean; p_trace_id?: string };
    Returns: { state: "draft" | "sent"; updated_at: string };
  };
  // A brochure published, put back and taken down (20261231500000_brochure_publish.sql). p_brand_id is the
  // configurator's brand, p_model_id the brochure's own id, and p_expected_updated_at the page's time of last
  // change as the read gave it, null before the first.
  /** Publishes nothing: the configurator server takes request_id, once, and makes the page. */
  admin_request_brochure_publish: {
    Args: {
      p_brand_id: string;
      p_market: string;
      p_model_id: string;
      p_action: "publish" | "put_back";
      /** For publish: what the configurator server gave with the page that was looked at. */
      p_fingerprint: string | null;
      /** For put_back: the version, from the history. */
      p_version: number | null;
      /** All three, for a brand's first in a market; otherwise null. */
      p_agreed_by: string | null;
      p_agreed_on: string | null;
      p_agreement_kept_at: string | null;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    Returns: { request_id: string };
  };
  /** At once. p_page_brand only for a brochure that was never published from an admin. */
  admin_take_down_brochure: {
    Args: {
      p_brand_id: string;
      p_market: string;
      p_model_id: string;
      p_offline: boolean;
      p_page_brand: string | null;
      p_expected_updated_at: string | null;
      p_trace_id?: string;
    };
    /** updated_at: null when nothing is left of it, a brochure that only ever was offline. */
    Returns: { state: "earlier_page" | "offline"; updated_at: string | null };
  };
  // The catalogue writes (A10, migration 20261216220000_catalogue_expand.sql), area catalogue.
  // Not registered in services/admin-mutate yet: each joins it with its page (A12, A13).
  admin_set_model_sale_status: {
    Args: { p_model_id: string; p_sale_status: SaleStatus; p_trace_id?: string };
    Returns: Json;
  };
  admin_set_option_selectable: {
    // Reasons: both or neither, and none when selectable. (Keep the `| null` when regenerating.)
    Args: {
      p_option_id: string;
      p_selectable: boolean;
      p_reason_en?: string | null;
      p_reason_ar?: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  admin_save_configurator_config: {
    /** Returns the new version's row without the document, plus `document_bytes`. */
    Args: { p_model_id: string; p_document: Json; p_trace_id?: string };
    Returns: Json;
  };
  // The new leads' reveal, export, status and note (A9, migration 20261229100000_leads_inbox.sql),
  // area leads. (Keep the `| null` when this file is regenerated: null means no filter.)
  admin_reveal_lead_contact: {
    Args: { p_id: string; p_field: LeadContactField; p_trace_id?: string };
    Returns: LeadContactReveal;
  };
  admin_export_leads: {
    Args: LeadFilterArgs & { p_trace_id?: string };
    Returns: LeadExport;
  };
  admin_set_lead_status: {
    Args: { p_id: string; p_status: LeadStatus; p_trace_id?: string };
    Returns: { id: string; status: LeadStatus; changed: boolean };
  };
  admin_add_lead_note: {
    Args: { p_id: string; p_note: string; p_trace_id?: string };
    Returns: { id: string; at: string };
  };
}

export type LeadContactField = "phone" | "email";

/** One full phone or email. PII: never logged, never kept. */
export interface LeadContactReveal {
  field: LeadContactField;
  value: string;
}

/** The filters admin_leads and admin_export_leads share. Dates are Cairo days, both or neither. */
export interface LeadFilterArgs {
  p_market?: string | null;
  p_type?: LeadType | null;
  p_status?: LeadStatus | null;
  p_from?: string | null;
  p_to?: string | null;
}

/** One exported lead, with full contact details. PII. */
export interface LeadExportRow {
  created_at: string;
  brand_name: string;
  market_code: string;
  type: LeadType;
  status: LeadStatus;
  full_name: string;
  phone: string;
  email: string | null;
  city: string | null;
  model_name: string | null;
  trim_name: string | null;
  preferred_time: string | null;
  reference: string | null;
  source: string | null;
  consent_text_version: string;
  consent_at: string;
}

export interface LeadExport {
  leads: number;
  /** Different phone numbers among them. */
  people: number;
  rows: LeadExportRow[];
}

/** One exported older request, with full contact details. PII. */
export interface LegacyLeadExportRow {
  id: number;
  created_at: string;
  /** The configurator's own ids. */
  brand_id: string;
  model_id: string;
  trim_name: string | null;
  colour: string | null;
  type: "test_drive" | "quote" | null;
  legacy_kind: string;
  status: LegacyLeadStatus;
  full_name: string;
  phone: string;
  email: string | null;
  city: string | null;
  preferred_date: string | null;
  source_host: string | null;
  /** The visitor's other answers. Never a staff note. */
  answers: string | null;
}

export interface LegacyLeadExport {
  leads: number;
  /** Different phone numbers among them. */
  people: number;
  /** These requests kept no record of consent (D22), and the file must say so. */
  consent_recorded: false;
  rows: LegacyLeadExportRow[];
}

/** The A9 lead writes; each checks app_auth.require_staff('leads', 'w'). */
export const LEAD_WRITE_RPCS = [
  "admin_reveal_lead_contact",
  "admin_export_leads",
  "admin_set_lead_status",
  "admin_add_lead_note",
] as const satisfies readonly (keyof DatabaseFunctions)[];
/** The most leads one export holds, and a note's most characters. */
export const LEAD_EXPORT_MAX = 500;
export const LEAD_NOTE_MAX_LENGTH = 2000;

/** Step 2's first writes: the older requests (area leads) and the alerts (area system). */
export const DAILY_WORK_WRITE_RPCS = [
  "admin_reveal_legacy_lead_contact",
  "admin_set_legacy_lead_status",
  "admin_add_legacy_lead_note",
  "admin_mark_alerts_read",
  "admin_export_legacy_leads",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** A person's own read marks. Every staff role has them. */
export const NOTIFICATION_WRITE_RPCS = [
  "admin_mark_notifications_read",
] as const satisfies readonly (keyof DatabaseFunctions)[];

export type ClientStanding = "active" | "trial" | "paused" | "ended";
/** What a client's person may do in the AI Studio. */
export type ClientRole = "owner" | "creator" | "viewer";
/** A field that is there is saved; null empties it. */
export interface ClientFields {
  name?: string;
  name_ar?: string | null;
  country?: string | null;
  currency?: "USD" | "EGP";
  billing_email?: string | null;
  notes?: string | null;
}
export interface BrandContactFields {
  contact_name?: string | null;
  contact_email?: string | null;
  notes?: string | null;
}
/** A client, its brands and its people (area clients). An invitation is services/client-people's. */
export const CLIENT_WRITE_RPCS = [
  "admin_add_client",
  "admin_update_client",
  "admin_archive_client",
  "admin_bring_back_client",
  "admin_add_client_brand",
  "admin_change_client_brand_market",
  "admin_take_off_client_brand",
  "admin_set_brand_contact",
  "admin_set_client_person_role",
  "admin_remove_client_person",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** What a person can set a contract to. past_due comes from a late invoice; ending has its own function. */
export type ContractStatusToSet = "trial" | "active" | "past_due" | "paused";
export type ChargeKind = "configurator" | "addon" | "production";
/** A field that is there is saved. price: only the owner (null for the plan's own). */
export interface ContractFields {
  plan_id?: string;
  status?: ContractStatusToSet;
  billing_cycle?: "monthly" | "yearly";
  starts_on?: string;
  renews_on?: string | null;
  ends_on?: string | null;
  trial_ends_on?: string | null;
  auto_pause_on_end?: boolean;
  price?: number | null;
  notes?: string | null;
}
export interface ChargeFields {
  kind?: ChargeKind;
  ref?: string | null;
  label?: string | null;
  quantity?: number;
  unit_price?: number | null;
  recurring?: boolean;
  starts_on?: string | null;
  ends_on?: string | null;
}
/** What the client can use, and what happens to it without anybody doing anything. */
export interface ClientUse {
  status: string | null;
  /** false: no plan, so nothing is limited. */
  managed: boolean | null;
  trial_ended: boolean;
  tokens: {
    /** What the plan and the exceptions give; null for no limit. */
    monthly?: number | null;
    /** The whole contract's, where the AI Studio gives them at once. */
    allowance?: number | null;
    term?: boolean;
    term_months?: number;
    period_from?: string | null;
    period_to?: string | null;
    packs?: number;
    used?: number;
    total?: number | null;
  };
  bills: boolean;
  next_invoice_on: string | null;
  configurators_pause_on: string | null;
}
export interface ClientEffect {
  /** null: the client notices nothing. */
  confirm: string | null;
  features: { key: string; before: Json; after: Json }[];
  before: ClientUse;
  after: ClientUse;
}
export interface ClientChangeArgs {
  p_expected_state: string;
  p_confirmed: string | null;
  p_preview: boolean;
  p_trace_id?: string;
}
/** saved: false for a preview, and when there was nothing to change. */
export type ClientChange<T> = T & {
  saved: boolean;
  changed: boolean;
  state: string;
  effect: ClientEffect;
};
/** A client's contract and charges (area clients), exceptions and top-ups (area prices). */
export const CONTRACT_WRITE_RPCS = [
  "admin_save_contract",
  "admin_end_contract",
  "admin_save_charge",
  "admin_remove_charge",
  "admin_save_exception",
  "admin_end_exception",
  "admin_add_topup",
  "admin_correct_topup",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** Invoices and payments (area finance). */
export const INVOICE_WRITE_RPCS = [
  "admin_save_invoice",
  "admin_void_invoice",
  "admin_record_payment",
  "admin_void_payment",
  "admin_send_invoice",
  "admin_settle_invoice_send",
  "admin_ask_money_run",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** A client's monthly report (area clients). */
export const REPORT_WRITE_RPCS = [
  "admin_save_client_report",
  "admin_send_client_report",
  "admin_settle_report_send",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** A brochure's page (area brochures). */
export const BROCHURE_WRITE_RPCS = [
  "admin_request_brochure_publish",
  "admin_take_down_brochure",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** A line of a draft. id: the line's on that draft, which keeps what it bills; null for a new one. */
export interface InvoiceLineToSave {
  id: number | null;
  description: string;
  description_ar: string | null;
  kind: "plan" | "configurator" | "addon" | "production" | "credits" | "other";
  quantity: number;
  unit_price: number;
}
export type PaymentMethodToSave = "bank transfer" | "cash" | "cheque" | "card" | "other";
export interface InvoiceChanged {
  id: string;
  number: string;
  updated_at: string;
  status: "draft" | "sent" | "paid" | "partly_paid" | "overdue" | "void";
}
/** id: the payment's. updated_at and status: its invoice's. */
export interface PaymentChanged extends Omit<InvoiceChanged, "id"> {
  id: number;
  invoice_id: string;
}

/** Typed costs and exchange rates (area finance). */
export const COST_WRITE_RPCS = [
  "admin_save_cost",
  "admin_remove_cost",
  "admin_set_fx_rate",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** N-Gen's sign-ins: an answer, and a client's expected countries (area system). */
export const NGEN_SIGN_IN_WRITE_RPCS = [
  "admin_mark_ngen_sign_in_fine",
  "admin_set_ngen_countries",
  "admin_sign_out_ngen_person",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** Alert emails: who, which kinds, and the pause (area system; an address needs the staff area too). */
export const ALERT_EMAIL_WRITE_RPCS = [
  "admin_save_alert_recipient",
  "admin_remove_alert_recipient",
  "admin_set_alert_kind",
  "admin_pause_alert_emails",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** Unusual activity: solved, put away, brought back (area overview, which only the owner may change). */
export const UNUSUAL_ACTIVITY_WRITE_RPCS = [
  "admin_solve_problem",
  "admin_put_away_problems",
  "admin_bring_back_problems",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** The writes of a car's and a brand's markets; each checks app_auth.require_staff('catalogue', 'w'). */
export const MARKET_WRITE_RPCS = [
  "admin_add_car_market",
  "admin_set_car_market_configurator",
  "admin_remove_car_market",
  "admin_add_brand_market",
  "admin_remove_brand_market",
] as const satisfies readonly (keyof DatabaseFunctions)[];

/** The writes of a car's prices and its Arabic name. */
export const CAR_PRICE_WRITE_RPCS = [
  "admin_set_trim_price",
  "admin_remove_trim_price",
  "admin_set_car_arabic_name",
] as const satisfies readonly (keyof DatabaseFunctions)[];

export type StaffLinkGroup = "send" | "demos" | "products" | "team";
export type StaffLinkAccess = "open" | "password" | "sign_in";
/** One link's check. `url`: the address that was asked; a result for another one isn't kept. */
export interface StaffLinkCheck {
  id: string;
  url: string;
  ok: boolean;
}
/** The sections of a car's settings the admin edits, whole; null for one its file doesn't have. */
export interface CarSettingsSections {
  ui: { [key: string]: Json } | null;
  defaults: { [key: string]: Json } | null;
  lightings: Json[] | null;
  defaults_lighting: string | null;
  dayNight: { [key: string]: Json } | null;
  interactionBase: { [key: string]: Json } | null;
  interactions: Json[] | null;
}
/** A staff member's name: one's own, and another's. */
export const STAFF_NAME_WRITE_RPCS = [
  "admin_set_own_name",
  "admin_set_staff_name",
] as const satisfies readonly (keyof DatabaseFunctions)[];
/** The longest name. */
export const STAFF_NAME_MAX = 120;

/** The versions of a car's settings (area catalogue). */
export const CAR_SETTINGS_WRITE_RPCS = [
  "admin_save_car_settings",
  "admin_mark_car_settings_live",
] as const satisfies readonly (keyof DatabaseFunctions)[];
/** The most a document's text is, in bytes. */
export const CAR_SETTINGS_MAX_BYTES = 24_000;

/** The writes of the links we hand out. */
export const STAFF_LINK_WRITE_RPCS = [
  "admin_save_staff_link",
  "admin_hide_staff_link",
  "admin_staff_links_checked",
] as const satisfies readonly (keyof DatabaseFunctions)[];
/** The most results one call keeps, and the longest words. */
export const LINK_CHECKS_MAX = 100;
export const LINK_LENGTHS = { name: 80, purpose: 200, audience: 80, url: 500 } as const;

/** The A10 catalogue writes; each checks app_auth.require_staff('catalogue', 'w'). */
export const CATALOGUE_WRITE_RPCS = [
  "admin_set_model_sale_status",
  "admin_set_option_selectable",
  "admin_save_configurator_config",
] as const satisfies readonly (keyof DatabaseFunctions)[];

// -------------------------------------------------------------------------------------------------
// The staff-admin RPCs (supabase/migrations/20261217090000_staff_admin.sql, A7a). Kept apart from
// DatabaseFunctions so admin-mutate's registry can never name them: they are superadmin only and
// called by services/staff-admin, whose contract test checks these names against the migration.
// -------------------------------------------------------------------------------------------------

/** The actions `public.staff_admin_apply` accepts. */
export type StaffAdminApplyAction =
  "resend" | "switch_off" | "switch_on" | "reset_totp" | "sign_out";

export interface StaffAdminFunctions {
  staff_admin_caller: {
    Args: Record<string, never>;
    /** The caller's own user id, only for an active superadmin at aal2. */
    Returns: string;
  };
  staff_admin_invite: {
    Args: {
      p_user_id: string;
      p_role: string;
      p_display_name?: string | null;
      p_trace_id?: string;
    };
    Returns: Json;
  };
  staff_admin_apply: {
    Args: { p_action: StaffAdminApplyAction; p_user_id: string; p_trace_id?: string };
    Returns: Json;
  };
  /** 20261229110000_staff_accounts.sql (A7b). */
  staff_admin_change_role: {
    Args: { p_user_id: string; p_role: string; p_trace_id?: string };
    Returns: Json;
  };
}

// -------------------------------------------------------------------------------------------------
// services/client-people's RPCs (supabase/migrations/20261231380000_clients_edit.sql). Apart from
// DatabaseFunctions for the same reason: each goes with an email, which admin-mutate can't send.
// -------------------------------------------------------------------------------------------------
export interface ClientPeopleFunctions {
  /** no_account: nothing was saved. arrived: they have an account that works, so a sign-in link will do. */
  client_people_invite: {
    Args: { p_org_id: string; p_email: string; p_role: ClientRole; p_trace_id?: string };
    Returns:
      | { result: "no_account" }
      | { result: "invited"; user_id: string; role: ClientRole; arrived: boolean };
  };
  client_people_resend: {
    Args: { p_org_id: string; p_user_id: string; p_trace_id?: string };
    Returns: { user_id: string; email: string; arrived: boolean };
  };
}
