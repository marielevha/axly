import { securityRoute } from '@/lib/auth/security-http';
export async function GET(req: Request) { return securityRoute(req, 'security'); }
