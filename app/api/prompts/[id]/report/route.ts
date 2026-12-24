import {reportResponse,submitReport} from '@/lib/reports';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){return reportResponse(req,async()=>submitReport(req,'prompt',(await params).id));}
