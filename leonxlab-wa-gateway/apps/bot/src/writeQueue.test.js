import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { createRateLimitedSendQueue, createWriteQueue } from './writeQueue.js';
describe('session write queue', () => {
    it('runs writes FIFO and continues after a failed write', async () => {
        const queue = createWriteQueue();
        const order = [];
        let unblockFirst;
        const firstGate = new Promise((resolve) => { unblockFirst = resolve; });
        const first = queue.enqueue(async () => {
            order.push('first-start');
            await firstGate;
            order.push('first-failed');
            throw new Error('write failed');
        });
        const second = queue.enqueue(async () => {
            order.push('second');
        });
        await Promise.resolve();
        expect(order).toEqual(['first-start']);
        unblockFirst();
        await expect(first).rejects.toThrow('write failed');
        await second;
        await queue.flush();
        expect(order).toEqual(['first-start', 'first-failed', 'second']);
        expect(queue.pending).toBe(0);
    });
    it('flush waits until the active and queued writes finish', async () => {
        const queue = createWriteQueue();
        let finishWrite;
        const gate = new Promise((resolve) => { finishWrite = resolve; });
        let finished = false;
        queue.enqueue(async () => { await gate; });
        const flushed = queue.flush().then(() => { finished = true; });
        await Promise.resolve();
        expect(finished).toBe(false);
        finishWrite();
        await flushed;
        expect(finished).toBe(true);
    });
    it('retries a write with the configured backoff delays', async () => {
        const delays = [];
        const queue = createWriteQueue({
            retryDelaysMs: [200, 600, 1800],
            wait: async (milliseconds) => { delays.push(milliseconds); },
        });
        const write = vi.fn()
            .mockRejectedValueOnce(new Error('temporary'))
            .mockRejectedValueOnce(new Error('temporary'))
            .mockRejectedValueOnce(new Error('temporary'))
            .mockResolvedValue('saved');
        await expect(queue.enqueueWithRetry(write)).resolves.toBe('saved');
        expect(write).toHaveBeenCalledTimes(4);
        expect(delays).toEqual([200, 600, 1800]);
    });
    it('spaces sends to different JIDs but not consecutive sends to the same JID', async () => {
        let clock = 0;
        const delays = [];
        const queue = createRateLimitedSendQueue({
            now: () => clock,
            wait: async (milliseconds) => {
                delays.push(milliseconds);
                clock += milliseconds;
            },
        });
        const sent = [];
        await queue.send('chat-a', async () => { sent.push('a1'); clock += 20; });
        await queue.send('chat-a', async () => { sent.push('a2'); clock += 20; });
        await queue.send('chat-b', async () => { sent.push('b1'); clock += 20; });
        expect(sent).toEqual(['a1', 'a2', 'b1']);
        expect(delays).toEqual([1000]);
    });
});
