import { spawnSync } from 'node:child_process';
import { sharedConfig } from './wdio.shared.conf';
import { androidCapabilities } from './devices/android.devices';
import { env } from './env';
import { logger, describeError } from '../src/utils/Logger';

const log = logger.child({ module: 'wdio.android' });

export const config: WebdriverIO.Config = {
    ...sharedConfig,
    capabilities: [androidCapabilities()],

    /** Closes the app once every test of this run has finished; the next run opens it again (preflight / session start). */
    onComplete(): void {
        if (!env.APP_PACKAGE) return;
        log.info(`Closing the app ${env.APP_PACKAGE} after the run`);
        try {
            const serial = env.DEVICE_UDID;
            const args = [...(serial ? ['-s', serial] : []), 'shell', 'am', 'force-stop', env.APP_PACKAGE];
            const r = spawnSync('adb', args, { encoding: 'utf8', shell: false, timeout: 15000 });
            if (r.error || r.status !== 0) log.warn(`Could not close the app: ${r.error?.message ?? r.stderr}`);
            else log.info('App closed');
        } catch (error) {
            log.warn(`Closing the app failed: ${describeError(error)}`);
        }
    },
};
