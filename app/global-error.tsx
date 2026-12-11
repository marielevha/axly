"use client";
import { UnexpectedError } from '@/components/axly/UnexpectedError';
export default function GlobalError({retry}:{error:unknown;retry:()=>void}){return <html lang="en"><body style={{margin:0}}><UnexpectedError retry={retry}/></body></html>;}
