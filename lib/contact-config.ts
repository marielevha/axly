/** Server-side destination only; never serialize it into page props. */
export function contactRecipient(){
 const email=(process.env.CONTACT_RECIPIENT_EMAIL||process.env.LEGAL_CONTACT_EMAIL||'').trim().toLowerCase();
 return email.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)?email:'';
}
