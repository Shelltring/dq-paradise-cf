export type BillKind = 'expense' | 'income';
export type IsoDate = string;
export type HigherSide = 'a' | 'b' | 'tie';
export type PeriodHigherSide = 'current' | 'previous' | 'tie';
export type ThemePreference = 'system' | 'light' | 'dark';
export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'METHOD_NOT_ALLOWED'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'OFFLINE'
  | 'INTERNAL_ERROR';

export interface UserSummary {
  id: string;
  nickname: string;
  legacyId: string | null;
}

export interface Category {
  id: string;
  legacyId: string | null;
  kind: BillKind;
  name: string;
  colorKey: string;
  iconKey: string;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  billCount: number;
}

export interface CategoryInput {
  kind: BillKind;
  name: string;
  colorKey: string;
  iconKey: string;
  sortOrder?: number;
}

export interface Bill {
  id: string;
  legacyId: string | null;
  kind: BillKind;
  categoryId: string;
  amountCents: number;
  occurredOn: IsoDate;
  note: string | null;
  payChannel: string | null;
  creator: UserSummary;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBillInput {
  kind: BillKind;
  categoryId: string;
  amount: string;
  occurredOn: IsoDate;
  note?: string;
  payChannel?: string;
  confirmFuture?: boolean;
}

export interface UpdateBillInput extends CreateBillInput {
  id: string;
}

export interface BillListQuery {
  month?: string;
  startDate?: IsoDate;
  endDate?: IsoDate;
  kind?: BillKind;
  categoryId?: string;
  creatorId?: string;
  note?: string;
  page?: number;
  pageSize?: number;
}

export interface BillListSummary {
  totalCount: number;
  incomeCents: number;
  expenseCents: number;
}

export interface BillListResult {
  items: Bill[];
  total: number;
  summary: BillListSummary;
  page: number;
  pageSize: number;
}

export interface Principal {
  userId: string;
  identityId: string;
  ledgerIds: string[];
}

export interface AuthMe {
  user: UserSummary;
  ledgerIds: string[];
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface LogoutResult {
  logoutUrl: string;
}

export interface ApiResponse<T> {
  data: T | null;
  error: { code: ErrorCode; message: string } | null;
  traceId: string;
}

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

export interface CompareValue {
  a: number;
  b: number;
  difference: number;
  higher: HigherSide;
  percentage: number | null;
}

export interface MonthCompare {
  monthA: string;
  monthB: string;
  kind: BillKind;
  totals: Record<'income' | 'expense' | 'balance', CompareValue>;
  categories: Array<{ category: Category; value: CompareValue }>;
}

export type CompareGranularity = 'month' | 'year';

export interface ManualCompareQuery {
  granularity: CompareGranularity;
  periodA: string;
  periodB: string;
  kind: BillKind;
}

export interface ManualCompare {
  granularity: CompareGranularity;
  periodA: string;
  periodB: string;
  kind: BillKind;
  totals: Record<'income' | 'expense' | 'balance', CompareValue>;
  categories: Array<{ category: Category; value: CompareValue }>;
}

export interface TrendQuery {
  granularity: 'day' | 'month' | 'year';
  startDate: IsoDate;
  endDate: IsoDate;
  kind?: BillKind;
}

export interface TrendPoint {
  date: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
}

export interface CategoryStatsQuery {
  startDate: IsoDate;
  endDate: IsoDate;
  kind: BillKind;
}

export interface CategoryStat {
  category: Category;
  amountCents: number;
  percentage: number;
}

export interface CategoryBillsQuery extends CategoryStatsQuery {
  categoryId: string;
}

export interface CategoryBillDetail {
  id: string;
  occurredOn: IsoDate;
  amountCents: number;
  note: string | null;
}

export interface MonthCompareQuery {
  monthA: string;
  monthB: string;
  kind: BillKind;
}

export interface PeriodCompareQuery {
  granularity: 'month' | 'year';
}

export interface PeriodMetric {
  current: number;
  previous: number;
  difference: number;
  higher: PeriodHigherSide;
  percentage: number | null;
}

export interface PeriodCompare {
  granularity: 'month' | 'year';
  currentPeriod: string;
  previousPeriod: string;
  currentRange: DateRange;
  previousRange: DateRange;
  totals: Record<'income' | 'expense' | 'balance', PeriodMetric>;
}

export interface DashboardSummary {
  month: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  trend: TrendPoint[];
  recentBills: Bill[];
}

export interface BackupLedger {
  id: string;
  name: string;
  created_at: string;
}

export interface BackupMember {
  user_id: string;
  legacy_id: string | null;
  nickname: string;
  disabled: number;
  user_created_at: string;
  user_updated_at: string;
  role: 'owner' | 'member';
  member_created_at: string;
}

export interface BackupCategory {
  id: string;
  legacy_id: string | null;
  ledger_id: string;
  kind: BillKind;
  name: string;
  name_key: string;
  color_key: string;
  icon_key: string;
  sort_order: number;
  is_active: number;
  is_system: number;
  created_at: string;
  updated_at: string;
}

export interface BackupBill {
  id: string;
  legacy_id: string | null;
  ledger_id: string;
  creator_id: string;
  kind: BillKind;
  category_id: string;
  amount_cents: number;
  occurred_on: IsoDate;
  note: string | null;
  pay_channel: string | null;
  source: 'manual' | 'migration';
  created_at: string;
  updated_at: string;
}

export interface BackupIdentity {
  provider: string;
  subject: string;
  user_id: string;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  ledger: BackupLedger;
  members: BackupMember[];
  categories: BackupCategory[];
  bills: BackupBill[];
  identities: BackupIdentity[];
}
