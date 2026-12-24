import {listReports,reportResponse} from '@/lib/reports';
export async function GET(req:Request){return reportResponse(req,()=>listReports(req));}
