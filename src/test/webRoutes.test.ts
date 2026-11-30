import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import { config } from '../config';
import { closeDb } from '../db';
import { createApp } from '../index';

test('landing page, web demo, /api/config, and APK download routes work', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-web-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const app = await createApp(dbPath);
  const server = app.listen(0);

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    // 1. GET / serves landing page linking to /demo, approved-tester WhatsApp notice, and APK download
    const homeRes = await fetch(`${base}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /href="\/demo"/);
    assert.match(homeHtml, /approved testers/i);
    assert.doesNotMatch(homeHtml, /https:\/\/wa\.me\//);
    assert.match(homeHtml, /href="\/download\/hisaab-kitaab\.apk"/);

    // 2. GET /demo serves the WhatsApp-style demo + slide-in ledger (no Chat Simulator heading, no JSON link)
    const demoRes = await fetch(`${base}/demo`);
    assert.equal(demoRes.status, 200);
    const demoHtml = await demoRes.text();
    assert.match(demoHtml, /View Ledger/);
    assert.match(demoHtml, /Payment Ledger/);
    assert.match(demoHtml, /primaryActionBtn/);
    assert.match(demoHtml, /Upload Audio/);
    assert.doesNotMatch(demoHtml, /Chat Simulator/);
    assert.doesNotMatch(demoHtml, />JSON</);

    // 3. GET /api/config returns whatsappBotNumber
    const cfgRes = await fetch(`${base}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfgJson = (await cfgRes.json()) as { whatsappBotNumber: string };
    assert.equal(cfgJson.whatsappBotNumber, config.whatsappBotNumber);
    assert.match(cfgJson.whatsappBotNumber, /^\d+$/);

    // 4. GET /download/hisaab-kitaab.apk serves the APK if present on disk
    const apkExists = fs.existsSync(path.resolve(process.cwd(), 'android/app/release/app-release.apk'));
    const apkRes = await fetch(`${base}/download/hisaab-kitaab.apk`);
    if (apkExists) {
      assert.equal(apkRes.status, 200);
      assert.equal(apkRes.headers.get('content-type'), 'application/vnd.android.package-archive');
    } else {
      assert.equal(apkRes.status, 404);
    }
  } finally {
    server.close();
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
