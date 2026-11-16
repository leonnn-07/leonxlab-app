const DEFAULT_RETRY_DELAYS_MS = [200, 600, 1800];
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createWriteQueue({ retryDelaysMs = DEFAULT_RETRY_DELAYS_MS, wait = sleep } = {}) {
  let tail = Promise.resolve();
  let pending = 0;

  function enqueue(operation) {
    pending += 1;
    const result = tail.then(operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      pending -= 1;
    });
    return result;
  }

  function enqueueWithRetry(operation) {
    return enqueue(async () => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await operation();
        } catch (error) {
          if (attempt >= retryDelaysMs.length) throw error;
          await wait(retryDelaysMs[attempt]);
        }
      }
    });
  }

  return {
    enqueue,
    enqueueWithRetry,
    flush: () => tail,
    get pending() {
      return pending;
    },
  };
}

export function createRateLimitedSendQueue({ spacingMs = 1000, now = Date.now, wait = sleep } = {}) {
  const queue = createWriteQueue();
  let lastJid = null;
  let lastSentAt = 0;

  return {
    send(jid, operation) {
      return queue.enqueue(async () => {
        const remaining = spacingMs - (now() - lastSentAt);
        if (lastJid !== null && jid !== lastJid && remaining > 0) {
          await wait(remaining);
        }
        const result = await operation();
        lastJid = jid;
        lastSentAt = now();
        return result;
      });
    },
    flush: queue.flush,
    get pending() {
      return queue.pending;
    },
  };
}
