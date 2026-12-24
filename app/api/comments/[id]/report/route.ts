import {reportResponse,submitReport} from '@/lib/reports';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){return reportResponse(req,async()=>submitReport(req,'comment',(await params).id));}
