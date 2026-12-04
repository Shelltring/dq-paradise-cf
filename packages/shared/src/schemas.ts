import { z } from 'zod';
import { isIsoDate } from './validation';

export const CATEGORY_COLOR_KEYS = [
  'sage',
  'teal',
  'mint',
  'blue',
  'ocean',
  'violet',
  'amber',
  'sand',
  'terracotta',
  'plum',
  'rose',
  'slate',
  'yellow',
  'orange',
  'red',
  'lime',
  'cyan',
  'cocoa',
] as const;

export const CATEGORY_ICON_KEYS = [
  'utensils',
  'home',
  'transport',
  'shopping',
  'gift',
  'salary',
  'coffee',
  'heart',
  'book',
  'medical',
  'phone',
  'pet',
  'travel',
  'sport',
  'cosmetics',
  'clothes',
  'vip',
  'more',
] as const;

export function normalizeCategoryName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export const loginInputSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const categoryNameSchema = z.string()
  .transform(normalizeCategoryName)
  .pipe(z.string().min(1).max(32));

export const categoryInputSchema = z.object({
  kind: z.enum(['expense', 'income']),
  name: categoryNameSchema,
  colorKey: z.enum(CATEGORY_COLOR_KEYS),
  iconKey: z.enum(CATEGORY_ICON_KEYS),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export const categoryUpdateSchema = categoryInputSchema.extend({
  id: z.string().uuid(),
});

export const categoryIdSchema = z.object({
  id: z.string().uuid(),
});

export const categorySetActiveSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
});

export const categoryListQuerySchema = z.object({
  kind: z.enum(['expense', 'income']).optional(),
  include_inactive: z.enum(['true', 'false']).optional(),
});

export const createBillInputSchema = z.object({
  kind: z.enum(['expense', 'income']),
  categoryId: z.string().uuid(),
  amount: z.string().regex(/^\d{1,9}(?:\.\d{1,2})?$/),
  occurredOn: z.string().refine(isIsoDate, '日期不合法'),
  note: z.string().trim().max(255).optional(),
  payChannel: z.string().trim().max(10).optional(),
  confirmFuture: z.boolean().optional(),
});

export const updateBillInputSchema = createBillInputSchema.extend({
  id: z.string().uuid(),
});

export const billIdSchema = z.object({
  id: z.string().uuid(),
});

const MAX_BILL_PAGE = Math.floor(Number.MAX_SAFE_INTEGER / 100);

const billDateRange = {
  startDate: z.string().refine(isIsoDate, '开始日期不合法').optional(),
  endDate: z.string().refine(isIsoDate, '结束日期不合法').optional(),
};

function validateDateRange(
  value: { startDate?: string | undefined; endDate?: string | undefined },
  context: z.RefinementCtx,
): void {
  if (Boolean(value.startDate) !== Boolean(value.endDate)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '开始和结束日期必须同时提供' });
  }
  if (value.startDate && value.endDate && value.startDate > value.endDate) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '开始日期不能晚于结束日期' });
  }
}

export const billListQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  ...billDateRange,
  kind: z.enum(['expense', 'income']).optional(),
  categoryId: z.string().uuid().optional(),
  creatorId: z.string().uuid().optional(),
  note: z.string().trim().max(60).optional(),
  page: z.number().int().min(1).max(MAX_BILL_PAGE).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
}).superRefine(validateDateRange);

const pageParamSchema = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().min(1));
const billPageParamSchema = pageParamSchema.pipe(z.number().int().max(MAX_BILL_PAGE));

export const billListHttpQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  start_date: z.string().refine(isIsoDate, '开始日期不合法').optional(),
  end_date: z.string().refine(isIsoDate, '结束日期不合法').optional(),
  kind: z.enum(['expense', 'income']).optional(),
  category_id: z.string().uuid().optional(),
  creator_id: z.string().uuid().optional(),
  note: z.string().trim().max(60).optional(),
  page: billPageParamSchema.optional(),
  page_size: pageParamSchema.pipe(z.number().int().max(100)).optional(),
}).superRefine((value, context) => {
  if (Boolean(value.start_date) !== Boolean(value.end_date)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '开始和结束日期必须同时提供' });
  }
  if (value.start_date && value.end_date && value.start_date > value.end_date) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '开始日期不能晚于结束日期' });
  }
});

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const isoDateSchema = z.string().refine(isIsoDate, '日期不合法');
const billKindSchema = z.enum(['expense', 'income']);

export const dashboardHttpQuerySchema = z.object({
  month: monthSchema.optional(),
});

export const trendHttpQuerySchema = z.object({
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  granularity: z.enum(['day', 'month', 'year']),
  kind: billKindSchema.optional(),
});

export const categoryStatsHttpQuerySchema = z.object({
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  kind: billKindSchema,
});

export const categoryBillsHttpQuerySchema = z.object({
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  kind: billKindSchema,
  category_id: z.string().uuid(),
});

export const monthCompareHttpQuerySchema = z.object({
  month_a: monthSchema,
  month_b: monthSchema,
  kind: billKindSchema,
});

export const manualCompareHttpQuerySchema = z.object({
  granularity: z.enum(['month', 'year']),
  period_a: z.string(),
  period_b: z.string(),
  kind: billKindSchema,
}).superRefine((value, context) => {
  const pattern = value.granularity === 'month' ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/;
  if (!pattern.test(value.period_a) || !pattern.test(value.period_b)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '对比期间格式不合法' });
  }
});

export const periodCompareHttpQuerySchema = z.object({
  granularity: z.enum(['month', 'year']),
});
