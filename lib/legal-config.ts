/** Public publisher details only. Never pass the complete environment to a page. */
import {contactRecipient} from './contact-config';
export function legalConfiguration() {
  const text = (key: string) => (process.env[key] ?? '').trim().slice(0,1000);
  const email = contactRecipient();
  const days = Number(process.env.LEGAL_REFUND_GUARANTEE_DAYS ?? 14);
  return {
    showPublisher: process.env.LEGAL_SHOW_PUBLISHER?.trim().toLowerCase() !== 'false',
    operator: text('LEGAL_OPERATOR_NAME') || 'Axly', address:text('LEGAL_OPERATOR_ADDRESS'),
    registration:text('LEGAL_REGISTRATION_ID'), hosting:text('LEGAL_HOSTING_PROVIDER'),
    hostingCountry:text('LEGAL_HOSTING_COUNTRY'), retention:text('LEGAL_RETENTION_DETAILS'),
    cndpReference:text('LEGAL_CNDP_REFERENCE'),
    contact: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    contactAvailable: Boolean(email),
    guaranteeDays: Number.isInteger(days) && days >= 0 && days <= 90 ? days : 0,
    updated:'2026-12-18',
  };
}
/** Hidden publisher identity/address must not be serialized into client props. */
export function legalPageDetails() {
  const details = legalConfiguration();
  return {...details,contact:'',...(!details.showPublisher?{operator:'',address:'',registration:''}:{})};
}
export type LegalConfiguration = ReturnType<typeof legalConfiguration>;
