import { describe, expect, it } from 'vitest';
import { buildOwnerNotification, parseApprovalCommand } from './approvalFlow';
describe('owner notification and approval flow', () => {
    it('includes order id, proof url, and direct order link in the owner WhatsApp notification', () => {
        const msg = buildOwnerNotification({
            orderId: 'DX3-123ABC',
            customerName: 'Budi',
            amount: 500000,
            proofUrl: 'https://example.com/proof/abc123.jpg',
            productName: 'DonasiX3',
            orderUrl: 'http://localhost:5175/orders/DX3-123ABC',
        });
        expect(msg).toContain('DX3-123ABC');
        expect(msg).toContain('https://example.com/proof/abc123.jpg');
        expect(msg).toContain('http://localhost:5175/orders/DX3-123ABC');
        expect(msg).toContain('Budi');
    });
    it('accepts owner approval replies like acc and acc DX3-123ABC', () => {
        expect(parseApprovalCommand('acc')).toEqual({ approved: true, orderId: null });
        expect(parseApprovalCommand('acc DX3-123ABC')).toEqual({ approved: true, orderId: 'DX3-123ABC' });
        expect(parseApprovalCommand('tolak')).toEqual({ approved: false, orderId: null });
    });
});
