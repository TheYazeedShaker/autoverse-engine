/**
 * @autoverse/engine-core — the typed data-access layer.
 *
 * Repositories are constructed with a brand id and apply it to every query themselves, so a caller
 * cannot forget to scope one. RLS remains the real boundary; this is the second layer, and it is
 * what protects service-role callers, which bypass RLS entirely.
 */
export type { DbError, EngineDb, QueryBuilder, QueryResult, TableApi } from "./client";
export { EngineDbError, unwrap } from "./client";

export type {
  ActivityKind,
  AssetKind,
  AssetRow,
  BrandMarketRow,
  EfficiencyIconKind,
  OptionKind,
  VocabularyRow,
  TrimPriceRow,
  BrandRow,
  BrandThemeRow,
  ConsentTextRow,
  DatabaseFunctions,
  EventRow,
  Json,
  LeadContactField,
  LeadContactReveal,
  LeadExport,
  LeadExportRow,
  LeadFilterArgs,
  LeadRow,
  LeadStatus,
  LegacyLeadStatus,
  AlertKind,
  TypedCostCategory,
  AlertRecipientState,
  LeadType,
  ModelRow,
  PublishState,
  RecycleBinRow,
  SaleStatus,
  SoftDeleteEntity,
  SpecRowRow,
  SpecRowScope,
  TrimRow,
} from "./database.types";

export {
  CATALOGUE_WRITE_RPCS,
  DAILY_WORK_WRITE_RPCS,
  UNUSUAL_ACTIVITY_WRITE_RPCS,
  ALERT_EMAIL_WRITE_RPCS,
  NGEN_SIGN_IN_WRITE_RPCS,
  COST_WRITE_RPCS,
  NOTIFICATION_WRITE_RPCS,
  STAFF_NAME_MAX,
  STAFF_NAME_WRITE_RPCS,
  LEAD_EXPORT_MAX,
  LEAD_NOTE_MAX_LENGTH,
  LEAD_WRITE_RPCS,
  CAR_SETTINGS_MAX_BYTES,
  CAR_SETTINGS_WRITE_RPCS,
  CAR_PRICE_WRITE_RPCS,
  MARKET_WRITE_RPCS,
} from "./database.types";

export {
  ALERTS_MARK_MAX,
  LEGACY_LEAD_STATUSES,
  type DailyWorkReadFunctions,
  type LegacyLead,
  type LegacyLeadTimelineRow,
} from "./database.daily-work.types";

export {
  PROBLEMS_CHANGE_MAX,
  type PutAwayProblemRow,
  type UnusualActivityReadFunctions,
} from "./database.unusual-activity.types";

export { ALERT_KINDS } from "./database.alert-emails.types";

export {
  CHARGE_KINDS,
  CHARGE_QUANTITY_MAX,
  CONTRACT_LENGTHS,
  CONTRACT_STATUSES_TO_SET,
  TOPUP_TOKENS_MAX,
  type ChargeToEdit,
  type ContractEditReadFunctions,
  type ContractToEdit,
  type ExceptionToEdit,
  type FeatureToEdit,
  type TopupToEdit,
} from "./database.contracts-edit.types";

export { COST_NOTE_MAX_LENGTH, FX_RATE_MAX, TYPED_COST_CATEGORIES } from "./database.costs.types";

export {
  AGREEMENT_LENGTHS,
  type BrochureAction,
  type BrochureOffline,
  type BrochurePage,
  type BrochurePageState,
  type BrochurePublishReadFunctions,
  type BrochureStep,
} from "./database.brochure-publish.types";

export {
  REPORT_LENGTHS,
  REPORT_LINES_MAX,
  type ClientReportReadFunctions,
  type ReportByLink,
  type ReportFigures,
  type ReportRow,
  type ReportSendState,
  type ReportToCheck,
} from "./database.client-reports.types";

export {
  INVOICE_LENGTHS,
  INVOICE_LINES_MAX,
  INVOICE_LINE_KINDS,
  INVOICE_PRICE_MAX,
  INVOICE_QUANTITY_MAX,
  PAYMENT_METHODS,
  type InvoiceEditReadFunctions,
  type InvoiceForm,
  type InvoiceSendState,
  type InvoiceToEdit,
} from "./database.invoices-edit.types";
export type { InvoiceLineToSave } from "./database.types";

export {
  NOTIFICATIONS_MAX,
  type NotificationKind,
  type NotificationReadFunctions,
  type NotificationRow,
} from "./database.notifications.types";

