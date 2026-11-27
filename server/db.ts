import { PrismaClient } from '@prisma/client';
import { DEFAULT_SETTINGS, type Settings } from '../shared/types';

export const prisma = new PrismaClient();

export async function getSettings(): Promise<Settings> {
  const row = await prisma.setting.findUnique({ where: { key: 'app' } });
  if (!row) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings) {
  const value = JSON.stringify(s);
  await prisma.setting.upsert({ where: { key: 'app' }, create: { key: 'app', value }, update: { value } });
  return s;
}
