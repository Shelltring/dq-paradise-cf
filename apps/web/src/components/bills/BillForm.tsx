import { useEffect, useLayoutEffect, useMemo, useState, type FormEvent } from 'react';
import type { Bill, BillKind, Category, CreateBillInput } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/Field';
import { CategoryPicker } from './CategoryPicker';

const CHANNEL_KEY = 'tuanzi.payChannel.v1';
const CHANNEL_OPTIONS = ['微信', '支付宝', '储蓄卡', '信用卡', '现金'];

interface BillFormProps {
  open: boolean;
  bill: Bill | null;
  categories: Category[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: CreateBillInput) => void;
}

export function BillForm({ open, bill, categories, busy, error, onClose, onSave }: BillFormProps) {
  const [kind, setKind] = useState<BillKind>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [occurredOn, setOccurredOn] = useState(todayInShanghai());
  const [note, setNote] = useState('');
  const [payChannel, setPayChannel] = useState('');
  const [confirmFuture, setConfirmFuture] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const choices = useMemo(
    () => categories.filter((category) => category.kind === kind && category.isActive),
    [categories, kind],
  );

  useLayoutEffect(() => {
    if (!open) return;
    const nextKind = bill?.kind ?? 'expense';
    setKind(nextKind);
    setAmount(bill ? (bill.amountCents / 100).toFixed(2) : '');
    const currentCategory = categories.find(
      (item) => item.id === bill?.categoryId && item.kind === nextKind && item.isActive,
    );
    setCategoryId(currentCategory?.id
      ?? categories.find((item) => item.kind === nextKind && item.isActive)?.id
      ?? '');
    setOccurredOn(bill?.occurredOn ?? todayInShanghai());
    setNote(bill?.note ?? '');
    setPayChannel(bill ? (bill.payChannel ?? '微信') : (localStorage.getItem(CHANNEL_KEY) ?? '微信'));
    setConfirmFuture(false);
    setLocalError(null);
  }, [open, bill]);

  useEffect(() => {
    if (!open || categoryId) return;
    setCategoryId(categories.find((item) => item.kind === kind && item.isActive)?.id ?? '');
  }, [open, categories, kind, categoryId]);

  const switchKind = (value: BillKind) => {
    setKind(value);
    setCategoryId(categories.find((item) => item.kind === value && item.isActive)?.id ?? '');
  };

  const updateChannel = (value: string) => {
    setPayChannel(value);
    if (!bill) localStorage.setItem(CHANNEL_KEY, value);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);
    if (!amount || !categoryId || !occurredOn) {
      setLocalError('请填写金额、类型和日期');
      return;
    }
    if (occurredOn > todayInShanghai() && !confirmFuture) {
      setLocalError('未来日期需要先确认');
      return;
    }
    const input: CreateBillInput = { kind, categoryId, amount, occurredOn };
    if (note.trim()) input.note = note.trim();
    if (payChannel.trim()) input.payChannel = payChannel.trim();
    if (confirmFuture) input.confirmFuture = true;
    onSave(input);
  };

  const channelOptions = !payChannel || CHANNEL_OPTIONS.includes(payChannel)
    ? CHANNEL_OPTIONS
    : [...CHANNEL_OPTIONS, payChannel];

  return (
    <Dialog
      open={open}
      title={bill ? '编辑账单' : '记一笔'}
      onClose={onClose}
      footer={(
        <>
          <Button type="button" variant="ghost" onClick={onClose}>取消</Button>
          <Button type="submit" form="bill-form" disabled={busy}>
            {busy ? '正在保存…' : '保存账单'}
          </Button>
        </>
      )}
    >
      <form id="bill-form" className="bill-form" onSubmit={submit}>
        <div className="segmented" role="group" aria-label="收支方向">
          <button type="button" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>支出</button>
          <button type="button" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>收入</button>
        </div>
        <TextInput
          label="金额"
          value={amount}
          inputMode="decimal"
          placeholder="0.00"
          autoFocus
          onChange={(event) => setAmount(event.target.value)}
        />
        <CategoryPicker
          label="类型"
          value={categoryId}
          categories={choices}
          placeholder="请选择类型"
          onChange={setCategoryId}
        />
        <TextInput label="日期" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        <TextInput
          label="备注"
          value={note}
          maxLength={255}
          placeholder="这一笔是为什么？"
          onChange={(event) => setNote(event.target.value)}
        />
        <SelectInput label="支付渠道" value={payChannel} onChange={(event) => updateChannel(event.target.value)}>
          {channelOptions.map((channel) => (
            <option key={channel} value={channel}>{channel}</option>
          ))}
        </SelectInput>
        {occurredOn > todayInShanghai() ? (
          <label className="check-row">
            <input type="checkbox" checked={confirmFuture} onChange={(event) => setConfirmFuture(event.target.checked)} />
            确认这是一笔未来账单
          </label>
        ) : null}
        {localError ?? error ? <p className="form-error" role="alert">{localError ?? error}</p> : null}
      </form>
    </Dialog>
  );
}