export {
  BRAND_MARKET_KEEPERS,
  CAR_MARKET_KEEPERS,
  type BrandMarketKeeper,
  type BrandMarkets,
  type CarMarketKeeper,
  type CarMarkets,
  type MarketReadFunctions,
} from "./database.market-reads.types";
export {
  PRICES_READ_MAX,
  type CarPriceReadFunctions,
  type CarPrices,
} from "./database.car-prices.types";

export {
  BrandRepository,
  EventRepository,
  LeadRepository,
  ModelRepository,
  ThemeRepository,
  TrimRepository,
  resolveLedgerRow,
  resolveTrimStats,
  rowDiffers,
} from "./repositories";
export type {
  EventInput,
  LeadInput,
  LedgerRowFields,
  LedgerValue,
  ResolvedTrimStats,
} from "./repositories";

export type {
  BrandDailyRow,
  ConfiguratorConfigRow,
  ConfiguratorConfigVersionRow,
  CountMap,
  CrosswalkRow,
  DatabaseReadFunctions,
  FailingStreakRow,
  HourlyOpensRow,
  LeadDetail,
  LeadKpis,
  LeadListRow,
  LeadsPage,
  LeadTimelineRow,
  LegacyKind,
  LegacyLeadRow,
  LegacySource,
  LegacySystem,
  NgenAnalytics,
  NgenClient,
  NgenFailure,
  NgenGroup,
  PeriodTotalsRow,
  UptimeRow,
  WeekdayHourOpensRow,
} from "./database.read-rpcs.types";
export {
  LEADS_MAX_LIMIT,
  LEADS_MAX_OFFSET,
  LEGACY_LEADS_MAX_LIMIT,
  LEGACY_LEADS_MAX_OFFSET,
  NGEN_MAX_DAYS,
  READ_RPC_AREA,
  READ_RPC_MAX_DAYS,
} from "./database.read-rpcs.types";
export type {
  BrochurePart,
  BrochureRow,
  BrochuresReadFunctions,
  BrochureState,
} from "./database.brochures-read.types";
export type {
  AlertSettings,
  NgenSignIns,
  OpenProblemKind,
  OpenProblemRow,
  SignInFlag,
  SignInKind,
  SystemReadFunctions,
  UptimeDailyRow,
} from "./database.system-reads.types";
export type { OwnProfile, OwnProfileReadFunctions } from "./database.staff-names.types";
export type { CarSettingsSections } from "./database.types";
export type {
  CarSettingsReadFunctions,
  CarSettingsVersion,
  CarSettingsVersions,
} from "./database.car-settings.types";
export { LINK_CHECKS_MAX, LINK_LENGTHS } from "./database.types";
export type { StaffLinkAccess, StaffLinkCheck, StaffLinkGroup } from "./database.types";
export type {
  StaffLinkReadFunctions,
  StaffLinkRow,
  StaffLinks,
} from "./database.staff-links.types";
export { INTERIORS_MAX_DAYS } from "./database.view-reads.types";
export type {
  AwsBudget,
  ClientLimitRow,
  InteriorRow,
  LiveAnalytics,
  SupportAccess,
  ViewReadFunctions,
} from "./database.view-reads.types";
export type {
  CatalogueImport,
  CatalogueImportStaffFunctions,
  CatalogueImportStatus,
  CatalogueImportWorkerFunctions,
  CatalogueLinkRow,
} from "./database.catalogue-import.types";
export type {
  CatalogueCar,
  CatalogueCarRow,
  CatalogueCars,
  CatalogueOption,
  CataloguePicture,
  CataloguePrice,
  CatalogueReadFunctions,
  CatalogueSide,
  CatalogueSides,
  CatalogueSpecRow,
  CatalogueSpecTab,
  CatalogueStats,
  CatalogueTrim,
  CatalogueTrimPrice,
} from "./database.catalogue-reads.types";
export type {
  AccountsCurrency,
  BillingCycle,
  ClientDetail,
  ClientRow,
  CommercialReadFunctions,
  ContractRecord,
  CostCategory,
  CostEntryRow,
  CreditSummaryRow,
  CreditsBalance,
  DirectCostsRow,
  EntitlementsRecord,
  FeatureValue,
  FinanceExceptionRow,
  FxRateRow,
  InvoiceDetail,
  InvoiceLineKind,
  InvoiceRow,
  InvoiceStatus,
  InvoiceTotalsRow,
  OrganisationKind,
  OrganisationStatus,
  PaymentMethod,
  PlansDocument,
  PriceBookRow,
  RevenueByProductRow,
  SubscriptionStatus,
} from "./database.commercial-reads.types";
export { INVOICES_MAX_LIMIT, INVOICES_MAX_OFFSET } from "./database.commercial-reads.types";
