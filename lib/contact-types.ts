export const CONTACT_TOPICS=['general','account','workspace','refund','privacy'] as const;
export type ContactTopic=typeof CONTACT_TOPICS[number];
