import type {
  Bill,
  BillKind,
  BillListQuery,
  BillListResult,
  CreateBillInput,
  Database,
  Principal,
  UpdateBillInput,
} from '@tuanzi/shared';
import {
  billListQuerySchema,
  createBillInputSchema,
  parseAmountToCents,
  todayInShanghai,
} from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import { BillRepository } from '../repositories/bills';

interface PreparedBillInput {
  kind: BillKind;
  categoryId: string;
  amountCents: number;
  occurredOn: string;
  note: string | null;
  payChannel: string | null;
}

function ledgerIdFor(principal: Principal): string {
  const ledgerId = principal.ledgerIds[0];
  if (!ledgerId) throw new HttpError('FORBIDDEN', '当前用户不属于任何账本');
  return ledgerId;
}

function normalizeQuery(query: BillListQuery): BillListQuery {
  const result = billListQuerySchema.safeParse(query);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '账单查询参数不合法');

  const normalized: BillListQuery = {};
  if (result.data.month !== undefined) normalized.month = result.data.month;
  if (result.data.startDate !== undefined) normalized.startDate = result.data.startDate;
  if (result.data.endDate !== undefined) normalized.endDate = result.data.endDate;
  if (result.data.kind !== undefined) normalized.kind = result.data.kind;
  if (result.data.categoryId !== undefined) normalized.categoryId = result.data.categoryId;
  if (result.data.creatorId !== undefined) normalized.creatorId = result.data.creatorId;
  if (result.data.note !== undefined && result.data.note !== '') normalized.note = result.data.note;
  if (result.data.page !== undefined) normalized.page = result.data.page;
  if (result.data.pageSize !== undefined) normalized.pageSize = result.data.pageSize;
  return normalized;
}

function prepareInput(input: CreateBillInput): PreparedBillInput {
  const result = createBillInputSchema.safeParse(input);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '账单内容不合法');

  const data = result.data;
  let amountCents: number;
  try {
    amountCents = parseAmountToCents(data.amount);
  } catch {
    throw new HttpError('VALIDATION_ERROR', '金额必须大于 0 且最多两位小数');
  }
  if (data.occurredOn > todayInShanghai() && data.confirmFuture !== true) {
    throw new HttpError('VALIDATION_ERROR', '未来日期需要显式确认');
  }

  return {
    kind: data.kind,
    categoryId: data.categoryId,
    amountCents,
    occurredOn: data.occurredOn,
    note: data.note || null,
    payChannel: data.payChannel || null,
  };
}

export class BillService {
  private readonly repository: BillRepository;

  constructor(private readonly database: Database) {
    this.repository = new BillRepository(database);
  }

  async list(principal: Principal, query: BillListQuery = {}): Promise<BillListResult> {
    return this.repository.list(ledgerIdFor(principal), normalizeQuery(query));
  }

  async create(principal: Principal, input: CreateBillInput): Promise<Bill> {
    const ledgerId = ledgerIdFor(principal);
    const prepared = prepareInput(input);
    await this.ensureUsableCategory(ledgerId, prepared.kind, prepared.categoryId);

    const now = new Date().toISOString();
    const bill = await this.repository.insert({
      id: crypto.randomUUID(),
      ledgerId,
      creatorId: principal.userId,
      kind: prepared.kind,
      categoryId: prepared.categoryId,
      amountCents: prepared.amountCents,
      occurredOn: prepared.occurredOn,
      note: prepared.note,
      payChannel: prepared.payChannel,
      createdAt: now,
    });
    if (!bill) throw new HttpError('CONFLICT', '分类不可用或方向不匹配');
    return bill;
  }

  async update(principal: Principal, input: UpdateBillInput): Promise<Bill> {
    const ledgerId = ledgerIdFor(principal);
    const prepared = prepareInput(input);
    const existing = await this.repository.findById(ledgerId, input.id);
    if (!existing) throw new HttpError('NOT_FOUND', '账单不存在');
    await this.ensureUsableCategory(ledgerId, prepared.kind, prepared.categoryId);

    const result = await this.repository.update({
      ledgerId,
      id: input.id,
      kind: prepared.kind,
      categoryId: prepared.categoryId,
      amountCents: prepared.amountCents,
      occurredOn: prepared.occurredOn,
      note: prepared.note,
      payChannel: prepared.payChannel,
      updatedAt: new Date().toISOString(),
    });
    if (result.status === 'not_found') throw new HttpError('NOT_FOUND', '账单不存在');
    if (result.status === 'conflict') throw new HttpError('CONFLICT', '分类不可用或方向不匹配');
    return result.bill;
  }

  async remove(principal: Principal, id: string): Promise<void> {
    const deleted = await this.repository.remove(ledgerIdFor(principal), id);
    if (!deleted) throw new HttpError('NOT_FOUND', '账单不存在');
  }

  private async ensureUsableCategory(ledgerId: string, kind: BillKind, categoryId: string): Promise<void> {
    const category = await this.repository.findCategory(ledgerId, categoryId);
    if (!category || category.is_active !== 1 || category.kind !== kind) {
      throw new HttpError('CONFLICT', '分类不存在、已停用或方向不匹配');
    }
  }
}
