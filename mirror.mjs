#!/usr/bin/env node
// =====================================================================================
//  Зеркало подписки на GitHub.
//  Ничего не пересобирает и не знает правил исходного воркера — просто периодически
//  скачивает то, что он уже отдаёт по SOURCE_URL, и кладёт как есть в dist/.
//  Если воркер временно не отвечает, остаётся прошлая сохранённая версия.
// =====================================================================================
import fs from "node:fs/promises";
import path from "node:path";

// Ссылка на уже существующую подписку (ваш воркер отдаёт готовый результат сам).
const SOURCE_URL = process.env.SOURCE_URL || "https://resub.pirzok6.workers.dev/98165ed40f5fd1c0520402391450d52a";
const OUT_DIR = "dist";
const OUT_FILE = "subscription.json";
const TIMEOUT_MS = 20000;

async function fetchSource(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "User-Agent": "github-mirror/1.0" } });
  if (!res.ok) throw Object.assign(new Error("HTTP " + res.status), { status: res.status });
  return res.text();
}

async function main() {
  const started = Date.now();
  await fs.mkdir(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, OUT_FILE);
  const statusPath = path.join(OUT_DIR, "_status.json");

  let prevStatus = null;
  try { prevStatus = JSON.parse(await fs.readFile(statusPath, "utf8")); } catch (_) {}

  const report = { checkedAt: new Date(started).toISOString(), sourceUrl: SOURCE_URL.replace(/\/[^/]+$/, "/<токен>") };
  try {
    const text = await fetchSource(SOURCE_URL);
    if (!text.trim()) throw new Error("пустой ответ");
    await fs.writeFile(outPath, text);
    report.ok = true;
    report.updatedAt = report.checkedAt;
    report.bytes = Buffer.byteLength(text, "utf8");
  } catch (e) {
    report.ok = false;
    report.error = String((e && e.message) || e);
    report.updatedAt = (prevStatus && prevStatus.updatedAt) || null;
    if (prevStatus && prevStatus.bytes) report.bytes = prevStatus.bytes;
    // прошлая версия dist/subscription.json не трогается — остаётся рабочей
  }
  report.durationSec = Number(((Date.now() - started) / 1000).toFixed(1));
  await fs.writeFile(statusPath, JSON.stringify(report, null, 1));

  await fs.writeFile(
    path.join(OUT_DIR, "STATUS.md"),
    [
      "# Статус зеркала",
      "",
      report.ok ? "✅ Последнее успешное обновление: " + report.updatedAt : "⚠️ Последняя попытка не удалась: " + report.error,
      "Проверено: " + report.checkedAt + " (заняло " + report.durationSec + " с)",
      report.bytes ? "Размер файла: " + (report.bytes / 1024).toFixed(1) + " КБ" : "",
      "",
      "Ссылка на файл — см. README.md в корне репозитория.",
      "",
    ].join("\n")
  );

  console.log(JSON.stringify(report, null, 1));
  if (!report.ok && !prevStatus) process.exitCode = 1; // первый запуск без резерва — считаем сбоем
}

await main();
