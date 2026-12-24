import {reportResponse,resolveReport} from '@/lib/reports';
export async function PATCH(req:Request,{params}:{params:Promise<{id:string}>}){return reportResponse(req,async()=>resolveReport(req,(await params).id));}
