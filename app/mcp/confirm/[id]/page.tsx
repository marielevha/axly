import { McpActionConfirmation } from '@/components/axly/McpActionConfirmation';
import { LangProvider } from '@/lib/i18n';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <LangProvider><McpActionConfirmation id={id} /></LangProvider>; }
