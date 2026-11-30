import { useEffect, useState } from 'react';
import type { Bill, Category } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

export function BillDetail({ open, bill, category, busy, onClose, onEdit, onDelete }: {
  open: boolean;
  bill: Bill | null;
  category: Category | null;
  busy: boolean;
  onClose: () => void;
  onEdit: (bill: Bill) => void;
  onDelete: (bill: Bill) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (!open) setConfirming(false); }, [open]);
  if (!bill) return null;

  return (
    <>
      <Dialog
        open={open}
        title="账单详情"
        onClose={onClose}
        footer={(
          <>
            <Button variant="ghost" type="button" onClick={onClose}>关闭</Button>
            <Button variant="danger" type="button" onClick={() => setConfirming(true)}>删除</Button>
            <Button type="button" onClick={() => onEdit(bill)}>编辑</Button>
          </>
        )}
      >
        <div className="bill-detail">
          <p className="bill-detail__amount">{bill.kind === 'income' ? '+' : '-'}{formatMoney(bill.amountCents)}</p>
          <dl>
            <div><dt>类型</dt><dd>{category?.name ?? '未分类'}</dd></div>
            <div><dt>日期</dt><dd>{bill.occurredOn}</dd></div>
            <div><dt>记账人</dt><dd>{bill.creator.nickname}</dd></div>
            <div><dt>支付渠道</dt><dd>{bill.payChannel ?? '未填写'}</dd></div>
            <div><dt>备注</dt><dd>{bill.note ?? '没有备注'}</dd></div>
          </dl>
        </div>
      </Dialog>
      <Dialog
        open={confirming}
        title="确认删除"
        onClose={() => setConfirming(false)}
        footer={(
          <>
            <Button variant="ghost" type="button" onClick={() => setConfirming(false)}>取消</Button>
            <Button variant="danger" type="button" disabled={busy} onClick={() => onDelete(bill)}>
              {busy ? '正在删除…' : '确认删除'}
            </Button>
          </>
        )}
      >
        <p>删除后无法恢复，确定要删除这笔账单吗？</p>
      </Dialog>
    </>
  );
}
