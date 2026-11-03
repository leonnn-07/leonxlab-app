import crypto from 'node:crypto';
import fs from 'node:fs';

const generateKeys = (env: string) => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    pub: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    priv: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
};

const prodKeys = generateKeys('production');
const devKeys = generateKeys('development');

console.log('--- PROD PUBLIC KEY ---');
console.log(prodKeys.pub);
console.log('--- DEV PUBLIC KEY ---');
console.log(devKeys.pub);

fs.writeFileSync('.env', `
PROD_PRIVATE_KEY="${prodKeys.priv.replace(/\n/g, '\\n')}"
DEV_PRIVATE_KEY="${devKeys.priv.replace(/\n/g, '\\n')}"
ADMIN_PASSWORD="admin"
PORT=3001
`.trim());

console.log('.env generated successfully with private keys.');
