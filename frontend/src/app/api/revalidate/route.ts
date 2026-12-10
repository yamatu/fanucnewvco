import crypto from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

function secretsMatch(provided: string | null, expected: string | undefined): boolean {
  const cleanExpected = (expected || '').trim();
  const cleanProvided = (provided || '').trim();
  if (!cleanExpected || !cleanProvided) return false;
  const a = crypto.createHash('sha256').update(cleanProvided).digest();
  const b = crypto.createHash('sha256').update(cleanExpected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const secret = request.headers.get('X-Revalidate-Secret');
  if (!secretsMatch(secret, process.env.REVALIDATE_SECRET)) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
  }

  try {
    const { path, tag } = await request.json();

    if (typeof path === 'string' && path.startsWith('/')) revalidatePath(path);
    if (typeof tag === 'string' && tag.trim()) revalidateTag(tag.trim());

    return NextResponse.json({ revalidated: true, path, tag });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
