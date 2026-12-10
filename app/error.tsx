"use client";
import { UnexpectedError } from '@/components/axly/UnexpectedError';
export default function Error({retry}:{error:unknown;retry:()=>void}){return <UnexpectedError retry={retry}/>;}
