"use client";
import { UnexpectedError } from '@/components/axly/UnexpectedError';
export default function UnavailablePage(){return <UnexpectedError retry={()=>window.location.reload()}/>;}
