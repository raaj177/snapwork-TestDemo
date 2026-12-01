// Bug draft for an app that is stuck on a screen the framework does not know. Written locally (test-results/bugs/,
// Git-ignored) in the spec format of .github/skills/smoke-bugs-to-jira/scripts/jira_bugs.py create, with a redacted
// page source and a screenshot. Nothing is sent to Jira here: a person reviews the draft and files it (Jira/README.md).
import fs from 'node:fs';
import path from 'node:path';
import allureReporter from '@wdio/allure-reporter';
import { env, FRAMEWORK_ROOT } from '../../config/env';
import { logger, describeError } from '../utils/Logger';
import { redact } from '../utils/Redactor';
import { safeName } from '../utils/ScreenshotUtils';
import { testState } from '../utils/TestState';

const log = logger.child({ module: 'BugDraft' });

/** Replaces every test-account user name from .env (LOGIN_*_USERNAME) with {{LOGIN_*_USERNAME}}; redact() handles passwords. */
function maskAccounts(text: string): string {
    let out = redact(text);
    for (const [name, value] of Object.entries(process.env)) {
        if (/^LOGIN_\w+_USERNAME$/.test(name) && value && value.trim().length >= 3) out = out.split(value.trim()).join(`{{${name}}}`);
    }
    return out;
}

/** Visible labels / texts of a page source, in screen order, without duplicates. */
function screenTexts(source: string): string[] {
    const seen = new Set<string>();
    for (const m of source.matchAll(/(?:content-desc|text)="([^"]{2,})"/g)) {
        const t = m[1].replace(/&#10;/g, ' ').replace(/&amp;/g, '&').trim();
        if (t && !seen.has(t)) seen.add(t);
    }
    return [...seen];
}

/** Writes bug.json, screenshot.png and page-source.xml; returns the folder. Never throws (returns '' on failure). */
export async function writeStuckAppBugDraft(reason: string, recovery: string): Promise<string> {
    const state = testState();
    const testId = state.testCaseId || 'no-testcase';
    log.info(`Writing a bug draft for a stuck app (${testId})`);
    try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const dir = path.join(FRAMEWORK_ROOT, 'test-results', 'bugs', `${stamp}_${safeName(testId, 40)}`);
        fs.mkdirSync(dir, { recursive: true });
        let texts: string[] = [];
        try {
            const source = maskAccounts(await driver.getPageSource());
            fs.writeFileSync(path.join(dir, 'page-source.xml'), source, 'utf8');
            texts = screenTexts(source);
        } catch (error) {
            log.warn(`Page source not captured: ${describeError(error)}`);
        }
        try {
            const png = Buffer.from(await driver.takeScreenshot(), 'base64');
            fs.writeFileSync(path.join(dir, 'screenshot.png'), png);
            allureReporter.addAttachment('Stuck screen', png, 'image/png');
        } catch (error) {
            log.warn(`Screenshot not captured: ${describeError(error)}`);
        }
        const shown = texts.slice(0, 8).join(' | ') || 'no readable text (blank or non-accessible screen)';
        const spec = {
            project: process.env.JIRA_PROJECT_KEY || '<JIRA_PROJECT_KEY>',
            issuetype: 'Bug',
            summary: `[${env.APP_PACKAGE}] App stuck on an unexpected screen: ${texts[0] ?? 'blank screen'}`.slice(0, 250),
            priority: 'High',
            labels: ['automation', 'app-stuck', testId],
            description_md: [
                '## What happened',
                `While running **${testId}** (${state.testName || 'no test name'}), the app did not reach any known start screen ` +
                    '(login, returning-user login, Dashboard, KYC prompt, welcome or 2FA screen) and stayed on the screen below.',
                '',
                `**Error:** ${maskAccounts(reason)}`,
                '',
                '## Screen shown',
                maskAccounts(shown),
                '',
                '## Environment',
                `- App: ${env.APP_PACKAGE}`,
                `- Device: ${env.DEVICE_NAME || 'Android device'}`,
                `- Time (UTC): ${new Date().toISOString()}`,
                '',
                '## Automation recovery',
                recovery,
                '',
                '_Draft written by the automation; review the screenshot (it can show account data) before filing._',
            ].join('\n'),
        };
        fs.writeFileSync(path.join(dir, 'bug.json'), `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
        allureReporter.addAttachment('Bug draft (bug.json)', JSON.stringify(spec, null, 2), 'application/json');
        log.info(`Bug draft written: ${path.relative(FRAMEWORK_ROOT, dir)}`);
        return dir;
    } catch (error) {
        log.error(`Bug draft could not be written: ${describeError(error)}`);
        return '';
    }
}
