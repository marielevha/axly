import { getIdentityPool } from '@/lib/db';

export async function nicknameAvailable(nickname: string, email: string): Promise<boolean> {
  if (!nickname.trim()) return true;
  const result = await getIdentityPool().query(
    `SELECT 1 FROM profiles WHERE lower(trim(nickname))=lower(trim($1)) AND email<>$2
     UNION ALL SELECT 1 FROM reserved_nicknames WHERE lower(trim(nickname))=lower(trim($1)) LIMIT 1`, [nickname.trim(), email],
  );
  return result.rows.length === 0;
}

export function nicknameConflict(error: unknown): boolean {
  const value = error as { code?: string; constraint?: string; message?: string };
  return (value.code === '23505' && value.constraint === 'profiles_nickname_unique_idx')
    || (value.code === '23514' && value.constraint === 'profiles_nickname_reserved')
    || value.message?.includes('Nickname is reserved') === true
    || (value.message?.includes('UNIQUE constraint failed') === true && value.message.includes('profiles_nickname_unique_idx'));
}
