import { securityRoute } from '@/lib/auth/security-http';
export async function POST(req: Request) { return securityRoute(req, 'verify'); }
