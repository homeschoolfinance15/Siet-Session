"use client";
/**
 * Lets other parts of the session page (e.g. the narrative card) ask the open form to save
 * its latest answers right away, instead of waiting for autosave.
 */
let flushFn: (() => Promise<boolean>) | null = null;

export function registerDraftFlush(fn: (() => Promise<boolean>) | null) {
  flushFn = fn;
}

/** Saves pending form changes; resolves true when there was nothing to save or the save worked. */
export async function flushDraft(): Promise<boolean> {
  return flushFn ? flushFn() : true;
}
