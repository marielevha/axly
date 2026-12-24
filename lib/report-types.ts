export const REPORT_REASONS = ['spam','harassment','dangerous','rights','confidential','other'] as const;
export type ReportReason = typeof REPORT_REASONS[number];
export type ReportKind = 'prompt' | 'comment';
export type ReportStatus = 'pending' | 'dismissed' | 'removed';
export interface ModerationReport {
  id:string; kind:ReportKind; targetId:string; promptId:string; reason:ReportReason; details:string;
  status:ReportStatus; createdAt:string; resolvedAt:string|null; note:string;
  title:string|null; excerpt:string|null; available:boolean;
}
export interface ReportsData {reports:ModerationReport[];hasMore:boolean;counts:Record<ReportStatus,number>}
