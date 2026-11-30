import type { BillKind, Category, CategoryInput, Database, Principal } from '@tuanzi/shared';
import { categoryInputSchema, normalizeCategoryName } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import { CategoryRepository } from '../repositories/categories';

function ledgerIdFor(principal: Principal): string {
  const ledgerId = principal.ledgerIds[0];
  if (!ledgerId) throw new HttpError('FORBIDDEN', '当前用户不属于任何账本');
  return ledgerId;
}

function parseInput(input: CategoryInput): CategoryInput {
  const result = categoryInputSchema.safeParse(input);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '类型内容不合法');

  const normalized = {
    kind: result.data.kind,
    name: result.data.name,
    colorKey: result.data.colorKey,
    iconKey: result.data.iconKey,
  };
  return result.data.sortOrder === undefined
    ? normalized
    : { ...normalized, sortOrder: result.data.sortOrder };
}

function ensureMutable(category: Category): void {
  if (category.isSystem) throw new HttpError('CONFLICT', '系统类型不可修改或删除');
}

export class CategoryService {
  private readonly repository: CategoryRepository;

  constructor(private readonly database: Database) {
    this.repository = new CategoryRepository(database);
  }

  list(principal: Principal, kind?: BillKind, includeInactive = false): Promise<Category[]> {
    return this.repository.list(ledgerIdFor(principal), kind, includeInactive);
  }

  async create(principal: Principal, input: CategoryInput): Promise<Category> {
    const ledgerId = ledgerIdFor(principal);
    const normalized = parseInput(input);
    const nameKey = normalizeCategoryName(normalized.name);
    const duplicate = await this.repository.findByNameKey(ledgerId, normalized.kind, nameKey);
    if (duplicate) throw new HttpError('CONFLICT', '同方向类型名称已存在');

    const sortOrder = normalized.sortOrder
      ?? await this.repository.nextSortOrder(ledgerId, normalized.kind);
    const now = new Date().toISOString();
    const created = await this.repository.insert({
      id: crypto.randomUUID(),
      ledgerId,
      kind: normalized.kind,
      name: normalized.name,
      nameKey,
      colorKey: normalized.colorKey,
      iconKey: normalized.iconKey,
      sortOrder,
      createdAt: now,
    });
    if (!created) throw new HttpError('CONFLICT', '同方向类型名称已存在');
    return created;
  }

  async update(principal: Principal, id: string, input: CategoryInput): Promise<Category> {
    const ledgerId = ledgerIdFor(principal);
    const normalized = parseInput(input);
    const existing = await this.repository.findById(ledgerId, id);
    if (!existing) throw new HttpError('NOT_FOUND', '类型不存在');
    ensureMutable(existing);
    if (existing.kind !== normalized.kind) {
      throw new HttpError('CONFLICT', '类型方向不可修改');
    }

    const nameKey = normalizeCategoryName(normalized.name);
    const duplicate = await this.repository.findByNameKey(ledgerId, normalized.kind, nameKey, id);
    if (duplicate) throw new HttpError('CONFLICT', '同方向类型名称已存在');

    const result = await this.repository.update({
      ledgerId,
      id,
      kind: normalized.kind,
      name: normalized.name,
      nameKey,
      colorKey: normalized.colorKey,
      iconKey: normalized.iconKey,
      sortOrder: normalized.sortOrder ?? existing.sortOrder,
      updatedAt: new Date().toISOString(),
    });
    if (result.status === 'not_found') throw new HttpError('NOT_FOUND', '类型不存在');
    if (result.status === 'conflict') throw new HttpError('CONFLICT', '同方向类型名称已存在');
    return result.category;
  }

  async setActive(principal: Principal, id: string, isActive: boolean): Promise<Category> {
    const ledgerId = ledgerIdFor(principal);
    const existing = await this.repository.findById(ledgerId, id);
    if (!existing) throw new HttpError('NOT_FOUND', '类型不存在');
    ensureMutable(existing);
    const category = await this.repository.setActive(ledgerId, id, isActive, new Date().toISOString());
    if (!category) throw new HttpError('NOT_FOUND', '类型不存在');
    return category;
  }

  async remove(principal: Principal, id: string): Promise<{ movedBillCount: number }> {
    const ledgerId = ledgerIdFor(principal);
    const existing = await this.repository.findById(ledgerId, id);
    if (!existing) throw new HttpError('NOT_FOUND', '类型不存在');
    ensureMutable(existing);

    const other = await this.repository.findOther(ledgerId, existing.kind);
    if (!other) throw new HttpError('INTERNAL_ERROR', '缺少同方向系统类型');
    const [moveResult, deleteResult] = await this.database.batch(
      this.repository.removeStatements(ledgerId, id, other.id, new Date().toISOString()),
    );
    if (!moveResult || !deleteResult) throw new HttpError('INTERNAL_ERROR', '删除结果不完整');
    if (deleteResult.changes === 0) throw new HttpError('NOT_FOUND', '类型不存在');
    return { movedBillCount: moveResult.changes };
  }
}
