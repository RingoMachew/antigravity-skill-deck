import {
  buildGroupsForTab,
  createTranslator,
  DEFAULT_CONFIG,
  loadExternalLocales,
  readConfig,
  registerLocale,
  resolveLocale,
  scanAllSkills,
  type Translator,
} from '@skilldeck/core';
import { inspectElectronFusesFile } from './fuseGuard.js';
import { isAntigravityProcessRunning, locateAntigravity } from './locator.js';
import { getPatchStatus, installSkillDeck, uninstallSkillDeck } from './patcher.js';

function printHelp(t: Translator) {
  console.log(t('cli.help'));
}

function parseArgs(argv: string[]) {
  const positionals: string[] = [];
  let appDir: string | undefined;
  let lang: string | undefined;
  let force = false;
  let unsafeSkipFuseCheck = false;
  let allowBreakCodesign = false;
  let purge = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--app-dir' && argv[i + 1]) {
      appDir = argv[i + 1];
      i += 1;
    } else if (arg === '--lang' && argv[i + 1]) {
      lang = argv[i + 1];
      i += 1;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--unsafe-skip-fuse-check') {
      unsafeSkipFuseCheck = true;
    } else if (arg === '--allow-break-codesign') {
      allowBreakCodesign = true;
    } else if (arg === '--purge') {
      purge = true;
    } else if (arg === '-h' || arg === '--help') {
      help = true;
    } else {
      positionals.push(arg);
    }
  }

  return {
    command: positionals[0] ?? 'help',
    rest: positionals.slice(1),
    appDir,
    lang,
    force,
    unsafeSkipFuseCheck,
    allowBreakCodesign,
    purge,
    help,
  };
}

function resolveCliLocale(langFlag: string | undefined, configLocale: string): string {
  const sysLocale =
    process.env.LC_ALL ||
    process.env.LANG ||
    Intl.DateTimeFormat().resolvedOptions().locale;
  const preferred =
    langFlag ||
    process.env.SKILLDECK_LANG ||
    (configLocale && configLocale !== 'auto' ? configLocale : undefined);
  return resolveLocale(preferred, sysLocale);
}

async function main() {
  for (const pack of loadExternalLocales()) {
    registerLocale(pack);
  }

  const args = parseArgs(process.argv.slice(2));
  const cfg = readConfig() ?? DEFAULT_CONFIG;
  const locale = resolveCliLocale(args.lang, cfg.locale);
  const t = createTranslator(locale);

  if (args.help || args.command === 'help') {
    printHelp(t);
    return;
  }

  switch (args.command) {
    case 'install':
    case 'repair': {
      const res = await installSkillDeck({
        customAppDir: args.appDir,
        force: args.force,
        unsafeSkipFuseCheck: args.unsafeSkipFuseCheck,
        allowBreakCodesign: args.allowBreakCodesign,
        locale,
      });
      console.log(res.ok ? `[OK] ${res.message}` : `[ERROR] ${res.message}`);
      process.exitCode = res.ok ? 0 : 1;
      break;
    }

    case 'uninstall': {
      const res = uninstallSkillDeck({
        customAppDir: args.appDir,
        purgeConfig: args.purge,
        locale,
      });
      console.log(res.ok ? `[OK] ${res.message}` : `[ERROR] ${res.message}`);
      process.exitCode = res.ok ? 0 : 1;
      break;
    }

    case 'status': {
      const st = getPatchStatus({
        customAppDir: args.appDir,
        unsafeSkipFuseCheck: args.unsafeSkipFuseCheck,
        locale,
      });
      console.log(t('cli.status.title'));
      console.log(t('cli.status.state', { state: st.state }));
      if (st.installation) {
        console.log(t('cli.status.appDir', { dir: st.installation.appDir }));
        console.log(t('cli.status.appVersion', { version: st.installation.appVersion }));
        console.log(t('cli.status.asarPath', { path: st.installation.asarPath }));
        console.log(
          t('cli.status.asarSha', { sha: st.currentAsarSha256?.slice(0, 16) ?? '' }),
        );
        console.log(
          t('cli.status.shims', {
            main: st.hasMainShim ? 'YES' : 'NO',
            preload: st.hasPreloadShim ? 'YES' : 'NO',
          }),
        );
        console.log(
          t('cli.status.backup', {
            status: st.backupValid ? t('cli.status.backupValid') : t('cli.status.backupInvalid'),
          }),
        );
      }
      break;
    }

    case 'doctor': {
      const inst = locateAntigravity({ customAppDir: args.appDir });
      const running = isAntigravityProcessRunning(inst?.platform);
      const summary = scanAllSkills({ workspaceDir: process.cwd(), locale });

      console.log(t('cli.doctor.title'));
      console.log(
        t('cli.doctor.platform', {
          platform: process.platform,
          node: process.version,
          locale,
        }),
      );
      console.log(
        t('cli.doctor.running', {
          state: running ? t('cli.doctor.runningYes') : t('cli.doctor.runningNo'),
        }),
      );

      if (!inst) {
        console.log(t('cli.doctor.notFound'));
      } else {
        console.log(t('cli.doctor.appDir', { dir: inst.appDir }));
        console.log(t('cli.doctor.appVersion', { version: inst.appVersion }));
        console.log(t('cli.status.asarPath', { path: inst.asarPath }));
        const fuse = inspectElectronFusesFile(inst.fuseBinaryPath, locale);
        console.log(
          t('cli.doctor.fuses', {
            state: fuse.safeToPatchAsar ? 'SAFE' : 'BLOCKED',
            reason: fuse.reason,
          }),
        );
        if (inst.platform === 'darwin' && inst.hasMacCodeSignature) {
          console.log(t('cli.doctor.macCodesign'));
        }
      }

      console.log(
        t('cli.doctor.scanStats', {
          total: summary.counts.total,
          mySkills: summary.counts.mySkills,
          builtin: summary.counts.builtin,
          plugins: summary.counts.plugins,
        }),
      );
      console.log(t('cli.doctor.scanPaths', { count: summary.scannedPaths.length }));
      for (const p of summary.scannedPaths) {
        console.log(`  - ${p}`);
      }
      break;
    }

    case 'scan': {
      const workspaceDir = args.rest[0] ?? process.cwd();
      const summary = scanAllSkills({ workspaceDir, locale });
      const { groups } = buildGroupsForTab(summary.items, 'all', cfg, locale);

      console.log(
        t('cli.scan.title', {
          workspace: workspaceDir,
          total: summary.counts.total,
        }),
      );
      for (const g of groups) {
        console.log(`\n[${g.label}] (${g.items.length})`);
        for (const item of g.items) {
          const prefix = item.insertPrefix ?? '/';
          const desc =
            item.description.length > 68
              ? `${item.description.slice(0, 65)}...`
              : item.description;
          console.log(`  ${(prefix + item.command).padEnd(29)} ${desc}`);
        }
      }
      break;
    }

    default:
      console.error(t('cli.unknownCommand', { command: args.command }));
      printHelp(t);
      process.exitCode = 1;
  }
}

void main();
