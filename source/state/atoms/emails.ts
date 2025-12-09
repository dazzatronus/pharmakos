import { atom } from "jotai";
import type { Email } from "../../types/email.js";

export const emailsAtom = atom<Email[]>([]);

export const selectedEmailIdAtom = atom<string | null>(null);

export const unreadCountAtom = atom((get) => {
  const emails = get(emailsAtom);
  return emails.filter((e) => e.isUnread).length;
});

export const selectedEmailAtom = atom((get) => {
  const emails = get(emailsAtom);
  const selectedId = get(selectedEmailIdAtom);
  if (!selectedId) return null;
  return emails.find((e) => e.id === selectedId) || null;
});
