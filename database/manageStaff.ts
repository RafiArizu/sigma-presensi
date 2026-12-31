import readline from 'node:readline';
import { closeActivityLoggers } from '../adapters/activityLogger.js';
import { pool } from '../config/database.js';
import {
  createStaffAccountViaCli,
  listStaffAccounts,
  resetStaffPasswordViaCli,
  setStaffAccountStatusViaCli,
} from '../services/StaffAccountAdmin.service.js';

function parseFlags(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i] ?? '';
    if (!token.startsWith('--')) continue;
    const eqIndex = token.indexOf('=');
    if (eqIndex > 2) {
      flags[token.slice(2, eqIndex)] = token.slice(eqIndex + 1);
      continue;
    }
    const key = token.slice(2);
    const nextToken = args[i + 1];
    if (nextToken && !nextToken.startsWith('--')) {
      flags[key] = nextToken;
      i += 1;
    } else {
      flags[key] = 'true';
    }
  }
  return flags;
}

function promptPasswordHidden(promptText: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error('Flag --password wajib diisi pada mode non-interaktif.'));
  }

  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const mutableOut = rl as unknown as { stdoutMuted?: boolean; _writeToOutput?: (str: string) => void };
    mutableOut.stdoutMuted = true;
    const origWrite = mutableOut._writeToOutput?.bind(rl);
    mutableOut._writeToOutput = (str: string) => {
      if (mutableOut.stdoutMuted) {
        if (str.includes('\n') || str.includes('\r')) process.stdout.write('\n');
        return;
      }
      origWrite?.(str);
    };

    process.stdout.write(promptText);
    rl.question('', (answer) => {
      mutableOut.stdoutMuted = false;
      rl.close();
      resolve(answer);
    });
    rl.on('SIGINT', () => {
      mutableOut.stdoutMuted = false;
      rl.close();
      reject(new Error('Dibatalkan oleh pengguna.'));
    });
  });
}

function printUsage(): void {
  console.log([
    'Penggunaan CLI manajemen Staff Presensi:',
    '  npm run staff:cli -- list',
    '  npm run staff:cli -- create --name "<Nama>" --email "<email>" [--phone "<08...>"] [--password "<min8>"]',
    '  npm run staff:cli -- activate --user "<id|email|username>"',
    '  npm run staff:cli -- deactivate --user "<id|email|username>"',
    '  npm run staff:cli -- reset-password --user "<id|email|username>" [--password "<min8>"]',
  ].join('\n'));
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);

  if (!command || command === 'help' || command === '--help') {
    printUsage();
    return;
  }

  if (command === 'list') {
    const accounts = await listStaffAccounts();
    console.table(accounts.map((item) => ({
      id: item.id,
      user_name: item.user_name,
      account_name: item.account_name,
      email: item.email,
      no_telp: item.no_telp ?? '-',
      status: item.status,
      deleted_at: item.deleted_at ?? '-',
    })));
    return;
  }

  if (command === 'create') {
    const name = flags.name ?? '';
    const email = flags.email ?? '';
    if (!name || !email) {
      throw new Error('Flag --name dan --email wajib diisi.');
    }
    const password = flags.password ?? await promptPasswordHidden('Password baru (min 8 karakter): ');
    const created = await createStaffAccountViaCli({
      name,
      email,
      phone: flags.phone ?? null,
      password,
      status: flags.status === 'inactive' ? 'inactive' : 'active',
    });
    console.log(`Akun staff_presensi dibuat: id=${created.id}, username=${created.user_name}, email=${created.email}, status=${created.status}`);
    return;
  }

  if (command === 'activate' || command === 'deactivate') {
    const identifier = flags.user ?? '';
    if (!identifier) {
      throw new Error('Flag --user <id|email|username> wajib diisi.');
    }
    const nextStatus = command === 'activate' ? 'active' : 'inactive';
    const updated = await setStaffAccountStatusViaCli({ identifier, status: nextStatus });
    if (!updated) {
      throw new Error('Akun staff_presensi tidak ditemukan.');
    }
    console.log(`Status akun diperbarui: id=${updated.id}, username=${updated.user_name}, status=${updated.status}`);
    return;
  }

  if (command === 'reset-password') {
    const identifier = flags.user ?? '';
    if (!identifier) {
      throw new Error('Flag --user <id|email|username> wajib diisi.');
    }
    const newPassword = flags.password ?? await promptPasswordHidden('Password baru (min 8 karakter): ');
    const result = await resetStaffPasswordViaCli({ identifier, newPassword });
    if (!result) {
      throw new Error('Akun staff_presensi aktif tidak ditemukan.');
    }
    console.log(`Password direset: id=${result.id}, username=${result.user_name}, sesi dicabut=${result.revokedSessions}`);
    return;
  }

  printUsage();
  process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String((error as { message: unknown }).message)
    : 'Perintah CLI staff gagal dijalankan.';
  console.error(`Error: ${message}`);
  process.exitCode = 1;
} finally {
  await closeActivityLoggers();
  await pool.end();
}
