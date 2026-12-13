import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser, errText } from '@/lib/server-user';
import { validNickname } from '@/lib/nicknames';
import { nicknameAvailable } from '@/lib/nickname-availability';

export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return reply({ error: errText(req, 'ai.models.sign.in.required') }, 401);
  const params = new URL(req.url).searchParams;
  if (params.get('generate') === '1') {
    const adjectives = ['Cosmic', 'Sunny', 'Clever', 'Curious', 'Happy', 'Brave', 'Dreamy', 'Swift'];
    const animals = ['Axolotl', 'Otter', 'Panda', 'Fox', 'Koala', 'Gecko', 'Lynx', 'Owl'];
    for (let attempt = 0; attempt < 10; attempt++) {
      const nickname = `${adjectives[randomInt(adjectives.length)]}${animals[randomInt(animals.length)]}${randomInt(1000, 10000)}`;
      if (await nicknameAvailable(nickname, user.email)) return reply({ nickname, available: true });
    }
    return reply({ error: errText(req, 'SettingsView.nickname.check.failed') }, 503);
  }
  const nickname = params.get('nickname') ?? '';
  if (!validNickname(nickname)) return reply({ error: errText(req, 'SettingsView.nickname.validation') }, 400);
  return reply({ nickname: nickname.trim(), available: await nicknameAvailable(nickname, user.email) });
}
