const { execSync } = require('node:child_process');

const ports = [3002, 4002];

function findPidsForPort(port) {
  try {
    const output = execSync('netstat -ano', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = output.split(/\r?\n/);
    const pids = new Set();

    for (const line of lines) {
      if (!line.includes(`:${port}`) || !line.toLowerCase().includes('listening')) continue;
      const match = line.trim().match(/\s+(\d+)$/);
      if (match) pids.add(match[1]);
    }

    return [...pids];
  } catch {
    return [];
  }
}

for (const port of ports) {
  const pids = findPidsForPort(port);
  if (!pids.length) {
    console.log(`[startup] Port ${port} is free.`);
    continue;
  }

  console.log(`[startup] Releasing port ${port} from PID(s): ${pids.join(', ')}`);
  for (const pid of pids) {
    try {
      execSync(`taskkill /PID ${pid} /F`, { stdio: 'inherit' });
    } catch {
      // Ignore already-dead or inaccessible PIDs.
    }
  }
}
