import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../../../apps/web/src/components/ui/Dialog';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

describe('Dialog', () => {
  it('opens modally and closes through the close button', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open title="删除这笔账单？" onClose={onClose}>
        <p>删除后无法恢复。</p>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: '删除这笔账单？' })).toHaveAttribute('open');
    await userEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('treats the native cancel event as a close request', () => {
    const onClose = vi.fn();
    render(
      <Dialog open title="编辑账单" onClose={onClose}>
        <p>表单</p>
      </Dialog>,
    );
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
